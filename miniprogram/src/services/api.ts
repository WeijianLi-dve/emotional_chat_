import Taro from '@tarojs/taro'
import type {
  AuthSession,
  AuthUser,
  ConversationSummaryResult,
  EmotionActionPlan,
  EmotionCalendar,
  EmotionAnalysisResult,
  EmotionDashboard,
  EmotionTrend,
  FavoritePage,
  FavoriteTogglePayload,
  FeedbackPayload,
  MemoryItem,
  MoodJournalEntry,
  MoodJournalList,
  MoodJournalPayload,
  PersonalizationConfigResponse,
  SafetyPlan,
  SafetyPlanPayload,
  SelfCareLibrary,
  SelfCarePracticeSession,
  SelfCarePracticeSessionListResponse,
  SelfCarePracticeSessionPayload,
  SelfCarePracticeSessionResponse,
  SelfCarePracticePayload,
  SelfCarePracticeRecord,
  SessionHistory,
  SessionList,
  SessionBranchResult,
  VoiceTranscriptionResult
} from '../types/api'
import {
  clearAuth,
  clearAppLockToken,
  getAppLockToken,
  getStoredUser,
  getToken,
  saveAuth,
  updateStoredUser
} from './storage'

const configuredApiBaseUrl =
  process.env.TARO_APP_API_URL?.replace(/\/+$/, '') ||
  'http://127.0.0.1:8000'
const devtoolsApiBaseUrl =
  process.env.TARO_APP_DEVTOOLS_API_URL?.replace(/\/+$/, '') || ''

function resolveApiBaseUrl(): string {
  if (!devtoolsApiBaseUrl) {
    return configuredApiBaseUrl
  }
  try {
    const platform = Taro.getSystemInfoSync()?.platform
    return platform === 'devtools'
      ? devtoolsApiBaseUrl
      : configuredApiBaseUrl
  } catch {
    return configuredApiBaseUrl
  }
}

const API_BASE_URL = resolveApiBaseUrl()

export class ApiError extends Error {
  statusCode: number

  constructor(message: string, statusCode = 0) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  data?: unknown
  authenticated?: boolean
}

async function request<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const token = options.authenticated === false ? '' : getToken()
  const lockToken = getAppLockToken()
  const response = await Taro.request<T>({
    url: `${API_BASE_URL}${path}`,
    method: options.method || 'GET',
    data: options.data as any,
    timeout: 60000,
    header: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(lockToken ? { 'X-App-Lock-Token': lockToken } : {})
    }
  })

  if (response.statusCode >= 200 && response.statusCode < 300) {
    return response.data
  }

  if (response.statusCode === 401) {
    clearAuth()
  }
  if (response.statusCode === 423) {
    clearAppLockToken()
  }

  const body = response.data as unknown as { detail?: string } | undefined
  throw new ApiError(
    body?.detail || `请求失败（${response.statusCode}）`,
    response.statusCode
  )
}

export function getApiBaseUrl(): string {
  return API_BASE_URL
}

export async function login(
  username: string,
  password: string
): Promise<AuthUser> {
  const result = await request<AuthSession>('/auth/login', {
    method: 'POST',
    authenticated: false,
    data: { username, password }
  })
  saveAuth(result.access_token, result.user)
  return result.user
}

export async function wechatLogin(code: string): Promise<AuthUser> {
  const result = await request<AuthSession>('/auth/wechat-login', {
    method: 'POST',
    authenticated: false,
    data: { code }
  })
  saveAuth(result.access_token, result.user)
  return result.user
}

export async function register(
  username: string,
  password: string
): Promise<AuthUser> {
  const result = await request<AuthSession>('/auth/register', {
    method: 'POST',
    authenticated: false,
    data: { username, password }
  })
  saveAuth(result.access_token, result.user)
  return result.user
}

export async function getMe(): Promise<AuthUser> {
  const user = await request<AuthUser>('/auth/me')
  updateStoredUser(user)
  return user
}

export async function logout(): Promise<void> {
  try {
    if (getToken()) {
      await request<{ message: string }>('/auth/logout', { method: 'POST' })
    }
  } finally {
    clearAuth()
  }
}

export function currentUser(): AuthUser | null {
  return getStoredUser()
}

export async function getSessions(): Promise<SessionList> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  return request<SessionList>(
    `/chat/users/${encodeURIComponent(user.user_id)}/sessions?limit=50`
  )
}

export async function searchSessions(keyword: string): Promise<SessionList> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  return request<SessionList>(
    `/chat/users/${encodeURIComponent(
      user.user_id
    )}/sessions/search?keyword=${encodeURIComponent(
      keyword.trim()
    )}&limit=50`
  )
}

