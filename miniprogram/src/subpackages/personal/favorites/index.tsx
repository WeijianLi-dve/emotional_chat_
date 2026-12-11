import { Button, Text, View } from '@tarojs/components'
import Taro, {
  useDidShow,
  usePullDownRefresh
} from '@tarojs/taro'
import { useMemo, useRef, useState } from 'react'
import ExternalLinkText from '@/components/ExternalLinkText'
import {
  ApiError,
  friendlyError,
  getPersonalFavorites,
  togglePersonalFavorite
} from '@/services/api'
import {
  clearAuth,
  getToken,
  setActiveSessionId
} from '@/services/storage'
import type { FavoriteItem, FavoritePage } from '@/types/api'
import { formatSessionTime } from '@/utils/format'
import './index.scss'

const TYPE_LABELS: Record<string, string> = {
  answer: '回答',
  message: '消息',
  memory: '记忆',
  practice: '练习',
  plan: '计划',
  journal: '记录',
  resource: '资料'
}
const PAGE_SIZE = 24

export default function FavoritesPage() {
  const [items, setItems] = useState<FavoriteItem[]>([])
  const [meta, setMeta] = useState<FavoritePage | null>(null)
  const [activeType, setActiveType] = useState('all')
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [busyId, setBusyId] = useState('')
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
    try {
      const result = await getPersonalFavorites(PAGE_SIZE)
      setItems(result.favorites || [])
      setMeta(result)
      if (
        activeType !== 'all' &&
        !(result.type_counts || {})[activeType]
      ) {
        setActiveType('all')
      }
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

  const loadMore = async () => {
    if (
      loadingMore ||
      !meta?.has_more ||
      !meta.next_cursor
    ) {
      return
    }
    setLoadingMore(true)
    try {
      const result = await getPersonalFavorites(
        PAGE_SIZE,
        meta.next_cursor
      )
      setItems((previous) => {
        const existing = new Set(
          previous.map((item) => item.favorite_id)
        )
        return [
          ...previous,
          ...(result.favorites || []).filter(
            (item) => !existing.has(item.favorite_id)
          )
        ]
      })
      setMeta(result)
    } catch (loadError) {
      Taro.showToast({
        title: friendlyError(loadError),
        icon: 'none'
      })
    } finally {
      setLoadingMore(false)
    }
  }

  const filters = useMemo(
    () =>
      Object.entries(meta?.type_counts || {})
        .sort((left, right) => right[1] - left[1])
        .map(([type, count]) => ({
          type,
          count,
          label: TYPE_LABELS[type] || type
        })),
    [meta]
  )

  const displayedItems = useMemo(
    () =>
      activeType === 'all'
        ? items
        : items.filter((item) => item.resource_type === activeType),
    [activeType, items]
  )

  const openFavorite = (item: FavoriteItem) => {
    if (item.session_id) {
      setActiveSessionId(item.session_id)
      Taro.switchTab({ url: '/pages/chat/index' })
      return
    }
    void copyFavorite(item)
  }

  const copyFavorite = async (item: FavoriteItem) => {
    const content = item.summary || item.title
    if (!content) {
      return
    }
    await Taro.setClipboardData({ data: content })
  }

  const removeFavorite = async (item: FavoriteItem) => {
    if (busyId) {
      return
    }
    const confirmation = await Taro.showModal({
      title: '取消这条收藏？',
      content: '只会从收藏夹移出，不会删除原始回答、记忆或其他数据。',
      confirmText: '取消收藏',
      confirmColor: '#A35449'
    })
    if (!confirmation.confirm) {
      return
    }
    setBusyId(item.favorite_id)
    try {
      await togglePersonalFavorite({
        resource_type: item.resource_type,
        resource_id: item.resource_id,
        title: item.title,
        summary: item.summary,
        favorite: false
      })
      setItems((previous) =>
        previous.filter(
          (favorite) => favorite.favorite_id !== item.favorite_id
        )
      )
      setMeta((previous) =>
        previous
          ? {
              ...previous,
              total: Math.max(0, previous.total - 1),
              type_counts: {
                ...previous.type_counts,
                [item.resource_type]: Math.max(
                  0,
                  (previous.type_counts[item.resource_type] || 0) - 1
                )
              }
            }
          : previous
      )
      Taro.showToast({ title: '已取消收藏', icon: 'none' })
    } catch (removeError) {
      Taro.showToast({
        title: friendlyError(removeError),
        icon: 'none'
      })
    } finally {
      setBusyId('')
    }
  }

  return (
    <View className='favorites-page'>
      <View className='favorites-heading'>
        <View className='favorites-heading__mark'>
          <View />
        </View>
        <View>
          <Text className='favorites-heading__kicker'>
            把真正有帮助的内容留下来
          </Text>
          <Text className='favorites-heading__title'>我的收藏</Text>
          <Text className='favorites-heading__copy'>
            想再次看到的回答、记忆和练习，会安静地留在这里。
          </Text>
        </View>
      </View>

      <View className='favorites-summary'>
        <Text className='favorites-summary__count'>
          {meta?.total || 0}
        </Text>
        <Text className='favorites-summary__label'>条收藏</Text>
        <Text className='favorites-summary__hint'>只对当前账号可见</Text>
      </View>

      {error && (
        <View className='favorites-notice'>
          <Text>{error}</Text>
          <Button onClick={() => void load()}>重试</Button>
        </View>
      )}

      {filters.length > 0 && (
        <View className='favorites-filters'>
          <Button
            className={`favorites-filter ${
              activeType === 'all' ? 'favorites-filter--active' : ''
            }`}
            onClick={() => setActiveType('all')}
          >
            全部 {meta?.total || 0}
          </Button>
          {filters.map((filter) => (
            <Button
              key={filter.type}
              className={`favorites-filter ${
                activeType === filter.type
                  ? 'favorites-filter--active'
                  : ''
              }`}
              onClick={() => setActiveType(filter.type)}
            >
              {filter.label} {filter.count}
            </Button>
          ))}
        </View>
      )}

      {loading && items.length === 0 ? (
        <View className='favorites-empty'>正在整理收藏</View>
      ) : displayedItems.length === 0 ? (
        <View className='favorites-empty'>
          <View className='favorites-empty__bookmark'>
            <View />
          </View>
          <Text className='favorites-empty__title'>
            {items.length ? '这个分类还没有收藏' : '还没有收藏内容'}
          </Text>
          <Text className='favorites-empty__copy'>
            {items.length
              ? '切换其他分类，或回到对话里收藏一段有帮助的回答。'
              : '在 AI 回答下方点击“收藏”，之后就能从这里重新找到。'}
          </Text>
          <Button
            className='favorites-empty__action'
            onClick={() => Taro.switchTab({ url: '/pages/chat/index' })}
          >
            回到聊天
          </Button>
        </View>
      ) : (
        <View className='favorites-list'>
          {displayedItems.map((item) => (
            <View key={item.favorite_id} className='favorite-card'>
              <View className='favorite-card__top'>
                <View className='favorite-card__type'>
                  {TYPE_LABELS[item.resource_type] || '收藏'}
                </View>
                <Text className='favorite-card__time'>
                  {item.created_at
                    ? formatSessionTime(item.created_at)
                    : '最近收藏'}
                </Text>
              </View>
              <Text className='favorite-card__title'>
                {item.title || '未命名收藏'}
              </Text>
              {item.summary && (
                <ExternalLinkText
                  text={item.summary}
                  className='favorite-card__summary'
                  linkClassName='favorite-card__link'
                />
              )}
              <View className='favorite-card__actions'>
                <Button
                  className='favorite-card__primary'
                  onClick={() => openFavorite(item)}
                >
                  {item.session_id ? '回到对话' : '复制内容'}
                </Button>
                {item.summary && (
                  <Button
                    className='favorite-card__secondary'
                    onClick={() => void copyFavorite(item)}
                  >
                    复制
                  </Button>
                )}
                <Button
                  className='favorite-card__remove'
                  loading={busyId === item.favorite_id}
                  disabled={Boolean(busyId)}
                  onClick={() => void removeFavorite(item)}
                >
                  取消收藏
                </Button>
              </View>
            </View>
          ))}
          {activeType === 'all' && meta?.has_more && (
            <Button
              className='favorites-load-more'
              loading={loadingMore}
              disabled={loadingMore}
              onClick={() => void loadMore()}
            >
              加载更多收藏
            </Button>
          )}
        </View>
      )}
    </View>
  )
}
