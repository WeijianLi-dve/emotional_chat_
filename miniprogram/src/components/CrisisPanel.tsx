import { Button, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import type { CrisisSupport } from '../types/api'
import { isLikelyPhone } from '../utils/format'
import './CrisisPanel.scss'

interface CrisisPanelProps {
  support: CrisisSupport
  onDismiss: () => void
}

export default function CrisisPanel({
  support,
  onDismiss
}: CrisisPanelProps) {
  const resources = support.resources || []

  const call = (number: string) => {
    if (!isLikelyPhone(number)) {
      Taro.setClipboardData({ data: number })
      return
    }
    Taro.makePhoneCall({ phoneNumber: number })
  }

  return (
    <View className='crisis-panel'>
      <View className='crisis-panel__top'>
        <View>
          <Text className='crisis-panel__eyebrow'>先把安全放在这里</Text>
          <Text className='crisis-panel__title'>此刻不必一个人扛着</Text>
        </View>
        <Button className='crisis-panel__dismiss' onClick={onDismiss}>
          收起
        </Button>
      </View>
      <Text className='crisis-panel__copy'>
        如果你可能马上伤害自己或他人，请立即联系当地急救、报警，或请一位可信任的人来到你身边。
      </Text>
      {resources.length > 0 && (
        <View className='crisis-panel__resources'>
          {resources.map((resource) => (
            <Button
              key={`${resource.name}-${resource.number}`}
              className='crisis-panel__resource'
              onClick={() => call(resource.number)}
            >
              <View className='crisis-panel__resource-main'>
                <Text className='crisis-panel__resource-name'>
                  {resource.name}
                </Text>
                <Text className='crisis-panel__resource-number'>
                  {resource.number}
                </Text>
              </View>
              <Text className='crisis-panel__resource-action'>联系</Text>
            </Button>
          ))}
        </View>
      )}
    </View>
  )
}
