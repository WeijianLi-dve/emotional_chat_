import { View } from '@tarojs/components'
import './TideMark.scss'

interface TideMarkProps {
  compact?: boolean
}

export default function TideMark({ compact = false }: TideMarkProps) {
  return (
    <View className={`tide-mark ${compact ? 'tide-mark--compact' : ''}`}>
      <View className='tide-mark__sun' />
      <View className='tide-mark__wave tide-mark__wave--back' />
      <View className='tide-mark__wave tide-mark__wave--front' />
    </View>
  )
}
