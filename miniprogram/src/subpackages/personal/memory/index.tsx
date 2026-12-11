import { Button, Input, Switch, Text, View } from '@tarojs/components'
import Taro, {
  useDidShow,
  usePageScroll,
  usePullDownRefresh
} from '@tarojs/taro'
import { useEffect, useMemo, useRef, useState } from 'react'
import BackToTopButton from '@/components/BackToTopButton'
import ExternalLinkText from '@/components/ExternalLinkText'
import {
  ApiError,
  clearMemories,
  confirmMemory,
  deleteMemory,
  friendlyError,
  getMemoryPage,
  updateMemoryContent
} from '@/services/api'
import {
  clearAuth,
  getPreferences,
  getToken,
  setPreferences
} from '@/services/storage'
import type { AppPreferences, MemoryItem } from '@/types/api'
import { emotionLabel, formatSessionTime } from '@/utils/format'
import {
  memoryDisplayText,
  memorySearchText,
  memorySummaryText
} from '@/utils/memory'
import './index.scss'

const TYPE_META: Record<
  string,
  { label: string; glyph: string; tone: string }
> = {
  event: { label: '经历', glyph: '历', tone: 'sea' },
  relationship: { label: '关系', glyph: '伴', tone: 'warm' },
  commitment: { label: '约定', glyph: '约', tone: 'gold' },
  preference: { label: '偏好', glyph: '喜', tone: 'mint' },
  concern: { label: '在意', glyph: '念', tone: 'rose' }
}
const BACK_TO_TOP_THRESHOLD = 520

function memoryType(memory: MemoryItem): string {
  return memory.type || memory.memory_type || 'other'
}

function typeMeta(memory: MemoryItem) {
  return (
    TYPE_META[memoryType(memory)] || {
      label: '片段',
      glyph: '记',
      tone: 'mint'
    }
  )
}

function importanceLabel(value = 0): string {
  if (value >= 0.8) {
    return '核心记忆'
  }
  if (value >= 0.5) {
    return '重要线索'
  }
  return '轻轻记下'
}

