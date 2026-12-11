import Taro from '@tarojs/taro'
import type {
  AppPreferences,
  AuthSession,
  AuthUser,
  ConversationMode,
  PendingReplyDraft
} from '../types/api'
import {
  isCarePracticeSession,
  type CarePracticeSession
} from '../utils/carePractice'

const TOKEN_KEY = 'xinyu_access_token'
const ACCESS_TOKEN_EXPIRES_AT_KEY = 'xinyu_access_token_expires_at'
const REFRESH_TOKEN_KEY = 'xinyu_refresh_token'
const USER_KEY = 'xinyu_user'
const LOCK_TOKEN_KEY = 'xinyu_app_lock_token'
const ACTIVE_SESSION_KEY = 'xinyu_active_session'
const PREFERENCES_KEY = 'xinyu_preferences'
const PENDING_PROMPT_KEY = 'xinyu_pending_chat_prompt'
const PENDING_CHAT_MODE_KEY = 'xinyu_pending_chat_mode'
const PENDING_REPLIES_KEY = 'xinyu_pending_replies'
const CARE_PRACTICE_KEY_PREFIX = 'xinyu_care_practice'

const DEFAULT_PREFERENCES: AppPreferences = {
  useLongTermMemory: true,
  conversationMode: 'listen'
}

export function getToken(): string {
  return String(Taro.getStorageSync(TOKEN_KEY) || '')
}

export function getAccessTokenExpiresAt(): string {
  return String(Taro.getStorageSync(ACCESS_TOKEN_EXPIRES_AT_KEY) || '')
}

export function getRefreshToken(): string {
  return String(Taro.getStorageSync(REFRESH_TOKEN_KEY) || '')
}

export function getStoredUser(): AuthUser | null {
  const value = Taro.getStorageSync(USER_KEY)
  if (!value || typeof value !== 'object' || !value.user_id) {
    return null
  }
  return value as AuthUser
}

export function saveAuth(session: AuthSession): void {
  Taro.setStorageSync(TOKEN_KEY, session.access_token)
  Taro.setStorageSync(USER_KEY, session.user)
  Taro.setStorageSync(
    ACCESS_TOKEN_EXPIRES_AT_KEY,
    session.access_token_expires_at || ''
  )
  if (session.refresh_token) {
    Taro.setStorageSync(REFRESH_TOKEN_KEY, session.refresh_token)
  }
}

export function updateStoredUser(user: AuthUser): void {
  Taro.setStorageSync(USER_KEY, user)
}

export function clearAuth(): void {
  const user = getStoredUser()
  Taro.removeStorageSync(TOKEN_KEY)
  Taro.removeStorageSync(ACCESS_TOKEN_EXPIRES_AT_KEY)
  Taro.removeStorageSync(REFRESH_TOKEN_KEY)
  Taro.removeStorageSync(USER_KEY)
  Taro.removeStorageSync(LOCK_TOKEN_KEY)
  Taro.removeStorageSync(ACTIVE_SESSION_KEY)
  Taro.removeStorageSync(PENDING_PROMPT_KEY)
  Taro.removeStorageSync(PENDING_CHAT_MODE_KEY)
  Taro.removeStorageSync(PENDING_REPLIES_KEY)
  if (user) {
    clearCarePracticeSession(user.user_id)
  }
}

export function getAppLockToken(): string {
  return String(Taro.getStorageSync(LOCK_TOKEN_KEY) || '')
}

export function saveAppLockToken(token: string): void {
  Taro.setStorageSync(LOCK_TOKEN_KEY, token)
}

export function clearAppLockToken(): void {
  Taro.removeStorageSync(LOCK_TOKEN_KEY)
}

export function getActiveSessionId(): string {
  return String(Taro.getStorageSync(ACTIVE_SESSION_KEY) || '')
}

export function setActiveSessionId(sessionId: string | null): void {
  if (sessionId) {
    Taro.setStorageSync(ACTIVE_SESSION_KEY, sessionId)
  } else {
    Taro.removeStorageSync(ACTIVE_SESSION_KEY)
  }
}

