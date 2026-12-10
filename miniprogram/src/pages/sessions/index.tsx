import { Button, Input, Text, View } from '@tarojs/components'
import Taro, {
  useDidShow,
  usePullDownRefresh
} from '@tarojs/taro'
import { useEffect, useRef, useState } from 'react'
import {
  ApiError,
  deleteSession,
  friendlyError,
  getSessions,
  searchSessions
} from '../../services/api'
import {
  clearAuth,
  getActiveSessionId,
  getToken,
  setActiveSessionId
} from '../../services/storage'
import type { SessionSummary } from '../../types/api'
import { formatSessionTime } from '../../utils/format'
import './index.scss'

export default function SessionsPage() {
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [keyword, setKeyword] = useState('')
  const requestIdRef = useRef(0)
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeSessionId = getActiveSessionId()

  const routeToLogin = () => {
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }

  const load = async (searchKeyword = keyword) => {
    const requestId = ++requestIdRef.current
    setLoading(true)
    setError('')
    try {
      const normalizedKeyword = searchKeyword.trim()
      const result = normalizedKeyword
        ? await searchSessions(normalizedKeyword)
        : await getSessions()
      if (requestId !== requestIdRef.current) {
        return
      }
      setSessions(result.sessions || [])
    } catch (loadError) {
      if (requestId !== requestIdRef.current) {
        return
      }
      if (loadError instanceof ApiError && loadError.statusCode === 401) {
        routeToLogin()
        return
      }
      setError(friendlyError(loadError))
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false)
        Taro.stopPullDownRefresh()
      }
    }
  }

  useDidShow(() => {
    if (!getToken()) {
      routeToLogin()
      return
    }
    void load()
  })

  useEffect(
    () => () => {
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current)
      }
    },
    []
  )

  usePullDownRefresh(() => {
    void load()
  })

  const updateKeyword = (value: string) => {
    setKeyword(value)
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current)
    }
    searchTimerRef.current = setTimeout(() => {
      searchTimerRef.current = null
      void load(value)
    }, 320)
  }

  const clearKeyword = () => {
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current)
      searchTimerRef.current = null
    }
    setKeyword('')
    void load('')
  }

  const openSession = (sessionId: string) => {
    setActiveSessionId(sessionId)
    Taro.switchTab({ url: '/pages/chat/index' })
  }

  const startNew = () => {
    setActiveSessionId(null)
    Taro.switchTab({ url: '/pages/chat/index' })
  }

  const removeSession = async (session: SessionSummary) => {
    const confirmation = await Taro.showModal({
      title: '删除这段对话？',
      content: '会话记录会被删除，且无法恢复。',
      confirmText: '删除',
      confirmColor: '#A35449'
    })
    if (!confirmation.confirm) {
      return
    }
    try {
      await deleteSession(session.session_id)
      setSessions((previous) =>
        previous.filter((item) => item.session_id !== session.session_id)
      )
      if (getActiveSessionId() === session.session_id) {
        setActiveSessionId(null)
      }
      Taro.showToast({ title: '已删除', icon: 'none' })
    } catch (removeError) {
      if (removeError instanceof ApiError && removeError.statusCode === 401) {
        routeToLogin()
        return
      }
      Taro.showToast({ title: friendlyError(removeError), icon: 'none' })
    }
  }

  return (
    <View className='sessions-page'>
      <View className='sessions-heading'>
        <Text className='sessions-heading__kicker'>随时回来，不必一次说完</Text>
        <Text className='sessions-heading__title'>对话记录</Text>
        <Text className='sessions-heading__copy'>
          这里只显示已经有消息的对话。删除后无法恢复。
        </Text>
      </View>

      <View className='sessions-search'>
        <View className='sessions-search__mark'>
          <View />
        </View>
        <Input
          className='sessions-search__input'
          value={keyword}
          maxlength={80}
          confirmType='search'
          placeholder='搜一段话、一个人或一件事'
          placeholderClass='sessions-search__placeholder'
          onInput={(event) => updateKeyword(event.detail.value)}
          onConfirm={(event) => {
            if (searchTimerRef.current) {
              clearTimeout(searchTimerRef.current)
            }
            void load(event.detail.value)
          }}
        />
        {keyword && (
          <Button className='sessions-search__clear' onClick={clearKeyword}>
            清除
          </Button>
        )}
      </View>

      <Button
        className='sessions-new'
        hoverClass='sessions-new--pressed'
        onClick={startNew}
      >
        <Text className='sessions-new__plus'>＋</Text>
        <Text>开始一段新对话</Text>
      </Button>

      {error && (
        <View className='sessions-error'>
          <Text>{error}</Text>
          <Button className='sessions-error__retry' onClick={() => void load()}>
            再试一次
          </Button>
        </View>
      )}

      {loading && sessions.length === 0 ? (
        <View className='sessions-empty'>
          <Text>{keyword.trim() ? '正在寻找那段记录' : '正在整理对话记录'}</Text>
        </View>
      ) : sessions.length === 0 ? (
        <View className='sessions-empty'>
          <Text className='sessions-empty__title'>
            {keyword.trim() ? '没有找到相关记录' : '还没有留下对话'}
          </Text>
          <Text className='sessions-empty__copy'>
            {keyword.trim()
              ? '换一个更短或更口语的词试试。'
              : '第一段对话会从聊天页开始。'}
          </Text>
          {keyword.trim() && (
            <Button className='sessions-empty__clear' onClick={clearKeyword}>
              看清全部记录
            </Button>
          )}
        </View>
      ) : (
        <View className='sessions-list'>
          {sessions.map((session) => (
            <View
              key={session.session_id}
              className={`session-row ${
                activeSessionId === session.session_id
                  ? 'session-row--active'
                  : ''
              }`}
              hoverClass='session-row--pressed'
              onClick={() => openSession(session.session_id)}
            >
              <View className='session-row__main'>
                <View className='session-row__title-line'>
                  <Text className='session-row__title'>{session.title}</Text>
                  <Text className='session-row__time'>
                    {formatSessionTime(session.updated_at)}
                  </Text>
                </View>
                <Text className='session-row__preview'>
                  {session.preview || '这段对话还没有摘要'}
                </Text>
                <Text className='session-row__count'>
                  {session.message_count} 条消息
                </Text>
              </View>
              <Button
                className='session-row__delete'
                onClick={(event) => {
                  event.stopPropagation()
                  void removeSession(session)
                }}
              >
                删除
              </Button>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}
