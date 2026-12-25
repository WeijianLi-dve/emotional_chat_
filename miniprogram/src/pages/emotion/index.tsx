import {
  Button,
  Slider,
  Text,
  Textarea,
  View
} from '@tarojs/components'
import Taro, {
  useDidShow,
  usePullDownRefresh
} from '@tarojs/taro'
import { useCallback, useEffect, useRef, useState } from 'react'
import CrisisPanel from '../../components/CrisisPanel'
import EmotionCharts from '../../components/EmotionCharts'
import {
  analyzeEmotion,
  ApiError,
  createMoodJournal,
  friendlyError,
  getEmotionActionPlan,
  getEmotionCalendar,
  getEmotionCalendarDay,
  getEmotionTrend,
  getMoodJournals,
  getPersonalDashboard
} from '../../services/api'
import {
  clearAuth,
  getToken,
  setActiveSessionId,
  setPendingConversationMode,
  setPendingChatPrompt
} from '../../services/storage'
import type {
  EmotionAnalysisResult,
  EmotionActionOption,
  EmotionActionPlan,
  EmotionCalendar,
  EmotionDashboard,
  EmotionTrend,
  MoodJournalEntry,
  CrisisSupport
} from '../../types/api'
import { emotionLabel, formatSessionTime } from '../../utils/format'
import './index.scss'

const MOOD_PROMPTS = [
  '我现在有点焦虑',
  '今天其实还不错',
  '我有件事放不下'
]

const TREND_COPY: Record<string, string> = {
  improving: '最近的情绪正在慢慢回暖',
  declining: '最近的情绪有些下沉，值得多照顾自己',
  stable: '最近的情绪相对平稳'
}

const MOOD_OPTIONS = [
  { value: 'calm', mark: '安', label: '安定' },
  { value: 'happy', mark: '喜', label: '轻快' },
  { value: 'anxious', mark: '焦', label: '焦虑' },
  { value: 'sad', mark: '低', label: '低落' },
  { value: 'angry', mark: '怒', label: '生气' },
  { value: 'tired', mark: '倦', label: '疲惫' },
  { value: 'lonely', mark: '孤', label: '孤单' },
  { value: 'confused', mark: '杂', label: '复杂' }
]