function carePracticeKey(userId: string): string {
  return `${CARE_PRACTICE_KEY_PREFIX}:${userId}`
}

export function getCarePracticeSessions(
  userId: string
): Record<string, CarePracticeSession> {
  if (!userId) {
    return {}
  }
  const value = Taro.getStorageSync(carePracticeKey(userId))
  if (isCarePracticeSession(value)) {
    return { [value.contentId]: value }
  }
  if (!value || typeof value !== 'object') {
    return {}
  }
  return Object.values(value).reduce<Record<string, CarePracticeSession>>(
    (sessions, session) => {
      if (isCarePracticeSession(session)) {
        sessions[session.contentId] = session
      }
      return sessions
    },
    {}
  )
}

export function saveCarePracticeSession(
  userId: string,
  session: CarePracticeSession
): void {
  if (!userId) {
    return
  }
  Taro.setStorageSync(carePracticeKey(userId), {
    ...getCarePracticeSessions(userId),
    [session.contentId]: session
  })
}

export function clearCarePracticeSession(
  userId: string,
  contentId?: string
): void {
  if (!userId) {
    return
  }
  if (!contentId) {
    Taro.removeStorageSync(carePracticeKey(userId))
    return
  }
  const sessions = getCarePracticeSessions(userId)
  if (!sessions[contentId]) {
    return
  }
  delete sessions[contentId]
  if (Object.keys(sessions).length === 0) {
    Taro.removeStorageSync(carePracticeKey(userId))
  } else {
    Taro.setStorageSync(carePracticeKey(userId), sessions)
  }
}

export function getPreferences(): AppPreferences {
  const value = Taro.getStorageSync(PREFERENCES_KEY)
  if (!value || typeof value !== 'object') {
    return { ...DEFAULT_PREFERENCES }
  }
  return {
    ...DEFAULT_PREFERENCES,
    ...value
  }
}

export function setPreferences(preferences: AppPreferences): void {
  Taro.setStorageSync(PREFERENCES_KEY, preferences)
}

export function setPendingChatPrompt(prompt: string): void {
  Taro.setStorageSync(PENDING_PROMPT_KEY, prompt)
}

export function consumePendingChatPrompt(): string {
  const value = String(Taro.getStorageSync(PENDING_PROMPT_KEY) || '')
  Taro.removeStorageSync(PENDING_PROMPT_KEY)
  return value
}

export function setPendingConversationMode(mode: ConversationMode): void {
  Taro.setStorageSync(PENDING_CHAT_MODE_KEY, mode)
}

export function consumePendingConversationMode(): ConversationMode | null {
  const value = String(
    Taro.getStorageSync(PENDING_CHAT_MODE_KEY) || ''
  ) as ConversationMode
  Taro.removeStorageSync(PENDING_CHAT_MODE_KEY)
  return ['listen', 'organize', 'action', 'quiet'].includes(value)
    ? value
    : null
}

function readPendingReplies(): Record<string, PendingReplyDraft> {
  const value = Taro.getStorageSync(PENDING_REPLIES_KEY)
  return value && typeof value === 'object'
    ? (value as Record<string, PendingReplyDraft>)
    : {}
}

export function savePendingReplyDraft(draft: PendingReplyDraft): void {
  if (!draft.sessionId) {
    return
  }
  const pendingReplies = readPendingReplies()
  pendingReplies[draft.sessionId] = draft
  Taro.setStorageSync(PENDING_REPLIES_KEY, pendingReplies)
}

export function getPendingReplyDraft(
  sessionId: string
): PendingReplyDraft | null {
  return readPendingReplies()[sessionId] || null
}

export function clearPendingReplyDraft(sessionId: string): void {
  if (!sessionId) {
    return
  }
  const pendingReplies = readPendingReplies()
  if (!pendingReplies[sessionId]) {
    return
  }
  delete pendingReplies[sessionId]
  if (Object.keys(pendingReplies).length === 0) {
    Taro.removeStorageSync(PENDING_REPLIES_KEY)
  } else {
    Taro.setStorageSync(PENDING_REPLIES_KEY, pendingReplies)
  }
}
