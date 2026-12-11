import { Button, Input, Switch, Text, View } from '@tarojs/components'
import Taro, {
  useDidShow,
  usePageScroll,
  usePullDownRefresh
} from '@tarojs/taro'
import { useMemo, useRef, useState } from 'react'
import ExternalLinkText from '../../components/ExternalLinkText'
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
import { emotionLabel, formatSessionTime } from '../../utils/format'
import {
  memoryDisplayText,
  memorySearchText,
  memorySummaryText
} from '../../utils/memory'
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
  const [expandedId, setExpandedId] = useState('')
  const [backToTopVisible, setBackToTopVisible] = useState(false)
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
      setActiveType('all')
      setKeyword('')
      setExpandedId('')
      Taro.showToast({ title: '长期记忆已清除', icon: 'none' })
    } catch (clearError) {
      Taro.showToast({ title: friendlyError(clearError), icon: 'none' })
    }
  }

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    memories.forEach((memory) => {
      const type = memoryType(memory)
      counts[type] = (counts[type] || 0) + 1
    })
    return counts
  }, [memories])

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

  const toggleExpanded = (memory: MemoryItem, index: number) => {
    const id = memory.memory_id || memory.id || `memory-${index}`
    setExpandedId((current) => (current === id ? '' : id))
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

      {memories.length > 0 && (
        <>
          <View className='memory-search'>
            <View className='memory-search__mark'>寻</View>
            <Input
              className='memory-search__input'
              value={keyword}
              placeholder='找一段记忆'
              onInput={(event) => setKeyword(event.detail.value)}
            />
            {keyword && (
              <Button
                className='memory-search__clear'
                onClick={() => setKeyword('')}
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
              onClick={() => setActiveType('all')}
            >
              全部 {memories.length}
            </Button>
            {filters.map((filter) => (
              <Button
                key={filter.type}
                className={`memory-filter ${
                  activeType === filter.type ? 'memory-filter--active' : ''
                }`}
                onClick={() => setActiveType(filter.type)}
              >
                {filter.label} {filter.count}
              </Button>
            ))}
          </View>
        </>
      )}

      {loading && memories.length === 0 ? (
        <View className='memory-empty'>正在整理记忆</View>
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
        </View>
      )}

      {backToTopVisible && (
        <Button
          className='memory-backtop'
          hoverClass='memory-backtop--pressed'
          ariaLabel='回到页面顶部'
          onClick={() => void backToTop()}
        >
          <View className='memory-backtop__icon' />
          <Text className='memory-backtop__label'>顶部</Text>
        </Button>
      )}
    </View>
  )
}
