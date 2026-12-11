import { Button, Switch, Text, View } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import {
  ApiError,
  friendlyError,
  getEmojiReplyPreference,
  updateEmojiReplyPreference
} from '../../services/api'
import { getPreferences, getToken, setPreferences } from '../../services/storage'
import type {
  AppPreferences,
  ConversationMode
} from '../../types/api'
import './index.scss'

const CONVERSATION_MODES: Array<{
  id: ConversationMode
  glyph: string
  title: string
  copy: string
}> = [
  {
    id: 'listen',
    glyph: '听',
    title: '先听我说',
    copy: '不急着分析或给建议，先把情绪接住'
  },
  {
    id: 'organize',
    glyph: '理',
    title: '帮我梳理',
    copy: '把混乱的感受和事情慢慢理清楚'
  },
  {
    id: 'action',
    glyph: '行',
    title: '给我方法',
    copy: '在理解之后，一起看看可以做什么'
  },
  {
    id: 'quiet',
    glyph: '静',
    title: '安静一点',
    copy: '回复更短、更轻，不追问太多'
  }
]

export default function PreferencesPage() {
  const [preferences, setLocalPreferences] = useState<AppPreferences>(
    getPreferences
  )
  const [emojiEnabled, setEmojiEnabled] = useState<boolean | null>(null)
  const [emojiLoading, setEmojiLoading] = useState(true)
  const [emojiSaving, setEmojiSaving] = useState(false)
  const [emojiNotice, setEmojiNotice] = useState('')

  const loadEmojiPreference = async () => {
    if (!getToken()) {
      Taro.reLaunch({ url: '/pages/login/index' })
      return
    }
    setEmojiLoading(true)
    setEmojiNotice('')
    try {
      setEmojiEnabled(await getEmojiReplyPreference())
    } catch (error) {
      if (error instanceof ApiError && error.statusCode === 401) {
        Taro.reLaunch({ url: '/pages/login/index' })
        return
      }
      setEmojiNotice(friendlyError(error))
    } finally {
      setEmojiLoading(false)
    }
  }

  useDidShow(() => {
    if (!getToken()) {
      Taro.reLaunch({ url: '/pages/login/index' })
      return
    }
    setLocalPreferences(getPreferences())
    void loadEmojiPreference()
  })

  const update = (patch: Partial<AppPreferences>) => {
    const next = { ...preferences, ...patch }
    setLocalPreferences(next)
    setPreferences(next)
  }

  const selectMode = (mode: ConversationMode) => {
    update({ conversationMode: mode })
    Taro.showToast({ title: '已保存，下一轮对话生效', icon: 'none' })
  }

  const updateEmojiPreference = async (enabled: boolean) => {
    if (emojiSaving || emojiLoading) {
      return
    }
    const previous = emojiEnabled
    setEmojiEnabled(enabled)
    setEmojiSaving(true)
    setEmojiNotice('')
    try {
      const saved = await updateEmojiReplyPreference(enabled)
      setEmojiEnabled(saved)
      Taro.showToast({
        title: saved ? '表情回复已开启' : '已改为纯文字回复',
        icon: 'none'
      })
    } catch (error) {
      setEmojiEnabled(previous)
      if (error instanceof ApiError && error.statusCode === 401) {
        Taro.reLaunch({ url: '/pages/login/index' })
        return
      }
      setEmojiNotice(friendlyError(error))
    } finally {
      setEmojiSaving(false)
    }
  }

  return (
    <View className='preferences-page'>
      <View className='preferences-heading'>
        <Text className='preferences-heading__kicker'>让对话更像你需要的陪伴</Text>
        <Text className='preferences-heading__title'>对话偏好</Text>
        <Text className='preferences-heading__copy'>
          调整会从下一轮对话开始生效，你也可以随时回来修改。
        </Text>
      </View>

      <View className='preferences-section'>
        <Text className='preferences-section__label'>陪伴方式</Text>
        <View className='preferences-modes'>
          {CONVERSATION_MODES.map((mode) => {
            const selected = preferences.conversationMode === mode.id
            return (
              <Button
                key={mode.id}
                className={`preferences-mode ${
                  selected ? 'preferences-mode--selected' : ''
                }`}
                hoverClass='preferences-mode--pressed'
                onClick={() => selectMode(mode.id)}
              >
                <View className='preferences-mode__glyph'>{mode.glyph}</View>
                <View className='preferences-mode__main'>
                  <Text className='preferences-mode__title'>{mode.title}</Text>
                  <Text className='preferences-mode__copy'>{mode.copy}</Text>
                </View>
                <View
                  className={`preferences-mode__indicator ${
                    selected ? 'preferences-mode__indicator--selected' : ''
                  }`}
                />
              </Button>
            )
          })}
        </View>
      </View>

      <View className='preferences-section'>
        <Text className='preferences-section__label'>表达</Text>
        <View className='preferences-switch'>
          <View className='preferences-switch__main'>
            <Text className='preferences-switch__title'>表情回复</Text>
            <Text className='preferences-switch__copy'>
              在轻松语境中自然出现少量表情，让回应更有温度；痛苦或风险话题仍保持克制。
            </Text>
            <Text className='preferences-switch__preview'>🌿　☀️　💛</Text>
          </View>
          <Switch
            checked={emojiEnabled === true}
            disabled={emojiEnabled === null || emojiLoading || emojiSaving}
            color='#3F7469'
            onChange={(event) =>
              void updateEmojiPreference(event.detail.value)
            }
          />
        </View>
        {emojiNotice && (
          <View className='preferences-notice'>
            <Text>{emojiNotice}</Text>
            <Button
              className='preferences-notice__retry'
              onClick={() => void loadEmojiPreference()}
            >
              重试
            </Button>
          </View>
        )}
      </View>

      <View className='preferences-section'>
        <Text className='preferences-section__label'>记忆</Text>
        <View className='preferences-switch'>
          <View className='preferences-switch__main'>
            <Text className='preferences-switch__title'>使用长期记忆</Text>
            <Text className='preferences-switch__copy'>
              开启后，未来的对话可以参考你主动留下的长期记忆。
            </Text>
          </View>
          <Switch
            checked={preferences.useLongTermMemory}
            color='#3F7469'
            onChange={(event) =>
              update({ useLongTermMemory: event.detail.value })
            }
          />
        </View>
      </View>

      <Text className='preferences-footnote'>
        偏好只影响之后的对话，不会修改已经保存的历史消息。
      </Text>
    </View>
  )
}