export default function MemoryPage() {
  const [preferences, setLocalPreferences] = useState<AppPreferences>(
    getPreferences
  )
  const [memories, setMemories] = useState<MemoryItem[]>([])
  const [activeType, setActiveType] = useState('all')
  const [keyword, setKeyword] = useState('')
  const [typeCounts, setTypeCounts] = useState<Record<string, number>>({})
  const [totalMemories, setTotalMemories] = useState(0)
  const [nextOffset, setNextOffset] = useState<number | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [expandedId, setExpandedId] = useState('')
  const [backToTopVisible, setBackToTopVisible] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [memoryBusyIds, setMemoryBusyIds] = useState<
    Record<string, boolean>
  >({})
  const loadingRef = useRef(false)
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const routeToLogin = () => {
    clearAuth()
    Taro.reLaunch({ url: '/pages/login/index' })
  }

  const load = async (
    targetType = activeType,
    targetKeyword = keyword
  ) => {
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
      const page = await getMemoryPage({
        limit: 20,
        offset: 0,
        memoryType: targetType === 'all' ? undefined : targetType,
        query: targetKeyword
      })
      setMemories(page.memories || [])
      setTypeCounts(page.type_counts || {})
      setTotalMemories(Number(page.total || 0))
      setHasMore(Boolean(page.has_more))
      setNextOffset(page.next_offset ?? null)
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
    void load('all', '')
  })

  usePullDownRefresh(() => {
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

  const loadMore = async () => {
    if (!hasMore || nextOffset === null || loadingMore) {
      return
    }
    setLoadingMore(true)
    try {
      const page = await getMemoryPage({
        limit: 20,
        offset: nextOffset,
        memoryType: activeType === 'all' ? undefined : activeType,
        query: keyword
      })
      setMemories((previous) => {
        const existing = new Set(
          previous.map((item) => item.memory_id || item.id)
        )
        return [
          ...previous,
          ...(page.memories || []).filter(
            (item) => !existing.has(item.memory_id || item.id)
          )
        ]
      })
      setTypeCounts(page.type_counts || {})
      setTotalMemories(Number(page.total || 0))
      setHasMore(Boolean(page.has_more))
      setNextOffset(page.next_offset ?? null)
    } catch (loadMoreError) {
      Taro.showToast({
        title: friendlyError(loadMoreError),
        icon: 'none'
      })
    } finally {
      setLoadingMore(false)
    }
  }

  const updateKeyword = (value: string) => {
    setKeyword(value)
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current)
    }
    searchTimerRef.current = setTimeout(() => {
      searchTimerRef.current = null
      void load(activeType, value)
    }, 320)
  }

  const selectType = (value: string) => {
    setActiveType(value)
    void load(value, keyword)
  }

  usePageScroll(({ scrollTop }) => {
    const shouldShow = scrollTop > BACK_TO_TOP_THRESHOLD
    setBackToTopVisible((current) =>
      current === shouldShow ? current : shouldShow
    )
  })

  const toggleMemory = (enabled: boolean) => {
    const next = { ...preferences, useLongTermMemory: enabled }
    setLocalPreferences(next)
    setPreferences(next)
  }

  const removeMemories = async () => {
    const confirmation = await Taro.showModal({
      title: '清除全部长期记忆？',
      content:
        '心屿将不再依据这些记忆理解你。历史会话不会被删除，但本次清除无法恢复。',
      confirmText: '确认清除',
      confirmColor: '#A35449'
    })
    if (!confirmation.confirm) {
      return
    }
    try {
      await clearMemories()
      setMemories([])
      setTypeCounts({})
      setTotalMemories(0)
      setHasMore(false)
      setNextOffset(null)
      setActiveType('all')
      setKeyword('')
      setExpandedId('')
      Taro.showToast({ title: '长期记忆已清除', icon: 'none' })
    } catch (clearError) {
      Taro.showToast({ title: friendlyError(clearError), icon: 'none' })
    }
  }

  const filters = useMemo(() => {
    const knownOrder = Object.keys(TYPE_META)
    return Object.keys(typeCounts)
      .sort((left, right) => {
        const leftIndex = knownOrder.indexOf(left)
        const rightIndex = knownOrder.indexOf(right)
        return (
          (leftIndex < 0 ? 99 : leftIndex) -
          (rightIndex < 0 ? 99 : rightIndex)
        )
      })
      .map((type) => ({
        type,
        label: TYPE_META[type]?.label || '片段',
        count: typeCounts[type]
      }))
  }, [typeCounts])

  const displayedMemories = useMemo(() => {
    const normalizedKeyword = keyword.trim().toLowerCase()
    return memories.filter((memory) => {
      if (activeType !== 'all' && memoryType(memory) !== activeType) {
        return false
      }
      if (!normalizedKeyword) {
        return true
      }
      return memorySearchText(memory)
        .toLowerCase()
        .includes(normalizedKeyword)
    })
  }, [activeType, keyword, memories])

  const coreMemories = memories.filter(
    (memory) => Number(memory.importance || 0) >= 0.8
  ).length
  const confirmedMemories = memories.filter(
    (memory) => memory.user_confirmed
  ).length
  const visualNodes = memories.slice(0, 5)
  const allMemoryCount = Object.values(typeCounts).reduce(
    (total, count) => total + Number(count || 0),
    0
  )

  const toggleExpanded = (memory: MemoryItem, index: number) => {
    const id = memory.memory_id || memory.id || `memory-${index}`
    setExpandedId((current) => (current === id ? '' : id))
  }

  const markBusy = (id: string, busy: boolean) => {
    setMemoryBusyIds((previous) => {
      const next = { ...previous }
      if (busy) {
        next[id] = true
      } else {
        delete next[id]
      }
      return next
    })
  }

  const toggleConfirmation = async (
    memory: MemoryItem,
    id: string
  ) => {
    if (memoryBusyIds[id]) {
      return
    }
    markBusy(id, true)
    try {
      const confirmed = !memory.user_confirmed
      await confirmMemory(id, confirmed)
      setMemories((previous) =>
        previous.map((item) =>
          (item.memory_id || item.id) === id
            ? { ...item, user_confirmed: confirmed }
            : item
        )
      )
      Taro.showToast({
        title: confirmed ? '已标记为准确' : '已取消确认',
        icon: 'none'
      })
    } catch (confirmError) {
      Taro.showToast({ title: friendlyError(confirmError), icon: 'none' })
    } finally {
      markBusy(id, false)
    }
  }

  const editMemory = async (memory: MemoryItem, id: string) => {
    if (memoryBusyIds[id]) {
      return
    }
    const result = await Taro.showModal({
      title: '修改这条记忆',
      editable: true,
      placeholderText: memoryDisplayText(memory, true),
      content: memoryDisplayText(memory, true),
      confirmText: '保存'
    } as Taro.showModal.Option & {
      editable?: boolean
      placeholderText?: string
    })
    if (!result.confirm) {
      return
    }
    const content = String(
      (result as unknown as { content?: string }).content || ''
    ).trim()
    if (!content) {
      Taro.showToast({ title: '记忆内容不能为空', icon: 'none' })
      return
    }
    markBusy(id, true)
    try {
      await updateMemoryContent(id, content, content.slice(0, 300))
      setMemories((previous) =>
        previous.map((item) =>
          (item.memory_id || item.id) === id
            ? {
                ...item,
                content,
                summary: content.slice(0, 300),
                user_confirmed: true
              }
            : item
        )
      )
      Taro.showToast({ title: '记忆已修正', icon: 'none' })
    } catch (editError) {
      Taro.showToast({ title: friendlyError(editError), icon: 'none' })
    } finally {
      markBusy(id, false)
    }
  }

  const removeMemory = async (id: string) => {
    if (memoryBusyIds[id]) {
      return
    }
    const confirmation = await Taro.showModal({
      title: '不再记住这条？',
      content: '删除后，心屿后续对话不会再使用这条记忆。操作无法撤销。',
      confirmText: '不再记住',
      confirmColor: '#A35449'
    })
    if (!confirmation.confirm) {
      return
    }
    markBusy(id, true)
    try {
      await deleteMemory(id)
      setMemories((previous) =>
        previous.filter((item) => (item.memory_id || item.id) !== id)
      )
      setTypeCounts((previous) => {
        const next = { ...previous }
        const removed = memories.find(
          (item) => (item.memory_id || item.id) === id
        )
        const removedType = removed ? memoryType(removed) : ''
        if (removedType && next[removedType]) {
          next[removedType] = Math.max(0, next[removedType] - 1)
        }
        return next
      })
      setTotalMemories((current) => Math.max(0, current - 1))
      setExpandedId('')
      Taro.showToast({ title: '这条记忆已移除', icon: 'none' })
    } catch (deleteError) {
      Taro.showToast({ title: friendlyError(deleteError), icon: 'none' })
    } finally {
      markBusy(id, false)
    }
  }

  const backToTop = async () => {
    setBackToTopVisible(false)
    await Taro.pageScrollTo({
      scrollTop: 0,
      duration: 300
    })
  }

  return (
    <View className='memory-page'>
      <View className='memory-heading'>
        <Text className='memory-heading__kicker'>细节汇成潮汐，也组成你</Text>
        <Text className='memory-heading__title'>记忆空间</Text>
        <Text className='memory-heading__copy'>
          心屿留下的不是流水账，而是一些可能帮助你被理解的线索。
        </Text>
      </View>

      <View
        className={`memory-tide ${
          preferences.useLongTermMemory ? '' : 'memory-tide--paused'
        }`}
      >
        <View className='memory-tide__halo memory-tide__halo--one' />
        <View className='memory-tide__halo memory-tide__halo--two' />
        <View className='memory-tide__halo memory-tide__halo--three' />
        <View className='memory-tide__core'>
          <Text className='memory-tide__count'>{memories.length}</Text>
          <Text className='memory-tide__unit'>条记忆线索</Text>
        </View>
        {visualNodes.map((memory, index) => {
          const meta = typeMeta(memory)
          return (
            <View
              key={memory.memory_id || memory.id || index}
              className={`memory-tide__node memory-tide__node--position-${index} memory-tide__node--${meta.tone}`}
            >
              <Text>{meta.glyph}</Text>
            </View>
          )
        })}
        <View className='memory-tide__caption'>
          <Text className='memory-tide__caption-title'>
            {preferences.useLongTermMemory
              ? '记忆潮汐正在流动'
              : '记忆潮汐暂时静止'}
          </Text>
          <Text className='memory-tide__caption-copy'>
            {preferences.useLongTermMemory
              ? '后续对话可以参考这些线索'
              : '恢复前不会用于后续对话'}
          </Text>
        </View>
        <View className='memory-tide__control'>
          <Text className='memory-tide__control-label'>用于后续对话</Text>
          <Switch
            checked={preferences.useLongTermMemory}
            color='#D6AF6F'
            onChange={(event) => toggleMemory(event.detail.value)}
          />
        </View>
      </View>

      <View className='memory-summary'>
        <View>
          <Text className='memory-summary__value'>{coreMemories}</Text>
          <Text className='memory-summary__label'>核心记忆</Text>
        </View>
        <View>
          <Text className='memory-summary__value'>{filters.length}</Text>
          <Text className='memory-summary__label'>记忆主题</Text>
        </View>
        <View>
          <Text className='memory-summary__value'>{confirmedMemories}</Text>
          <Text className='memory-summary__label'>你确认过</Text>
        </View>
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
          <Text className='memory-list-heading__title'>记忆片段</Text>
          {!loading && (
            <Text className='memory-list-heading__count'>
              显示 {displayedMemories.length} / {memories.length} 条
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

      {(memories.length > 0 ||
        totalMemories > 0 ||
        Boolean(keyword.trim()) ||
        activeType !== 'all') && (
        <>
          <View className='memory-search'>
            <View className='memory-search__mark'>寻</View>
            <Input
              className='memory-search__input'
              value={keyword}
              placeholder='找一段记忆'
              onInput={(event) => updateKeyword(event.detail.value)}
            />
            {keyword && (
              <Button
                className='memory-search__clear'
                onClick={() => {
                  setKeyword('')
                  void load(activeType, '')
                }}
              >
                清空
              </Button>
            )}
          </View>
          <View className='memory-filters'>
            <Button
              className={`memory-filter ${
                activeType === 'all' ? 'memory-filter--active' : ''
              }`}
              onClick={() => selectType('all')}
            >
              全部 {allMemoryCount}
            </Button>
            {filters.map((filter) => (
              <Button
                key={filter.type}
                className={`memory-filter ${
                  activeType === filter.type ? 'memory-filter--active' : ''
                }`}
                onClick={() => selectType(filter.type)}
              >
                {filter.label} {filter.count}
              </Button>
            ))}
          </View>
        </>
      )}

      {loading && memories.length === 0 ? (
        <View className='memory-empty'>正在整理记忆</View>
      ) : memories.length === 0 &&
        (Boolean(keyword.trim()) || activeType !== 'all') ? (
        <View className='memory-empty memory-empty--compact'>
          <Text className='memory-empty__title'>没有找到这段记忆</Text>
          <Text className='memory-empty__copy'>
            换一个关键词，或切换记忆主题再看看。
          </Text>
          <Button
            className='memory-empty__reset'
            onClick={() => {
              setKeyword('')
              setActiveType('all')
              void load('all', '')
            }}
          >
            查看全部
          </Button>
        </View>
      ) : memories.length === 0 ? (
        <View className='memory-empty'>
          <View className='memory-empty__orbit'>
            <View />
            <View />
          </View>
          <Text className='memory-empty__title'>这里还很安静</Text>
          <Text className='memory-empty__copy'>
            当你愿意分享更多，长期记忆会慢慢形成。
          </Text>
        </View>
      ) : displayedMemories.length === 0 ? (
        <View className='memory-empty memory-empty--compact'>
          <Text className='memory-empty__title'>没有找到这段记忆</Text>
          <Text className='memory-empty__copy'>
            换一个关键词，或切换记忆主题再看看。
          </Text>
          <Button
            className='memory-empty__reset'
            onClick={() => {
              setKeyword('')
              setActiveType('all')
              void load('all', '')
            }}
          >
            查看全部
          </Button>
        </View>
      ) : (
        <View className='memory-records'>
          {displayedMemories.map((memory, index) => {
            const id =
              memory.memory_id ||
              memory.id ||
              `${memorySummaryText(memory)}-${index}`
            const meta = typeMeta(memory)
            const expanded = expandedId === id
            const importance = Math.max(
              0,
              Math.min(1, Number(memory.importance || 0))
            )
            return (
              <View
                key={id}
                className={`memory-card memory-card--${meta.tone} ${
                  expanded ? 'memory-card--expanded' : ''
                }`}
              >
                <View className='memory-card__top'>
                  <View className='memory-card__identity'>
                    <View className='memory-card__glyph'>{meta.glyph}</View>
                    <View>
                      <Text className='memory-card__type'>{meta.label}</Text>
                      <Text className='memory-card__time'>
                        {memory.created_at
                          ? formatSessionTime(memory.created_at)
                          : '最近留下'}
                      </Text>
                    </View>
                  </View>
                  <View className='memory-card__strength'>
                    <Text>{importanceLabel(importance)}</Text>
                    <View className='memory-card__meter'>
                      <View
                        className='memory-card__meter-fill'
                        style={{ width: `${Math.round(importance * 100)}%` }}
                      />
                    </View>
                    <Button
                      className='memory-card__expand'
                      onClick={() => toggleExpanded(memory, index)}
                    >
                      {expanded ? '收起' : '展开'}
                    </Button>
                  </View>
                </View>
                <ExternalLinkText
                  text={memoryDisplayText(memory, expanded)}
                  className='memory-card__content'
                  linkClassName='memory-card__link'
                />
                {expanded && (
                  <View className='memory-card__detail'>
                    <Text className='memory-card__reason'>
                      它会出现在这里，是因为过去的对话里出现了与
                      「{meta.label}」相关的线索。
                      {memory.expires_at
                        ? ` 当前计划保留到 ${formatSessionTime(
                            memory.expires_at
                          )}。`
                        : ' 你可以随时修正或让它停止参与后续对话。'}
                    </Text>
                    <View className='memory-card__controls'>
                      <Button
                        className='memory-card__control'
                        loading={Boolean(memoryBusyIds[id])}
                        disabled={Boolean(memoryBusyIds[id])}
                        onClick={() =>
                          void toggleConfirmation(memory, id)
                        }
                      >
                        {memory.user_confirmed ? '取消确认' : '这条是准确的'}
                      </Button>
                      <Button
                        className='memory-card__control'
                        disabled={Boolean(memoryBusyIds[id])}
                        onClick={() => void editMemory(memory, id)}
                      >
                        修改
                      </Button>
                      <Button
                        className='memory-card__control memory-card__control--danger'
                        disabled={Boolean(memoryBusyIds[id])}
                        onClick={() => void removeMemory(id)}
                      >
                        不再记住
                      </Button>
                    </View>
                  </View>
                )}
                <View className='memory-card__footer'>
                  <View className='memory-card__signals'>
                    {memory.emotion && (
                      <Text className='memory-card__signal'>
                        {emotionLabel(memory.emotion) || memory.emotion}
                      </Text>
                    )}
                    {memory.user_confirmed && (
                      <Text className='memory-card__signal memory-card__signal--confirmed'>
                        你确认过
                      </Text>
                    )}
                    {Number(memory.access_count || 0) > 0 && (
                      <Text className='memory-card__signal'>
                        被想起 {memory.access_count} 次
                      </Text>
                    )}
                  </View>
                </View>
              </View>
            )
          })}
          {hasMore && (
            <Button
              className='memory-load-more'
              loading={loadingMore}
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              加载更多记忆
            </Button>
          )}
        </View>
      )}

      <BackToTopButton
        visible={backToTopVisible}
        onClick={() => void backToTop()}
      />
    </View>
  )
}
