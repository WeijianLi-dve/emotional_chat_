import type {
  ChatDoneEvent,
  ChatStreamEvent,
  ConversationMode
} from '../types/api'
import { getAppLockToken, getStoredUser, getToken } from './storage'
import { SseLineParser } from '../utils/sse'
import { Utf8StreamDecoder } from '../utils/utf8'
import { ensureFreshAuth, getApiBaseUrl } from './api'

interface ChatStreamInput {
  message: string
  sessionId: string
  useLongTermMemory: boolean
  conversationMode: ConversationMode
  incognito?: boolean
  resumePartial?: string
  latitude?: number
  longitude?: number
}

interface ChatStreamHandlers {
  onStart?: () => void
  onToken: (content: string) => void
  onDone: (event: ChatDoneEvent) => void
  onError: (message: string) => void
  onAuthExpired?: () => void
}

export interface ChatStreamController {
  cancel: () => void
}

interface WechatRequestResponse {
  statusCode: number
  data: ArrayBuffer | string
}

interface WechatRequestTask {
  abort: () => void
  onChunkReceived?: (
    listener: (result: { data: ArrayBuffer }) => void
  ) => void
}

interface WechatRuntime {
  request: (options: Record<string, unknown>) => WechatRequestTask
}

export async function sendChatStream(
  input: ChatStreamInput,
  handlers: ChatStreamHandlers
): Promise<ChatStreamController> {
  const authenticated = await ensureFreshAuth()
  const runtime = (
    globalThis as unknown as { wx?: WechatRuntime }
  ).wx
  if (!runtime?.request) {
    handlers.onError('当前运行环境不支持微信流式请求，请在微信小程序中打开。')
    return { cancel: () => undefined }
  }

  const user = getStoredUser()
  const token = getToken()
  if (!authenticated || !user || !token) {
    handlers.onAuthExpired?.()
    return { cancel: () => undefined }
  }

  const boundary = `----xinyu-${Date.now()}-${Math.random()
    .toString(16)
    .slice(2)}`
  const incognito = Boolean(input.incognito)
  const body = buildMultipartBody(boundary, {
    message: input.message,
    session_id: input.sessionId,
    user_id: user.user_id,
    deep_thinking: 'false',
    model_strategy: 'balanced',
    incognito: incognito ? 'true' : 'false',
    conversation_mode: input.conversationMode,
    use_long_term_memory:
      !incognito && input.useLongTermMemory ? 'true' : 'false',
    excluded_memory_ids: '[]',
    ...(input.resumePartial
      ? { resume_partial: input.resumePartial }
      : {}),
    ...(input.latitude !== undefined && input.longitude !== undefined
      ? {
          latitude: String(input.latitude),
          longitude: String(input.longitude)
        }
      : {})
  })

  const decoder = new Utf8StreamDecoder()
  const parser = new SseLineParser()
  let terminal = false
  let cancelled = false
  let finished = false
  const lockToken = getAppLockToken()

  const reportError = (message: string) => {
    if (finished || cancelled) {
      return
    }
    finished = true
    handlers.onError(message)
  }

  const processEvents = (events: ReturnType<SseLineParser['push']>) => {
    for (const event of events) {
      if (event === '[DONE]') {
        continue
      }
      const payload = event as ChatStreamEvent
      if (payload.type === 'start') {
        handlers.onStart?.()
      } else if (payload.type === 'token' && payload.content) {
        handlers.onToken(payload.content)
      } else if (payload.type === 'done') {
        terminal = true
        finished = true
        handlers.onDone(payload)
      } else if (payload.type === 'error') {
        terminal = true
        reportError(payload.content || '回复生成暂时中断，请稍后重试。')
      }
    }
  }

  const task = runtime.request({
    url: `${getApiBaseUrl()}/chat/stream`,
    method: 'POST',
    data: body,
    enableChunked: true,
    responseType: 'arraybuffer',
    timeout: 120000,
    header: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      Authorization: `Bearer ${token}`,
      ...(lockToken ? { 'X-App-Lock-Token': lockToken } : {})
    },
    success: (response: WechatRequestResponse) => {
      if (cancelled) {
        return
      }
      if (response.statusCode === 401) {
        handlers.onAuthExpired?.()
        reportError('登录状态已失效，请重新登录。')
        return
      }
      if (response.statusCode === 423) {
        reportError('当前账号启用了应用锁，请先在 Web 端解锁或关闭后使用。')
        return
      }
      if (response.statusCode === 429) {
        reportError('尝试得有点快，请稍等片刻再重新回答。')
        return
      }
      if (response.statusCode === 408 || response.statusCode === 504) {
        reportError('服务等待超时，回复没有完成。')
        return
      }
      if (response.statusCode < 200 || response.statusCode >= 300) {
        reportError(
          response.statusCode >= 500
            ? '服务暂时繁忙，回复没有完成。'
            : `聊天请求没有完成（${response.statusCode}）。`
        )
        return
      }

      processEvents(parser.push(decoder.finish()))
      processEvents(parser.flush())
      if (!terminal) {
        reportError('连接意外中断，请重试。')
      }
    },
    fail: (error: { errMsg?: string }) => {
      if (cancelled) {
        return
      }
      const message = String(error?.errMsg || '')
      if (message.includes('401')) {
        handlers.onAuthExpired?.()
        reportError('登录状态已失效，请重新登录。')
        return
      }
      reportError(
        message.toLowerCase().includes('timeout')
          ? '等待回复超时，网络可能较慢。'
          : '网络连接中断，回复没有完整送达。'
      )
    }
  })

  if (typeof task.onChunkReceived !== 'function') {
    task.abort()
    reportError('当前微信版本不支持流式回复，请升级微信后重试。')
    return { cancel: () => undefined }
  }

  task.onChunkReceived(({ data }) => {
    if (finished || cancelled) {
      return
    }
    processEvents(parser.push(decoder.decode(data)))
  })

  return {
    cancel: () => {
      cancelled = true
      task.abort()
    }
  }
}

function buildMultipartBody(
  boundary: string,
  fields: Record<string, string>
): string {
  const sections = Object.entries(fields).map(([name, value]) => {
    const normalized = String(value).replace(/\r?\n/g, '\r\n')
    return [
      `--${boundary}`,
      `Content-Disposition: form-data; name="${name}"`,
      '',
      normalized
    ].join('\r\n')
  })
  return `${sections.join('\r\n')}\r\n--${boundary}--\r\n`
}
