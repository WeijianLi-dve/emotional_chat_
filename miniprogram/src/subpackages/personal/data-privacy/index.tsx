import { Button, Input, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useState } from 'react'
import {
  currentUser,
  deleteCurrentAccount,
  downloadAccountData,
  friendlyError
} from '@/services/api'
import { clearAuth } from '@/services/storage'
import { isWechatMiniAccount } from '@/utils/auth'
import { shareOrCopyExport } from '@/utils/fileExport'
import './index.scss'

export default function DataPrivacyPage() {
  const user = currentUser()
  const [confirmUsername, setConfirmUsername] = useState('')
  const [password, setPassword] = useState('')
  const [exporting, setExporting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [notice, setNotice] = useState('')
  const isWechatAccount = isWechatMiniAccount(user)

  const exportData = async () => {
    if (exporting) {
      return
    }
    setExporting(true)
    setNotice('')
    Taro.showLoading({ title: '正在打包数据', mask: true })
    try {
      const file = await downloadAccountData()
      const mode = await shareOrCopyExport(file)
      setNotice(
        mode === 'shared'
          ? '已打开系统分享。请选择保存到电脑或发送给自己。'
          : '数据内容已复制。数据较多时建议使用微信开发者工具或 Web 端导出。'
      )
    } catch (error) {
      setNotice(friendlyError(error))
    } finally {
      Taro.hideLoading()
      setExporting(false)
    }
  }

  const deleteAccount = async () => {
    if (!user || deleting) {
      return
    }
    if (confirmUsername.trim().toLowerCase() !== user.username.toLowerCase()) {
      setNotice('请输入完整用户名以确认注销。')
      return
    }
    const confirmation = await Taro.showModal({
      title: '永久注销账号？',
      content:
        '账号、对话、记忆、情绪记录和安全计划都会被删除，且无法恢复。建议先导出个人数据。',
      confirmText: '继续注销',
      confirmColor: '#A35449'
    })
    if (!confirmation.confirm) {
      return
    }
    const secondConfirmation = await Taro.showModal({
      title: '最后确认',
      content: '注销完成后，本机会退出登录，原账号无法恢复。',
      confirmText: '确认注销',
      confirmColor: '#A35449'
    })
    if (!secondConfirmation.confirm) {
      return
    }
    setDeleting(true)
    setNotice('')
    try {
      if (isWechatAccount) {
        const login = await Taro.login()
        if (!login.code) {
          throw new Error('没有获取到微信身份凭证')
        }
        await deleteCurrentAccount({
          confirmUsername,
          wechatCode: login.code
        })
      } else {
        if (!password) {
          setNotice('请输入当前登录密码。')
          return
        }
        await deleteCurrentAccount({
          confirmUsername,
          password
        })
      }
      clearAuth()
      await Taro.showModal({
        title: '账号已注销',
        content: '相关数据已经进入删除流程。谢谢你曾在这里照顾过自己。',
        showCancel: false,
        confirmText: '完成'
      })
      Taro.reLaunch({ url: '/pages/login/index' })
    } catch (error) {
      setNotice(friendlyError(error))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <View className='data-page'>
      <View className='data-heading'>
        <Text className='data-heading__kicker'>你的数据，由你决定带走还是删除</Text>
        <Text className='data-heading__title'>数据与账号</Text>
        <Text className='data-heading__copy'>
          导出和注销都需要经过身份验证。注销操作不可撤销。
        </Text>
      </View>

      {notice && (
        <View className='data-notice'>
          <Text>{notice}</Text>
          <Button onClick={() => setNotice('')}>知道了</Button>
        </View>
      )}

      <View className='data-card'>
        <Text className='data-card__label'>数据可携带</Text>
        <Text className='data-card__title'>导出我的数据</Text>
        <Text className='data-card__copy'>
          包含账号基础信息、对话消息、情绪记录、成长计划、记忆、收藏、安全计划等当前账号数据。
        </Text>
        <Button
          className='data-card__submit'
          loading={exporting}
          disabled={exporting}
          onClick={() => void exportData()}
        >
          打包并导出
        </Button>
      </View>

      <View className='data-card data-card--danger'>
        <Text className='data-card__label'>不可撤销</Text>
        <Text className='data-card__title'>永久注销账号</Text>
        <Text className='data-card__copy'>
          注销后，账号、会话、长期记忆、情绪与成长记录、安全计划、收藏和附件都会按隐私流程删除。
        </Text>
        <Text className='data-field__label'>输入用户名确认</Text>
        <Input
          className='data-field__input'
          value={confirmUsername}
          maxlength={100}
          placeholder={user?.username || '当前用户名'}
          onInput={(event) => setConfirmUsername(event.detail.value)}
        />
        {!isWechatAccount && (
          <>
            <Text className='data-field__label'>当前登录密码</Text>
            <Input
              className='data-field__input'
              password
              value={password}
              maxlength={128}
              placeholder='用于验证身份'
              onInput={(event) => setPassword(event.detail.value)}
            />
          </>
        )}
        <Button
          className='data-card__delete'
          loading={deleting}
          disabled={deleting}
          onClick={() => void deleteAccount()}
        >
          {isWechatAccount
            ? '验证微信身份并注销'
            : '验证密码并注销'}
        </Button>
      </View>

      <Text className='data-footnote'>
        若导出文件包含敏感内容，请只保存在你信任的设备或位置。
      </Text>
    </View>
  )
}
