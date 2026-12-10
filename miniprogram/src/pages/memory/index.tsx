import { Button, Switch, Text, View } from '@tarojs/components'
import Taro, {
  useDidShow,
  usePullDownRefresh
} from '@tarojs/taro'
import { useRef, useState } from 'react'
import {
  ApiError,
  clearMemories,
  friendlyError,
  getMemories
} from '../../services/api'
import {
  clearAuth,
  getPreferences,
  getToken,
  setPreferences
} from '../../services/storage'
import type { AppPreferences, MemoryItem } from '../../types/api'
import './index.scss'

const TYPE_LABELS: Record<string, string> = {
  event: '经历',
  relationship: '关系',
  commitment: '约定',
  preference: '偏好',
  concern: '在意'
}

export default function MemoryPage() {
  const [preferences, setLocalPreferences] = useState<AppPreferences>(
    getPreferences
  )
  const [memories, setMemories] = useState<MemoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const loadingRef = useRef(false)

  const routeToLogin = () => {
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }

  const load = async () => {
    if (!getToken()) {
      routeToLogin()
      return
    }
    if (loadingRef.current) {
      return
    }
    loadingRef.current = true
    setLoading(true)
    setError('')
    setLocalPreferences(getPreferences())
    try {
      setMemories(await getMemories(20))
    } catch (loadError) {
      if (loadError instanceof ApiError && loadError.statusCode === 401) {
        routeToLogin()
        return
      }
      setError(friendlyError(loadError))
    } finally {
      loadingRef.current = false
      setLoading(false)
      Taro.stopPullDownRefresh()
    }
  }

  useDidShow(() => {
    void load()
  })

  usePullDownRefresh(() => {
    void load()
  })

  const toggleMemory = (enabled: boolean) => {
    const next = { ...preferences, useLongTermMemory: enabled }
    setLocalPreferences(next)
    setPreferences(next)
  }

  const removeMemories = async () => {
    const first = await Taro.showModal({
      title: '清除长期记忆？',
      content: '系统会删除已有长期记忆，但历史会话不会被删除。此操作无法恢复。',
      confirmText: '继续',
      confirmColor: '#A35449'
    })
    if (!first.confirm) {
      return
    }
    const second = await Taro.showModal({
      title: '确认清除',
      content: '清除后，心屿将不再依据这些记忆理解你。',
      confirmText: '清除记忆',
      confirmColor: '#A35449'
    })
    if (!second.confirm) {
      return
    }
    try {
      await clearMemories()
      setMemories([])
      Taro.showToast({ title: '长期记忆已清除', icon: 'none' })
    } catch (clearError) {
      Taro.showToast({ title: friendlyError(clearError), icon: 'none' })
    }
  }

  return (
    <View className='memory-page'>
      <View className='memory-heading'>
        <View className='memory-heading__ripple'>
          <View />
          <View />
          <View />
        </View>
        <View className='memory-heading__main'>
          <Text className='memory-heading__kicker'>只属于这段关系里的细节</Text>
          <Text className='memory-heading__title'>记忆空间</Text>
          <Text className='memory-heading__copy'>
            这些内容只对当前账号可见，你可以随时停用或清除。
          </Text>
        </View>
      </View>

      <View className='memory-control'>
        <View className='memory-control__main'>
          <Text className='memory-control__title'>长期记忆</Text>
          <Text className='memory-control__copy'>
            {preferences.useLongTermMemory
              ? '未来的对话可以参考这些记忆'
              : '已暂停，在恢复前不会用于后续对话'}
          </Text>
        </View>
        <Switch
          checked={preferences.useLongTermMemory}
          color='#3F7469'
          onChange={(event) => toggleMemory(event.detail.value)}
        />
      </View>

      {error && (
        <View className='memory-error'>
          <Text>{error}</Text>
          <Button className='memory-error__retry' onClick={() => void load()}>
            再试一次
          </Button>
        </View>
      )}

      <View className='memory-list-heading'>
        <View>
          <Text className='memory-list-heading__title'>心屿记住的事</Text>
          {!loading && (
            <Text className='memory-list-heading__count'>
              共 {memories.length} 条最近记忆
            </Text>
          )}
        </View>
        {memories.length > 0 && (
          <Button
            className='memory-list-heading__clear'
            onClick={() => void removeMemories()}
          >
            清除全部
          </Button>
        )}
      </View>

      {loading && memories.length === 0 ? (
        <View className='memory-empty'>正在整理记忆</View>
      ) : memories.length === 0 ? (
        <View className='memory-empty'>
          <Text className='memory-empty__title'>这里还很安静</Text>
          <Text className='memory-empty__copy'>
            当你愿意分享更多，长期记忆会慢慢形成。
          </Text>
        </View>
      ) : (
        <View className='memory-records'>
          {memories.map((memory, index) => (
            <View
              key={
                memory.memory_id ||
                memory.id ||
                `${memory.content}-${index}`
              }
              className='memory-record'
            >
              <View className='memory-record__rail'>
                <View className='memory-record__dot' />
                {index < memories.length - 1 && (
                  <View className='memory-record__line' />
                )}
              </View>
              <View className='memory-record__body'>
                <Text className='memory-record__type'>
                  {TYPE_LABELS[memory.memory_type || ''] || '记忆'}
                </Text>
                <Text className='memory-record__content'>
                  {memory.summary || memory.content}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}
