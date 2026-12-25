import { Button, Text, View } from '@tarojs/components'
import type { ITouchEvent } from '@tarojs/components'
import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  EmotionCalendar,
  EmotionCalendarDay,
  EmotionCalendarDayDetail
} from '../types/api'
import {
  calendarDayIntensity,
  calendarDayMood,
  calendarDayMoodCounts,
  defaultCalendarDate,
  emotionSceneMeta,
  findCalendarForDate,
  isCalendarDayActive,
  localDateKey,
  swipeTargetDate
} from '../utils/emotionCalendar'
import { dayReflection } from '../utils/emotionReflections'
import { emotionLabel } from '../utils/format'
import './EmotionCharts.scss'

interface EmotionChartsProps {
  calendars: EmotionCalendar[]
  year: number
  onRequestMonth: (
    year: number,
    month: number
  ) => Promise<EmotionCalendar | null>
  onRequestDay: (date: string) => Promise<EmotionCalendarDayDetail>
}

interface ChartDay {
  date: string
  intensity: number
  active: boolean
  emotion: string
  source?: EmotionCalendarDay
}

interface SwipePoint {
  x: number
  y: number
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

function formattedIntensity(value: number): string {
  if (!value) {
    return '—'
  }
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

export default function EmotionCharts({
  calendars,
  year,
  onRequestMonth,
  onRequestDay
}: EmotionChartsProps) {
  const today = new Date()
  const todayKey = localDateKey(today)
  const currentYearCalendars = useMemo(
    () =>
      calendars
        .filter((calendar) => calendar.year === year)
        .sort(
          (left, right) =>
            left.year * 100 +
            left.month -
            (right.year * 100 + right.month)
        ),
    [calendars, year]
  )
  const defaultCalendar =
    currentYearCalendars.find(
      (calendar) => calendar.month === today.getMonth() + 1
    ) || currentYearCalendars[currentYearCalendars.length - 1]

  const daysByDate = useMemo(() => {
    const map = new Map<string, EmotionCalendarDay>()
    calendars.forEach((calendar) => {
      calendar.days.forEach((day) => map.set(day.date, day))
    })
    return map
  }, [calendars])

  const tideDays = useMemo<ChartDay[]>(() => {
    const reference = new Date()
    return Array.from({ length: 14 }, (_, index) => {
      const date = new Date(reference)
      date.setDate(reference.getDate() - (13 - index))
      const key = localDateKey(date)
      const source = daysByDate.get(key)
      return {
        date: key,
        intensity: calendarDayIntensity(source),
        active: isCalendarDayActive(source),
        emotion: calendarDayMood(source) || 'neutral',
        source
      }
    })
  }, [daysByDate])

  const [selectedMonth, setSelectedMonth] = useState(
    () => defaultCalendar?.month || today.getMonth() + 1
  )
  const [selectedDate, setSelectedDate] = useState(() =>
    defaultCalendar ? defaultCalendarDate(defaultCalendar) : ''
  )
  const [dayDetail, setDayDetail] =
    useState<EmotionCalendarDayDetail | null>(null)
  const [dayLoading, setDayLoading] = useState(false)
  const [dayError, setDayError] = useState('')
  const [dayRequestVersion, setDayRequestVersion] = useState(0)
  const [monthLoading, setMonthLoading] = useState(false)
  const [monthError, setMonthError] = useState('')
  const dayRequestSequence = useRef(0)
  const swipeStart = useRef<SwipePoint | null>(null)

  const selectedCalendar =
    currentYearCalendars.find(
      (calendar) => calendar.month === selectedMonth
    ) || defaultCalendar
  const selectedDays = selectedCalendar?.days || []

  useEffect(() => {
    if (selectedCalendar) {
      if (
        !selectedCalendar.days.some(
          (day) => day.date === selectedDate
        )
      ) {
        setSelectedMonth(selectedCalendar.month)
        setSelectedDate(defaultCalendarDate(selectedCalendar))
      }
      return
    }
  }, [defaultCalendar, selectedCalendar, selectedDate])

  useEffect(() => {
    if (!selectedDate) {
      setDayDetail(null)
      setDayLoading(false)
      return
    }
    const requestId = ++dayRequestSequence.current
    setDayLoading(true)
    setDayError('')
    setDayDetail(null)
    onRequestDay(selectedDate)
      .then((detail) => {
        if (requestId !== dayRequestSequence.current) {
          return
        }
        setDayDetail(detail)
      })
      .catch(() => {
        if (requestId === dayRequestSequence.current) {
          setDayError('这一页暂时没有翻开，再试一次好吗？')
        }
      })
      .finally(() => {
        if (requestId === dayRequestSequence.current) {
          setDayLoading(false)
        }
      })
  }, [dayRequestVersion, onRequestDay, selectedDate])

  const selectedSummary = daysByDate.get(selectedDate)
  const selectedActive = isCalendarDayActive(selectedSummary)
  const selectedIntensity = calendarDayIntensity(selectedSummary)
  const selectedFuture = Boolean(selectedDate && selectedDate > todayKey)
  const selectedEmotion = calendarDayMood(selectedSummary)
  const selectedEmotionName =
    emotionLabel(selectedEmotion) || selectedEmotion
  const selectedIndex = Math.max(
    0,
    selectedDays.findIndex((day) => day.date === selectedDate)
  )
  const leadingBlankCount = selectedCalendar
    ? (new Date(
        selectedCalendar.year,
        selectedCalendar.month - 1,
        1
      ).getDay() +
        6) %
      7
    : 0
  const selectedWeekday = (leadingBlankCount + selectedIndex) % 7
  const activeMonthDays = selectedCalendar
    ? selectedCalendar.active_days ||
      selectedDays.filter(isCalendarDayActive).length
    : 0
  const bridgeTitle = selectedActive
    ? `${selectedEmotionName} · 强度 ${formattedIntensity(
        selectedIntensity
      )} / 10`
    : selectedFuture
      ? '这一天，是一封还没拆开的信'
      : '这一天，也安静地属于你'

  const chooseDate = (date: string) => {
    const targetCalendar = findCalendarForDate(calendars, date)
    if (!targetCalendar || targetCalendar.year !== year) {
      return
    }
    setSelectedMonth(targetCalendar.month)
    if (date === selectedDate) {
      setDayRequestVersion((version) => version + 1)
      return
    }
    setSelectedDate(date)
  }

  const changeMonth = async (offset: number) => {
    if (monthLoading) {
      return
    }
    const targetMonth = selectedMonth + offset
    if (targetMonth < 1 || targetMonth > 12) {
      return
    }
    setMonthError('')
    const cached = currentYearCalendars.find(
      (calendar) => calendar.month === targetMonth
    )
    if (cached) {
      setSelectedMonth(targetMonth)
      setSelectedDate(defaultCalendarDate(cached))
      return
    }
    setMonthLoading(true)
    try {
      const loaded = await onRequestMonth(year, targetMonth)
      if (loaded) {
        setSelectedMonth(targetMonth)
        setSelectedDate(defaultCalendarDate(loaded))
      }
    } catch {
      setMonthError('这个月暂时没有翻开，再试一次好吗？')
    } finally {
      setMonthLoading(false)
    }
  }

  const startDaySwipe = (event: ITouchEvent) => {
    const touch = event.touches[0]
    if (touch) {
      swipeStart.current = {
        x: touch.clientX,
        y: touch.clientY
      }
    }
  }

  const finishDaySwipe = (event: ITouchEvent) => {
    const start = swipeStart.current
    swipeStart.current = null
    if (!start) {
      return
    }
    const touch = event.changedTouches[0] || event.touches[0]
    if (!touch) {
      return
    }
    const deltaX = touch.clientX - start.x
    const deltaY = touch.clientY - start.y
    const targetDate = swipeTargetDate(
      selectedDays,
      selectedDate,
      deltaX,
      deltaY
    )
    if (!targetDate) {
      return
    }
    chooseDate(targetDate)
  }

  const retrySelectedDay = () => {
    setDayRequestVersion((version) => version + 1)
  }

  if (!selectedCalendar) {
    return null
  }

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
              const showLabel =
                index === 0 || index === 13 || index % 4 === 0
              return (
                <View
                  key={day.date}
                  className='tide-chart__column'
                  onClick={() => {
                    if (day.active && day.date.startsWith(`${year}-`)) {
                      chooseDate(day.date)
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
                          ? emotionSceneMeta(day.emotion).color
                          : undefined
                      }}
                    />
                  </View>
                  <Text className='tide-chart__label'>
                    {showLabel
                      ? day.date.slice(5).replace('-', '/')
                      : ''}
                  </Text>
                </View>
              )
            })}
          </View>
        </View>

