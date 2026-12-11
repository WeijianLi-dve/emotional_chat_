import { Button, Text, View } from '@tarojs/components'
import Taro, {
  useDidHide,
  useDidShow,
  usePageScroll,
  usePullDownRefresh,
  useRouter
} from '@tarojs/taro'
import { useEffect, useRef, useState } from 'react'
import BackToTopButton from '@/components/BackToTopButton'
import {
  ApiError,
  clearRemoteSelfCarePracticeSession,
  friendlyError,
  getPersonalDashboard,
  getRemoteSelfCarePracticeSessions,
  getSelfCareLibrary,
  getSelfCarePracticeHistory,
  recordSelfCarePractice,
  saveRemoteSelfCarePracticeSession
} from '@/services/api'
import {
  clearCarePracticeSession,
  clearAuth,
  getCarePracticeSessions,
  getStoredUser,
  getToken,
  saveCarePracticeSession,
  setActiveSessionId
} from '@/services/storage'
import type {
  EmotionDashboard,
  SelfCareItem,
  SelfCareLibrary,
  SelfCarePracticeSession,
  SelfCarePracticeRecord
} from '@/types/api'
import {
  carePracticeProgress,
  createCarePracticeSession,
  pauseCarePractice,
  restoreCarePractice,
  resumeCarePractice,
  tickCarePractice,
  type CarePracticeSession
} from '@/utils/carePractice'
import {
  emotionLabel,
  formatSessionTime,
  parseApiDate
} from '@/utils/format'
import './index.scss'

const CATEGORY_LABELS: Record<string, string> = {
  breathing: '呼吸',
  meditation: '安定',
  sleep: '睡前',
  exercise: '身体',
  grounding: '着陆',
  social: '连接',
  journal: '记录'
}

const FEATURED_ORDER = [
  'breathing_4_6',
  'grounding_54321',
  'body_scan',
  'sleep_wind_down',
  'social_connection',
  'mood_template_daily'
]
const BACK_TO_TOP_THRESHOLD = 520

function formatDuration(seconds: number): string {
  if (seconds < 60) {
    return `${seconds} 秒`
  }
  return `${Math.max(1, Math.round(seconds / 60))} 分钟`
}

function formatCountdown(seconds: number): string {
  const safeSeconds = Math.max(0, Math.round(seconds))
  const minutes = Math.floor(safeSeconds / 60)
  return `${String(minutes).padStart(2, '0')}:${String(
    safeSeconds % 60
  ).padStart(2, '0')}`
}

function fromRemotePracticeSession(
  session: SelfCarePracticeSession
): CarePracticeSession {
  const deadline = session.deadline_at
    ? parseApiDate(session.deadline_at).getTime()
    : undefined
  return {
    contentId: session.content_id,
    totalSeconds: session.total_seconds,
    remainingSeconds: session.remaining_seconds,
    elapsedSeconds: session.elapsed_seconds,
    status: session.status,
    deadlineAt: Number.isFinite(deadline) ? deadline : undefined,
    updatedAt: parseApiDate(session.updated_at).getTime()
  }
}

