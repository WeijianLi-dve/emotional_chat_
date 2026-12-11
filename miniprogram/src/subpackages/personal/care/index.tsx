import { Button, Text, View } from '@tarojs/components'
import Taro, {
  useDidHide,
  useDidShow,
  usePageScroll,
  usePullDownRefresh
} from '@tarojs/taro'
import { useEffect, useRef, useState } from 'react'
import BackToTopButton from '@/components/BackToTopButton'
import {
  ApiError,
  friendlyError,
  getPersonalDashboard,
  getSelfCareLibrary,
  recordSelfCarePractice
} from '@/services/api'
import {
  clearAuth,
  getToken,
  setActiveSessionId
} from '@/services/storage'
import type {
  EmotionDashboard,
  SelfCareItem,
  SelfCareLibrary
} from '@/types/api'
import { emotionLabel } from '@/utils/format'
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

export default function CarePage() {
  const [dashboard, setDashboard] = useState<EmotionDashboard | null>(null)
  const [library, setLibrary] = useState<SelfCareLibrary | null>(null)
  const [activeItem, setActiveItem] = useState<SelfCareItem | null>(null)
  const [remainingSeconds, setRemainingSeconds] = useState(0)
  const [running, setRunning] = useState(false)
  const [recording, setRecording] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [backToTopVisible, setBackToTopVisible] = useState(false)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const deadlineRef = useRef(0)
  const startedAtRef = useRef(0)
  const activeDurationRef = useRef(0)
  const completionStartedRef = useRef(false)
  const recordingRef = useRef(false)

  const routeToLogin = () => {
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    setRunning(false)
  }

  useEffect(
    () => () => {
      if (timerRef.current) {
        clearInterval(timerRef.current)
      }
    },
    []
  )

  const load = async () => {
    if (!getToken()) {
      routeToLogin()
      return
    }
    setLoading(true)
    setError('')
    const [dashboardResult, libraryResult] = await Promise.allSettled([
      getPersonalDashboard(),
      getSelfCareLibrary()
    ])
    if (
      (dashboardResult.status === 'rejected' &&
        dashboardResult.reason instanceof ApiError &&
        dashboardResult.reason.statusCode === 401) ||
      (libraryResult.status === 'rejected' &&
        libraryResult.reason instanceof ApiError &&
        libraryResult.reason.statusCode === 401)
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
    } else {
      setError(friendlyError(libraryResult.reason))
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
    stopTimer()
  })

  usePageScroll(({ scrollTop }) => {
    const shouldShow = scrollTop > BACK_TO_TOP_THRESHOLD
    setBackToTopVisible((current) =>
      current === shouldShow ? current : shouldShow
    )
  })

  const openItem = (item: SelfCareItem) => {
    if (running && activeItem?.content_id !== item.content_id) {
      stopTimer()
    }
    setActiveItem(item)
    setRemainingSeconds(item.duration_seconds)
    activeDurationRef.current = item.duration_seconds
    setTimeout(() => {
      void Taro.pageScrollTo({
        selector: '#active-care-practice',
        duration: 260
      })
    }, 40)
  }

  const finishPractice = async (completed: boolean) => {
    if (!activeItem || recordingRef.current) {
      return
    }
    recordingRef.current = true
    const elapsed = startedAtRef.current
      ? Math.max(1, Math.floor((Date.now() - startedAtRef.current) / 1000))
      : 0
    stopTimer()
    setRecording(true)
    try {
      await recordSelfCarePractice(activeItem.content_id, {
        duration_seconds: Math.min(
          activeDurationRef.current,
          Math.max(elapsed, completed ? activeDurationRef.current : 0)
        ),
        completed,
        helpful: completed ? true : undefined
      })
      setLibrary((previous) =>
        previous
          ? {
              ...previous,
              items: previous.items.map((item) =>
                item.content_id === activeItem.content_id
                  ? {
                      ...item,
                      history: {
                        ...item.history,
                        count: item.history.count + 1,
                        last_at: new Date().toISOString(),
                        helpful_count:
                          item.history.helpful_count + (completed ? 1 : 0)
                      }
                    }
                  : item
              )
            }
          : previous
      )
      setActiveItem(null)
      setRemainingSeconds(0)
      Taro.showToast({
        title: completed ? '这次练习已记录' : '已记录到你的工具箱',
        icon: 'none'
      })
    } catch (practiceError) {
      Taro.showToast({ title: friendlyError(practiceError), icon: 'none' })
    } finally {
      recordingRef.current = false
      setRecording(false)
      startedAtRef.current = 0
    }
  }

  const startPractice = () => {
    if (!activeItem) {
      return
    }
    if (activeItem.media_type === 'journal') {
      Taro.switchTab({ url: '/pages/emotion/index' })
      return
    }
    stopTimer()
    setRemainingSeconds(activeItem.duration_seconds)
    activeDurationRef.current = activeItem.duration_seconds
    startedAtRef.current = Date.now()
    deadlineRef.current = startedAtRef.current + activeItem.duration_seconds * 1000
    completionStartedRef.current = false
    setRunning(true)
    timerRef.current = setInterval(() => {
      const seconds = Math.max(
        0,
        Math.ceil((deadlineRef.current - Date.now()) / 1000)
      )
      setRemainingSeconds(seconds)
      if (seconds === 0 && !completionStartedRef.current) {
        completionStartedRef.current = true
        stopTimer()
        void finishPractice(true)
      }
    }, 1000)
  }

  const continueLatest = () => {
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

      <View className='care-section-heading'>
        <Text className='care-section-heading__title'>此刻需要什么</Text>
        <Text className='care-section-heading__hint'>点一个开始</Text>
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
                stopTimer()
                setRemainingSeconds(0)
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
          {running && (
            <View className='care-practice__timer'>
              <Text>{formatDuration(remainingSeconds)}</Text>
              <Text>跟着你的呼吸，不用赶时间</Text>
            </View>
          )}
          <View className='care-practice__actions'>
            <Button
              className='care-practice__primary'
              loading={recording}
              disabled={recording}
              onClick={
                activeItem.media_type === 'journal'
                  ? startPractice
                  : running
                    ? () => void finishPractice(false)
                    : startPractice
              }
            >
              {activeItem.media_type === 'journal'
                ? '去记录今天'
                : running
                  ? '结束并记录'
                  : '开始练习'}
            </Button>
            <Button className='care-practice__chat' onClick={continueLatest}>
              回到聊天
            </Button>
          </View>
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
