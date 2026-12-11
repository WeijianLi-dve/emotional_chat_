import { Button, Text, View } from '@tarojs/components'
import Taro, {
  useDidShow,
  usePullDownRefresh
} from '@tarojs/taro'
import { useState } from 'react'
import {
  ApiError,
  currentUser,
  friendlyError,
  getDueGrowthReminders,
  getMe,
  getPersonalDashboard,
  getSafetyPlan
} from '../../services/api'
import {
  clearAuth,
  getPreferences,
  getToken,
  setActiveSessionId
} from '../../services/storage'
import type {
  AuthUser,
  AppPreferences,
  EmotionDashboard,
  GrowthReminder
} from '../../types/api'
import {
  conversationModeLabel,
  emotionLabel
} from '../../utils/format'
import './index.scss'

export default function ProfilePage() {
  const [user, setUser] = useState<AuthUser | null>(currentUser)
  const [preferences, setLocalPreferences] = useState<AppPreferences>(
    getPreferences
  )
  const [dashboard, setDashboard] = useState<EmotionDashboard | null>(null)
  const [safetyReady, setSafetyReady] = useState(false)
  const [notice, setNotice] = useState('')
  const [dueReminder, setDueReminder] = useState<GrowthReminder | null>(null)

  const routeToLogin = () => {
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }

  const load = async () => {
    if (!getToken()) {
      routeToLogin()
      return
    }
    setLocalPreferences(getPreferences())
    const [userResult, dashboardResult, safetyResult] = await Promise.allSettled([
      getMe(),
      getPersonalDashboard(),
      getSafetyPlan()
    ])
    const unauthorized = [userResult, dashboardResult, safetyResult].some(
      (result) =>
        result.status === 'rejected' &&
        result.reason instanceof ApiError &&
        result.reason.statusCode === 401
    )
    if (unauthorized) {
      routeToLogin()
      return
    }
    if (userResult.status === 'fulfilled') {
      setUser(userResult.value)
      const secondaryError =
        dashboardResult.status === 'rejected'
          ? dashboardResult.reason
          : safetyResult.status === 'rejected'
            ? safetyResult.reason
            : null
      setNotice(secondaryError ? friendlyError(secondaryError) : '')
    } else {
      setNotice(friendlyError(userResult.reason))
    }
    if (dashboardResult.status === 'fulfilled') {
      setDashboard(dashboardResult.value)
    }
    if (safetyResult.status === 'fulfilled') {
      const plan = safetyResult.value
      setSafetyReady(
        plan.warning_signs.length > 0 ||
          plan.coping_steps.length > 0 ||
          Boolean(plan.safe_environment)
      )
    }
    void getDueGrowthReminders()
      .then((items) => setDueReminder(items[0] || null))
      .catch(() => undefined)
    Taro.stopPullDownRefresh()
  }

  useDidShow(() => {
    void load()
  })

  usePullDownRefresh(() => {
    void load()
  })

  const initial = (user?.username || '心').slice(0, 1)
  const currentEmotion =
    dashboard?.emotional_state.journal_mood ||
    dashboard?.emotional_state.emotion ||
    ''

  const continueLatest = () => {
    if (dashboard?.latest_session?.session_id) {
      setActiveSessionId(dashboard.latest_session.session_id)
    }
    Taro.switchTab({ url: '/pages/chat/index' })
  }

  return (
    <View className='profile-page'>
      <View className='profile-hero'>
        <View className='profile-hero__orbit profile-hero__orbit--large' />
        <View className='profile-hero__orbit profile-hero__orbit--small' />
        <View className='profile-identity'>
          <View className='profile-avatar'>{initial}</View>
          <View className='profile-identity__main'>
            <View className='profile-identity__status'>
              <View className='profile-identity__dot' />
              <Text>个人空间</Text>
            </View>
            <Text className='profile-identity__name'>
              {user?.username || '心屿用户'}
            </Text>
          </View>
        </View>
        <View className='profile-hero__quote'>
          <Text className='profile-hero__quote-primary'>不必一直很好，</Text>
          <Text className='profile-hero__quote-secondary'>
            想说话的时候，我在这里等你。
          </Text>
        </View>
        <View className='profile-hero__line'>
          <View />
          <View />
        </View>
      </View>

      {notice && (
        <View className='profile-notice'>
          <Text>{notice}</Text>
          <Button
            className='profile-notice__close'
            onClick={() => setNotice('')}
          >
            知道了
          </Button>
        </View>
      )}

      {dueReminder && (
        <View className='profile-reminder'>
          <View className='profile-reminder__main'>
            <Text className='profile-reminder__label'>今天的小步还在这里</Text>
            <Text className='profile-reminder__title'>
              {dueReminder.plan_title || '成长计划'}
            </Text>
            <Text className='profile-reminder__copy'>
              {dueReminder.schedule_time} 的提醒到了，做一点也算向前。
            </Text>
          </View>
          <Button
            onClick={() =>
              Taro.navigateTo({
                url: '/subpackages/personal/growth-plans/index'
              })
            }
          >
            去打卡
          </Button>
        </View>
      )}

      <View className='profile-today'>
        <View className='profile-today__heading'>
          <View>
            <Text className='profile-today__label'>今天，先看见自己</Text>
            <Text className='profile-today__title'>
              {!dashboard
                ? '今天的记录还没加载出来'
                : currentEmotion
                  ? `此刻更接近「${emotionLabel(currentEmotion) || currentEmotion}」`
                  : '还没有留下今天的感受'}
            </Text>
          </View>
          <View className='profile-today__dot' />
        </View>
        <Text className='profile-today__copy'>
          {!dashboard
            ? '稍后下拉刷新，或先继续一次聊天。'
            : dashboard.latest_session?.title
              ? `上次聊到：${dashboard.latest_session.title}`
              : '可以从一次简单记录，或一句想说的话开始。'}
        </Text>
        <View className='profile-today__stats'>
          <View>
            <Text>
              {dashboard ? dashboard.emotional_state.journal_count || 0 : '—'}
            </Text>
            <Text>今日记录</Text>
          </View>
          <View>
            <Text>{dashboard ? dashboard.today.checkins : '—'}</Text>
            <Text>今日小步</Text>
          </View>
          <View>
            <Text>{dashboard ? dashboard.today.due_reminders : '—'}</Text>
            <Text>待回看</Text>
          </View>
        </View>
        <View className='profile-today__actions'>
          <Button
            className='profile-today__action'
            onClick={() => Taro.switchTab({ url: '/pages/emotion/index' })}
          >
            记下此刻
          </Button>
          <Button className='profile-today__action' onClick={continueLatest}>
            继续陪聊
          </Button>
        </View>
      </View>

      <View className='profile-section-heading'>
        <Text className='profile-section-heading__title'>我的空间</Text>
        <Text className='profile-section-heading__hint'>按你的节奏陪伴</Text>
      </View>

      <View className='profile-quick'>
        <Button
          className='profile-quick__card profile-quick__card--preference'
          hoverClass='profile-quick__card--pressed'
          onClick={() => Taro.navigateTo({ url: '/subpackages/personal/preferences/index' })}
        >
          <View className='profile-glyph profile-glyph--sliders'>
            <View>
              <View />
            </View>
            <View>
              <View />
            </View>
            <View>
              <View />
            </View>
          </View>
          <Text className='profile-quick__eyebrow'>对话偏好</Text>
          <Text className='profile-quick__title'>
            {conversationModeLabel(preferences.conversationMode)}
          </Text>
          <Text className='profile-quick__copy'>调整心屿回应你的方式</Text>
          <Text className='profile-quick__arrow'>›</Text>
        </Button>

        <Button
          className='profile-quick__card profile-quick__card--memory'
          hoverClass='profile-quick__card--pressed'
          onClick={() => Taro.navigateTo({ url: '/subpackages/personal/memory/index' })}
        >
          <View className='profile-glyph profile-glyph--ripple'>
            <View />
            <View />
            <View />
          </View>
          <Text className='profile-quick__eyebrow'>记忆空间</Text>
          <Text className='profile-quick__title'>
            {preferences.useLongTermMemory ? '正在记得' : '暂时安静'}
          </Text>
          <Text className='profile-quick__copy'>看看心屿记住的事</Text>
          <Text className='profile-quick__arrow'>›</Text>
        </Button>
      </View>

      <Button
        className='profile-care'
        hoverClass='profile-care--pressed'
        onClick={() => Taro.navigateTo({ url: '/subpackages/personal/care/index' })}
      >
        <View className='profile-care__orb'>
          <View />
          <View />
        </View>
        <View className='profile-care__main'>
          <Text className='profile-care__eyebrow'>我的工具箱</Text>
          <Text className='profile-care__title'>此刻需要什么，就先用哪一个</Text>
          <Text className='profile-care__copy'>
            呼吸、着陆、睡前缓冲的倒计时和练习记录都在这里
          </Text>
        </View>
        <Text className='profile-care__arrow'>›</Text>
      </Button>

      <View className='profile-panel'>
        <Button
          className='profile-menu'
          hoverClass='profile-menu--pressed'
          onClick={() =>
            Taro.navigateTo({
              url: '/subpackages/personal/growth-plans/index'
            })
          }
        >
          <View className='profile-menu__mark profile-menu__mark--growth'>
            <View />
          </View>
          <View className='profile-menu__main'>
            <Text className='profile-menu__title'>成长计划</Text>
            <Text className='profile-menu__copy'>
              创建、打卡、调整节奏并设置提醒
            </Text>
          </View>
          <Text className='profile-menu__arrow'>›</Text>
        </Button>
        <Button
          className='profile-menu'
          hoverClass='profile-menu--pressed'
          onClick={() => Taro.navigateTo({ url: '/subpackages/personal/favorites/index' })}
        >
          <View className='profile-menu__mark profile-menu__mark--favorite'>
            <View />
          </View>
          <View className='profile-menu__main'>
            <Text className='profile-menu__title'>我的收藏</Text>
            <Text className='profile-menu__copy'>
              再次查看对你真正有帮助的回答
            </Text>
          </View>
          <Text className='profile-menu__arrow'>›</Text>
        </Button>
        <Button
          className='profile-menu'
          hoverClass='profile-menu--pressed'
          onClick={() => Taro.navigateTo({ url: '/subpackages/personal/safety-plan/index' })}
        >
          <View className='profile-menu__mark profile-menu__mark--safety'>
            <View />
          </View>
          <View className='profile-menu__main'>
            <Text className='profile-menu__title'>安心计划</Text>
            <Text className='profile-menu__copy'>
              {safetyReady
                ? '已经写下你的信号与应对步骤'
                : '提前写下难熬时可以做什么'}
            </Text>
          </View>
          <Text className='profile-menu__arrow'>›</Text>
        </Button>
        <Button
          className='profile-menu'
          hoverClass='profile-menu--pressed'
          onClick={() => Taro.navigateTo({ url: '/subpackages/personal/settings/index' })}
        >
          <View className='profile-menu__mark profile-menu__mark--shield'>
            <View />
          </View>
          <View className='profile-menu__main'>
            <Text className='profile-menu__title'>设置与隐私</Text>
            <Text className='profile-menu__copy'>
              账号、数据使用与产品说明
            </Text>
          </View>
          <Text className='profile-menu__arrow'>›</Text>
        </Button>
      </View>

      <View className='profile-signature'>
        <View className='profile-signature__mark' />
        <Text>心屿 · 一处留给情绪的安静空间</Text>
      </View>

      <Text className='profile-footnote'>
        情感陪伴不替代医疗诊断或专业心理治疗
      </Text>
    </View>
  )
}