export async function getSessionHistory(
  sessionId: string,
  limit = 40,
  beforeId?: number
): Promise<SessionHistory> {
  const beforeQuery =
    beforeId !== undefined ? `&before_id=${beforeId}` : ''
  return request<SessionHistory>(
    `/chat/sessions/${encodeURIComponent(
      sessionId
    )}/history?limit=${limit}${beforeQuery}`
  )
}

export async function deleteSession(
  sessionId: string
): Promise<{ message: string; session_id: string }> {
  return request<{ message: string; session_id: string }>(
    `/chat/sessions/${encodeURIComponent(sessionId)}`,
    { method: 'DELETE' }
  )
}

export async function submitFeedback(
  payload: FeedbackPayload
): Promise<unknown> {
  return request('/feedback/', {
    method: 'POST',
    data: payload
  })
}

export async function getPersonalFavorites(
  limit = 24,
  cursor?: string
): Promise<FavoritePage> {
  const cursorQuery = cursor
    ? `&cursor=${encodeURIComponent(cursor)}`
    : ''
  return request<FavoritePage>(
    `/personal/favorites?limit=${Math.max(
      1,
      Math.min(limit, 100)
    )}${cursorQuery}`
  )
}

export async function togglePersonalFavorite(
  payload: FavoriteTogglePayload
): Promise<{ favorite: boolean }> {
  return request<{ favorite: boolean }>('/personal/favorites/toggle', {
    method: 'POST',
    data: payload
  })
}

export async function getMemories(limit = 5): Promise<MemoryItem[]> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  const result = await request<{ memories: MemoryItem[] }>(
    `/memory/users/${encodeURIComponent(user.user_id)}/memories?limit=${limit}`
  )
  return Array.isArray(result.memories) ? result.memories : []
}

export async function updateMemoryContent(
  memoryId: string,
  content: string,
  summary?: string
): Promise<void> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  await request(
    `/memory/users/${encodeURIComponent(
      user.user_id
    )}/memories/${encodeURIComponent(memoryId)}`,
    {
      method: 'PATCH',
      data: { content, summary }
    }
  )
}

export async function deleteMemory(memoryId: string): Promise<void> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  await request(
    `/memory/users/${encodeURIComponent(
      user.user_id
    )}/memories/${encodeURIComponent(memoryId)}`,
    { method: 'DELETE' }
  )
}

export async function confirmMemory(
  memoryId: string,
  confirmed: boolean
): Promise<void> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  await request(
    `/memory/users/${encodeURIComponent(
      user.user_id
    )}/memories/${encodeURIComponent(memoryId)}/confirmation`,
    {
      method: 'PATCH',
      data: { confirmed }
    }
  )
}

export async function clearMemories(): Promise<void> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  await request(
    `/memory/users/${encodeURIComponent(user.user_id)}/memories`,
    { method: 'DELETE' }
  )
}

export async function getPersonalDashboard(): Promise<EmotionDashboard> {
  return request<EmotionDashboard>('/personal/dashboard')
}

export async function getEmotionActionPlan(
  mood: string,
  intensity: number,
  note = ''
): Promise<EmotionActionPlan> {
  return request<EmotionActionPlan>(
    `/personal/emotion-action-plan?mood=${encodeURIComponent(
      mood
    )}&intensity=${Math.max(1, Math.min(intensity, 10))}&note=${encodeURIComponent(
      note
    )}`
  )
}

export async function getSafetyPlan(): Promise<SafetyPlan> {
  return request<SafetyPlan>('/personal/safety-plan')
}

export async function saveSafetyPlan(
  payload: SafetyPlanPayload
): Promise<SafetyPlan> {
  return request<SafetyPlan>('/personal/safety-plan', {
    method: 'PUT',
    data: payload
  })
}

export async function getSelfCareLibrary(): Promise<SelfCareLibrary> {
  return request<SelfCareLibrary>('/growth/library')
}

export async function getRemoteSelfCarePracticeSessions(): Promise<
  SelfCarePracticeSession[]
> {
  const response = await request<SelfCarePracticeSessionListResponse>(
    '/growth/library/practice-sessions'
  )
  return response.sessions || []
}

export async function saveRemoteSelfCarePracticeSession(
  payload: SelfCarePracticeSessionPayload
): Promise<SelfCarePracticeSession | null> {
  const response = await request<SelfCarePracticeSessionResponse>(
    '/growth/library/practice-session',
    {
      method: 'PUT',
      data: payload
    }
  )
  return response.session
}

