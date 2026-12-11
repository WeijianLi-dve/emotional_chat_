import { Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { splitLinkText } from '../utils/links'
import './ExternalLinkText.scss'

interface ExternalLinkTextProps {
  text: string
  className?: string
  linkClassName?: string
  userSelect?: boolean
}

export default function ExternalLinkText({
  text,
  className = '',
  linkClassName = '',
  userSelect = true
}: ExternalLinkTextProps) {
  const openLink = async (
    event: { stopPropagation?: () => void },
    url: string
  ) => {
    event.stopPropagation?.()
    try {
      await Taro.navigateTo({
        url: `/pages/webview/index?url=${encodeURIComponent(url)}`
      })
    } catch {
      const result = await Taro.showModal({
        title: '网页暂时无法打开',
        content:
          '当前链接未能打开。可以复制链接后，在微信聊天中发送并点击打开。',
        confirmText: '复制链接',
        confirmColor: '#2F655B'
      })
      if (result.confirm) {
        await Taro.setClipboardData({ data: url })
      }
    }
  }

  return (
    <Text
      userSelect={userSelect}
      className={`external-link-text ${className}`.trim()}
    >
      {splitLinkText(text).map((segment, index) =>
        segment.url ? (
          <Text
            key={`${segment.url}-${index}`}
            userSelect={userSelect}
            className={`external-link-anchor ${linkClassName}`.trim()}
            onClick={(event) => void openLink(event, segment.url || '')}
          >
            {segment.text}
          </Text>
        ) : (
          segment.text
        )
      )}
    </Text>
  )
}
