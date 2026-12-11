import { Button, Input, Switch, Text, View } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import {
  ApiError,
  changePassword,
  configureAppLock,
  currentUser,
  friendlyError,
  getAppLockStatus,
  getMe,
  verifyAppLock
} from '@/services/api'
import {
  clearAuth,
  getToken,
  saveAppLockToken
} from '@/services/storage'
import type { AppLockStatus, AuthUser } from '@/types/api'
import { isWechatMiniAccount } from '@/utils/auth'
import './index.scss'

export default function SecurityPage() {
  const [user, setUser] = useState<AuthUser | null>(currentUser)
  const [lockStatus, setLockStatus] = useState<AppLockStatus | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [newPin, setNewPin] = useState('')
  const [currentPin, setCurrentPin] = useState('')
  const [autoLockMinutes, setAutoLockMinutes] = useState(5)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingLock, setSavingLock] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [notice, setNotice] = useState('')
  const isWechatAccount = isWechatMiniAccount(user)

  const routeToLogin = () => {
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }

  const load = async () => {
    if (!getToken()) {
      routeToLogin()
      return
    }
    try {
      const [status, latestUser] = await Promise.all([
        getAppLockStatus(),
        getMe()
      ])
      setUser(latestUser)
      setLockStatus(status)
      setEnabled(status.enabled)
      setAutoLockMinutes(status.auto_lock_minutes || 5)
    } catch (error) {
      setNotice(friendlyError(error))
    }
  }

  useDidShow(() => {
    void load()
  })

  const saveLock = async () => {
    if (savingLock || !lockStatus) {
      return
    }
    if (enabled && !lockStatus.has_pin && !/^\d{4,12}$/.test(newPin)) {
      setNotice('首次启用需要设置 4-12 位数字 PIN。')
      return
    }
    if (newPin && !/^\d{4,12}$/.test(newPin)) {
      setNotice('新 PIN 必须是 4-12 位数字。')
      return
    }
    if (lockStatus.enabled && !enabled && !currentPin) {
      setNotice('关闭应用锁前请输入当前 PIN。')
      return
    }
    setSavingLock(true)
    setNotice('')
    try {
      const status = await configureAppLock({
        enabled,
        pin: newPin,
        biometricEnabled: false,
        autoLockMinutes,
        currentPin
      })
      setLockStatus(status)
      setEnabled(status.enabled)
      setNewPin('')
      if (status.enabled && (newPin || currentPin)) {
        const verified = await verifyAppLock(newPin || currentPin)
        saveAppLockToken(verified.unlock_token)
      }
      setCurrentPin('')
      Taro.showToast({ title: '应用锁设置已保存', icon: 'none' })
    } catch (error) {
      setNotice(friendlyError(error))
    } finally {
      setSavingLock(false)
    }
  }

  const submitPassword = async () => {
    if (savingPassword) {
      return
    }
    if (isWechatAccount) {
      setNotice('微信一键登录账号无需设置密码。')
      return
    }
    if (!currentPassword || newPassword.length < 8) {
      setNotice('请输入当前密码，新密码至少 8 位。')
      return
    }
    if (newPassword !== confirmPassword) {
      setNotice('两次输入的新密码不一致。')
      return
    }
    setSavingPassword(true)
    setNotice('')
    try {
      await changePassword(currentPassword, newPassword)
      await Taro.showModal({
        title: '密码已修改',
        content: '其他设备已退出，请使用新密码重新登录。',
        showCancel: false,
        confirmText: '去登录'
      })
      routeToLogin()
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        setNotice('当前密码不正确。')
      } else {
        setNotice(friendlyError(error))
      }
    } finally {
      setSavingPassword(false)
    }
  }

  return (
    <View className='security-page'>
      <View className='security-heading'>
        <Text className='security-heading__kicker'>保护的不只是账号，也是你愿意说出口的部分</Text>
        <Text className='security-heading__title'>账号安全</Text>
        <Text className='security-heading__copy'>
          应用锁用于防止他人直接看到小程序内容，不会改变服务端的安全边界。
        </Text>
      </View>

      {notice && (
        <View className='security-notice'>
          <Text>{notice}</Text>
          <Button onClick={() => setNotice('')}>知道了</Button>
        </View>
      )}

      <View className='security-card'>
        <View className='security-card__top'>
          <View>
            <Text className='security-card__label'>隐私保护</Text>
            <Text className='security-card__title'>应用锁</Text>
          </View>
          <Switch
            checked={enabled}
            color='#3F7469'
            onChange={(event) => setEnabled(event.detail.value)}
          />
        </View>
        <Text className='security-card__copy'>
          {lockStatus?.enabled
            ? `已开启，${autoLockMinutes} 分钟后自动重新锁定。`
            : '开启后，每次重新进入都需要输入 PIN。'}
        </Text>

        {enabled && (
          <>
            <Text className='security-field__label'>
              {lockStatus?.has_pin ? '修改 PIN（可留空）' : '设置 PIN'}
            </Text>
            <Input
              className='security-field__input'
              type='number'
              password
              value={newPin}
              maxlength={12}
              placeholder='4-12 位数字'
              onInput={(event) => setNewPin(event.detail.value)}
            />
          </>
        )}

        {lockStatus?.enabled && (
          <>
            <Text className='security-field__label'>
              {enabled ? '当前 PIN（修改或刷新解锁时需要）' : '当前 PIN'}
            </Text>
            <Input
              className='security-field__input'
              type='number'
              password
              value={currentPin}
              maxlength={12}
              placeholder='输入当前 PIN'
              onInput={(event) => setCurrentPin(event.detail.value)}
            />
          </>
        )}

        <Text className='security-field__label'>自动锁定时间</Text>
        <View className='security-options'>
          {[5, 15, 30, 60].map((minutes) => (
            <Button
              key={minutes}
              className={`security-option ${
                autoLockMinutes === minutes
                  ? 'security-option--active'
                  : ''
              }`}
              onClick={() => setAutoLockMinutes(minutes)}
            >
              {minutes} 分钟
            </Button>
          ))}
        </View>
        <Button
          className='security-card__submit'
          loading={savingLock}
          disabled={savingLock}
          onClick={() => void saveLock()}
        >
          保存应用锁设置
        </Button>
      </View>

      <View className='security-card'>
        <Text className='security-card__label'>登录保护</Text>
        <Text className='security-card__title'>账号状态</Text>
        <View className='security-status'>
          <Text>
            {isWechatAccount
              ? '微信身份关联'
              : '心屿账号密码'}
          </Text>
          <Text>{user?.mfa_enabled ? '已开启二次验证' : '未开启二次验证'}</Text>
        </View>
        <Text className='security-card__copy'>
          登录令牌会自动续期；退出、修改密码或账号被停用后，其他旧令牌会失效。
        </Text>
      </View>

      {!isWechatAccount && (
        <View className='security-card'>
          <Text className='security-card__label'>登录密码</Text>
          <Text className='security-card__title'>修改密码</Text>
          <Text className='security-field__label'>当前密码</Text>
          <Input
            className='security-field__input'
            password
            value={currentPassword}
            maxlength={128}
            onInput={(event) => setCurrentPassword(event.detail.value)}
          />
          <Text className='security-field__label'>新密码</Text>
          <Input
            className='security-field__input'
            password
            value={newPassword}
            maxlength={128}
            placeholder='至少 8 个字符'
            onInput={(event) => setNewPassword(event.detail.value)}
          />
          <Text className='security-field__label'>再次输入新密码</Text>
          <Input
            className='security-field__input'
            password
            value={confirmPassword}
            maxlength={128}
            onInput={(event) => setConfirmPassword(event.detail.value)}
          />
          <Button
            className='security-card__submit security-card__submit--secondary'
            loading={savingPassword}
            disabled={savingPassword}
            onClick={() => void submitPassword()}
          >
            修改登录密码
          </Button>
        </View>
      )}

      <Text className='security-footnote'>
        如果忘记 PIN，可以在解锁页重新验证登录身份并关闭应用锁。
      </Text>
    </View>
  )
}
