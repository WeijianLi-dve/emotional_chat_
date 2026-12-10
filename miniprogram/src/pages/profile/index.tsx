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
  getMe
} from '../../services/api'
import {
  clearAuth,
  getPreferences,
  getToken
} from '../../services/storage'
import type { AuthUser, AppPreferences } from '../../types/api'
import { conversationModeLabel } from '../../utils/format'
import './index.scss'

export default function ProfilePage() {
  const [user, setUser] = useState<AuthUser | null>(currentUser)
  const [preferences, setLocalPreferences] = useState<AppPreferences>(
    getPreferences
  )
  const [notice, setNotice] = useState('')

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
    try {
      setUser(await getMe())
      setNotice('')
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        routeToLogin()
        return
      }
      setNotice(friendlyError(error))
    } finally {
      Taro.stopPullDownRefresh()
    }
  }

  useDidShow(() => {
    void load()
  })

  usePullDownRefresh(() => {
    void load()
  })

  const initial = (user?.username || '心').slice(0, 1)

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

      <View className='profile-section-heading'>
        <Text className='profile-section-heading__title'>我的空间</Text>
        <Text className='profile-section-heading__hint'>按你的节奏陪伴</Text>
      </View>

      <View className='profile-quick'>
        <Button
          className='profile-quick__card profile-quick__card--preference'
          hoverClass='profile-quick__card--pressed'
          onClick={() => Taro.navigateTo({ url: '/pages/preferences/index' })}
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
          onClick={() => Taro.navigateTo({ url: '/pages/memory/index' })}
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

      <View className='profile-panel'>
        <Button
          className='profile-menu'
          hoverClass='profile-menu--pressed'
          onClick={() => Taro.navigateTo({ url: '/pages/settings/index' })}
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