export default function CarePage() {
  const router = useRouter()
  const [dashboard, setDashboard] = useState<EmotionDashboard | null>(null)
  const [library, setLibrary] = useState<SelfCareLibrary | null>(null)
  const [activeItem, setActiveItem] = useState<SelfCareItem | null>(null)
  const [practiceSession, setPracticeSession] =
    useState<CarePracticeSession | null>(null)
  const [lastSavedRecord, setLastSavedRecord] =
    useState<SelfCarePracticeRecord | null>(null)
  const [restoredPractice, setRestoredPractice] = useState(false)
  const [practiceHistory, setPracticeHistory] = useState<
    SelfCarePracticeRecord[]
  >([])
  const [recording, setRecording] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [backToTopVisible, setBackToTopVisible] = useState(false)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const sessionRef = useRef<CarePracticeSession | null>(null)
  const sessionsRef = useRef<Record<string, CarePracticeSession>>({})
  const activeItemRef = useRef<SelfCareItem | null>(null)
  const completionStartedRef = useRef(false)
  const recordingRef = useRef(false)
  const restoreAttemptedRef = useRef(false)
  const remoteSyncQueueRef = useRef<Promise<void>>(Promise.resolve())
  const remainingSeconds = practiceSession?.remainingSeconds || 0
  const running = practiceSession?.status === 'running'
  const progress = practiceSession
    ? carePracticeProgress(practiceSession)
    : 0

  const routeToLogin = () => {
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  const currentUserId = () => getStoredUser()?.user_id || ''

  const syncRemotePracticeSession = (
    next: CarePracticeSession | null,
    contentId = ''
  ): Promise<void> => {
    const task = remoteSyncQueueRef.current.then(async () => {
      try {
        if (!next) {
          if (contentId) {
            await clearRemoteSelfCarePracticeSession(contentId)
          }
          return
        }
        await saveRemoteSelfCarePracticeSession({
          content_id: next.contentId,
          total_seconds: next.totalSeconds,
          remaining_seconds: next.remainingSeconds,
          elapsed_seconds: next.elapsedSeconds,
          status: next.status,
          deadline_at: next.deadlineAt
            ? new Date(next.deadlineAt).toISOString()
            : null
        })
      } catch {
        // 本地缓存仍保留进度；下次联网时会以数据库或缓存中较新的状态恢复。
      }
    })
    remoteSyncQueueRef.current = task
    return task
  }

  const updatePracticeSession = (
    next: CarePracticeSession,
    persist = true,
    syncRemote = true
  ) => {
    sessionsRef.current[next.contentId] = next
    sessionRef.current = next
    setPracticeSession(next)
    const userId = currentUserId()
    if (!userId) {
      return
    }
    if (persist) {
      saveCarePracticeSession(userId, next)
    }
    if (syncRemote) {
      void syncRemotePracticeSession(next)
    }
  }

  const removePracticeSession = (contentId: string, syncRemote = true) => {
    delete sessionsRef.current[contentId]
    const userId = currentUserId()
    if (userId) {
      clearCarePracticeSession(userId, contentId)
    }
    if (sessionRef.current?.contentId === contentId) {
      sessionRef.current = null
      setPracticeSession(null)
    }
    if (syncRemote) {
      void syncRemotePracticeSession(null, contentId)
    }
  }

  const pauseCurrentPractice = () => {
    const current = sessionRef.current
    if (!current) {
      return null
    }
    const paused = pauseCarePractice(current)
    stopTimer()
    updatePracticeSession(paused)
    return paused
  }

  useEffect(
    () => () => {
      if (timerRef.current) {
        clearInterval(timerRef.current)
      }
      const current = sessionRef.current
      const userId = currentUserId()
      if (current?.status === 'running' && userId) {
        saveCarePracticeSession(
          userId,
          pauseCarePractice(current, Date.now())
        )
      }
    },
    []
  )

  const restoreSavedPractice = (
    items: SelfCareItem[],
    remoteSessions?: SelfCarePracticeSession[]
  ) => {
    if (restoreAttemptedRef.current || activeItemRef.current) {
      return
    }
    restoreAttemptedRef.current = true
    const userId = currentUserId()
    const localSessions = Object.values(getCarePracticeSessions(userId))
    const candidateSessions =
      remoteSessions && remoteSessions.length > 0
        ? remoteSessions.map(fromRemotePracticeSession)
        : localSessions
    const availableContentIds = new Set(
      items.map((item) => item.content_id)
    )
    sessionsRef.current = candidateSessions.reduce<
      Record<string, CarePracticeSession>
    >((sessions, session) => {
      if (availableContentIds.has(session.contentId)) {
        sessions[session.contentId] = session
      }
      return sessions
    }, {})
    const saved = Object.values(sessionsRef.current).sort(
      (left, right) => right.updatedAt - left.updatedAt
    )[0]
    if (!saved) {
      return
    }
    const item = items.find(
      (candidate) => candidate.content_id === saved.contentId
    )
    if (!item) {
      return
    }
    const restored = restoreCarePractice(saved)
    activeItemRef.current = item
    setActiveItem(item)
    updatePracticeSession(restored)
    setRestoredPractice(true)
    setTimeout(() => {
      void Taro.pageScrollTo({
        selector: '#active-care-practice',
        duration: 260
      })
    }, 120)
  }

  const load = async () => {
    if (!getToken()) {
      routeToLogin()
      return
    }
    setLoading(true)
    setError('')
    const [
      dashboardResult,
      libraryResult,
      practiceSessionResult,
      historyResult
    ] =
      await Promise.allSettled([
        getPersonalDashboard(),
        getSelfCareLibrary(),
        getRemoteSelfCarePracticeSessions(),
        getSelfCarePracticeHistory(50)
      ])
    if (
      (dashboardResult.status === 'rejected' &&
        dashboardResult.reason instanceof ApiError &&
        dashboardResult.reason.statusCode === 401) ||
      (libraryResult.status === 'rejected' &&
        libraryResult.reason instanceof ApiError &&
        libraryResult.reason.statusCode === 401) ||
      (practiceSessionResult.status === 'rejected' &&
        practiceSessionResult.reason instanceof ApiError &&
        practiceSessionResult.reason.statusCode === 401) ||
      (historyResult.status === 'rejected' &&
        historyResult.reason instanceof ApiError &&
        historyResult.reason.statusCode === 401)
    ) {
      routeToLogin()
      return
    }
    if (dashboardResult.status === 'fulfilled') {
      setDashboard(dashboardResult.value)
    } else {
      setError('今天的记录暂时没有加载出来，练习工具仍可继续使用。')
    }
    if (libraryResult.status === 'fulfilled') {
      setLibrary(libraryResult.value)
      const requestedContentId = decodeURIComponent(
        String(router.params.content_id || '')
      )
      const requestedItem = requestedContentId
        ? libraryResult.value.items.find(
            (item) => item.content_id === requestedContentId
          )
        : null
      if (requestedItem) {
        setTimeout(() => openItem(requestedItem), 0)
      } else {
        restoreSavedPractice(
          libraryResult.value.items,
          practiceSessionResult.status === 'fulfilled'
            ? practiceSessionResult.value
            : undefined
        )
      }
    } else {
      setError(friendlyError(libraryResult.reason))
    }
    if (historyResult.status === 'fulfilled') {
      setPracticeHistory(historyResult.value)
    }
    setLoading(false)
    Taro.stopPullDownRefresh()
  }

  useDidShow(() => {
    void load()
  })

  usePullDownRefresh(() => {
    void load()
  })

  useDidHide(() => {
    pauseCurrentPractice()
  })

  usePageScroll(({ scrollTop }) => {
    const shouldShow = scrollTop > BACK_TO_TOP_THRESHOLD
    setBackToTopVisible((current) =>
      current === shouldShow ? current : shouldShow
    )
  })

  const openItem = (item: SelfCareItem) => {
    const current = sessionRef.current
    if (current && current.contentId !== item.content_id) {
      pauseCurrentPractice()
    }
    activeItemRef.current = item
    setActiveItem(item)
    setRestoredPractice(false)
    completionStartedRef.current = false
    const existing = sessionsRef.current[item.content_id]
    if (existing) {
      updatePracticeSession(existing, false, false)
    } else {
      updatePracticeSession(
        createCarePracticeSession(item.content_id, item.duration_seconds)
      )
    }
    setTimeout(() => {
      void Taro.pageScrollTo({
        selector: '#active-care-practice',
        duration: 260
      })
    }, 40)
  }

  const finishPractice = async (
    completed: boolean,
    latestSession = sessionRef.current,
    askFeedback = false
  ) => {
    const item = activeItemRef.current
    if (!item || recordingRef.current) {
      return
    }
    recordingRef.current = true
    stopTimer()
    const snapshot =
      latestSession?.status === 'running'
        ? tickCarePractice(latestSession)
        : latestSession || createCarePracticeSession(item.content_id, 0)
    const pausedSnapshot = pauseCarePractice(snapshot)
    updatePracticeSession(pausedSnapshot, true, false)
    let helpful: boolean | undefined
    let rating: number | undefined
    let feedback = ''
    if (askFeedback) {
      try {
        const result = await Taro.showActionSheet({
          itemList: [
            '比刚才好一点',
            '差不多',
            '更不舒服',
            '暂不评价'
          ]
        })
        if (result.tapIndex === 0) {
          helpful = true
          rating = 5
          feedback = '练习后感觉好一点'
        } else if (result.tapIndex === 1) {
          helpful = false
          rating = 3
          feedback = '练习后感觉差不多'
        } else if (result.tapIndex === 2) {
          helpful = false
          rating = 1
          feedback = '练习后感觉更不舒服'
        }
      } catch {
        // Closing the sheet still records the practice without a rating.
      }
    }
    setRecording(true)
    try {
      const recorded = await recordSelfCarePractice(item.content_id, {
        duration_seconds: Math.min(
          item.duration_seconds,
          completed ? item.duration_seconds : snapshot.elapsedSeconds
        ),
        completed,
        helpful,
        rating,
        feedback
      })
      setLibrary((previous) =>
        previous
          ? {
              ...previous,
              recent_records: [
                recorded,
                ...(previous.recent_records || []).filter(
                  (record) => record.record_id !== recorded.record_id
                )
              ].slice(0, 8),
              items: previous.items.map((practiceItem) =>
                practiceItem.content_id === recorded.content_id
                  ? {
                      ...practiceItem,
                      history: {
                        ...practiceItem.history,
                        count: practiceItem.history.count + 1,
                        last_at: recorded.created_at,
                        helpful_count:
                          practiceItem.history.helpful_count +
                          (recorded.completed ? 1 : 0)
                      }
                    }
                  : practiceItem
              )
            }
          : previous
      )
      setLastSavedRecord(recorded)
      setPracticeHistory((previous) => [
        recorded,
        ...previous.filter(
          (record) => record.record_id !== recorded.record_id
        )
      ])
      activeItemRef.current = null
      setActiveItem(null)
      removePracticeSession(item.content_id, false)
      await syncRemotePracticeSession(null, item.content_id)
      Taro.showToast({
        title: '已保存到我的工具箱',
        icon: 'none'
      })
      setTimeout(() => {
        void Taro.pageScrollTo({
          selector: '#care-toolbox',
          duration: 320
        })
      }, 180)
    } catch (practiceError) {
      void syncRemotePracticeSession(pausedSnapshot)
      Taro.showToast({
        title: `记录失败：${friendlyError(practiceError)}`,
        icon: 'none'
      })
    } finally {
      recordingRef.current = false
      setRecording(false)
    }
  }

  const scheduleTimer = () => {
    stopTimer()
    timerRef.current = setInterval(() => {
      const current = sessionRef.current
      if (!current || current.status !== 'running') {
        stopTimer()
        return
      }
      const next = tickCarePractice(current)
      sessionsRef.current[next.contentId] = next
      sessionRef.current = next
      setPracticeSession(next)
      if (next.remainingSeconds > 0 && next.remainingSeconds % 10 === 0) {
        void syncRemotePracticeSession(next)
      }
      if (next.remainingSeconds === 0 && !completionStartedRef.current) {
        completionStartedRef.current = true
        stopTimer()
        void finishPractice(true, next)
      }
    }, 1000)
  }

  const togglePractice = () => {
    const item = activeItemRef.current
    if (!item) {
      return
    }
    if (item.media_type === 'journal') {
      Taro.switchTab({ url: '/pages/emotion/index' })
      return
    }
    const storedSession =
      sessionRef.current ||
      createCarePracticeSession(item.content_id, item.duration_seconds)
    if (storedSession.status === 'running') {
      pauseCurrentPractice()
      return
    }
    const current =
      storedSession.remainingSeconds <= 0
        ? createCarePracticeSession(item.content_id, item.duration_seconds)
        : storedSession
    completionStartedRef.current = false
    updatePracticeSession(resumeCarePractice(current))
    setRestoredPractice(false)
    scheduleTimer()
  }

  const resetPractice = () => {
    const item = activeItemRef.current
    if (!item) {
      return
    }
    stopTimer()
    completionStartedRef.current = false
    const reset = createCarePracticeSession(
      item.content_id,
      item.duration_seconds
    )
    updatePracticeSession(reset)
    setRestoredPractice(false)
    Taro.showToast({
      title: '已恢复初始时间',
      icon: 'none'
    })
  }

  const continueLatest = () => {
    pauseCurrentPractice()
    if (dashboard?.latest_session?.session_id) {
      setActiveSessionId(dashboard.latest_session.session_id)
    }
    Taro.switchTab({ url: '/pages/chat/index' })
  }

  const backToTop = async () => {
    setBackToTopVisible(false)
    await Taro.pageScrollTo({
      scrollTop: 0,
      duration: 300
    })
  }

  const orderedItems = [...(library?.items || [])].sort((left, right) => {
    const leftIndex = FEATURED_ORDER.indexOf(left.content_id)
    const rightIndex = FEATURED_ORDER.indexOf(right.content_id)
    return (
      (leftIndex < 0 ? 99 : leftIndex) -
      (rightIndex < 0 ? 99 : rightIndex)
    )
  })
  const currentEmotion =
    dashboard?.emotional_state.journal_mood ||
    dashboard?.emotional_state.emotion ||
    ''
  const recentRecords =
    practiceHistory.length > 0
      ? practiceHistory
      : library?.recent_records || []
  const totalPracticeCount = (library?.items || []).reduce(
    (total, item) => total + item.history.count,
    0
  )
  const practiceStatusCopy =
    practiceSession?.status === 'running'
      ? '倒计时进行中，跟着自己的节奏就好'
      : remainingSeconds === 0
        ? '这一轮计时已经结束，可以结束并记录'
        : restoredPractice
          ? `已恢复上次进度，停留在 ${formatCountdown(remainingSeconds)}`
          : practiceSession?.status === 'paused'
            ? `已暂停在 ${formatCountdown(remainingSeconds)}，下次打开仍会保留`
            : '准备好后开始，暂停或离开都会保留进度'

  return (
    <View className='care-page'>
      <View className='care-heading'>
        <Text className='care-heading__kicker'>先照顾此刻，再处理以后</Text>
        <Text className='care-heading__title'>自助照顾</Text>
        <Text className='care-heading__copy'>
          不需要一次解决所有事情。选择一个此刻做得动的小练习。
        </Text>
      </View>

      {error && (
        <View className='care-notice'>
          <Text>{error}</Text>
          <Button className='care-notice__retry' onClick={() => void load()}>
            重试
          </Button>
        </View>
      )}

      <View className='care-today'>
        <View className='care-today__main'>
          <Text className='care-today__label'>今天</Text>
          <Text className='care-today__title'>
            {currentEmotion
              ? `此刻更接近「${emotionLabel(currentEmotion) || currentEmotion}」`
              : '还没有留下今天的感受'}
          </Text>
          <Text className='care-today__copy'>
            记录 {dashboard?.emotional_state.journal_count || 0} 次 · 今日小步{' '}
            {dashboard?.today.checkins || 0} 次
          </Text>
        </View>
        <View className='care-today__actions'>
          <Button
            className='care-today__action'
            onClick={() => Taro.switchTab({ url: '/pages/emotion/index' })}
          >
            记一下
          </Button>
          <Button className='care-today__action' onClick={continueLatest}>
            聊一聊
          </Button>
        </View>
      </View>

      {activeItem && (
        <View id='active-care-practice' className='care-practice'>
          <View className='care-practice__top'>
            <View>
              <Text className='care-practice__kicker'>
                {CATEGORY_LABELS[activeItem.category] || '练习'}
              </Text>
              <Text className='care-practice__title'>{activeItem.title}</Text>
            </View>
            <Button
              className='care-practice__close'
              onClick={() => {
                pauseCurrentPractice()
                activeItemRef.current = null
                setActiveItem(null)
              }}
            >
              收起
            </Button>
          </View>
          <Text className='care-practice__description'>
            {activeItem.description}
          </Text>
          <View className='care-practice__steps'>
            {activeItem.instructions.map((instruction, index) => (
              <View key={instruction} className='care-practice__step'>
                <Text className='care-practice__step-index'>{index + 1}</Text>
                <Text>{instruction}</Text>
              </View>
            ))}
          </View>
          {activeItem.media_type !== 'journal' && (
            <View className='care-practice__timer'>
              <Text className='care-practice__time'>
                {formatCountdown(remainingSeconds)}
              </Text>
              <Text className='care-practice__timer-copy'>
                {practiceStatusCopy}
              </Text>
              <View className='care-practice__progress'>
                <View
                  className='care-practice__progress-value'
                  style={{ width: `${progress}%` }}
                />
              </View>
            </View>
          )}
          {activeItem.media_type === 'journal' ? (
            <View className='care-practice__actions'>
              <Button
                className='care-practice__primary'
                onClick={togglePractice}
              >
                去记录今天
              </Button>
            </View>
          ) : (
            <>
              <View className='care-practice__actions'>
                <Button
                  className='care-practice__primary'
                  disabled={recording}
                  onClick={togglePractice}
                >
                  {running
                    ? '暂停'
                    : remainingSeconds === 0
                      ? '重新开始'
                      : practiceSession?.status === 'paused'
                        ? '继续练习'
                        : '开始练习'}
                </Button>
                <Button
                  className='care-practice__reset'
                  disabled={recording}
                  onClick={resetPractice}
                >
                  重新开始
                </Button>
                <Button
                  className='care-practice__finish'
                  loading={recording}
                  disabled={recording}
                  onClick={() =>
                    void finishPractice(
                      false,
                      sessionRef.current,
                      true
                    )
                  }
                >
                  结束并记录
                </Button>
              </View>
              <Text className='care-practice__save-note'>
                提前结束也会保存本次用时；记录会出现在下方“我的工具箱”。
              </Text>
            </>
          )}
          <View className='care-practice__chat-row'>
            <Button className='care-practice__chat' onClick={continueLatest}>
              回到聊天
            </Button>
          </View>
        </View>
      )}

      <View id='care-toolbox' className='care-section-heading'>
        <View className='care-section-heading__main'>
          <Text className='care-section-heading__title'>我的工具箱</Text>
          <Text className='care-section-heading__copy'>
            点一个练习开始；每次结束并记录后，都会保存在这里。
          </Text>
        </View>
        <Text className='care-section-heading__hint'>
          已记录 {totalPracticeCount} 次
        </Text>
      </View>

      {recentRecords.length > 0 && (
        <View className='care-recent'>
          <View className='care-recent__heading'>
            <Text className='care-recent__title'>最近记录</Text>
            <Text className='care-recent__hint'>只显示你自己的练习</Text>
          </View>
          {recentRecords.slice(0, 8).map((record) => (
            <View
              key={record.record_id}
              className={`care-recent__item ${
                lastSavedRecord?.record_id === record.record_id
                  ? 'care-recent__item--new'
                  : ''
              }`}
            >
              <View className='care-recent__main'>
                <Text className='care-recent__name'>
                  {record.content_title}
                </Text>
                <Text className='care-recent__meta'>
                  {formatDuration(record.duration_seconds)} ·{' '}
                  {record.completed ? '完成' : '提前结束'} ·{' '}
                  {formatSessionTime(record.created_at)}
                  {record.helpful === true
                    ? ' · 有帮助'
                    : record.helpful === false
                      ? ' · 帮助有限'
                      : ''}
                </Text>
              </View>
              {lastSavedRecord?.record_id === record.record_id && (
                <Text className='care-recent__badge'>刚刚保存</Text>
              )}
            </View>
          ))}
        </View>
      )}

      {loading && !library ? (
        <View className='care-loading'>正在整理工具箱</View>
      ) : (
        <View className='care-tools'>
          {orderedItems.length === 0 ? (
            <View className='care-empty'>
              <Text className='care-empty__title'>工具箱还在整理</Text>
              <Text className='care-empty__copy'>
                稍后下拉刷新。你也可以先回到聊天，说说此刻的感受。
              </Text>
              <Button className='care-empty__action' onClick={continueLatest}>
                回到聊天
              </Button>
            </View>
          ) : (
            orderedItems.map((item) => (
              <Button
                key={item.content_id}
                className={`care-tool ${
                  activeItem?.content_id === item.content_id
                    ? 'care-tool--selected'
                    : ''
                }`}
                hoverClass='care-tool--pressed'
                onClick={() => openItem(item)}
              >
                <View
                  className={`care-tool__mark care-tool__mark--${item.category}`}
                >
                  {(CATEGORY_LABELS[item.category] || '伴').slice(0, 1)}
                </View>
                <Text className='care-tool__category'>
                  {CATEGORY_LABELS[item.category] || '练习'}
                </Text>
                <Text className='care-tool__title'>{item.title}</Text>
                <Text className='care-tool__copy'>{item.description}</Text>
                <View className='care-tool__meta'>
                  <Text>{formatDuration(item.duration_seconds)}</Text>
                  {item.history.count > 0 && (
                    <Text>练过 {item.history.count} 次</Text>
                  )}
                  {item.history.helpful_count > 0 && (
                    <Text>有帮助 {item.history.helpful_count}</Text>
                  )}
                </View>
              </Button>
            ))
          )}
        </View>
      )}

      <Text className='care-footnote'>
        自助练习用于稳定与觉察，不替代医疗诊断或专业心理治疗。
      </Text>

      <BackToTopButton
        visible={backToTopVisible}
        onClick={() => void backToTop()}
      />
    </View>
  )
}
