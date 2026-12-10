import { Button, RichText, Text, View } from '@tarojs/components'
import Taro from '@tarojs/taro'
import type { ChatMessage } from '../types/api'
import { emotionLabel } from '../utils/format'
import { markdownToRichText } from '../utils/markdown'
import './MessageBubble.scss'

interface MessageBubbleProps {
  id?: string
  message: ChatMessage
  showFeedback: boolean
  feedbackSent?: 'positive' | 'negative'
  onFeedback: (kind: 'positive' | 'negative') => void
  canRetry?: boolean
  onRetry?: () => void
  canResume?: boolean
  onResume?: () => void
}

export default function MessageBubble({
  id,
  message,
  showFeedback,
  feedbackSent,
  onFeedback,
  canRetry = false,
  onRetry,
  canResume = false,
  onResume
}: MessageBubbleProps) {
  const copyContent = async () => {
    const text = message.content.trim()
    if (!text) {
      return
    }
    try {
      await Taro.setClipboardData({ data: text })
    } catch {
      Taro.showToast({ title: '复制失败，请长按文字选择', icon: 'none' })
    }
  }

  if (message.role === 'user') {
    return (
      <View id={id} className='message message--user'>
        <View className='message__user-block'>
          <View className='message__user-bubble'>
            <Text userSelect className='message__user-text'>
              {message.content}
            </Text>
          </View>
          {message.content.trim() && (
            <View className='message__user-tools'>
              <Button
                className='message__copy message__copy--light'
                onClick={() => void copyContent()}
              >
                复制
              </Button>
            </View>
          )}
        </View>
      </View>
    )
  }

  const meta = emotionLabel(message.emotion)
  const emptyStreaming = message.streaming && !message.content
  const showContinue =
    canResume &&
    Boolean(message.error || message.stopped) &&
    Boolean(message.content.trim())
  const showRetry =
    canRetry &&
    Boolean(message.error || message.stopped) &&
    (!showContinue || Boolean(message.error))

  return (
    <View id={id} className='message message--assistant'>
      <View className='message__speaker-line'>
        <View className='message__avatar'>屿</View>
        <Text className='message__speaker'>心屿</Text>
        {meta && !message.streaming && (
          <Text className='message__emotion'>{meta}</Text>
        )}
      </View>
      <View
        className={`message__assistant-bubble ${
          message.error ? 'message__assistant-bubble--error' : ''
        }`}
      >
        {emptyStreaming ? (
          <View className='message__typing'>
            <View />
            <View />
            <View />
          </View>
        ) : (
          <RichText
            nodes={markdownToRichText(message.content)}
            className='message__rich-text'
            userSelect
          />
        )}
        {message.streaming && message.streamHint && (
          <Text className='message__stream-hint'>{message.streamHint}</Text>
        )}
        {message.error && (
          <View className='message__failure'>
            <Text className='message__failure-title'>这次回复没有完整送达</Text>
            <Text className='message__failure-copy'>
              {message.errorDetail ||
                '网络或模型服务暂时中断了。你可以复制已收到的内容，或重新回答。'}
            </Text>
          </View>
        )}
        {message.stopped && (
          <Text className='message__stopped'>
            已停止生成。当前内容会保留在这里。
          </Text>
        )}
      </View>
      {(message.content.trim() || showRetry || showContinue) && (
        <View className='message__actions'>
          {message.content.trim() && (
            <Button
              className='message__copy'
              onClick={() => void copyContent()}
            >
              复制回答
            </Button>
          )}
          {showContinue && (
            <Button
              className='message__continue'
              onClick={() => onResume?.()}
            >
              继续生成
            </Button>
          )}
          {showRetry && (
            <Button
              className='message__retry'
              onClick={() => onRetry?.()}
            >
              重新回答
            </Button>
          )}
        </View>
      )}
      {showFeedback &&
        !message.streaming &&
        !message.error &&
        !message.stopped && (
        <View className='message__feedback'>
          <Text className='message__feedback-label'>这段话陪你了吗？</Text>
          <Button
            className={`message__feedback-button ${
              feedbackSent === 'positive'
                ? 'message__feedback-button--selected'
                : ''
            }`}
            onClick={() => onFeedback('positive')}
          >
            有帮助
          </Button>
          <Button
            className={`message__feedback-button ${
              feedbackSent === 'negative'
                ? 'message__feedback-button--selected'
                : ''
            }`}
            onClick={() => onFeedback('negative')}
          >
            不太合适
          </Button>
        </View>
      )}
    </View>
  )
}
