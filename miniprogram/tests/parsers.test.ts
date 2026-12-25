import assert from 'node:assert/strict'
import { markdownToRichText } from '../src/utils/markdown'
import { SseLineParser } from '../src/utils/sse'
import { Utf8StreamDecoder } from '../src/utils/utf8'
import { requiresCurrentLocation } from '../src/utils/locationIntent'
import { sortHistoryMessages } from '../src/utils/history'
import { memoryDisplayText, memorySearchText } from '../src/utils/memory'
import {
  containsExternalLink,
  normalizeExternalUrl,
  splitLinkText
} from '../src/utils/links'
import { parseApiDate } from '../src/utils/format'
import {
  calendarDateKey,
  calendarDayMoodCounts,
  defaultCalendarDate,
  emotionSceneMeta,
  findCalendarForDate,
  journalEntryDateKey,
  swipeTargetDate
} from '../src/utils/emotionCalendar'
import { dayReflection } from '../src/utils/emotionReflections'
import {
  carePracticeProgress,
  createCarePracticeSession,
  isCarePracticeSession,
  pauseCarePractice,
  restoreCarePractice,
  resumeCarePractice,
  tickCarePractice
} from '../src/utils/carePractice'

function encode(value: string): Uint8Array {
  return new TextEncoder().encode(value)
}

function splitBytes(value: string, points: number[]): Uint8Array[] {
  const bytes = encode(value)
  const chunks: Uint8Array[] = []
  let offset = 0
  for (const point of points) {
    chunks.push(bytes.slice(offset, point))
    offset = point
  }
  chunks.push(bytes.slice(offset))
  return chunks
}

const decoder = new Utf8StreamDecoder()
const decoded = splitBytes('我在，慢慢说。', [1, 4, 8])
  .map((chunk) => decoder.decode(chunk))
  .join('') + decoder.finish()
assert.equal(decoded, '我在，慢慢说。')

const emojiDecoder = new Utf8StreamDecoder()
const emojiBytes = encode('🌿')
const emojiStream = [
  emojiDecoder.decode(emojiBytes.slice(0, 1)),
  emojiDecoder.decode(emojiBytes.slice(1, 3)),
  emojiDecoder.decode(emojiBytes.slice(3))
].join('') + emojiDecoder.finish()
assert.equal(emojiStream, '🌿')

const parser = new SseLineParser()
const events = [
  ...parser.push('data: {"type":"token","content":"你'),
  ...parser.push('好"}\n\ndata: {"type":"done","session_id":"s1"}\r\n'),
  ...parser.push('data: [DO'),
  ...parser.push('NE]\n'),
  ...parser.flush()
]
assert.deepEqual(events[0], { type: 'token', content: '你好' })
assert.deepEqual(events[1], { type: 'done', session_id: 's1' })
assert.equal(events[2], '[DONE]')

const safeMarkdown = markdownToRichText('<script>alert(1)</script>\n\n**稳住**')
assert.ok(safeMarkdown.includes('&lt;script&gt;'))
assert.ok(!safeMarkdown.includes('<script>'))
assert.ok(safeMarkdown.includes('<strong>稳住</strong>'))
assert.ok(markdownToRichText('慢慢来 🌿').includes('🌿'))

assert.equal(
  requiresCurrentLocation('今天雾蒙蒙的天气就像我的心情一样'),
  true
)
assert.equal(requiresCurrentLocation('我这里今天天气怎么样'), true)
assert.equal(requiresCurrentLocation('成都今天天气怎么样'), false)
assert.equal(requiresCurrentLocation('宜宾市天气怎么样'), false)

const equalTimestamp = '2026-12-11T02:52:11.000Z'
const sortedHistory = sortHistoryMessages([
  { id: 12, role: 'assistant', timestamp: equalTimestamp },
  { id: 11, role: 'user', timestamp: equalTimestamp }
])
assert.deepEqual(
  sortedHistory.map((message) => message.role),
  ['user', 'assistant']
)

const memory = {
  content: '完整内容：这是一段很长的记忆原文。',
  summary: '人际关系：简短摘要 ...',
  emotion: 'calm'
}
assert.equal(memoryDisplayText(memory, false), memory.summary)
assert.equal(memoryDisplayText(memory, true), memory.content)
assert.ok(memorySearchText(memory).includes('很长的记忆原文'))

const linkedText = splitLinkText(
  '查看 [新闻](https://example.com/article)，或访问 https://example.com/plain。'
)
assert.deepEqual(
  linkedText.filter((segment) => segment.url),
  [
    { text: '新闻', url: 'https://example.com/article' },
    { text: 'https://example.com/plain', url: 'https://example.com/plain' }
  ]
)
assert.equal(containsExternalLink('没有链接的回答'), false)
assert.equal(normalizeExternalUrl('javascript:alert(1)'), null)
assert.equal(
  parseApiDate('2026-12-10T20:48:00').toISOString(),
  '2026-12-10T20:48:00.000Z'
)

