import { Button, ScrollView, Text, View } from '@tarojs/components'
import { useEffect, useState } from 'react'
import './PrivacySheet.scss'

interface PrivacySheetProps {
  visible: boolean
  onClose: () => void
}

type SheetPhase = 'closed' | 'opening' | 'open' | 'closing'

export default function PrivacySheet({
  visible,
  onClose
}: PrivacySheetProps) {
  const [phase, setPhase] = useState<SheetPhase>(
    visible ? 'opening' : 'closed'
  )

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    if (visible) {
      setPhase((current) => (current === 'open' ? 'open' : 'opening'))
      timer = setTimeout(() => setPhase('open'), 20)
    } else {
      setPhase((current) => (current === 'closed' ? 'closed' : 'closing'))
      timer = setTimeout(() => setPhase('closed'), 280)
    }
    return () => {
      if (timer) {
        clearTimeout(timer)
      }
    }
  }, [visible])

  if (phase === 'closed') {
    return null
  }

  return (
    <View className={`privacy-sheet privacy-sheet--${phase}`} catchMove>
      <View className='privacy-sheet__backdrop' onClick={onClose} />
      <View className='privacy-sheet__panel'>
        <View className='privacy-sheet__handle' />
        <View className='privacy-sheet__heading'>
          <View>
            <Text className='privacy-sheet__title'>隐私与使用说明</Text>
            <Text className='privacy-sheet__subtitle'>
              说清楚数据如何使用，也保留你的选择。
            </Text>
          </View>
          <Button className='privacy-sheet__close' onClick={onClose}>
            关闭
          </Button>
        </View>
        <ScrollView scrollY className='privacy-sheet__content'>
          <View className='privacy-sheet__section'>
            <Text className='privacy-sheet__section-title'>这是什么</Text>
            <Text className='privacy-sheet__paragraph'>
              心屿提供情感陪伴和对话式支持，不是医疗机构，也不提供诊断、处方或治疗结论。
              如果你或身边的人正面临立即危险，请优先联系当地急救、报警或身边可信任的人。
            </Text>
          </View>
          <View className='privacy-sheet__section'>
            <Text className='privacy-sheet__section-title'>对话数据</Text>
            <Text className='privacy-sheet__paragraph'>
              对话与会话记录按账号隔离。开启长期记忆时，系统可能从对话中提取对你的理解，
              用于后续对话。你可以在“我的”中关闭后续记忆使用，或清除已有长期记忆。
            </Text>
          </View>
          <View className='privacy-sheet__section'>
            <Text className='privacy-sheet__section-title'>账号与设备</Text>
            <Text className='privacy-sheet__paragraph'>
              你可以使用心屿账号，或在配置完成后使用微信一键登录。
              微信登录只使用登录标识关联当前个人账号，不读取微信昵称、头像或通讯录。
              短期登录令牌与轮换刷新令牌保存在微信小程序本地存储中，退出登录后会清除本机凭证。
            </Text>
          </View>
          <View className='privacy-sheet__section'>
            <Text className='privacy-sheet__section-title'>数据控制</Text>
            <Text className='privacy-sheet__paragraph'>
              你可以在“数据与账号”中导出当前账号数据，或验证身份后永久注销账号。
              导出文件可能包含敏感内容，请只保存在你信任的位置。
            </Text>
          </View>
          <View className='privacy-sheet__section'>
            <Text className='privacy-sheet__section-title'>语音输入</Text>
            <Text className='privacy-sheet__paragraph'>
              只有在你主动点击语音按钮并允许麦克风权限后才开始录音。
              录音会上传到心屿后端用于转成文字，转写结束后临时文件会被删除。
              不使用语音输入时不会在后台持续录音。
            </Text>
          </View>
          <View className='privacy-sheet__section'>
            <Text className='privacy-sheet__section-title'>安全边界</Text>
            <Text className='privacy-sheet__paragraph'>
              危机识别与安全兜底由服务端持续执行。小程序不提供医疗建议，也不会替代专业人士的判断。
            </Text>
          </View>
        </ScrollView>
      </View>
    </View>
  )
}
