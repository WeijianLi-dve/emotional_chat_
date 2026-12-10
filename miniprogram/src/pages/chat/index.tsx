import {
  Button,
  ScrollView,
  Text,
  Textarea,
  View
} from '@tarojs/components'
import Taro, { useDidHide, useDidShow } from '@tarojs/taro'
import { useEffect, useRef, useState } from 'react'
import CrisisPanel from '../../components/CrisisPanel'
import MessageBubble from '../../components/MessageBubble'
import TideMark from '../../components/TideMark'
import {
  ApiError,
  currentUser,
  friendlyError,
  getMe,
  getSessionHistory,
  submitFeedback
} from '../../services/api'
import {
  sendChatStream,
  type ChatStreamController
} from '../../services/chatStream'
import {
  clearAuth,
  clearPendingReplyDraft,
  consumePendingChatPrompt,
  getActiveSessionId,
  getPendingReplyDraft,
  getPreferences,
  getToken,
  savePendingReplyDraft,
  setActiveSessionId
} from '../../services/storage'
import type {
  AuthUser,
  ChatDoneEvent,
  ChatMessage,
  CrisisSupport,
  CurrentCoordinates,
  PendingReplyDraft
} from '../../types/api'
import { createLocalId } from '../../utils/format'
import { requiresCurrentLocation } from '../../utils/locationIntent'
import './index.scss'

const STARTER_PROMPTS = [
  '最近总睡不好',
  '我有点说不清',
  '陪我理一理'
]

const SLOW_HINTS = [
  {
    delay: 7_000,
    text: '心屿还在组织回答，可以继续等待。'
  },
  {
    delay: 24_000,
    text: '这次比平时久一些。你可以继续等，也可以停止后重新回答。'
  }
]
const REPLY_START_TIMEOUT_MS = 90_000
const REPLY_STALL_TIMEOUT_MS = 45_000

type FeedbackKind = 'positive' | 'negative'

