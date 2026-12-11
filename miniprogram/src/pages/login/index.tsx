import { Button, Input, Text, View } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import PrivacySheet from '../../components/PrivacySheet'
import TideMark from '../../components/TideMark'
import {
  ApiError,
  friendlyError,
  login,
  register,
  wechatLogin
} from '../../services/api'
import { getToken } from '../../services/storage'
import './index.scss'

type AuthMode = 'login' | 'register'

export default function LoginPage() {
  const [mode, setMode] = useState<AuthMode>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [wechatSubmitting, setWechatSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [privacyVisible, setPrivacyVisible] = useState(false)

  useDidShow(() => {
    if (getToken()) {
      Taro.switchTab({ url: '/pages/chat/index' })
    }
  })

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode)
    setError('')
  }

  const submit = async () => {
    const normalizedUsername = username.trim()
    if (!normalizedUsername || !password) {
      setError('请填写账号和密码。')
      return
    }
    if (mode === 'register' && password.length < 8) {
      setError('注册密码至少需要 8 位。')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      if (mode === 'login') {
        await login(normalizedUsername, password)
      } else {
        await register(normalizedUsername, password)
      }
      Taro.switchTab({ url: '/pages/chat/index' })
    } catch (submitError) {
      if (
        submitError instanceof ApiError &&
        submitError.statusCode === 423
      ) {
        setError('账号启用了应用锁，请先在 Web 端解锁或关闭后使用。')
      } else {
        setError(friendlyError(submitError))
      }
    } finally {
      setSubmitting(false)
    }
  }

  const submitWechat = async () => {
    if (wechatSubmitting || submitting) {
      return
    }
    setWechatSubmitting(true)
    setError('')
    try {
      const loginResult = await Taro.login()
      if (!loginResult.code) {
        setError('没有获取到微信登录凭证，请重试。')
        return
      }
      await wechatLogin(loginResult.code)
      Taro.switchTab({ url: '/pages/chat/index' })
    } catch (loginError) {
      setError(friendlyError(loginError))
    } finally {
      setWechatSubmitting(false)
    }
  }

  return (
    <View className='login-page'>
      <View className='login-orbit login-orbit--one' />
      <View className='login-orbit login-orbit--two' />

      <View className='login-brand'>
        <TideMark />
        <Text className='login-brand__title'>心屿</Text>
        <Text className='login-brand__copy'>
          一座留给情绪的安静小岛。
        </Text>
      </View>

      <View className='login-card'>
        <View className='login-card__modes'>
          <Button
            className={`login-card__mode ${
              mode === 'login' ? 'login-card__mode--active' : ''
            }`}
            onClick={() => switchMode('login')}
          >
            登录
          </Button>
          <Button
            className={`login-card__mode ${
              mode === 'register' ? 'login-card__mode--active' : ''
            }`}
            onClick={() => switchMode('register')}
          >
            注册
          </Button>
        </View>

        <Text className='login-card__title'>
          {mode === 'login' ? '回来就好' : '从一句话开始'}
        </Text>
        <Text className='login-card__note'>
          可以直接微信登录，也可以继续使用心屿账号。
        </Text>

        <Button
          className='login-card__wechat'
          loading={wechatSubmitting}
          disabled={wechatSubmitting || submitting}
          onClick={() => void submitWechat()}
        >
          微信一键登录
        </Button>
        <View className='login-card__divider'>
          <View />
          <Text>或使用账号</Text>
          <View />
        </View>

        <View className='login-field'>
          <Text className='login-field__label'>账号</Text>
          <Input
            className='login-field__input'
            value={username}
            maxlength={80}
            placeholder='输入用户名'
            placeholderClass='login-field__placeholder'
            onInput={(event) => setUsername(event.detail.value)}
          />
        </View>
        <View className='login-field'>
          <Text className='login-field__label'>密码</Text>
          <Input
            className='login-field__input'
            value={password}
            password
            maxlength={128}
            placeholder={
              mode === 'register' ? '至少 8 位' : '输入密码'
            }
            placeholderClass='login-field__placeholder'
            onInput={(event) => setPassword(event.detail.value)}
            onConfirm={() => void submit()}
          />
        </View>

        {error && <Text className='login-card__error'>{error}</Text>}

        <Button
          className={`login-card__submit ${
            submitting ? 'login-card__submit--busy' : ''
          }`}
          loading={submitting}
          disabled={submitting}
          onClick={() => void submit()}
        >
          {mode === 'login' ? '进入心屿' : '创建账号'}
        </Button>

        <View className='login-card__privacy'>
          <Text>继续前请了解</Text>
          <Button
            className='login-card__privacy-link'
            onClick={() => setPrivacyVisible(true)}
          >
            隐私与使用说明
          </Button>
          <Text>。心屿不提供医疗诊断或治疗。</Text>
        </View>
      </View>

      <PrivacySheet
        visible={privacyVisible}
        onClose={() => setPrivacyVisible(false)}
      />
    </View>
  )
}
