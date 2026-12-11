import type { ConversationMode } from '../types/api'

export function createLocalId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
}

export function formatSessionTime(value: string): string {
  const date = parseApiDate(value)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  const now = new Date()
  const sameYear = date.getFullYear() === now.getFullYear()
  if (!sameYear) {
    return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`
  }
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  if (sameDay) {
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`
  }
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

export function parseApiDate(value: string): Date {
  const candidate = String(value || '').trim()
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(candidate)
  return new Date(hasTimezone ? candidate : `${candidate}Z`)
}

export function conversationModeLabel(mode: ConversationMode): string {
  const labels: Record<ConversationMode, string> = {
    listen: '先听我说',
    organize: '帮我梳理',
    action: '给我方法',
    quiet: '安静一点'
  }
  return labels[mode] || labels.listen
}

export function emotionLabel(value?: string): string {
  const labels: Record<string, string> = {
    happy: '轻快',
    sad: '低落',
    angry: '生气',
    anxious: '焦虑',
    excited: '兴奋',
    confused: '困惑',
    frustrated: '受挫',
    lonely: '孤单',
    grateful: '感激',
    tired: '疲惫',
    stressed: '紧张',
    overwhelmed: '不堪重负',
    neutral: '平静',
    calm: '安定'
  }
  return value ? labels[value] || '' : ''
}

export function isLikelyPhone(number: string): boolean {
  return /^[\d-]{3,20}$/.test(number)
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}
