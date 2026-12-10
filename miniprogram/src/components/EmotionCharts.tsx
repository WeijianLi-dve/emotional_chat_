import { Text, View } from '@tarojs/components'
import { useEffect, useMemo, useState } from 'react'
import type {
  EmotionCalendar,
  EmotionCalendarDay
} from '../types/api'
import { emotionLabel } from '../utils/format'
import './EmotionCharts.scss'

interface EmotionChartsProps {
  calendars: EmotionCalendar[]
}

interface ChartDay {
  date: string
  intensity: number
  active: boolean
  emotion: string
  source?: EmotionCalendarDay
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

const EMOTION_COLORS: Record<string, string> = {
  happy: '#d4ac65',
  grateful: '#c99d59',
  excited: '#d6a34e',
  calm: '#78a699',
  neutral: '#89a69d',
  anxious: '#bd7e6e',
  frustrated: '#b57667',
  angry: '#aa655d',
  sad: '#718fae',
  lonely: '#8185a4',
  tired: '#999b8e',
  confused: '#9687a8'
}

function localDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function dayMood(day?: EmotionCalendarDay): string {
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

function dayIntensity(day?: EmotionCalendarDay): number {
  if (!day) {
    return 0
  }
  if (Number(day.average_intensity) > 0) {
    return Number(day.average_intensity)
  }
  return day.journal_entries > 0 ? 5 : 0
}

export default function EmotionCharts({ calendars }: EmotionChartsProps) {
  const currentCalendar = calendars[calendars.length - 1]
  const daysByDate = useMemo(() => {
    const map = new Map<string, EmotionCalendarDay>()
    calendars.forEach((calendar) => {
      calendar.days.forEach((day) => map.set(day.date, day))
    })
    return map
  }, [calendars])

  const tideDays = useMemo<ChartDay[]>(() => {
    const today = new Date()
    return Array.from({ length: 14 }, (_, index) => {
      const date = new Date(today)
      date.setDate(today.getDate() - (13 - index))
      const key = localDateKey(date)
      const source = daysByDate.get(key)
      const intensity = dayIntensity(source)
      return {
        date: key,
        intensity,
        active: Boolean(
          source &&
            (source.analysis_count ||
              source.checkins ||
              source.journal_entries)
        ),
        emotion: dayMood(source) || 'neutral',
        source
      }
    })
  }, [daysByDate])

  const monthDays = useMemo(
    () => currentCalendar?.days || [],
    [currentCalendar]
  )
  const defaultSelectedDate = useMemo(() => {
    return (
      [...monthDays]
        .reverse()
        .find(
          (day) =>
            day.analysis_count || day.checkins || day.journal_entries
        )?.date || ''
    )
  }, [monthDays])
  const [selectedDate, setSelectedDate] = useState(defaultSelectedDate)

  useEffect(() => {
    const selectedStillExists = monthDays.some(
      (day) => day.date === selectedDate
    )
    if (!selectedStillExists) {
      setSelectedDate(defaultSelectedDate)
    }
  }, [defaultSelectedDate, monthDays, selectedDate])

  const selectedDay = daysByDate.get(selectedDate)
  const selectedIntensity = dayIntensity(selectedDay)
  const leadingBlankCount = currentCalendar
    ? (new Date(currentCalendar.year, currentCalendar.month - 1, 1).getDay() +
        6) %
      7
    : 0
  const activeMonthDays = monthDays.filter(
    (day) => day.analysis_count || day.checkins || day.journal_entries
  ).length

  return (
    <>
      <View className='emotion-panel emotion-chart-panel'>
        <View className='emotion-panel__heading'>
          <View>
            <Text className='emotion-panel__title'>十四天情绪潮汐</Text>
            <Text className='emotion-panel__copy'>
              每一根柱子是一整天的平均情绪强度。
            </Text>
          </View>
          <Text className='emotion-panel__sample'>
            {tideDays.filter((day) => day.active).length} 天有记录
          </Text>
        </View>

        <View className='tide-chart'>
          <View className='tide-chart__guides'>
            <View />
            <View />
            <View />
          </View>
          <View className='tide-chart__columns'>
            {tideDays.map((day, index) => {
              const height = day.intensity
                ? Math.max(10, Math.min(100, day.intensity * 10))
                : 4
              const showLabel = index === 0 || index === 13 || index % 4 === 0
              return (
                <View
                  key={day.date}
                  className='tide-chart__column'
                  onClick={() => {
                    if (day.active) {
                      setSelectedDate(day.date)
                    }
                  }}
                >
                  <View className='tide-chart__bar-space'>
                    <View
                      className={`tide-chart__bar ${
                        day.active ? '' : 'tide-chart__bar--empty'
                      } ${
                        selectedDate === day.date
                          ? 'tide-chart__bar--selected'
                          : ''
                      }`}
                      style={{
                        height: `${height}%`,
                        backgroundColor: day.active
                          ? EMOTION_COLORS[day.emotion] || '#7b9b92'
                          : undefined
                      }}
                    />
                  </View>
                  <Text className='tide-chart__label'>
                    {showLabel ? day.date.slice(5).replace('-', '/') : ''}
                  </Text>
                </View>
              )
            })}
          </View>
        </View>

        <View className='chart-detail'>
          {selectedDay ? (
            <>
              <View className='chart-detail__main'>
                <Text className='chart-detail__date'>
                  {`${Number(selectedDate.slice(5, 7))}月${Number(
                    selectedDate.slice(8)
                  )}日`}
                </Text>
                <Text className='chart-detail__emotion'>
                  {emotionLabel(dayMood(selectedDay)) ||
                    dayMood(selectedDay) ||
                    '有记录'}
                </Text>
              </View>
              <Text className='chart-detail__meta'>
                强度 {selectedIntensity || '—'} · 对话{' '}
                {selectedDay.analysis_count || 0} 次 · 记录{' '}
                {(selectedDay.journal_entries || 0) +
                  (selectedDay.checkins || 0)}{' '}
                条
              </Text>
            </>
          ) : (
            <Text className='chart-detail__empty'>
              有记录后，点一根柱子就能看到当天状态。
            </Text>
          )}
        </View>
      </View>

      <View className='emotion-panel emotion-chart-panel'>
        <View className='emotion-panel__heading'>
          <View>
            <Text className='emotion-panel__title'>本月情绪日历</Text>
            <Text className='emotion-panel__copy'>
              颜色越深，代表当天的情绪记录越集中。
            </Text>
          </View>
          <Text className='emotion-panel__sample'>
            {activeMonthDays} 个活跃日
          </Text>
        </View>

        <View className='mood-calendar'>
          <View className='mood-calendar__weekdays'>
            {WEEKDAYS.map((weekday) => (
              <Text key={weekday}>{weekday}</Text>
            ))}
          </View>
          <View className='mood-calendar__grid'>
            {Array.from({ length: leadingBlankCount }, (_, index) => (
              <View
                key={`blank-${index}`}
                className='mood-calendar__blank'
              />
            ))}
            {monthDays.map((day) => {
              const active = Boolean(
                day.analysis_count || day.checkins || day.journal_entries
              )
              const emotion = dayMood(day)
              const intensity = dayIntensity(day)
              return (
                <View
                  key={day.date}
                  className={`mood-calendar__day ${
                    active ? 'mood-calendar__day--active' : ''
                  } ${
                    selectedDate === day.date
                      ? 'mood-calendar__day--selected'
                      : ''
                  }`}
                  onClick={() => {
                    if (active) {
                      setSelectedDate(day.date)
                    }
                  }}
                >
                  {active && (
                    <View
                      className='mood-calendar__wash'
                      style={{
                        backgroundColor:
                          EMOTION_COLORS[emotion] || '#86a89e',
                        opacity: Math.max(
                          0.28,
                          Math.min(0.9, 0.28 + intensity / 14)
                        )
                      }}
                    />
                  )}
                  <Text>{Number(day.date.slice(-2))}</Text>
                </View>
              )
            })}
          </View>
        </View>

        <View className='mood-calendar__legend'>
          {['happy', 'calm', 'anxious', 'sad'].map((emotion) => (
            <View key={emotion} className='mood-calendar__legend-item'>
              <View
                className='mood-calendar__legend-dot'
                style={{ backgroundColor: EMOTION_COLORS[emotion] }}
              />
              <Text>{emotionLabel(emotion)}</Text>
            </View>
          ))}
        </View>
      </View>
    </>
  )
}
