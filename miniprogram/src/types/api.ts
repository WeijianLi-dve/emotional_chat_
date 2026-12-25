export type MessageRole = 'user' | 'assistant'

export interface AuthUser {
  user_id: string
  username: string
  role?: string
  is_active?: boolean
  email?: string | null
  phone?: string | null
  email_verified?: boolean
  phone_verified?: boolean
  mfa_enabled?: boolean
  sso_provider?: string | null
}

export interface AuthSession {
  access_token: string
  access_token_expires_at?: string
  refresh_token?: string
  token_type: string
  refresh_expires_at?: string
  user: AuthUser
}

export interface ConversationSummaryResult {
  session_id: string
  summary: string
  key_facts?: string[]
  emotion_arc?: Array<Record<string, unknown>>
  message_count?: number
  updated_at?: string
}

export interface SessionBranchResult {
  session_id: string
  title: string
  parent_session_id: string
  branched_from_message_id: number
  message_count: number
  created_at: string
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

export interface EmotionActionOption {
  type: 'practice' | 'chat' | 'safety_plan'
  title: string
  description: string
  content_id?: string
  duration_seconds?: number
  prompt?: string
  conversation_mode?: ConversationMode
  available?: boolean
}

export interface EmotionActionPlan {
  mood: string
  intensity: number
  summary: string
  options: EmotionActionOption[]
  privacy_note: string
}

export interface EmotionCalendarDay {
  date: string
  analysis_count: number
  average_intensity: number
  dominant_emotion?: string | null
  checkins: number
  journal_entries: number
  journal_moods?: Record<string, number>
  checkin_moods?: Record<string, number>
  emotions?: Record<string, number>
  emotion_mix?: Array<{
    emotion: string
    count: number
    total_intensity: number
  }>
  mixed_emotion?: boolean
  progress?: number | null
}

export interface EmotionCalendarDayDetail
  extends EmotionCalendarDay {
  journals: MoodJournalEntry[]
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

export interface SafetyPlan {
  warning_signs: string[]
  coping_steps: string[]
  safe_environment: string
  professional_contacts: Array<Record<string, unknown>>
  updated_at?: string | null
}

export interface SafetyPlanPayload {
  warning_signs: string[]
  coping_steps: string[]
  safe_environment: string
  professional_contacts: Array<Record<string, unknown>>
}

export interface SelfCarePracticeHistory {
  count: number
  last_at?: string | null
  average_rating?: number | null
  helpful_count: number
}

export interface SelfCareItem {
  content_id: string
  title: string
  category: string
  description: string
  duration_seconds: number
  media_type: string
  instructions: string[]
  journal_template?: string
  favorite: boolean
  history: SelfCarePracticeHistory
}

export interface SelfCareLibrary {
  items: SelfCareItem[]
  categories: string[]
  recent_records?: SelfCarePracticeRecord[]
}

export interface SelfCarePracticeRecord {
  record_id: string
  content_id: string
  content_title: string
  duration_seconds: number
  completed: boolean
  rating?: number | null
  helpful?: boolean | null
  feedback?: string
  created_at: string
}

export interface SelfCarePracticeSession {
  content_id: string
  total_seconds: number
  remaining_seconds: number
  elapsed_seconds: number
  status: 'ready' | 'running' | 'paused'
  deadline_at?: string | null
  updated_at: string
}

export interface SelfCarePracticeSessionResponse {
  session: SelfCarePracticeSession | null
}

export interface SelfCarePracticeSessionListResponse {
  sessions: SelfCarePracticeSession[]
}

export interface SelfCarePracticeSessionPayload {
  content_id: string
  total_seconds: number
  remaining_seconds: number
  elapsed_seconds: number
  status: 'ready' | 'running' | 'paused'
  deadline_at?: string | null
}

export interface SelfCarePracticePayload {
  duration_seconds: number
  completed: boolean
  helpful?: boolean
  rating?: number
  feedback?: string
}

export interface PersonalizationConfig {
  use_emoji: boolean
}

export interface PersonalizationConfigResponse {
  config: PersonalizationConfig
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
  user_message_id?: number
  assistant_message_id?: number
  emotion?: string
  emotion_intensity?: number
  suggestions?: string[]
  quick_replies?: string[]
  crisis?: CrisisSupport
  context?: Record<string, unknown>
}

export interface FavoriteItem {
  favorite_id: string
  resource_type: string
  resource_id: string
  title: string
  summary: string
  created_at?: string | null
  session_id?: string
  message_id?: number
}

export interface FavoritePage {
  favorites: FavoriteItem[]
  next_cursor?: string | null
  has_more: boolean
  limit: number
  total: number
  type_counts: Record<string, number>
}

export interface FavoriteTogglePayload {
  resource_type: string
  resource_id: string
  title?: string
  summary?: string
  favorite?: boolean
}

export interface MemoryItem {
  id?: string
  memory_id?: string
  content: string
  summary?: string
  type?: string
  memory_type?: string
  emotion?: string | null
  intensity?: number | null
  importance?: number
  access_count?: number
  created_at?: string
  temporal_note?: string | null
  last_accessed?: string | null
  user_confirmed?: boolean
  sensitivity?: string
  expires_at?: string | null
  is_expired?: boolean
}

export interface MemoryPage {
  memories: MemoryItem[]
  total: number
  type_counts: Record<string, number>
  limit: number
  offset: number
  has_more: boolean
  next_offset?: number | null
  query?: string
  type_filter?: string | null
}

export interface GrowthPlan {
  plan_id: string
  title: string
  goal: string
  motivation: string
  status: 'active' | 'paused' | 'completed' | 'archived'
  start_date?: string | null
  target_date?: string | null
  weekly_target: number
  difficulty_level: string
  adaptive_difficulty: boolean
  latest_progress: number
  latest_mood?: string | null
  checkin_count: number
  last_checkin_at?: string | null
  created_at?: string | null
  updated_at?: string | null
  completed_at?: string | null
}

export interface GrowthCheckinResult {
  checkin_id: string
  plan_id: string
  progress: number
  mood: string
  note: string
  incomplete_reason: string
  difficulty_level: string
  weekly_target: number
  checkin_date: string
}

export interface GrowthReminder {
  reminder_id: string
  plan_id: string
  plan_title?: string | null
  schedule_time: string
  frequency: 'once' | 'daily' | 'weekly'
  quiet_start: string
  quiet_end: string
  external_channel: string
  enabled: boolean
  status: string
  next_remind_at?: string | null
  snooze_until?: string | null
  last_sent_at?: string | null
  created_at?: string | null
}

export interface WeeklyReport {
  week_start: string
  week_end: string
  journal_entries: number
  emotion_records: number
  checkins: number
  average_intensity: number
  dominant_emotion?: string | null
  emotion_distribution: Record<string, number>
  average_progress: number
  summary: string
}

export interface AppLockStatus {
  enabled: boolean
  biometric_enabled: boolean
  has_pin: boolean
  auto_lock_minutes: number
}

export interface MoodJournalEntry {
  entry_id: string
  mood: string
  intensity: number
  note: string
  tags: string[]
  created_at: string
}

export interface VoiceTranscriptionResult {
  text: string
  confidence?: number
  language?: string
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
