import { Button, RichText, Text, View } from '@tarojs/components'
import type { ChatMessage } from '../types/api'
import { emotionLabel } from '../utils/format'
import { markdownToRichText } from '../utils/markdown'
import './MessageBubble.scss'

interface MessageBubbleProps {
  message: ChatMessage
  showFeedback: boolean
  feedbackSent?: 'positive' | 'negative'
  onFeedback: (kind: 'positive' | 'negative') => void
}

export default function MessageBubble({
  message,
  showFeedback,
  feedbackSent,
  onFeedback
}: MessageBubbleProps) {
  if (message.role === 'user') {
    return (
      <View className='message message--user'>
        <View className='message__user-bubble'>
          <Text userSelect className='message__user-text'>
            {message.content}
          </Text>
        </View>
      </View>
    )
  }

  const meta = emotionLabel(message.emotion)
  const emptyStreaming = message.streaming && !message.content

  return (
    <View className='message message--assistant'>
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
          />
        )}
        {message.stopped && (
          <Text className='message__stopped'>已停止生成</Text>
        )}
      </View>
      {showFeedback && !message.streaming && !message.error && (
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