const careSession = createCarePracticeSession('sleep_wind_down', 600, 1000)
assert.equal(careSession.remainingSeconds, 600)
assert.equal(careSession.status, 'ready')

const runningCareSession = resumeCarePractice(careSession, 1000)
assert.equal(runningCareSession.status, 'running')
assert.equal(runningCareSession.deadlineAt, 601000)

const tickedCareSession = tickCarePractice(runningCareSession, 21000)
assert.equal(tickedCareSession.remainingSeconds, 580)
assert.equal(tickedCareSession.elapsedSeconds, 20)
assert.equal(Math.round(carePracticeProgress(tickedCareSession)), 3)

const pausedCareSession = pauseCarePractice(tickedCareSession, 22000)
assert.equal(pausedCareSession.status, 'paused')
assert.equal(pausedCareSession.remainingSeconds, 579)

const restoredCareSession = restoreCarePractice(runningCareSession, 21000)
assert.equal(restoredCareSession.status, 'paused')
assert.equal(restoredCareSession.remainingSeconds, 580)
assert.equal(restoredCareSession.deadlineAt, undefined)
assert.equal(isCarePracticeSession(restoredCareSession), true)
assert.equal(isCarePracticeSession({ contentId: 'broken' }), false)

assert.equal(calendarDateKey(2026, 3, 8), '2026-03-08')

const activeCalendar = {
  year: 2026,
  month: 12,
  active_days: 1,
  total_analyses: 2,
  average_intensity: 4.2,
  dominant_emotion: 'calm',
  days: [
    {
      date: '2026-12-11',
      analysis_count: 2,
      average_intensity: 4.2,
      dominant_emotion: 'calm',
      checkins: 1,
      journal_entries: 1,
      journal_moods: { calm: 1 },
      emotions: { calm: 2 },
      checkin_moods: { happy: 1 }
    },
    {
      date: '2026-12-12',
      analysis_count: 0,
      average_intensity: 0,
      dominant_emotion: null,
      checkins: 0,
      journal_entries: 0
    }
  ]
}
const previousCalendar = {
  ...activeCalendar,
  month: 11,
  days: [
    {
      ...activeCalendar.days[1],
      date: '2026-11-30'
    }
  ]
}

assert.equal(
  defaultCalendarDate(
    activeCalendar,
    new Date(2026, 11, 25)
  ),
  '2026-12-11'
)
assert.equal(
  defaultCalendarDate(
    { ...activeCalendar, days: [activeCalendar.days[1]] },
    new Date(2026, 11, 25)
  ),
  '2026-12-25'
)
assert.equal(
  findCalendarForDate(
    [previousCalendar, activeCalendar],
    '2026-11-30'
  )?.month,
  11
)
assert.deepEqual(calendarDayMoodCounts(activeCalendar.days[0]), [
  ['calm', 3],
  ['happy', 1]
])
assert.deepEqual(emotionSceneMeta('anxious'), {
  tone: 'rose',
  color: '#bd7e6e'
})
assert.match(
  journalEntryDateKey('2026-12-11T02:52:11.000Z'),
  /^\d{4}-\d{2}-\d{2}$/
)
assert.equal(journalEntryDateKey('not-a-date'), '')
assert.equal(
  swipeTargetDate(activeCalendar.days, '2026-12-11', -120, 8),
  '2026-12-12'
)
assert.equal(
  swipeTargetDate(activeCalendar.days, '2026-12-12', 120, 8),
  '2026-12-11'
)
assert.equal(
  swipeTargetDate(activeCalendar.days, '2026-12-11', -20, 4),
  ''
)
assert.equal(
  swipeTargetDate(activeCalendar.days, '2026-12-11', -120, 130),
  ''
)
assert.equal(
  swipeTargetDate(activeCalendar.days, '2026-12-12', -120, 8),
  ''
)
const anxiousReflection = dayReflection(
  'anxious',
  true,
  false,
  2
).join('')
assert.ok(anxiousReflection.includes('确实让你有些累'))
assert.ok(!anxiousReflection.includes('先回到一次呼吸'))
assert.ok(
  !dayReflection('neutral', false, false, 1)
    .join('')
    .includes('没有留下记录')
)
assert.ok(
  dayReflection('fear', true, false, 2)
    .join('')
    .includes('心里像有风')
)

console.log('parser tests passed')
