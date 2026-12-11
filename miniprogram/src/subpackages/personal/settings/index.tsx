import { Button, Text, View } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import PrivacySheet from '@/components/PrivacySheet'
import {
  ApiError,
  currentUser,
  friendlyError,
  getMe,
  logout
} from '@/services/api'
import { clearAuth, getToken } from '@/services/storage'
import type { AuthUser } from '@/types/api'
import './index.scss'

export default function SettingsPage() {
  const [user, setUser] = useState<AuthUser | null>(currentUser)
  const [privacyVisible, setPrivacyVisible] = useState(false)
  const [notice, setNotice] = useState('')

  const routeToLogin = () => {
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }

  useDidShow(() => {
    if (!getToken()) {
      routeToLogin()
      return
    }
    getMe()
      .then(setUser)
      .catch((error) => {
        if (error instanceof ApiError && error.statusCode === 401) {
          routeToLogin()
        } else {
          setNotice(friendlyError(error))
        }
      })
  })

  const signOut = async () => {
    const confirmation = await Taro.showModal({
      title: '退出登录？',
      content: '本机登录凭证会被清除，对话记录仍保留在账号中。',
      confirmText: '退出',
      confirmColor: '#7A5A51'
    })
    if (!confirmation.confirm) {
      return
    }
    try {
      await logout()
    } catch {
      clearAuth()
    } finally {
      Taro.reLaunch({ url: '/pages/login/index' })
    }
  }

  return (
    <View className='settings-page'>
      <View className='settings-heading'>
        <Text className='settings-heading__kicker'>保留控制权，也保留边界</Text>
        <Text className='settings-heading__title'>设置与隐私</Text>
      </View>

      {notice && (
        <View className='settings-notice'>
          <Text>{notice}</Text>
          <Button
            className='settings-notice__close'
            onClick={() => setNotice('')}
          >
            知道了
          </Button>
        </View>
      )}

      <View className='settings-section'>
        <Text className='settings-section__label'>账号</Text>
        <View className='settings-account'>
          <View className='settings-account__avatar'>
            {(user?.username || '心').slice(0, 1)}
          </View>
          <View className='settings-account__main'>
            <Text className='settings-account__name'>
              {user?.username || '心屿用户'}
            </Text>
            <Text className='settings-account__status'>当前登录账号</Text>
          </View>
          <View className='settings-account__dot' />
        </View>
      </View>

      <View className='settings-section'>
        <Text className='settings-section__label'>关于使用</Text>
        <View className='settings-list'>
          <Button
            className='settings-row'
            hoverClass='settings-row--pressed'
            onClick={() =>
              Taro.navigateTo({
                url: '/subpackages/personal/security/index'
              })
            }
          >
            <View className='settings-row__mark settings-row__mark--shield'>
              <View />
            </View>
            <View className='settings-row__main'>
              <Text className='settings-row__title'>账号安全</Text>
              <Text className='settings-row__copy'>
                应用锁、登录密码与自动续期
              </Text>
            </View>
            <Text className='settings-row__arrow'>›</Text>
          </Button>
          <Button
            className='settings-row'
            hoverClass='settings-row--pressed'
            onClick={() =>
              Taro.navigateTo({
                url: '/subpackages/personal/data-privacy/index'
              })
            }
          >
            <View className='settings-row__mark settings-row__mark--info'>
              <Text>导</Text>
            </View>
            <View className='settings-row__main'>
              <Text className='settings-row__title'>数据与账号</Text>
              <Text className='settings-row__copy'>
                导出个人数据或永久注销账号
              </Text>
            </View>
            <Text className='settings-row__arrow'>›</Text>
          </Button>
          <Button
            className='settings-row'
            hoverClass='settings-row--pressed'
            onClick={() => setPrivacyVisible(true)}
          >
            <View className='settings-row__mark settings-row__mark--shield'>
              <View />
            </View>
            <View className='settings-row__main'>
              <Text className='settings-row__title'>隐私与使用说明</Text>
              <Text className='settings-row__copy'>
                数据如何使用，以及心屿的能力边界
              </Text>
            </View>
            <Text className='settings-row__arrow'>›</Text>
          </Button>

          <View className='settings-row settings-row--static'>
            <View className='settings-row__mark settings-row__mark--info'>
              <Text>i</Text>
            </View>
            <View className='settings-row__main'>
              <Text className='settings-row__title'>关于心屿</Text>
              <Text className='settings-row__copy'>情感陪伴，不替代专业服务</Text>
            </View>
            <Text className='settings-row__value'>v0.3.0</Text>
          </View>
        </View>
      </View>

      <View className='settings-section'>
        <Text className='settings-section__label'>账号操作</Text>
        <View className='settings-signout-card'>
          <Text className='settings-signout-card__copy'>
            退出只会清除本机登录凭证，云端对话和记忆仍保留在账号中。
          </Text>
          <Button
            className='settings-signout'
            hoverClass='settings-signout--pressed'
            onClick={() => void signOut()}
          >
            退出当前账号
          </Button>
        </View>
      </View>

      <Text className='settings-footnote'>
        危机安全始终优先于回复风格和模型偏好。
      </Text>

      <PrivacySheet
        visible={privacyVisible}
        onClose={() => setPrivacyVisible(false)}
      />
    </View>
  )
}
