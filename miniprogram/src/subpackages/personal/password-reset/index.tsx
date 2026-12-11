import { Button, Input, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useState } from 'react'
import {
  confirmPasswordReset,
  friendlyError,
  requestPasswordReset
} from '@/services/api'
import './index.scss'

export default function PasswordResetPage() {
  const [step, setStep] = useState<'request' | 'confirm'>('request')
  const [account, setAccount] = useState('')
  const [token, setToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const requestReset = async () => {
    if (!account.trim() || busy) {
      return
    }
    setBusy(true)
    setNotice('')
    try {
      const result = await requestPasswordReset(account)
      setToken(result.reset_token || '')
      setStep('confirm')
      setNotice(
        result.reset_token
          ? '已生成重置凭证。请继续设置新密码。'
          : result.delivery_succeeded
            ? '重置凭证已发送到已绑定邮箱，请查收后继续。'
            : '如果账号存在，请通过已绑定的联系方式获取重置凭证。'
      )
    } catch (error) {
      setNotice(friendlyError(error))
    } finally {
      setBusy(false)
    }
  }

  const submitReset = async () => {
    if (busy) {
      return
    }
    if (!token.trim()) {
      setNotice('请输入重置令牌。')
      return
    }
    if (newPassword.length < 8) {
      setNotice('新密码至少需要 8 个字符。')
      return
    }
    if (newPassword !== confirmation) {
      setNotice('两次输入的新密码不一致。')
      return
    }
    setBusy(true)
    setNotice('')
    try {
      const result = await confirmPasswordReset(token, newPassword)
      await Taro.showModal({
        title: '密码已重置',
        content: '请使用新密码重新登录。历史对话仍会保留在账号中。',
        showCancel: false,
        confirmText: '去登录'
      })
      Taro.reLaunch({ url: '/pages/login/index' })
      setNotice(result.message)
    } catch (error) {
      setNotice(friendlyError(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View className='reset-page'>
      <View className='reset-heading'>
        <Text className='reset-heading__kicker'>回到只属于你的账号</Text>
        <Text className='reset-heading__title'>找回密码</Text>
        <Text className='reset-heading__copy'>
          密码重置后会退出其他设备，但不会删除你的对话和记录。
        </Text>
      </View>

      <View className='reset-card'>
        {step === 'request' ? (
          <>
            <Text className='reset-card__label'>账号或已绑定邮箱</Text>
            <Input
              className='reset-card__input'
              value={account}
              maxlength={255}
              placeholder='输入用户名或邮箱'
              onInput={(event) => setAccount(event.detail.value)}
              onConfirm={() => void requestReset()}
            />
            <Button
              className='reset-card__submit'
              loading={busy}
              disabled={busy || !account.trim()}
              onClick={() => void requestReset()}
            >
              获取重置凭证
            </Button>
          </>
        ) : (
          <>
            <Text className='reset-card__label'>重置令牌</Text>
            <Input
              className='reset-card__input'
              value={token}
              maxlength={300}
              placeholder='输入从邮件或支持人员处获得的令牌'
              onInput={(event) => setToken(event.detail.value)}
            />
            <Text className='reset-card__label'>新密码</Text>
            <Input
              className='reset-card__input'
              value={newPassword}
              password
              maxlength={128}
              placeholder='至少 8 个字符'
              onInput={(event) => setNewPassword(event.detail.value)}
            />
            <Text className='reset-card__label'>再次输入新密码</Text>
            <Input
              className='reset-card__input'
              value={confirmation}
              password
              maxlength={128}
              placeholder='确认新密码'
              onInput={(event) => setConfirmation(event.detail.value)}
              onConfirm={() => void submitReset()}
            />
            <Button
              className='reset-card__submit'
              loading={busy}
              disabled={busy}
              onClick={() => void submitReset()}
            >
              设置新密码
            </Button>
            <Button
              className='reset-card__back'
              onClick={() => {
                setStep('request')
                setNotice('')
              }}
            >
              重新输入账号
            </Button>
          </>
        )}
        {notice && <Text className='reset-card__notice'>{notice}</Text>}
      </View>
    </View>
  )
}
