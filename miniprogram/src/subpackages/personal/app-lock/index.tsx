import { Button, Input, Text, View } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import TideMark from '@/components/TideMark'
import {
  ApiError,
  friendlyError,
  getAppLockStatus,
  recordConsent,
  resetAppLock,
  verifyAppLock
} from '@/services/api'
import {
  clearAuth,
  getStoredUser,
  getToken,
  saveAppLockToken
} from '@/services/storage'
import { isWechatMiniAccount } from '@/utils/auth'
import './index.scss'

export default function AppLockPage() {
  const [pin, setPin] = useState('')
  const [password, setPassword] = useState('')
  const [recovering, setRecovering] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const user = getStoredUser()
  const isWechatAccount = isWechatMiniAccount(user)

  useDidShow(() => {
    if (!getToken()) {
      routeToLogin()
      return
    }
    getAppLockStatus()
      .then((status) => {
        if (!status.enabled) {
          Taro.switchTab({ url: '/pages/chat/index' })
        }
      })
      .catch((error) => setNotice(friendlyError(error)))
  })

  const routeToLogin = () => {
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }

  const finishUnlock = async () => {
    try {
      await recordConsent('privacy_policy', '2026-12-11', true, {
        client: 'wechat_miniprogram',
        unlocked: true
      })
    } catch {
      // The app lock token is the only requirement for entering the app.
    }
    Taro.switchTab({ url: '/pages/chat/index' })
  }

  const unlock = async () => {
    if (busy || !/^\d{4,12}$/.test(pin)) {
      setNotice('请输入 4-12 位数字 PIN。')
      return
    }
    setBusy(true)
    setNotice('')
    try {
      const result = await verifyAppLock(pin)
      saveAppLockToken(result.unlock_token)
      await finishUnlock()
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 403) {
        setNotice('PIN 不正确，请重新输入。')
      } else {
        setNotice(friendlyError(error))
      }
    } finally {
      setBusy(false)
    }
  }

  const recover = async () => {
    if (busy) {
      return
    }
    setBusy(true)
    setNotice('')
    try {
      if (isWechatAccount) {
        const login = await Taro.login()
        if (!login.code) {
          throw new Error('没有获取到微信身份凭证')
        }
        await resetAppLock({ wechatCode: login.code })
      } else {
        if (!password) {
          setNotice('请输入当前登录密码。')
          return
        }
        await resetAppLock({ password })
      }
      Taro.showToast({ title: '应用锁已关闭', icon: 'none' })
      Taro.switchTab({ url: '/pages/chat/index' })
    } catch (error) {
      setNotice(friendlyError(error))
    } finally {
      setBusy(false)
    }
  }

  if (!getToken() || !user) {
    routeToLogin()
    return null
  }

  return (
    <View className='app-lock-page'>
      <View className='app-lock-orb app-lock-orb--one' />
      <View className='app-lock-orb app-lock-orb--two' />
      <View className='app-lock-card'>
        <TideMark />
        <Text className='app-lock-card__kicker'>心屿已经锁好</Text>
        <Text className='app-lock-card__title'>
          {recovering ? '验证身份并关闭应用锁' : '输入 PIN 继续'}
        </Text>
        <Text className='app-lock-card__copy'>
          {recovering
            ? isWechatAccount
              ? '重新验证微信身份后，应用锁会被关闭。'
              : '使用当前登录密码验证身份后，应用锁会被关闭。'
            : '你的对话和记录只在解锁后显示。'}
        </Text>

        {recovering ? (
          isWechatAccount ? (
            <Button
              className='app-lock-card__submit'
              loading={busy}
              disabled={busy}
              onClick={() => void recover()}
            >
              验证微信身份
            </Button>
          ) : (
            <>
              <Input
                className='app-lock-card__input'
                password
                value={password}
                maxlength={128}
                placeholder='输入当前登录密码'
                onInput={(event) => setPassword(event.detail.value)}
                onConfirm={() => void recover()}
              />
              <Button
                className='app-lock-card__submit'
                loading={busy}
                disabled={busy}
                onClick={() => void recover()}
              >
                验证并关闭应用锁
              </Button>
            </>
          )
        ) : (
          <>
            <Input
              className='app-lock-card__pin'
              type='number'
              password
              value={pin}
              maxlength={12}
              placeholder='输入 PIN'
              onInput={(event) => setPin(event.detail.value)}
              onConfirm={() => void unlock()}
            />
            <Button
              className='app-lock-card__submit'
              loading={busy}
              disabled={busy}
              onClick={() => void unlock()}
            >
              解锁心屿
            </Button>
          </>
        )}

        {notice && <Text className='app-lock-card__notice'>{notice}</Text>}

        <Button
          className='app-lock-card__link'
          onClick={() => {
            setRecovering((current) => !current)
            setNotice('')
          }}
        >
          {recovering ? '返回 PIN 解锁' : '忘记 PIN'}
        </Button>

        <Button
          className='app-lock-card__logout'
          onClick={routeToLogin}
        >
          退出当前账号
        </Button>
      </View>
    </View>
  )
}
