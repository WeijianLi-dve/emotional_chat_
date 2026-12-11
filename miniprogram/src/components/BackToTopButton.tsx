import { Button, Text, View } from '@tarojs/components'
import './BackToTopButton.scss'

interface BackToTopButtonProps {
  visible: boolean
  onClick: () => void
}

export default function BackToTopButton({
  visible,
  onClick
}: BackToTopButtonProps) {
  if (!visible) {
    return null
  }
  return (
    <Button
      className='back-to-top'
      hoverClass='back-to-top--pressed'
      ariaLabel='回到页面顶部'
      onClick={onClick}
    >
      <View className='back-to-top__icon' />
      <Text className='back-to-top__label'>顶部</Text>
    </Button>
  )
}