export default function EmotionPage() {
  const [dashboard, setDashboard] = useState<EmotionDashboard | null>(null)
  const [trend, setTrend] = useState<EmotionTrend | null>(null)
  const [calendars, setCalendars] = useState<EmotionCalendar[]>([])
  const [journals, setJournals] = useState<MoodJournalEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [moodText, setMoodText] = useState('')
  const [selectedMood, setSelectedMood] = useState('')
  const [moodIntensity, setMoodIntensity] = useState(5)
  const [analysis, setAnalysis] = useState<EmotionAnalysisResult | null>(null)
  const [crisisSupport, setCrisisSupport] = useState<CrisisSupport | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [savingJournal, setSavingJournal] = useState(false)
  const [savedJournalId, setSavedJournalId] = useState('')
  const [actionPlan, setActionPlan] = useState<EmotionActionPlan | null>(null)
  const [breathing, setBreathing] = useState(false)
  const [remainingSeconds, setRemainingSeconds] = useState(60)
  const loadingRef = useRef(false)
  const breathingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const routeToLogin = useCallback(() => {
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }, [])

  const loadCalendarMonth = useCallback(
    async (targetYear: number, targetMonth: number) => {
      try {
        const calendar = await getEmotionCalendar(
          targetYear,
          targetMonth
        )
        setCalendars((previous) =>
          [
            ...previous.filter(
              (item) =>
                item.year !== calendar.year ||
                item.month !== calendar.month
            ),
            calendar
          ].sort(
            (left, right) =>
              left.year * 100 +
              left.month -
              (right.year * 100 + right.month)
          )
        )
        return calendar
      } catch (calendarError) {
        if (
          calendarError instanceof ApiError &&
          calendarError.statusCode === 401
        ) {
          routeToLogin()
          return null
        }
        throw calendarError
      }
    },
    [routeToLogin]
  )

  const loadCalendarDay = useCallback(
    async (date: string) => {
      try {
        return await getEmotionCalendarDay(date)
      } catch (calendarError) {
        if (
          calendarError instanceof ApiError &&
          calendarError.statusCode === 401
        ) {
          routeToLogin()
        }
        throw calendarError
      }
    },
    [routeToLogin]
  )

  const stopBreathing = () => {
    if (breathingTimerRef.current) {
      clearInterval(breathingTimerRef.current)
      breathingTimerRef.current = null
    }
    setBreathing(false)
  }

  useEffect(
    () => () => {
      if (breathingTimerRef.current) {
        clearInterval(breathingTimerRef.current)
      }
    },
    []
  )

  const load = async () => {
    if (!getToken()) {
      routeToLogin()
      return
    }
    if (loadingRef.current) {
      return
    }
    loadingRef.current = true
    setLoading(true)
    setError('')
    const now = new Date()
    const currentYear = now.getFullYear()
    const currentMonth = now.getMonth() + 1
    const previousMonthDate = new Date(currentYear, now.getMonth() - 1, 1)
    const [
      dashboardResult,
      trendResult,
      journalResult,
      currentCalendarResult,
      previousCalendarResult
    ] = await Promise.allSettled([
      getPersonalDashboard(),
      getEmotionTrend(20),
      getMoodJournals(6),
      getEmotionCalendar(currentYear, currentMonth),
      getEmotionCalendar(
        previousMonthDate.getFullYear(),
        previousMonthDate.getMonth() + 1
      )
    ])

    if (dashboardResult.status === 'fulfilled') {
      setDashboard(dashboardResult.value)
    } else if (
      dashboardResult.reason instanceof ApiError &&
      dashboardResult.reason.statusCode === 401
    ) {
      routeToLogin()
      return
    }

    if (trendResult.status === 'fulfilled') {
      setTrend(trendResult.value)
    } else if (
      trendResult.reason instanceof ApiError &&
      trendResult.reason.statusCode === 401
    ) {
      routeToLogin()
      return
    } else if (
      !(trendResult.reason instanceof ApiError) ||
      trendResult.reason.statusCode !== 404
    ) {
      setError(friendlyError(trendResult.reason))
    }

    if (journalResult.status === 'fulfilled') {
      setJournals(journalResult.value)
    } else if (
      !(journalResult.reason instanceof ApiError) ||
      journalResult.reason.statusCode !== 401
    ) {
      setError((current) => current || friendlyError(journalResult.reason))
    }

    if (
      (currentCalendarResult.status === 'rejected' &&
        currentCalendarResult.reason instanceof ApiError &&
        currentCalendarResult.reason.statusCode === 401) ||
      (previousCalendarResult.status === 'rejected' &&
        previousCalendarResult.reason instanceof ApiError &&
        previousCalendarResult.reason.statusCode === 401)
    ) {
      routeToLogin()
      return
    }
    const loadedCalendars =
      currentCalendarResult.status === 'fulfilled'
        ? [
            previousCalendarResult.status === 'fulfilled'
              ? previousCalendarResult.value
              : null,
            currentCalendarResult.value
          ].filter(
            (calendar): calendar is EmotionCalendar => Boolean(calendar)
          )
        : []
    if (loadedCalendars.length > 0) {
      setCalendars(loadedCalendars)
    } else if (currentCalendarResult.status === 'rejected') {
      setError((current) => current || friendlyError(currentCalendarResult.reason))
    }

    if (
      dashboardResult.status === 'rejected' &&
      (!(dashboardResult.reason instanceof ApiError) ||
        dashboardResult.reason.statusCode !== 401)
    ) {
      setError(friendlyError(dashboardResult.reason))
    }
    loadingRef.current = false
    setLoading(false)
    Taro.stopPullDownRefresh()
  }

  useDidShow(() => {
    void load()
  })

  usePullDownRefresh(() => {
    void load()
  })

  const runAnalysis = async () => {
    const text = moodText.trim()
    if (!text || analyzing) {
      return
    }
    setAnalyzing(true)
    try {
      const result = await analyzeEmotion(text)
      setAnalysis(result)
      const matchingMood = MOOD_OPTIONS.find(
        (option) => option.value === result.emotion
      )
      if (matchingMood) {
        setSelectedMood(matchingMood.value)
        setMoodIntensity(
          Math.max(1, Math.min(10, Math.round(result.intensity)))
        )
      }
      setCrisisSupport(
        result.crisis?.requires_intervention ? result.crisis : null
      )
    } catch (analysisError) {
      if (
        analysisError instanceof ApiError &&
        analysisError.statusCode === 401
      ) {
        routeToLogin()
        return
      }
      Taro.showToast({ title: friendlyError(analysisError), icon: 'none' })
    } finally {
      setAnalyzing(false)
    }
  }

  const saveJournal = async () => {
    if (!selectedMood || savingJournal) {
      if (!selectedMood) {
        Taro.showToast({ title: '先选一个最接近的感受', icon: 'none' })
      }
      return
    }

    setSavingJournal(true)
    setSavedJournalId('')
    try {
      const note = moodText.trim()
      if (note) {
        try {
          const result = await analyzeEmotion(note)
          setAnalysis(result)
          setCrisisSupport(
            result.crisis?.requires_intervention ? result.crisis : null
          )
        } catch (analysisError) {
          if (
            analysisError instanceof ApiError &&
            analysisError.statusCode === 401
          ) {
            routeToLogin()
            return
          }
        }
      }

      const entry = await createMoodJournal({
        mood: selectedMood,
        intensity: Math.round(moodIntensity),
        note,
        tags: []
      })
      setJournals((previous) => [
        entry,
        ...previous.filter((item) => item.entry_id !== entry.entry_id)
      ].slice(0, 6))
      setDashboard((previous) =>
        previous
          ? {
              ...previous,
              emotional_state: {
                ...previous.emotional_state,
                emotion: selectedMood,
                intensity: Math.round(moodIntensity),
                journal_count:
                  Number(previous.emotional_state.journal_count || 0) + 1,
                journal_mood: selectedMood
              }
            }
          : previous
      )
      setSavedJournalId(entry.entry_id)
      void getEmotionActionPlan(
        selectedMood,
        Math.round(moodIntensity),
        note
      )
        .then(setActionPlan)
        .catch(() => undefined)
      Taro.showToast({ title: '这一刻已记下', icon: 'none' })
      const now = new Date()
      void getEmotionCalendar(now.getFullYear(), now.getMonth() + 1)
        .then((updatedCalendar) => {
          setCalendars((previous) =>
            [
              ...previous.filter(
                (calendar) =>
                  calendar.year !== updatedCalendar.year ||
                  calendar.month !== updatedCalendar.month
              ),
              updatedCalendar
            ].sort(
              (left, right) =>
                left.year * 100 +
                left.month -
                (right.year * 100 + right.month)
            )
          )
        })
        .catch(() => undefined)
    } catch (saveError) {
      if (saveError instanceof ApiError && saveError.statusCode === 401) {
        routeToLogin()
        return
      }
      Taro.showToast({ title: friendlyError(saveError), icon: 'none' })
    } finally {
      setSavingJournal(false)
    }
  }

  const continueInChat = (
    prompt?: string,
    mode: 'listen' | 'organize' | 'action' | 'quiet' = 'listen'
  ) => {
    if (prompt) {
      setPendingChatPrompt(prompt)
      setPendingConversationMode(mode)
    }
    Taro.switchTab({ url: '/pages/chat/index' })
  }

  const applyActionOption = (option: EmotionActionOption) => {
    if (option.type === 'chat' && option.prompt) {
      continueInChat(option.prompt, option.conversation_mode || 'listen')
      return
    }
    if (option.type === 'practice' && option.content_id) {
      Taro.navigateTo({
        url: `/subpackages/personal/care/index?content_id=${encodeURIComponent(
          option.content_id
        )}`
      })
      return
    }
    if (option.type === 'safety_plan') {
      Taro.navigateTo({
        url: '/subpackages/personal/safety-plan/index'
      })
    }
  }

  const openLatestSession = () => {
    if (dashboard?.latest_session?.session_id) {
      setActiveSessionId(dashboard.latest_session.session_id)
      Taro.switchTab({ url: '/pages/chat/index' })
      return
    }
    continueInChat('我想继续聊聊最近的状态')
  }

  const toggleBreathing = () => {
    if (breathing) {
      stopBreathing()
      return
    }
    setRemainingSeconds(60)
    setBreathing(true)
    breathingTimerRef.current = setInterval(() => {
      setRemainingSeconds((seconds) => {
        if (seconds <= 1) {
          if (breathingTimerRef.current) {
            clearInterval(breathingTimerRef.current)
            breathingTimerRef.current = null
          }
          setBreathing(false)
          Taro.showToast({ title: '这一分钟，只属于你', icon: 'none' })
          return 60
        }
        return seconds - 1
      })
    }, 1000)
  }

  const currentEmotion =
    analysis?.emotion ||
    dashboard?.emotional_state.emotion ||
    trend?.dominant_emotion ||
    ''
  const currentIntensity =
    analysis?.intensity ??
    dashboard?.emotional_state.intensity ??
    trend?.average_intensity ??
    0
  const currentEmotionLabel = currentEmotion
    ? emotionLabel(currentEmotion) || currentEmotion
    : '等待记录'
  const distribution = Object.entries(trend?.emotion_distribution || {})
    .map<[string, number]>(([emotion, value]) => {
      const numeric = Number(value)
      return [emotion, Math.round(numeric <= 1 ? numeric * 100 : numeric)]
    })
    .sort((left, right) => right[1] - left[1])
    .slice(0, 4)
  const maxDistribution = Math.max(
    1,
    ...distribution.map(([, value]) => value)
  )
  const activePlan = dashboard?.plans?.[0]

  return (
    <View className='emotion-page'>
      <View className='emotion-heading'>
        <Text className='emotion-heading__kicker'>看见它，不必急着改变它</Text>
        <Text className='emotion-heading__title'>情绪潮汐</Text>
        <Text className='emotion-heading__copy'>
          用最近的情绪记录，找到更适合此刻的陪伴方式。
        </Text>
      </View>

      {error && (
        <View className='emotion-notice'>
          <Text>{error}</Text>
          <Button className='emotion-notice__action' onClick={() => void load()}>
            重新加载
          </Button>
        </View>
      )}

      <View className='emotion-hero'>
        <View className='emotion-hero__orbit' />
        <View className='emotion-hero__top'>
          <Text className='emotion-hero__label'>此刻的心绪</Text>
          {trend && (
            <View className='emotion-hero__trend'>
              {TREND_COPY[trend.trend] || '继续记录后会更清楚'}
            </View>
          )}
        </View>
        <Text className='emotion-hero__emotion'>
          {loading ? '正在感受' : currentEmotionLabel}
        </Text>
        <Text className='emotion-hero__capture'>
          {currentIntensity
            ? `${analysis ? '刚才这句话' : '最近一次'}强度 ${Math.round(
                currentIntensity
              )}/10`
            : trend
              ? `最近 ${trend.sample_size} 次记录的平均强度 ${trend.average_intensity}/10`
              : '再聊几句，心屿就能更理解你的情绪变化'}
        </Text>
        <View className='emotion-hero__meter'>
          <View
            style={{
              width: `${Math.max(
                8,
                Math.min(
                  100,
                  (currentIntensity / 10) * 100
                )
              )}%`
            }}
          />
        </View>
        <View className='emotion-hero__footer'>
          <Text>
            今天记录 {dashboard?.emotional_state.journal_count || 0} 次
          </Text>
          <Text>
            今日计划 {dashboard?.today.checkins || 0} 次完成
          </Text>
        </View>
      </View>

      {trend?.warning && (
        <View className='emotion-care-note'>
          <Text>
            最近的情绪有些沉，你不必独自消化。需要的话，可以现在和心屿聊一会儿。
          </Text>
          <Button
            className='emotion-care-note__action'
            onClick={() => continueInChat('我最近的情绪有些沉，想和你聊一聊')}
          >
            聊一聊
          </Button>
        </View>
      )}

      {calendars.length > 0 && (
        <EmotionCharts
          calendars={calendars}
          year={new Date().getFullYear()}
          onRequestMonth={loadCalendarMonth}
          onRequestDay={loadCalendarDay}
        />
      )}

      <View className='emotion-panel'>
        <View className='emotion-panel__heading'>
          <View>
            <Text className='emotion-panel__title'>最近的潮汐</Text>
            <Text className='emotion-panel__copy'>
              {trend
                ? TREND_COPY[trend.trend] || '继续记录后会更清楚'
                : '还没有足够的情绪样本'}
            </Text>
          </View>
          {trend && (
            <Text className='emotion-panel__sample'>
              {trend.sample_size} 条
            </Text>
          )}
        </View>
        {distribution.length > 0 ? (
          <View className='emotion-distribution'>
            {distribution.map(([emotion, value]) => (
              <View key={emotion} className='emotion-bar'>
                <View className='emotion-bar__label-row'>
                  <Text>{emotionLabel(emotion) || emotion}</Text>
                  <Text>{Math.round(value)}%</Text>
                </View>
                <View className='emotion-bar__track'>
                  <View
                    className={`emotion-bar__fill emotion-bar__fill--${emotion}`}
                    style={{
                      width: `${Math.max(
                        6,
                        Math.min(100, (value / maxDistribution) * 100)
                      )}%`
                    }}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : (
          <Text className='emotion-panel__empty'>
            和多聊几句之后，这里会慢慢出现情绪分布。
          </Text>
        )}
      </View>

      <View className='emotion-panel emotion-panel--capture'>
        <Text className='emotion-panel__title'>此刻发生了什么</Text>
        <Text className='emotion-panel__copy'>
          先选一个最接近的感受，不必解释得很完整。
        </Text>
        <View className='emotion-moods'>
          {MOOD_OPTIONS.map((mood) => (
            <Button
              key={mood.value}
              className={`emotion-mood ${
                selectedMood === mood.value ? 'emotion-mood--selected' : ''
              }`}
              hoverClass='emotion-mood--pressed'
              onClick={() => {
                setSelectedMood(mood.value)
                setSavedJournalId('')
              }}
            >
              <Text className='emotion-mood__mark'>{mood.mark}</Text>
              <Text>{mood.label}</Text>
            </Button>
          ))}
        </View>

        <View className='emotion-intensity'>
          <View className='emotion-intensity__heading'>
            <Text>这份感受有多强</Text>
            <Text>{moodIntensity}/10</Text>
          </View>
          <Slider
            min={1}
            max={10}
            step={1}
            value={moodIntensity}
            activeColor='#3F7469'
            backgroundColor='#DFEAE5'
            blockColor='#F6FAF8'
            blockSize={22}
            onChange={(event) => {
              setMoodIntensity(Number(event.detail.value))
              setSavedJournalId('')
            }}
          />
        </View>

        <Text className='emotion-capture__hint'>
          想写就写一句，不想写也可以直接记下。
        </Text>
        <Textarea
          className='emotion-capture__input'
          value={moodText}
          maxlength={1000}
          autoHeight
          placeholder='比如：今天一直提不起精神'
          placeholderClass='emotion-capture__placeholder'
          onInput={(event) => {
            setMoodText(event.detail.value)
            setCrisisSupport(null)
            setSavedJournalId('')
          }}
        />
        <View className='emotion-capture__prompts'>
          {MOOD_PROMPTS.map((prompt) => (
            <Button
              key={prompt}
              className='emotion-capture__prompt'
              onClick={() => setMoodText(prompt)}
            >
              {prompt}
            </Button>
          ))}
        </View>
        <View className='emotion-capture__actions'>
          <Button
            className={`emotion-capture__save ${
              !selectedMood || savingJournal
                ? 'emotion-capture__save--disabled'
                : ''
            }`}
            loading={savingJournal}
            disabled={!selectedMood || savingJournal}
            onClick={() => void saveJournal()}
          >
            {savedJournalId ? '已记下此刻' : '记下此刻'}
          </Button>
          <Button
            className={`emotion-capture__submit ${
              !moodText.trim() || analyzing
                ? 'emotion-capture__submit--disabled'
                : ''
            }`}
            loading={analyzing}
            disabled={!moodText.trim() || analyzing}
            onClick={() => void runAnalysis()}
          >
            看看文字里的情绪
          </Button>
        </View>
      </View>

      {actionPlan && (
        <View className='emotion-next-step'>
          <View className='emotion-next-step__heading'>
            <Text className='emotion-next-step__label'>记录之后，可以再走一小步</Text>
            <Text className='emotion-next-step__summary'>
              {actionPlan.summary}
            </Text>
          </View>
          <View className='emotion-next-step__options'>
            {actionPlan.options.map((option) => (
              <Button
                key={`${option.type}-${option.content_id || option.title}`}
                className={`emotion-next-step__option emotion-next-step__option--${option.type}`}
                onClick={() => applyActionOption(option)}
              >
                <Text className='emotion-next-step__option-title'>
                  {option.title}
                </Text>
                <Text className='emotion-next-step__option-copy'>
                  {option.description}
                </Text>
              </Button>
            ))}
          </View>
          <Text className='emotion-next-step__privacy'>
            {actionPlan.privacy_note}
          </Text>
        </View>
      )}

      {analysis && (
        <View className='emotion-analysis'>
          <View className='emotion-analysis__top'>
            <View>
              <Text className='emotion-analysis__label'>刚才那句话里</Text>
              <Text className='emotion-analysis__emotion'>
                {emotionLabel(analysis.emotion) || analysis.emotion}
              </Text>
            </View>
            <Text className='emotion-analysis__intensity'>
              强度 {Math.round(analysis.intensity)}/10
            </Text>
          </View>
          <Text className='emotion-analysis__suggestion'>
            {analysis.suggestions[0] || '我在听，你不需要马上说清楚。'}
          </Text>
          <Button
            className='emotion-analysis__action'
            onClick={() =>
              continueInChat(`我想继续聊聊这件事：${moodText.trim()}`)
            }
          >
            带着这句话继续聊
          </Button>
        </View>
      )}

      {crisisSupport && (
        <CrisisPanel
          support={crisisSupport}
          onDismiss={() => setCrisisSupport(null)}
        />
      )}

      {journals.length > 0 && (
        <View className='emotion-panel emotion-panel--journal'>
          <View className='emotion-panel__heading'>
            <View>
              <Text className='emotion-panel__title'>最近的记录</Text>
              <Text className='emotion-panel__copy'>
                这些片段只属于你的账号。
              </Text>
            </View>
            <Text className='emotion-panel__sample'>最近 {journals.length} 条</Text>
          </View>
          <View className='emotion-journal-list'>
            {journals.slice(0, 3).map((entry) => (
              <View key={entry.entry_id} className='emotion-journal-row'>
                <View className='emotion-journal-row__top'>
                  <Text className='emotion-journal-row__mood'>
                    {emotionLabel(entry.mood) || entry.mood}
                  </Text>
                  <Text className='emotion-journal-row__meta'>
                    强度 {entry.intensity} · {formatSessionTime(entry.created_at)}
                  </Text>
                </View>
                {entry.note && (
                  <Text className='emotion-journal-row__note'>{entry.note}</Text>
                )}
              </View>
            ))}
          </View>
        </View>
      )}

      <View className='emotion-tools'>
        <Button
          className={`emotion-tool emotion-tool--breath ${
            breathing ? 'emotion-tool--active' : ''
          }`}
          onClick={toggleBreathing}
        >
          <View className='emotion-tool__orb'>
            <View />
          </View>
          <Text className='emotion-tool__label'>缓一缓</Text>
          <Text className='emotion-tool__title'>
            {breathing ? `${remainingSeconds} 秒` : '一分钟呼吸'}
          </Text>
          <Text className='emotion-tool__copy'>
            {breathing ? '跟着圆点慢慢呼吸' : '让身体先回到此刻'}
          </Text>
        </Button>

        <Button
          className='emotion-tool emotion-tool--continue'
          onClick={openLatestSession}
        >
          <View className='emotion-tool__continue-mark'>↗</View>
          <Text className='emotion-tool__label'>继续陪伴</Text>
          <Text className='emotion-tool__title'>接着聊</Text>
          <Text className='emotion-tool__copy'>
            {dashboard?.latest_session?.title || '从最近的状态开始'}
          </Text>
        </Button>
      </View>

      {activePlan && (
        <View className='emotion-plan'>
          <View className='emotion-plan__main'>
            <Text className='emotion-plan__label'>今天可以做的一小步</Text>
            <Text className='emotion-plan__title'>{activePlan.title}</Text>
            <Text className='emotion-plan__copy'>
              本周目标 {activePlan.weekly_target} 次 · 最近进度{' '}
              {Math.round(activePlan.latest_progress)}%
            </Text>
          </View>
          <View className='emotion-plan__actions'>
            <Button
              className='emotion-plan__action emotion-plan__action--quiet'
              onClick={() =>
                continueInChat(`我想继续聊聊我的计划：${activePlan.title}`)
              }
            >
              聊聊
            </Button>
            <Button
              className='emotion-plan__action'
              onClick={() =>
                Taro.navigateTo({
                  url: '/subpackages/personal/growth-plans/index'
                })
              }
            >
              管理计划
            </Button>
          </View>
        </View>
      )}

      <Text className='emotion-footnote'>
        情绪分析用于陪伴与自我觉察，不构成医疗诊断。
      </Text>
    </View>
  )
}
