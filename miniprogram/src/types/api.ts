export type MessageRole = 'user' | 'assistant'

export interface AuthUser {
  user_id: string
  username: string
  role?: string
}

export interface AuthSession {
  access_token: string
  token_type: string
  refresh_expires_at?: string
  user: AuthUser
}

export type ConversationMode = 'listen' | 'organize' | 'action' | 'quiet'

export interface AppPreferences {
  useLongTermMemory: boolean
  conversationMode: ConversationMode
}

export interface CurrentCoordinates {
  latitude: number
  longitude: number
}

export interface EmotionDashboard {
  date: string
  emotional_state: {
    emotion?: string | null
    intensity?: number | null
    journal_count?: number
    journal_mood?: string | null
  }
  today: {
    checkins: number
    average_progress: number
    due_reminders: number
  }
  plans: Array<{
    plan_id: string
    title: string
    weekly_target: number
    difficulty?: string
    status: string
    latest_progress: number
  }>
  latest_session?: {
    session_id: string
    title: string
    updated_at: string
  } | null
  continuity_prompt?: {
    prompt?: string
    source_memory_id?: string
    created_at?: string
  } | null
  quick_actions: string[]
}

export interface EmotionTrend {
  trend: 'improving' | 'declining' | 'stable' | string
  average_intensity: number
  dominant_emotion: string
  emotion_distribution: Record<string, number>
  warning?: string | null
  sample_size: number
}

export interface EmotionCalendarDay {
  date: string
  analysis_count: number
  average_intensity: number
  dominant_emotion?: string | null
  checkins: number
  journal_entries: number
  journal_moods?: Record<string, number>
  progress?: number | null
}

export interface EmotionCalendar {
  year: number
  month: number
  active_days: number
  total_analyses: number
  average_intensity: number
  dominant_emotion?: string | null
  days: EmotionCalendarDay[]
}

export interface EmotionAnalysisResult {
  emotion: string
  confidence: number
  intensity: number
  polarity: number
  emotion_scores: Record<string, number>
  keywords: string[]
  suggestions: string[]
  method: string
  crisis?: CrisisSupport
}

export interface CrisisResource {
  name: string
  number: string
  description: string
  priority?: number
}

export interface CrisisSupport {
  risk_level?: string
  risk_score?: number
  requires_intervention?: boolean
  requires_support_panel?: boolean
  resources?: CrisisResource[]
}

export interface ChatMessage {
  id: string
  role: MessageRole
  content: string
  timestamp: string
  streaming?: boolean
  stopped?: boolean
  error?: boolean
  errorDetail?: string
  streamHint?: string
  emotion?: string
  emotionIntensity?: number
  dbId?: number
}

export interface PendingReplyDraft {
  sessionId: string
  userMessage: string
  assistantContent: string
  createdAt: string
  updatedAt: string
}

export interface SessionSummary {
  session_id: string
  title: string
  preview: string
  message_count: number
  created_at: string
  updated_at: string
  pinned?: boolean
  tags?: string[]
}

export interface HistoryMessage {
  id: number
  role: MessageRole
  content: string
  timestamp: string
  emotion?: string
  emotion_intensity?: number
}

export interface SessionHistory {
  session_id: string
  messages: HistoryMessage[]
  total?: number
  has_more?: boolean
  next_before_id?: number | null
}

export interface SessionList {
  user_id: string
  sessions: SessionSummary[]
  total: number
  keyword?: string
}

export interface ChatDoneEvent {
  type: 'done'
  session_id: string
  emotion?: string
  emotion_intensity?: number
  suggestions?: string[]
  quick_replies?: string[]
  crisis?: CrisisSupport
  context?: Record<string, unknown>
}

export interface MemoryItem {
  id?: string
  memory_id?: string
  content: string
  summary?: string
  memory_type?: string
  importance?: number
  created_at?: string
}

export interface MoodJournalEntry {
  entry_id: string
  mood: string
  intensity: number
  note: string
  tags: string[]
  created_at: string
}

export interface MoodJournalPayload {
  mood: string
  intensity: number
  note?: string
  tags?: string[]
}

export interface MoodJournalList {
  entries: MoodJournalEntry[]
}

export interface FeedbackPayload {
  session_id: string
  user_id: string
  message_id?: number
  feedback_type: string
  rating: number
  comment?: string
  user_message?: string
  bot_response?: string
}

export type ChatStreamEvent =
  | { type: 'start' }
  | { type: 'token'; content: string }
  | ChatDoneEvent
  | { type: 'error'; content?: string }