        <View className='chart-detail'>
          {selectedActive ? (
            <>
              <View className='chart-detail__main'>
                <Text className='chart-detail__date'>
                  {`${Number(selectedDate.slice(5, 7))}月${Number(
                    selectedDate.slice(8)
                  )}日`}
                </Text>
                <Text className='chart-detail__emotion'>
                  {selectedEmotionName}
                </Text>
              </View>
              <Text className='chart-detail__meta'>
                强度 {formattedIntensity(selectedIntensity)} · 对话{' '}
                {selectedSummary?.analysis_count || 0} 次 · 记录{' '}
                {(selectedSummary?.journal_entries || 0) +
                  (selectedSummary?.checkins || 0)}{' '}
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

      <View className='calendar-story'>
        <View className='calendar-story__header'>
          <Button
            className={`calendar-story__arrow ${
              selectedMonth <= 1 || monthLoading
                ? 'calendar-story__arrow--disabled'
                : ''
            }`}
            hoverClass='calendar-story__arrow--pressed'
            disabled={selectedMonth <= 1 || monthLoading}
            onClick={() => void changeMonth(-1)}
          >
            ‹
          </Button>
          <View className='calendar-story__month-title'>
            <Text>{year}</Text>
            <Text className='calendar-story__slash'>/</Text>
            <Text>{String(selectedMonth).padStart(2, '0')}</Text>
          </View>
          <Button
            className={`calendar-story__arrow ${
              selectedMonth >= 12 || monthLoading
                ? 'calendar-story__arrow--disabled'
                : ''
            }`}
            hoverClass='calendar-story__arrow--pressed'
            disabled={selectedMonth >= 12 || monthLoading}
            onClick={() => void changeMonth(1)}
          >
            ›
          </Button>
          <View className='calendar-story__badge'>
            {monthLoading ? (
              <Text>正在翻月</Text>
            ) : (
              <>
                <Text className='calendar-story__badge-number'>
                  {activeMonthDays}
                </Text>
                <Text>个活跃日</Text>
              </>
            )}
          </View>
        </View>

        {monthError && (
          <Text className='calendar-story__month-error'>{monthError}</Text>
        )}

        <View className='calendar-story__weekdays'>
          {WEEKDAYS.map((weekday) => (
            <Text key={weekday}>{weekday}</Text>
          ))}
        </View>

        <View className='calendar-story__grid'>
          {Array.from({ length: leadingBlankCount }, (_, index) => (
            <View
              key={`blank-${index}`}
              className='calendar-story__blank'
            />
          ))}
          {selectedDays.map((day) => {
            const active = isCalendarDayActive(day)
            const emotion = calendarDayMood(day)
            const future = day.date > todayKey
            const selected = selectedDate === day.date
            return (
              <Button
                key={day.date}
                className={`calendar-day ${
                  selected ? 'calendar-day--selected' : ''
                } ${future ? 'calendar-day--future' : ''} ${
                  active ? 'calendar-day--active' : ''
                }`}
                hoverClass='calendar-day--pressed'
                onClick={() => chooseDate(day.date)}
              >
                <Text className='calendar-day__number'>
                  {Number(day.date.slice(-2))}
                </Text>
                <View
                  className='calendar-day__dot'
                  style={{
                    backgroundColor: active
                      ? emotionSceneMeta(emotion).color
                      : undefined
                  }}
                />
              </Button>
            )
          })}
        </View>

        <View className='calendar-story__bridge'>
          <View
            className='calendar-story__pointer'
            style={{
              left: `${((selectedWeekday + 0.5) / 7) * 100}%`
            }}
          />
          <Text className='calendar-story__bridge-title'>
            {bridgeTitle}
          </Text>
        </View>

        <View
          className='calendar-story__detail'
          onTouchStart={startDaySwipe}
          onTouchEnd={finishDaySwipe}
          onTouchCancel={() => {
            swipeStart.current = null
          }}
        >
          {dayLoading && !dayError && (
            <View className='day-story day-story--loading'>
              <Text className='day-story__loading-mark'>…</Text>
              <Text className='day-story__loading-copy'>
                正在轻轻翻开这一天
              </Text>
            </View>
          )}

          {dayError && !dayLoading && (
            <View className='day-story day-story--error'>
              <Text className='day-story__loading-copy'>
                {dayError}
              </Text>
              <Button
                className='day-story__retry'
                hoverClass='day-story__retry--pressed'
                onClick={retrySelectedDay}
              >
                再试一次
              </Button>
            </View>
          )}

          {dayDetail &&
            !dayLoading &&
            !dayError &&
            dayDetail.date === selectedDate && (
              <View
                key={dayDetail.date}
                className='day-story day-story--ready'
              >
                <View className='day-story__date-row'>
                  <Text className='day-story__day'>
                    {Number(dayDetail.date.slice(-2))}
                  </Text>
                  <View className='day-story__month-block'>
                    <Text className='day-story__month'>
                      {Number(dayDetail.date.slice(5, 7))}月
                    </Text>
                    <Text className='day-story__year'>
                      {dayDetail.date.slice(0, 4)}
                    </Text>
                  </View>
                </View>

                {(() => {
                  const active = isCalendarDayActive(dayDetail)
                  const future = dayDetail.date > todayKey
                  const dayNumber = Number(dayDetail.date.slice(-2))
                  const emotion = calendarDayMood(dayDetail)
                  const intensity = calendarDayIntensity(dayDetail)
                  const scene = emotionSceneMeta(
                    active ? emotion : undefined
                  )
                  const sceneEmotion =
                    active && emotion
                      ? emotionLabel(emotion) || emotion
                      : future
                        ? '还在前面'
                        : '安静经过'
                  const sceneMeta = active
                    ? `对话 ${dayDetail.analysis_count || 0} · 记录 ${
                        (dayDetail.journal_entries || 0) +
                        (dayDetail.checkins || 0)
                      } · 强度 ${formattedIntensity(intensity)}/10`
                    : future
                      ? '等那一天来了，我们再慢慢看'
                      : '没留下情绪，也没关系'
                  const note = dayDetail.journals[0]
                  const noteCount = Math.max(
                    dayDetail.journals.length,
                    dayDetail.journal_entries || 0
                  )
                  const moodCounts = calendarDayMoodCounts(dayDetail)
                  const reflection = dayReflection(
                    emotion,
                    active,
                    future,
                    dayNumber
                  )
                  return (
                    <>
                      <View
                        className={`mood-scene mood-scene--${scene.tone} mood-scene--variant-${
                          dayNumber % 4
                        }`}
                      >
                        <View className='mood-scene__glow' />
                        <View className='mood-scene__sun' />
                        <View className='mood-scene__ridge mood-scene__ridge--back' />
                        <View className='mood-scene__ridge mood-scene__ridge--front' />
                        <View className='mood-scene__caption'>
                          <Text className='mood-scene__emotion'>
                            {sceneEmotion}
                          </Text>
                          <Text className='mood-scene__meta'>
                            {sceneMeta}
                          </Text>
                        </View>
                      </View>

                      <View className='day-story__passage'>
                        <Text className='day-story__passage-label'>
                          {note?.note
                            ? noteCount > 1
                              ? `那天的你，写下了这些 · 共 ${noteCount} 条`
                              : '那天的你，写下了这些'
                            : future
                              ? '写给还在前面的那一天'
                              : '想轻轻对那天的你说'}
                        </Text>
                        {note?.note ? (
                          <Text className='day-story__quote'>
                            {note.note}
                          </Text>
                        ) : (
                          reflection.map((line) => (
                            <Text
                              key={line}
                              className='day-story__quote-line'
                            >
                              {line}
                            </Text>
                          ))
                        )}
                      </View>

                      {active && moodCounts.length > 1 && (
                        <View className='day-story__mix'>
                          {moodCounts
                            .slice(0, 4)
                            .map(([mood, count]) => (
                              <View
                                key={mood}
                                className='day-story__mix-item'
                              >
                                <View
                                  className='day-story__mix-dot'
                                  style={{
                                    backgroundColor:
                                      emotionSceneMeta(mood).color
                                  }}
                                />
                                <Text>
                                  {emotionLabel(mood) || mood} {count}
                                </Text>
                              </View>
                            ))}
                        </View>
                      )}
                    </>
                  )
                })()}
              </View>
            )}
        </View>
      </View>
    </>
  )
}
