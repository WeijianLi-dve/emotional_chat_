import type {
  EmotionCalendar,
  EmotionCalendarDay
} from '../types/api'
import { parseApiDate } from './format'

export type MoodSceneTone =
  | 'warm'
  | 'calm'
  | 'rose'
  | 'blue'
  | 'mist'
  | 'violet'
  | 'neutral'

export interface MoodSceneMeta {
  tone: MoodSceneTone
  color: string
}

const SCENE_BY_EMOTION: Record<string, MoodSceneMeta> = {
  happy: { tone: 'warm', color: '#d4ac65' },
  grateful: { tone: 'warm', color: '#c99d59' },
  excited: { tone: 'warm', color: '#d6a34e' },
  calm: { tone: 'calm', color: '#78a699' },
  neutral: { tone: 'calm', color: '#89a69d' },
  anxious: { tone: 'rose', color: '#bd7e6e' },
  frustrated: { tone: 'rose', color: '#b57667' },
  angry: { tone: 'rose', color: '#aa655d' },
  sad: { tone: 'blue', color: '#718fae' },
  lonely: { tone: 'violet', color: '#8185a4' },
  tired: { tone: 'mist', color: '#999b8e' },
  confused: { tone: 'violet', color: '#9687a8' }
}

const EMPTY_SCENE: MoodSceneMeta = {
  tone: 'neutral',
  color: '#a5b6b0'
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function calendarDateKey(
  year: number,
  month: number,
  day: number
): string {
  return `${year}-${pad(month)}-${pad(day)}`
}

export function localDateKey(date: Date): string {
  return calendarDateKey(
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate()
  )
}

export function calendarMonthKey(
  calendar?: Pick<EmotionCalendar, 'year' | 'month'>
): string {
  return calendar ? `${calendar.year}-${pad(calendar.month)}` : ''
}

export function isCalendarDayActive(
  day?: EmotionCalendarDay
): boolean {
  return Boolean(
    day && (day.analysis_count || day.checkins || day.journal_entries)
  )
}

export function calendarDayMood(
  day?: EmotionCalendarDay
): string {
  if (!day) {
    return ''
  }
  if (day.dominant_emotion) {
    return day.dominant_emotion
  }
  const journalMoods = Object.entries(day.journal_moods || {}).sort(
    (left, right) => Number(right[1]) - Number(left[1])
  )
  return journalMoods[0]?.[0] || 'neutral'
}

export function calendarDayIntensity(
  day?: EmotionCalendarDay
): number {
  if (!day) {
    return 0
  }
  if (Number(day.average_intensity) > 0) {
    return Number(day.average_intensity)
  }
  return day.journal_entries > 0 ? 5 : 0
}

export function defaultCalendarDate(
  calendar: EmotionCalendar,
  reference = new Date()
): string {
  const latestActive = [...calendar.days]
    .reverse()
    .find(isCalendarDayActive)
  if (latestActive) {
    return latestActive.date
  }
  const todayKey = localDateKey(reference)
  if (
    calendar.year === reference.getFullYear() &&
    calendar.month === reference.getMonth() + 1
  ) {
    return todayKey
  }
  return (
    calendar.days[calendar.days.length - 1]?.date ||
    calendarDateKey(calendar.year, calendar.month, 1)
  )
}

export function findCalendarForDate(
  calendars: EmotionCalendar[],
  date: string
): EmotionCalendar | undefined {
  return calendars.find((calendar) =>
    calendar.days.some((day) => day.date === date)
  )
}

export function emotionSceneMeta(
  emotion?: string
): MoodSceneMeta {
  return (
    (emotion ? SCENE_BY_EMOTION[emotion] : undefined) ||
    EMPTY_SCENE
  )
}

export function journalEntryDateKey(createdAt: string): string {
  const date = parseApiDate(createdAt)
  return Number.isNaN(date.getTime()) ? '' : localDateKey(date)
}

export function swipeTargetDate(
  days: EmotionCalendarDay[],
  selectedDate: string,
  deltaX: number,
  deltaY: number
): string {
  if (
    Math.abs(deltaX) < 54 ||
    Math.abs(deltaX) < Math.abs(deltaY) * 1.25
  ) {
    return ''
  }
  const selectedIndex = days.findIndex(
    (day) => day.date === selectedDate
  )
  if (selectedIndex < 0) {
    return ''
  }
  const direction = deltaX < 0 ? 1 : -1
  return days[selectedIndex + direction]?.date || ''
}

export function calendarDayMoodCounts(
  day?: EmotionCalendarDay
): Array<[string, number]> {
  if (!day) {
    return []
  }
  const counts: Record<string, number> = {}
  const sources = [
    day.emotions,
    day.journal_moods,
    day.checkin_moods
  ]
  sources.forEach((source) => {
    Object.entries(source || {}).forEach(([emotion, value]) => {
      const count = Number(value)
      if (count > 0) {
        counts[emotion] = (counts[emotion] || 0) + count
      }
    })
  })
  return Object.entries(counts).sort(
    (left, right) => right[1] - left[1]
  )
}