export default function ChatPage() {
  const [user, setUser] = useState<AuthUser | null>(currentUser)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [sessionId, setSessionId] = useState('')
  const [incognito, setIncognito] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [pageError, setPageError] = useState('')
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [crisis, setCrisis] = useState<CrisisSupport | null>(null)
  const [scrollTop, setScrollTop] = useState(99999999)
  const [feedbackSent, setFeedbackSent] = useState<
    Record<string, FeedbackKind>
  >({})
  const streamControllerRef = useRef<ChatStreamController | null>(null)
  const locationCacheRef = useRef<{
    coordinates: CurrentCoordinates
    expiresAt: number
  } | null>(null)
  const sessionIdRef = useRef('')
  const loadedSessionRef = useRef('')
  const activeReplyIdRef = useRef('')
  const replyHintTimersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const replyWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingDraftFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  )
  const activeDraftSessionIdRef = useRef('')
  const activeDraftUserMessageRef = useRef('')
  const activeDraftContentRef = useRef('')
  const activeDraftCreatedAtRef = useRef('')

  const routeToLogin = () => {
    activeDraftSessionIdRef.current = ''
    activeDraftUserMessageRef.current = ''
    activeDraftContentRef.current = ''
    activeDraftCreatedAtRef.current = ''
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }

  const applySession = (value: string) => {
    sessionIdRef.current = value
    setSessionId(value)
    setActiveSessionId(value || null)
  }

  const bumpScroll = () => {
    setScrollTop((value) => value + 1)
  }

  const flushPendingReplyDraft = () => {
    if (pendingDraftFlushTimerRef.current) {
      clearTimeout(pendingDraftFlushTimerRef.current)
      pendingDraftFlushTimerRef.current = null
    }
    const activeSessionId = activeDraftSessionIdRef.current
    if (!activeSessionId || !activeDraftUserMessageRef.current) {
      return
    }
    const now = new Date().toISOString()
    savePendingReplyDraft({
      sessionId: activeSessionId,
      userMessage: activeDraftUserMessageRef.current,
      assistantContent: activeDraftContentRef.current,
      createdAt: activeDraftCreatedAtRef.current || now,
      updatedAt: now
    })
  }

  const schedulePendingReplyDraft = () => {
    if (pendingDraftFlushTimerRef.current) {
      return
    }
    pendingDraftFlushTimerRef.current = setTimeout(() => {
      pendingDraftFlushTimerRef.current = null
      flushPendingReplyDraft()
    }, 350)
  }

  const clearActiveDraft = () => {
    if (pendingDraftFlushTimerRef.current) {
      clearTimeout(pendingDraftFlushTimerRef.current)
      pendingDraftFlushTimerRef.current = null
    }
    activeDraftSessionIdRef.current = ''
    activeDraftUserMessageRef.current = ''
    activeDraftContentRef.current = ''
    activeDraftCreatedAtRef.current = ''
  }

  const clearReplyHintTimers = () => {
    replyHintTimersRef.current.forEach(clearTimeout)
    replyHintTimersRef.current = []
  }

  const clearReplyTimers = () => {
    clearReplyHintTimers()
    if (replyWatchdogRef.current) {
      clearTimeout(replyWatchdogRef.current)
      replyWatchdogRef.current = null
    }
    activeReplyIdRef.current = ''
  }

  const armReplyWatchdog = (
    assistantMessageId: string,
    timeoutMs: number,
    detail: string
  ) => {
    if (replyWatchdogRef.current) {
      clearTimeout(replyWatchdogRef.current)
    }
    replyWatchdogRef.current = setTimeout(() => {
      if (activeReplyIdRef.current !== assistantMessageId) {
        return
      }
      streamControllerRef.current?.cancel()
      streamControllerRef.current = null
      activeReplyIdRef.current = ''
      setBusy(false)
      setMessages((previous) =>
        previous.map((message) =>
          message.id === assistantMessageId
            ? {
                ...message,
                streaming: false,
                error: true,
                streamHint: undefined,
                errorDetail: detail
              }
            : message
        )
      )
      flushPendingReplyDraft()
      bumpScroll()
    }, timeoutMs)
  }

  const scheduleReplyProgress = (assistantMessageId: string) => {
    clearReplyTimers()
    activeReplyIdRef.current = assistantMessageId
    replyHintTimersRef.current = SLOW_HINTS.map((hint) =>
      setTimeout(() => {
        if (activeReplyIdRef.current !== assistantMessageId) {
          return
        }
        setMessages((previous) =>
          previous.map((message) =>
            message.id === assistantMessageId && message.streaming
              ? { ...message, streamHint: hint.text }
              : message
          )
        )
      }, hint.delay)
    )
    armReplyWatchdog(
      assistantMessageId,
      REPLY_START_TIMEOUT_MS,
      '等待回复超过 90 秒。网络或模型响应较慢，已保留已经收到的内容。'
    )
  }

  useEffect(
    () => () => {
      flushPendingReplyDraft()
      streamControllerRef.current?.cancel()
      streamControllerRef.current = null
      replyHintTimersRef.current.forEach(clearTimeout)
      replyHintTimersRef.current = []
      if (replyWatchdogRef.current) {
        clearTimeout(replyWatchdogRef.current)
        replyWatchdogRef.current = null
      }
      activeReplyIdRef.current = ''
    },
    []
  )

  useDidHide(() => {
    if (!incognito) {
      flushPendingReplyDraft()
      return
    }
    streamControllerRef.current?.cancel()
    streamControllerRef.current = null
    clearReplyTimers()
    setBusy(false)
    resetConversation()
    setIncognito(false)
  })

  const mergePendingReply = (
    historyMessages: ChatMessage[],
    pendingDraft: PendingReplyDraft
  ): ChatMessage[] => {
    const partial = pendingDraft.assistantContent.trim()
    const matchingUserIndex = historyMessages.reduce(
      (latestIndex, message, index) =>
        message.role === 'user' &&
        message.content === pendingDraft.userMessage
          ? index
          : latestIndex,
      -1
    )
    const assistantAfterUser =
      matchingUserIndex >= 0
        ? historyMessages
            .slice(matchingUserIndex + 1)
            .find((message) => message.role === 'assistant')
        : undefined
    const persistedCompletely =
      assistantAfterUser &&
      (!partial || assistantAfterUser.content.startsWith(partial))
    if (persistedCompletely) {
      clearPendingReplyDraft(pendingDraft.sessionId)
      return historyMessages
    }

    const nextMessages = [...historyMessages]
    const lastMessage = nextMessages[nextMessages.length - 1]
    if (
      !lastMessage ||
      lastMessage.role !== 'user' ||
      lastMessage.content !== pendingDraft.userMessage
    ) {
      nextMessages.push({
        id: `pending-user-${pendingDraft.sessionId}`,
        role: 'user',
        content: pendingDraft.userMessage,
        timestamp: pendingDraft.createdAt
      })
    }
    nextMessages.push({
      id: `pending-assistant-${pendingDraft.sessionId}`,
      role: 'assistant',
      content: pendingDraft.assistantContent,
      timestamp: pendingDraft.updatedAt,
      streaming: false,
      error: !partial,
      stopped: Boolean(partial),
      errorDetail: partial
        ? '上次回答在这里中断。可以继续生成，已完成部分不会丢失。'
        : '上次回答没有开始返回。可以重新回答这条问题。'
    })
    return nextMessages
  }

  const loadHistory = async (targetSessionId: string) => {
    setHistoryLoading(true)
    setPageError('')
    try {
      const history = await getSessionHistory(targetSessionId)
      let historyMessages = [...(history.messages || [])]
        .sort(
          (left, right) =>
            new Date(left.timestamp).getTime() -
            new Date(right.timestamp).getTime()
        )
        .map<ChatMessage>((message) => ({
          id: `history-${message.id}`,
          dbId: message.id,
          role: message.role,
          content: message.content,
          timestamp: message.timestamp,
          emotion: message.emotion,
          emotionIntensity: message.emotion_intensity
        }))
      const pendingDraft = getPendingReplyDraft(targetSessionId)
      if (pendingDraft) {
        historyMessages = mergePendingReply(historyMessages, pendingDraft)
      }
      loadedSessionRef.current = targetSessionId
      applySession(targetSessionId)
      setMessages(historyMessages)
      setCrisis(null)
      setSuggestions([])
      setFeedbackSent({})
      setTimeout(() => setScrollTop((value) => value + 1), 40)
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        routeToLogin()
        return
      }
      const pendingDraft = getPendingReplyDraft(targetSessionId)
      if (error instanceof ApiError && error.statusCode === 404 && pendingDraft) {
        loadedSessionRef.current = targetSessionId
        applySession(targetSessionId)
        setMessages(mergePendingReply([], pendingDraft))
        setCrisis(null)
        setSuggestions([])
        setFeedbackSent({})
        setTimeout(() => setScrollTop((value) => value + 1), 40)
        return
      }
      setPageError(friendlyError(error))
    } finally {
      setHistoryLoading(false)
    }
  }

  useDidShow(() => {
    const token = getToken()
    if (!token) {
      routeToLogin()
      return
    }
    const storedUser = currentUser()
    if (storedUser) {
      setUser(storedUser)
    }
    const pendingPrompt = consumePendingChatPrompt()
    if (pendingPrompt) {
      setDraft(pendingPrompt)
    }

    getMe()
      .then((latestUser) => {
        setUser(latestUser)
      })
      .catch((error) => {
        if (error instanceof ApiError && error.statusCode === 401) {
          routeToLogin()
        } else {
          setPageError(friendlyError(error))
        }
      })

    const selected = getActiveSessionId()
    if (selected !== loadedSessionRef.current) {
      if (selected) {
        void loadHistory(selected)
      } else {
        loadedSessionRef.current = ''
        applySession('')
        setMessages([])
        setSuggestions([])
        setCrisis(null)
        setFeedbackSent({})
      }
    }
  })

  const stopGeneration = () => {
    streamControllerRef.current?.cancel()
    streamControllerRef.current = null
    clearReplyTimers()
    flushPendingReplyDraft()
    setBusy(false)
    setMessages((previous) =>
      previous.map((message) =>
        message.streaming
          ? {
              ...message,
              streaming: false,
              stopped: true,
              streamHint: undefined
            }
          : message
      )
    )
  }

  const resetConversation = () => {
    clearReplyTimers()
    clearActiveDraft()
    loadedSessionRef.current = ''
    applySession('')
    setMessages([])
    setDraft('')
    setSuggestions([])
    setCrisis(null)
    setPageError('')
    setFeedbackSent({})
  }

  const startNewConversation = () => {
    if (busy) {
      stopGeneration()
    }
    resetConversation()
  }

  const toggleIncognito = async () => {
    if (busy) {
      Taro.showToast({ title: '请先停止当前回复', icon: 'none' })
      return
    }
    const next = !incognito
    const confirmation = await Taro.showModal({
      title: next ? '开启无痕对话？' : '关闭无痕对话？',
      content: next
        ? '本轮对话不会写入会话记录、长期记忆或知识库。危机安全识别仍会生效。开启后会从一段新对话开始。'
        : '关闭后会从一段新对话开始。无痕期间的文字不会恢复。',
      confirmText: next ? '开启' : '关闭',
      confirmColor: '#2F655B'
    })
    if (!confirmation.confirm) {
      return
    }
    setIncognito(next)
    resetConversation()
  }

  const openSessions = async () => {
    if (busy) {
      stopGeneration()
    }
    if (incognito && messages.length > 0) {
      const confirmation = await Taro.showModal({
        title: '结束这段无痕对话？',
        content: '无痕内容离开后会从当前页面清除，无法恢复。',
        confirmText: '查看记录',
        confirmColor: '#2F655B'
      })
      if (!confirmation.confirm) {
        return
      }
    }
    if (incognito) {
      setIncognito(false)
      resetConversation()
    }
    Taro.navigateTo({ url: '/pages/sessions/index' })
  }

  const resolveCurrentLocation = async (
    message: string
  ): Promise<CurrentCoordinates | null> => {
    if (!requiresCurrentLocation(message)) {
      return null
    }
    const cached = locationCacheRef.current
    if (cached && cached.expiresAt > Date.now()) {
      return cached.coordinates
    }
    Taro.showLoading({ title: '正在获取位置', mask: true })
    try {
      const location = await Taro.getLocation({ type: 'gcj02' })
      const coordinates = {
        latitude: Number(location.latitude.toFixed(6)),
        longitude: Number(location.longitude.toFixed(6))
      }
      locationCacheRef.current = {
        coordinates,
        expiresAt: Date.now() + 5 * 60 * 1000
      }
      return coordinates
    } catch {
      await Taro.showModal({
        title: '暂时无法获取位置',
        content: '请在消息里告诉我城市，例如“成都今天天气”。',
        showCancel: false,
        confirmText: '知道了'
      })
      return null
    } finally {
      Taro.hideLoading()
    }
  }

  const startAssistantReply = (
    message: string,
    assistantMessageId: string,
    coordinates: CurrentCoordinates | null,
    resumePartial = ''
  ) => {
    let activeSessionId = sessionIdRef.current
    if (!activeSessionId) {
      activeSessionId = createLocalId(incognito ? 'incognito' : 'session')
      if (incognito) {
        sessionIdRef.current = activeSessionId
      } else {
        applySession(activeSessionId)
      }
    }
    if (!incognito) {
      activeDraftSessionIdRef.current = activeSessionId
      activeDraftUserMessageRef.current = message
      activeDraftContentRef.current = resumePartial
      activeDraftCreatedAtRef.current = new Date().toISOString()
      flushPendingReplyDraft()
    }

    setPageError('')
    setSuggestions([])
    setCrisis(null)
    setBusy(true)
    scheduleReplyProgress(assistantMessageId)

    const preferences = getPreferences()
    let setupFailed = false
    const controller = sendChatStream(
      {
        message,
        sessionId: activeSessionId,
        useLongTermMemory: preferences.useLongTermMemory,
        conversationMode: preferences.conversationMode,
        incognito,
        resumePartial: resumePartial || undefined,
        latitude: coordinates?.latitude,
        longitude: coordinates?.longitude
      },
      {
        onStart: () => {
          setMessages((previous) =>
            previous.map((item) =>
              item.id === assistantMessageId && item.streaming
                ? { ...item, streamHint: '心屿已连接，正在组织回答。' }
                : item
            )
          )
        },
        onToken: (content) => {
          clearReplyHintTimers()
          armReplyWatchdog(
            assistantMessageId,
            REPLY_STALL_TIMEOUT_MS,
            '回答停顿超过 45 秒。已保留收到的内容，可以重新回答。'
          )
          if (!incognito) {
            activeDraftContentRef.current += content
            schedulePendingReplyDraft()
          }
          setMessages((previous) =>
            previous.map((item) =>
              item.id === assistantMessageId
                ? {
                    ...item,
                    content: item.content + content,
                    streamHint: undefined
                  }
                : item
            )
          )
          bumpScroll()
        },
        onDone: (result: ChatDoneEvent) => {
          clearReplyTimers()
          clearPendingReplyDraft(activeSessionId)
          clearActiveDraft()
          const nextSessionId = result.session_id || sessionIdRef.current
          if (!incognito) {
            loadedSessionRef.current = nextSessionId
            applySession(nextSessionId)
          }
          setMessages((previous) =>
            previous.map((item) =>
              item.id === assistantMessageId
                ? {
                    ...item,
                    streaming: false,
                    error: false,
                    stopped: false,
                    errorDetail: undefined,
                    streamHint: undefined,
                    emotion: result.emotion,
                    emotionIntensity: result.emotion_intensity
                  }
                : item
            )
          )
          setSuggestions(
            Array.isArray(result.quick_replies)
              ? result.quick_replies
              : []
          )
          setCrisis(
            result.crisis?.requires_support_panel ? result.crisis : null
          )
          setBusy(false)
          streamControllerRef.current = null
          bumpScroll()
        },
        onError: (errorMessage) => {
          setupFailed = true
          clearReplyTimers()
          flushPendingReplyDraft()
          setMessages((previous) =>
            previous.map((item) =>
              item.id === assistantMessageId
                ? {
                    ...item,
                    streaming: false,
                    error: true,
                    stopped: false,
                    streamHint: undefined,
                    errorDetail:
                      errorMessage || '回复没有完整送达，请重新回答。'
                  }
                : item
            )
          )
          setBusy(false)
          streamControllerRef.current = null
          bumpScroll()
        },
        onAuthExpired: routeToLogin
      }
    )
    if (!setupFailed) {
      streamControllerRef.current = controller
    }
  }

  const sendPrompt = async (input: string) => {
    const message = input.trim()
    if (!message || busy) {
      return
    }
    if (!user) {
      routeToLogin()
      return
    }

    const needsLocation = requiresCurrentLocation(message)
    const coordinates = needsLocation
      ? await resolveCurrentLocation(message)
      : null
    if (needsLocation && !coordinates) {
      return
    }

    const now = new Date().toISOString()
    const userMessage: ChatMessage = {
      id: createLocalId('user'),
      role: 'user',
      content: message,
      timestamp: now
    }
    const assistantMessageId = createLocalId('assistant')
    const assistantMessage: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      timestamp: now,
      streaming: true
    }

    setDraft('')
    setMessages((previous) => [
      ...previous,
      userMessage,
      assistantMessage
    ])
    bumpScroll()
    startAssistantReply(message, assistantMessageId, coordinates)
  }

  const retryAssistant = async (assistantMessageId: string) => {
    if (busy) {
      return
    }
    const assistantIndex = messages.findIndex(
      (message) => message.id === assistantMessageId
    )
    if (assistantIndex < 0) {
      return
    }
    const userMessage = [...messages.slice(0, assistantIndex)]
      .reverse()
      .find((message) => message.role === 'user')
    if (!userMessage) {
      Taro.showToast({ title: '找不到上一轮问题', icon: 'none' })
      return
    }

    const needsLocation = requiresCurrentLocation(userMessage.content)
    const coordinates = needsLocation
      ? await resolveCurrentLocation(userMessage.content)
      : null
    if (needsLocation && !coordinates) {
      return
    }

    setFeedbackSent((previous) => {
      const next = { ...previous }
      delete next[assistantMessageId]
      return next
    })
    setMessages((previous) =>
      previous.map((message) =>
        message.id === assistantMessageId
          ? {
              ...message,
              content: '',
              streaming: true,
              stopped: false,
              error: false,
              errorDetail: undefined,
              streamHint: '正在重新连接心屿。',
              timestamp: new Date().toISOString()
            }
          : message
      )
    )
    bumpScroll()
    startAssistantReply(userMessage.content, assistantMessageId, coordinates)
  }

  const resumeAssistant = async (assistantMessageId: string) => {
    if (busy) {
      return
    }
    const assistantIndex = messages.findIndex(
      (message) => message.id === assistantMessageId
    )
    if (assistantIndex < 0) {
      return
    }
    const assistantMessage = messages[assistantIndex]
    const partial = assistantMessage.content.trim()
    if (!partial) {
      await retryAssistant(assistantMessageId)
      return
    }
    const userMessage = [...messages.slice(0, assistantIndex)]
      .reverse()
      .find((message) => message.role === 'user')
    if (!userMessage) {
      Taro.showToast({ title: '找不到这条回答对应的问题', icon: 'none' })
      return
    }
    const needsLocation = requiresCurrentLocation(userMessage.content)
    const coordinates = needsLocation
      ? await resolveCurrentLocation(userMessage.content)
      : null
    if (needsLocation && !coordinates) {
      return
    }

    setMessages((previous) =>
      previous.map((message) =>
        message.id === assistantMessageId
          ? {
              ...message,
              streaming: true,
              stopped: false,
              error: false,
              errorDetail: undefined,
              streamHint: '正在从上次中断的位置继续。'
            }
          : message
      )
    )
    bumpScroll()
    startAssistantReply(
      userMessage.content,
      assistantMessageId,
      coordinates,
      partial
    )
  }

  const submitMessageFeedback = async (
    message: ChatMessage,
    kind: FeedbackKind
  ) => {
    if (
      incognito ||
      !user ||
      !sessionIdRef.current ||
      feedbackSent[message.id]
    ) {
      return
    }
    const lastUser = [...messages]
      .reverse()
      .find((item) => item.role === 'user')
    setFeedbackSent((previous) => ({
      ...previous,
      [message.id]: kind
    }))
    try {
      await submitFeedback({
        session_id: sessionIdRef.current,
        user_id: user.user_id,
        message_id: message.dbId,
        feedback_type: kind === 'positive' ? 'felt_heard' : 'not_this',
        rating: kind === 'positive' ? 5 : 2,
        user_message: lastUser?.content || '',
        bot_response: message.content
      })
      Taro.showToast({ title: '收到，会记在心里', icon: 'none' })
    } catch (error) {
      setFeedbackSent((previous) => {
        const next = { ...previous }
        delete next[message.id]
        return next
      })
      Taro.showToast({ title: friendlyError(error), icon: 'none' })
    }
  }

  const lastAssistantId = [...messages]
    .reverse()
    .find((message) => message.role === 'assistant')?.id

  return (
    <View className='chat-page'>
      <View className='chat-hero'>
        <View className='chat-hero__top'>
          <View className='chat-hero__identity'>
            <TideMark compact />
            <View>
              <Text className='chat-hero__name'>心屿</Text>
              <Text className='chat-hero__status'>
                {incognito
                  ? '无痕区 · 不写入记录和长期记忆'
                  : busy
                  ? '正在听你说'
                  : sessionId
                    ? '这段对话会留在记录里'
                    : '今天也可以慢一点'}
              </Text>
            </View>
          </View>
          <View className='chat-hero__actions'>
            <Button
              className='chat-hero__action'
              hoverClass='chat-hero__action--pressed'
              onClick={startNewConversation}
            >
              新对话
            </Button>
            <Button
              className='chat-hero__action'
              hoverClass='chat-hero__action--pressed'
              onClick={() => void openSessions()}
            >
              记录
            </Button>
            <Button
              className={`chat-hero__action chat-hero__action--privacy ${
                incognito ? 'chat-hero__action--privacy-active' : ''
              }`}
              hoverClass='chat-hero__action--pressed'
              onClick={() => void toggleIncognito()}
            >
              {incognito ? '无痕中' : '无痕'}
            </Button>
          </View>
        </View>
        <View className='chat-hero__horizon'>
          <View />
          <View />
        </View>
      </View>

      {pageError && (
        <View className='chat-notice'>
          <Text>{pageError}</Text>
          <Button
            className='chat-notice__close'
            onClick={() => setPageError('')}
          >
            知道了
          </Button>
        </View>
      )}

      {incognito && (
        <View className='chat-incognito-note'>
          <View className='chat-incognito-note__mark'>
            <View />
          </View>
          <Text>
            这段对话不会被保存。心屿仍会识别自伤、暴力等高风险内容并提供紧急资源。
          </Text>
        </View>
      )}

      <ScrollView
        className='chat-scroll'
        scrollY
        scrollTop={scrollTop}
        scrollWithAnimation={false}
      >
        {historyLoading ? (
          <View className='chat-loading'>
            <View className='chat-loading__dot' />
            <Text>正在翻开这段对话</Text>
          </View>
        ) : messages.length === 0 ? (
          <View className='chat-welcome'>
            <Text className='chat-welcome__kicker'>不需要想好怎么开头</Text>
            <Text className='chat-welcome__title'>我在，慢慢说</Text>
            <Text className='chat-welcome__copy'>
              你可以从一个睡不着的夜晚、一件说不出口的小事，
              或者一句“我也不知道怎么了”开始。
            </Text>
            <View className='chat-welcome__starters'>
              {STARTER_PROMPTS.map((prompt) => (
                <Button
                  key={prompt}
                  className='chat-welcome__starter'
                  hoverClass='chat-welcome__starter--pressed'
                  onClick={() => setDraft(prompt)}
                >
                  {prompt}
                </Button>
              ))}
            </View>
          </View>
        ) : (
          <View className='chat-messages'>
            {messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                showFeedback={
                  message.role === 'assistant' &&
                  message.id === lastAssistantId &&
                  !incognito &&
                  !busy
                }
                feedbackSent={feedbackSent[message.id]}
                canRetry={
                  message.role === 'assistant' &&
                  message.id === lastAssistantId &&
                  !busy &&
                  Boolean(message.error || message.stopped)
                }
                onRetry={() => void retryAssistant(message.id)}
                canResume={
                  message.role === 'assistant' &&
                  message.id === lastAssistantId &&
                  !busy &&
                  Boolean(message.content.trim())
                }
                onResume={() => void resumeAssistant(message.id)}
                onFeedback={(kind) =>
                  void submitMessageFeedback(message, kind)
                }
              />
            ))}
            {suggestions.length > 0 && !busy && (
              <View className='chat-suggestions'>
                <Text className='chat-suggestions__label'>
                  想继续的话，可以这样说
                </Text>
                <View className='chat-suggestions__list'>
                  {suggestions.slice(0, 4).map((suggestion) => (
                    <Button
                      key={suggestion}
                      className='chat-suggestions__item'
                      hoverClass='chat-suggestions__item--pressed'
                      onClick={() => setDraft(suggestion)}
                    >
                      {suggestion}
                    </Button>
                  ))}
                </View>
              </View>
            )}
          </View>
        )}

        {crisis && (
          <CrisisPanel support={crisis} onDismiss={() => setCrisis(null)} />
        )}
        <View id='chat-bottom' className='chat-bottom-space' />
      </ScrollView>

      <View className='composer'>
        {busy && (
          <Button className='composer__stop' onClick={stopGeneration}>
            停止生成
          </Button>
        )}
        <View className='composer__box'>
          <Textarea
            className='composer__input'
            value={draft}
            maxlength={2000}
            autoHeight
            adjustPosition
            cursorSpacing={24}
            placeholder='想说什么，都可以'
            placeholderClass='composer__placeholder'
            onInput={(event) => setDraft(event.detail.value)}
          />
          <Button
            className={`composer__send ${
              !draft.trim() || busy ? 'composer__send--disabled' : ''
            }`}
            disabled={!draft.trim() || busy}
            onClick={() => void sendPrompt(draft)}
          >
            发送
          </Button>
        </View>
        <Text className='composer__disclaimer'>
          心屿提供情感陪伴，不替代医疗或专业心理服务
        </Text>
      </View>
    </View>
  )
}
