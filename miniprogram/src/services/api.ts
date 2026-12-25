import Taro from '@tarojs/taro'
import type {
  AuthSession,
  AuthUser,
  AppLockStatus,
  ConversationSummaryResult,
  EmotionActionPlan,
  EmotionCalendar,
  EmotionCalendarDayDetail,
  EmotionAnalysisResult,
  EmotionDashboard,
  EmotionTrend,
  FavoritePage,
  FavoriteTogglePayload,
  FeedbackPayload,
  GrowthCheckinResult,
  GrowthPlan,
  GrowthReminder,
  MemoryItem,
  MemoryPage,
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
  VoiceTranscriptionResult,
  WeeklyReport
} from '../types/api'
import {
  clearAuth,
  clearAppLockToken,
  getAccessTokenExpiresAt,
  getAppLockToken,
  getRefreshToken,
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
const previewApiBaseUrl =
  process.env.TARO_APP_PREVIEW_API_URL?.replace(/\/+$/, '') || ''

function resolveApiBaseUrl(): string {
  try {
    const platform = Taro.getSystemInfoSync()?.platform
    if (platform === 'devtools' && devtoolsApiBaseUrl) {
      return devtoolsApiBaseUrl
    }
    const envVersion =
      Taro.getAccountInfoSync()?.miniProgram?.envVersion || ''
    if (envVersion === 'develop' && previewApiBaseUrl) {
      return previewApiBaseUrl
    }
    return configuredApiBaseUrl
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

let refreshPromise: Promise<boolean> | null = null
let memoryPageCapabilityPromise: Promise<boolean> | null = null

function tokenNeedsRefresh(): boolean {
  const expiresAt = getAccessTokenExpiresAt()
  if (!expiresAt) {
    return false
  }
  const expiresAtMs = new Date(expiresAt).getTime()
  return Number.isFinite(expiresAtMs) && expiresAtMs - Date.now() <= 60_000
}

async function refreshAuthSession(): Promise<boolean> {
  const refreshToken = getRefreshToken()
  if (!refreshToken) {
    return false
  }
  if (refreshPromise) {
    return refreshPromise
  }
  refreshPromise = (async () => {
    try {
      const response = await Taro.request<AuthSession>({
        url: `${API_BASE_URL}/auth/refresh`,
        method: 'POST',
        timeout: 30000,
        header: { 'Content-Type': 'application/json' },
        data: {
          refresh_token: refreshToken,
          client_type: 'mini'
        }
      })
      if (response.statusCode < 200 || response.statusCode >= 300) {
        clearAuth()
        return false
      }
      saveAuth(response.data)
      return true
    } catch {
      return false
    } finally {
      refreshPromise = null
    }
  })()
  return refreshPromise
}

export async function ensureFreshAuth(): Promise<boolean> {
  if (!getToken()) {
    return false
  }
  if (tokenNeedsRefresh() || !getAccessTokenExpiresAt()) {
    if (getRefreshToken()) {
      await refreshAuthSession()
    }
  }
  return Boolean(getToken())
}

async function supportsMemoryPageApi(): Promise<boolean> {
  if (!memoryPageCapabilityPromise) {
    memoryPageCapabilityPromise = Taro.request<{
      api_capabilities?: { memory_page?: boolean }
    }>({
      url: `${API_BASE_URL}/health`,
      method: 'GET',
      timeout: 5000
    })
      .then(
        (response) =>
          response.statusCode >= 200 &&
          response.statusCode < 300 &&
          Boolean(response.data?.api_capabilities?.memory_page)
      )
      .catch(() => false)
  }
  return memoryPageCapabilityPromise
}

function routeToAppLock(): void {
  try {
    const pages = Taro.getCurrentPages()
    const currentRoute = pages[pages.length - 1]?.route || ''
    if (!currentRoute.endsWith('subpackages/personal/app-lock/index')) {
      Taro.reLaunch({
        url: '/subpackages/personal/app-lock/index?reason=locked'
      })
    }
  } catch {
    // The request still fails with 423; the caller can surface a retry path.
  }
}

async function request<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const authenticated = options.authenticated !== false
  if (authenticated) {
    await ensureFreshAuth()
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = authenticated ? getToken() : ''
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
    if (
      response.statusCode === 401 &&
      authenticated &&
      attempt === 0 &&
      (await refreshAuthSession())
    ) {
      continue
    }
    if (response.statusCode === 401) {
      clearAuth()
    }
    if (response.statusCode === 423) {
      clearAppLockToken()
      routeToAppLock()
    }

    const body = response.data as unknown as { detail?: string } | undefined
    throw new ApiError(
      body?.detail || `请求失败（${response.statusCode}）`,
      response.statusCode
    )
  }
  throw new ApiError('登录状态已失效，请重新登录。', 401)
}

async function downloadAuthenticatedFile(path: string): Promise<string> {
  await ensureFreshAuth()
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await Taro.downloadFile({
      url: `${API_BASE_URL}${path}`,
      header: {
        Authorization: `Bearer ${getToken()}`,
        ...(getAppLockToken()
          ? { 'X-App-Lock-Token': getAppLockToken() }
          : {})
      }
    })
    if (response.statusCode >= 200 && response.statusCode < 300) {
      return response.tempFilePath
    }
    if (
      response.statusCode === 401 &&
      attempt === 0 &&
      (await refreshAuthSession())
    ) {
      continue
    }
    if (response.statusCode === 423) {
      clearAppLockToken()
      routeToAppLock()
    }
    throw new ApiError(
      response.statusCode === 423
        ? '应用锁未解锁'
        : '导出文件失败',
      response.statusCode
    )
  }
  throw new ApiError('登录状态已失效，请重新登录。', 401)
}

export function getApiBaseUrl(): string {
  return API_BASE_URL
}

export async function login(
  username: string,
  password: string,
  mfaCode = ''
): Promise<AuthUser> {
  const result = await request<AuthSession>('/auth/login', {
    method: 'POST',
    authenticated: false,
    data: {
      username,
      password,
      client_type: 'mini',
      ...(mfaCode ? { mfa_code: mfaCode } : {})
    }
  })
  saveAuth(result)
  return result.user
}

export async function wechatLogin(code: string): Promise<AuthUser> {
  const result = await request<AuthSession>('/auth/wechat-login', {
    method: 'POST',
    authenticated: false,
    data: { code, client_type: 'mini' }
  })
  saveAuth(result)
  return result.user
}

export async function register(
  username: string,
  password: string
): Promise<AuthUser> {
  const result = await request<AuthSession>('/auth/register', {
    method: 'POST',
    authenticated: false,
    data: { username, password, client_type: 'mini' }
  })
  saveAuth(result)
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

export async function requestPasswordReset(account: string): Promise<{
  message: string
  expires_at?: string
  reset_token?: string
  delivery_attempted?: boolean
  delivery_succeeded?: boolean
}> {
  return request('/auth/password-reset/request', {
    method: 'POST',
    authenticated: false,
    data: { account: account.trim() }
  })
}

export async function confirmPasswordReset(
  token: string,
  newPassword: string
): Promise<{ message: string }> {
  return request('/auth/password-reset/confirm', {
    method: 'POST',
    authenticated: false,
    data: { token: token.trim(), new_password: newPassword }
  })
}

export async function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<{ message: string }> {
  const result = await request<{ message: string }>(
    '/auth/change-password',
    {
      method: 'POST',
      data: {
        current_password: currentPassword,
        new_password: newPassword
      }
    }
  )
  clearAuth()
  return result
}

export async function recordConsent(
  consentType: string,
  version: string,
  granted = true,
  metadata?: Record<string, unknown>
): Promise<void> {
  await request('/privacy/consents', {
    method: 'POST',
    data: {
      consent_type: consentType,
      version,
      granted,
      metadata
    }
  })
}

export async function downloadAccountData(): Promise<{
  tempFilePath: string
  fileName: string
}> {
  const tempFilePath = await downloadAuthenticatedFile('/privacy/export')
  return {
    tempFilePath,
    fileName: `心屿数据导出-${new Date().toISOString().slice(0, 10)}.json`
  }
}

export async function deleteCurrentAccount(payload: {
  confirmUsername: string
  password?: string
  wechatCode?: string
}): Promise<{ message: string }> {
  return request('/privacy/account', {
    method: 'DELETE',
    data: {
      confirm_username: payload.confirmUsername.trim(),
      password: payload.password || undefined,
      wechat_code: payload.wechatCode || undefined
    }
  })
}

export async function getAppLockStatus(): Promise<AppLockStatus> {
  return request<AppLockStatus>('/personal/app-lock/status')
}

export async function configureAppLock(payload: {
  enabled: boolean
  pin: string
  biometricEnabled: boolean
  autoLockMinutes: number
  currentPin: string
}): Promise<AppLockStatus> {
  return request<AppLockStatus>('/personal/app-lock/config', {
    method: 'PUT',
    data: {
      enabled: payload.enabled,
      pin: payload.pin,
      biometric_enabled: payload.biometricEnabled,
      auto_lock_minutes: payload.autoLockMinutes,
      current_pin: payload.currentPin
    }
  })
}

export async function verifyAppLock(
  pin: string
): Promise<{ verified: boolean; unlock_token: string }> {
  return request('/personal/app-lock/verify', {
    method: 'POST',
    data: { pin }
  })
}

export async function resetAppLock(payload: {
  password?: string
  wechatCode?: string
}): Promise<{ message: string }> {
  return request('/personal/app-lock/reset', {
    method: 'POST',
    data: {
      password: payload.password || undefined,
      wechat_code: payload.wechatCode || undefined
    }
  })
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

export async function renameSession(
  sessionId: string,
  title: string
): Promise<{ message: string; session_id: string; title: string }> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  return request(
    `/chat/sessions/${encodeURIComponent(sessionId)}`,
    {
      method: 'PATCH',
      data: { user_id: user.user_id, title: title.trim() }
    }
  )
}

export async function updateSessionMetadata(
  sessionId: string,
  payload: { pinned?: boolean }
): Promise<{ session_id: string; pinned?: boolean }> {
  return request(
    `/chat/sessions/${encodeURIComponent(sessionId)}/metadata`,
    { method: 'PATCH', data: payload }
  )
}

export async function downloadSessionExport(
  sessionId: string,
  format: 'markdown' | 'json',
  title: string
): Promise<{ tempFilePath: string; fileName: string }> {
  const tempFilePath = await downloadAuthenticatedFile(
    `/chat/sessions/${encodeURIComponent(
      sessionId
    )}/export?format=${format}`
  )
  const safeTitle =
    title.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || '心屿对话'
  return {
    tempFilePath,
    fileName: `${safeTitle}.${format === 'json' ? 'json' : 'md'}`
  }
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

export async function getMemoryPage(options: {
  limit?: number
  offset?: number
  memoryType?: string
  query?: string
} = {}): Promise<MemoryPage> {
  const user = getStoredUser()
  if (!user) {
    throw new ApiError('请先登录', 401)
  }
  const params = [
    `limit=${Math.max(1, Math.min(options.limit || 20, 100))}`,
    `offset=${Math.max(0, options.offset || 0)}`,
    `query=${encodeURIComponent(options.query?.trim() || '')}`,
    ...(options.memoryType
      ? [`memory_type=${encodeURIComponent(options.memoryType)}`]
      : [])
  ].join('&')
  if (await supportsMemoryPageApi()) {
    try {
      return await request<MemoryPage>(
        `/memory/users/${encodeURIComponent(
          user.user_id
        )}/memories/page?${params}`
      )
    } catch (error) {
      if (
        !(error instanceof ApiError) ||
        ![404, 405].includes(error.statusCode)
      ) {
        throw error
      }
    }
  }
  // Compatibility for a backend process started before the paged endpoint
  // was introduced. Restarting the backend uses the server-side path above.
  const legacy = await request<{ memories: MemoryItem[] }>(
    `/memory/users/${encodeURIComponent(
      user.user_id
    )}/memories?limit=100`
  )
  const normalizedQuery = (options.query || '').trim().toLowerCase()
  const queryMatching = (legacy.memories || []).filter((memory) => {
    if (!normalizedQuery) {
      return true
    }
    return [memory.content, memory.summary]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(normalizedQuery)
  })
  const typeCounts: Record<string, number> = {}
  for (const memory of queryMatching) {
    const type = memory.type || memory.memory_type || 'other'
    typeCounts[type] = (typeCounts[type] || 0) + 1
  }
  const matching = options.memoryType
    ? queryMatching.filter(
        (memory) =>
          (memory.type || memory.memory_type) === options.memoryType
      )
    : queryMatching
  const offset = Math.max(0, options.offset || 0)
  const limit = Math.max(1, Math.min(options.limit || 20, 100))
  const memories = matching.slice(offset, offset + limit)
  return {
    memories,
    total: matching.length,
    type_counts: typeCounts,
    limit,
    offset,
    has_more: offset + memories.length < matching.length,
    next_offset:
      offset + memories.length < matching.length
        ? offset + memories.length
        : null,
    query: options.query?.trim() || '',
    type_filter: options.memoryType || null
  }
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

export async function getSelfCarePracticeHistory(
  limit = 50
): Promise<SelfCarePracticeRecord[]> {
  const result = await request<{ records: SelfCarePracticeRecord[] }>(
    `/growth/library/history?limit=${Math.max(1, Math.min(limit, 100))}`
  )
  return Array.isArray(result.records) ? result.records : []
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

export async function getGrowthPlans(): Promise<GrowthPlan[]> {
  const result = await request<{ plans: GrowthPlan[] }>('/growth/plans')
  return Array.isArray(result.plans) ? result.plans : []
}

export async function createGrowthPlan(payload: {
  title: string
  goal: string
  motivation: string
  targetDate?: string
  weeklyTarget: number
}): Promise<GrowthPlan> {
  return request<GrowthPlan>('/growth/plans', {
    method: 'POST',
    data: {
      title: payload.title.trim(),
      goal: payload.goal.trim(),
      motivation: payload.motivation.trim(),
      target_date: payload.targetDate || null,
      weekly_target: payload.weeklyTarget
    }
  })
}

export async function updateGrowthPlan(
  planId: string,
  payload: Partial<{
    title: string
    goal: string
    motivation: string
    targetDate: string | null
    weeklyTarget: number
    status: 'active' | 'paused' | 'completed' | 'archived'
  }>
): Promise<GrowthPlan> {
  return request<GrowthPlan>(
    `/growth/plans/${encodeURIComponent(planId)}`,
    {
      method: 'PATCH',
      data: {
        ...(payload.title !== undefined
          ? { title: payload.title.trim() }
          : {}),
        ...(payload.goal !== undefined
          ? { goal: payload.goal.trim() }
          : {}),
        ...(payload.motivation !== undefined
          ? { motivation: payload.motivation.trim() }
          : {}),
        ...(payload.targetDate !== undefined
          ? { target_date: payload.targetDate }
          : {}),
        ...(payload.weeklyTarget !== undefined
          ? { weekly_target: payload.weeklyTarget }
          : {}),
        ...(payload.status !== undefined ? { status: payload.status } : {})
      }
    }
  )
}

export async function checkinGrowthPlan(
  planId: string,
  payload: {
    progress: number
    mood: string
    note: string
    incompleteReason?: string
  }
): Promise<GrowthCheckinResult> {
  return request<GrowthCheckinResult>(
    `/growth/plans/${encodeURIComponent(planId)}/checkins`,
    {
      method: 'POST',
      data: {
        progress: Math.max(0, Math.min(100, payload.progress)),
        mood: payload.mood.trim(),
        note: payload.note.trim(),
        incomplete_reason: payload.incompleteReason?.trim() || ''
      }
    }
  )
}

export async function getGrowthReminders(): Promise<GrowthReminder[]> {
  const result = await request<{ reminders: GrowthReminder[] }>(
    '/growth/reminders'
  )
  return Array.isArray(result.reminders) ? result.reminders : []
}

export async function getDueGrowthReminders(): Promise<GrowthReminder[]> {
  const result = await request<{ reminders: GrowthReminder[] }>(
    '/growth/reminders/due'
  )
  return Array.isArray(result.reminders) ? result.reminders : []
}

export async function saveGrowthReminder(
  planId: string,
  payload: {
    scheduleTime: string
    frequency: 'once' | 'daily' | 'weekly'
    enabled: boolean
  }
): Promise<GrowthReminder> {
  return request<GrowthReminder>(
    `/growth/plans/${encodeURIComponent(planId)}/reminder`,
    {
      method: 'POST',
      data: {
        schedule_time: payload.scheduleTime,
        frequency: payload.frequency,
        enabled: payload.enabled,
        quiet_start: '22:00',
        quiet_end: '08:00',
        external_channel: 'in_app'
      }
    }
  )
}

export async function getWeeklyReport(): Promise<WeeklyReport> {
  return request<WeeklyReport>('/growth/weekly-report')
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

export async function getEmotionCalendarDay(
  date: string
): Promise<EmotionCalendarDayDetail> {
  return request<EmotionCalendarDayDetail>(
    `/growth/calendar/day?date=${encodeURIComponent(date)}`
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