export async function clearRemoteSelfCarePracticeSession(
  contentId: string
): Promise<void> {
  await request(
    `/growth/library/practice-session?content_id=${encodeURIComponent(
      contentId
    )}`,
    {
      method: 'DELETE'
    }
  )
}

export async function recordSelfCarePractice(
  contentId: string,
  payload: SelfCarePracticePayload
): Promise<SelfCarePracticeRecord> {
  return request<SelfCarePracticeRecord>(
    `/growth/library/${encodeURIComponent(contentId)}/practice`,
    {
      method: 'POST',
      data: payload
    }
  )
}

export async function getEmojiReplyPreference(): Promise<boolean> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  const result = await request<PersonalizationConfigResponse>(
    `/api/personalization/config/${encodeURIComponent(user.user_id)}`
  )
  return Boolean(result.config?.use_emoji)
}

export async function updateEmojiReplyPreference(
  enabled: boolean
): Promise<boolean> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  const result = await request<PersonalizationConfigResponse>(
    `/api/personalization/config/${encodeURIComponent(user.user_id)}`,
    {
      method: 'POST',
      data: { use_emoji: enabled }
    }
  )
  return Boolean(result.config?.use_emoji)
}

export async function getEmotionTrend(window = 20): Promise<EmotionTrend> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  return request<EmotionTrend>(
    `/api/emotion/trend/${encodeURIComponent(user.user_id)}?window=${window}`
  )
}

export async function getEmotionCalendar(
  year: number,
  month: number
): Promise<EmotionCalendar> {
  return request<EmotionCalendar>(
    `/growth/calendar?year=${year}&month=${month}`
  )
}

export async function createMoodJournal(
  payload: MoodJournalPayload
): Promise<MoodJournalEntry> {
  return request<MoodJournalEntry>('/growth/journal', {
    method: 'POST',
    data: {
      mood: payload.mood,
      intensity: payload.intensity,
      note: payload.note || '',
      tags: payload.tags || []
    }
  })
}

export async function getMoodJournals(limit = 20): Promise<MoodJournalEntry[]> {
  const result = await request<MoodJournalList>(
    `/growth/journal?limit=${Math.max(1, Math.min(limit, 100))}`
  )
  return Array.isArray(result.entries) ? result.entries : []
}

export async function analyzeEmotion(
  text: string
): Promise<EmotionAnalysisResult> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  return request<EmotionAnalysisResult>('/api/emotion/analyze', {
    method: 'POST',
    data: {
      text,
      user_id: user.user_id
    }
  })
}

export async function getSessionSummary(
  sessionId: string
): Promise<ConversationSummaryResult> {
  return request<ConversationSummaryResult>(
    `/chat/sessions/${encodeURIComponent(sessionId)}/summary`
  )
}

export async function branchSession(
  sessionId: string,
  messageId: number
): Promise<SessionBranchResult> {
  return request<SessionBranchResult>(
    `/chat/sessions/${encodeURIComponent(sessionId)}/branch`,
    {
      method: 'POST',
      data: { message_id: messageId }
    }
  )
}

export async function transcribeAudio(
  filePath: string
): Promise<VoiceTranscriptionResult> {
  const token = getToken()
  if (!token) {
    throw new ApiError('请先登录', 401)
  }
  const response = await Taro.uploadFile({
    url: `${API_BASE_URL}/multimodal/audio/transcribe`,
    filePath,
    name: 'audio_file',
    header: {
      Authorization: `Bearer ${token}`,
      ...(getAppLockToken()
        ? { 'X-App-Lock-Token': getAppLockToken() }
        : {})
    }
  })
  let body: { detail?: string; text?: string; confidence?: number } = {}
  try {
    body = JSON.parse(response.data || '{}')
  } catch {
    body = {}
  }
  if (response.statusCode < 200 || response.statusCode >= 300) {
    if (response.statusCode === 401) {
      clearAuth()
    }
    throw new ApiError(
      body.detail || '语音识别暂时不可用',
      response.statusCode
    )
  }
  return {
    text: body.text || '',
    confidence: body.confidence
  }
}

export function friendlyError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.statusCode === 401) {
      return error.message || '登录状态已失效，请重新登录。'
    }
    if (error.statusCode === 423) {
      return '当前账号启用了应用锁，请先在 Web 端解锁或关闭后使用。'
    }
    return error.message
  }
  if (error instanceof Error) {
    return error.message
  }
  return '网络连接不稳定，请稍后重试。'
}
