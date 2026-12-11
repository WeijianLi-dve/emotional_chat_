// Personal daily overview, search, continuity, weekly plan, and favorites.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import { Button } from 'antd';
import {
  Bookmark,
  Check,
  ChevronRight,
  Clock3,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 3550;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.48);
  backdrop-filter: blur(6px);
`;

const Panel = styled(motion.section)`
  width: min(1120px, 100%);
  max-height: min(90vh, 900px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 18px;
  box-shadow: 0 28px 80px rgba(15, 23, 42, 0.28);
`;

const Header = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 24px;
  background: linear-gradient(
    100deg,
    color-mix(in srgb, var(--accent-soft) 62%, var(--bg-panel)),
    var(--bg-panel) 58%
  );
  border-bottom: 1px solid var(--border-default);

  h2 {
    margin: 0;
    font-size: 20px;
  }

  p {
    margin: 4px 0 0;
    color: var(--text-secondary);
    font-size: 12px;
  }
`;

const CloseButton = styled.button`
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-tertiary);
  background: transparent;
  border: 0;
  border-radius: 8px;
  cursor: pointer;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }
`;

const Body = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 20px 24px 30px;

  @media (max-width: 680px) {
    padding: 14px 14px 90px;
  }
`;

const OverviewGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr) minmax(0, 1fr);
  gap: 12px;

  @media (max-width: 900px) {
    grid-template-columns: 1fr 1fr;
  }

  @media (max-width: 760px) {
    grid-template-columns: 1fr;
  }
`;

const Card = styled.article`
  padding: 16px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 13px;

  h3 {
    margin: 0 0 8px;
    font-size: 14px;
  }

  p {
    margin: 6px 0 0;
    color: var(--text-secondary);
    font-size: 12px;
    line-height: 1.6;
  }
`;

const CheckinCard = styled(Card)`
  width: 100%;
  color: inherit;
  text-align: left;
  background:
    linear-gradient(135deg, var(--accent-soft), transparent 72%),
    var(--bg-subtle);
  border-color: var(--accent-primary);
  box-shadow: 0 8px 24px rgba(37, 99, 235, 0.1);
  cursor: pointer;
  font: inherit;
  transition:
    transform 0.16s ease,
    box-shadow 0.16s ease,
    border-color 0.16s ease;

  &:hover {
    transform: translateY(-1px);
    box-shadow: 0 12px 28px rgba(37, 99, 235, 0.16);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-primary);
    outline-offset: 2px;
  }
`;

const CheckinHint = styled.p`
  font-weight: 600;
`;

const CheckinCta = styled.span`
  min-height: 34px;
  margin-top: 11px;
  padding: 0 11px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #fff;
  background: var(--accent-primary);
  border-radius: 9px;
  font-size: 11px;
  font-weight: 750;
`;

const Stat = styled.div`
  span {
    color: var(--text-tertiary);
    font-size: 10px;
  }

  strong {
    display: block;
    margin-top: 5px;
    font-size: 22px;
  }
`;

const SearchRow = styled.form`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px;
  padding: 5px;
  margin-top: 10px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 12px;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease;

  &:focus-within {
    border-color: var(--accent-primary);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
  }
`;

const SearchField = styled.div`
  position: relative;
  min-width: 0;

  > svg {
    position: absolute;
    top: 50%;
    left: 12px;
    z-index: 1;
    color: var(--text-tertiary);
    transform: translateY(-50%);
    pointer-events: none;
  }

  input {
    width: 100%;
    height: 40px;
    padding: 0 38px 0 36px;
    color: var(--text-primary);
    background: transparent;
    border: 0;
    border-radius: 8px;
    outline: none;
    font: inherit;
    font-size: 12px;

    &:focus {
      box-shadow: none;
    }
  }
`;

const ClearSearchButton = styled.button`
  position: absolute;
  top: 50%;
  right: 8px;
  width: 27px;
  height: 27px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-tertiary);
  background: transparent;
  border: 0;
  border-radius: 7px;
  cursor: pointer;
  transform: translateY(-50%);

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }
`;

const SearchSubmit = styled(Button)`
  min-width: 88px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-radius: 8px;
  font-size: 11px;
  font-weight: 700;

  @media (max-width: 560px) {
    width: 100%;
  }
`;

const SearchResults = styled.div`
  max-height: 286px;
  margin-top: 10px;
  padding-right: 3px;
  display: grid;
  gap: 7px;
  overflow-y: auto;
`;

const SearchMeta = styled.span`
  padding: 3px 8px;
  color: var(--text-tertiary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 6px;
  font-size: 11px;
`;

const SearchEmpty = styled.div`
  padding: 13px 14px;
  color: var(--text-tertiary);
  background: var(--bg-subtle);
  border: 1px dashed var(--border-default);
  border-radius: 10px;
  font-size: 11px;
`;

const Result = styled.button`
  width: 100%;
  padding: 11px 12px;
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  color: var(--text-secondary);
  text-align: left;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;

  &:hover {
    border-color: var(--accent-primary);
    background: var(--bg-hover);
  }

  strong {
    display: block;
    color: var(--text-primary);
    font-size: 12px;
  }

  small {
    display: block;
    margin-top: 3px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

const Action = styled.button`
  min-height: 32px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-secondary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 650;

  &:disabled {
    cursor: default;
    opacity: 0.62;
  }
`;

const SectionTitle = styled.h3`
  margin: 0 0 9px;
  font-size: 14px;
`;

const SectionBlock = styled.section`
  margin-top: 18px;
`;

const SectionHeading = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 9px;

  ${SectionTitle} {
    margin-bottom: 0;
  }
`;

const BottomGrid = styled.div`
  margin-top: 18px;
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(280px, 0.9fr);
  align-items: stretch;
  gap: 14px;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
`;

const ResourceSection = styled.section`
  min-width: 0;
  padding: 16px;
  display: flex;
  flex-direction: column;
  background: color-mix(in srgb, var(--bg-subtle) 62%, var(--bg-panel));
  border: 1px solid var(--border-default);
  border-radius: 15px;
`;

const ResourceHeader = styled.div`
  margin-bottom: 12px;
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;

  h3 {
    margin: 0;
    font-size: 14px;
  }

  p {
    margin: 3px 0 0;
    color: var(--text-tertiary);
    font-size: 10px;
    line-height: 1.45;
  }
`;

const ResourceIcon = styled.span`
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--accent-primary);
  background: var(--accent-soft);
  border-radius: 10px;
`;

const ResourceCount = styled.span`
  color: var(--text-tertiary);
  font-size: 10px;
  white-space: nowrap;
`;

const PlanGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px;

  @media (max-width: 620px) {
    grid-template-columns: 1fr;
  }
`;

const PlanCard = styled(Card)`
  min-height: 178px;
  display: flex;
  flex-direction: column;
  background: var(--bg-panel);
`;

const PlanAction = styled(Action)`
  margin-top: auto;
  align-self: flex-start;
`;

const FavoriteGroups = styled.div`
  display: grid;
  align-content: start;
  gap: 10px;
`;

const FavoriteCard = styled(Card)`
  background: var(--bg-panel);
`;

const FavoriteType = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 7px;

  strong {
    font-size: 12px;
  }

  span {
    color: var(--text-tertiary);
    font-size: 10px;
  }
`;

const FavoriteItem = styled.div`
  padding: 8px 9px;
  display: flex;
  align-items: flex-start;
  gap: 7px;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border-radius: 8px;
  font-size: 11px;
  line-height: 1.45;

  & + & {
    margin-top: 6px;
  }

  svg {
    flex: 0 0 auto;
    margin-top: 2px;
    color: var(--accent-primary);
  }
`;

const FavoriteCopy = styled.span`
  min-width: 0;
  flex: 1;
`;

const FavoriteRemove = styled.button`
  width: 25px;
  height: 25px;
  flex: 0 0 25px;
  display: inline-grid;
  place-items: center;
  color: var(--text-tertiary);
  background: transparent;
  border: 0;
  border-radius: 7px;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: var(--danger);
    background: color-mix(in srgb, var(--danger) 9%, transparent);
  }

  &:disabled {
    cursor: wait;
    opacity: 0.45;
  }
`;

const FavoriteLoadStatus = styled.div`
  min-height: 38px;
  margin-top: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  color: var(--text-tertiary);
  font-size: 10px;

  .spinner {
    animation: spin 1s linear infinite;
  }

  button {
    min-height: 30px;
    padding: 0 10px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--accent-primary);
    background: var(--accent-soft);
    border: 0;
    border-radius: 8px;
    cursor: pointer;
    font: inherit;
    font-size: 10px;
    font-weight: 700;
  }
`;

const TYPE_LABELS = {
  answer: 'AI 回答',
  message: '聊天',
  memory: '记忆',
  practice: '自助练习',
  plan: '计划',
  resource: '资源',
  timeline_event: '事件',
  journal: '日记',
};

const normalizePlanTitle = (value) =>
  String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

const FAVORITES_PAGE_SIZE = 24;

const favoritePageMeta = (result) => {
  const items = result?.favorites || [];
  const fallbackCounts = items.reduce((counts, item) => {
    counts[item.resource_type] = (counts[item.resource_type] || 0) + 1;
    return counts;
  }, {});
  return {
    total: Number(result?.total ?? items.length),
    typeCounts: result?.type_counts || fallbackCounts,
    nextCursor: result?.next_cursor || null,
    hasMore: Boolean(result?.has_more),
  };
};

const formatSourceTime = (value) => {
  if (!value) return '来源时间未知';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '来源时间未知';
  return `来源：${date.toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
  })}`;
};

const TodayDashboardPanel = ({
  open,
  onClose,
  onContinueChat = (..._args: any[]) => {},
  onOpenGrowth,
  onOpenWellness = (..._args: any[]) => {},
  onOpenMemoryGraph = (..._args: any[]) => {},
}) => {
  const { message, confirm } = useAppFeedback();
  const [dashboard, setDashboard] = useState(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [weeklyPlan, setWeeklyPlan] = useState(null);
  const [favorites, setFavorites] = useState([]);
  const [favoriteMeta, setFavoriteMeta] = useState<{
    total: number;
    typeCounts: Record<string, number>;
    nextCursor: string | null;
    hasMore: boolean;
  }>({
    total: 0,
    typeCounts: {},
    nextCursor: null,
    hasMore: false,
  });
  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const [favoriteLoadingMore, setFavoriteLoadingMore] = useState(false);
  const [favoriteLoadError, setFavoriteLoadError] = useState('');
  const [favoriteBusyId, setFavoriteBusyId] = useState('');
  const [continuityBusy, setContinuityBusy] = useState('');
  const searchRequestRef = useRef(0);
  const favoriteRequestRef = useRef(0);
  const favoriteLoadingMoreRef = useRef(false);

  const load = useCallback(async () => {
    if (!open) return;
    const requestId = favoriteRequestRef.current + 1;
    favoriteRequestRef.current = requestId;
    setFavoriteLoading(true);
    setFavoriteLoadError('');
    try {
      const [dashboardResult, planResult, favoriteResult] = await Promise.all([
        ChatAPI.getPersonalDashboard(),
        ChatAPI.getPersonalWeeklyPlan(),
        ChatAPI.getPersonalFavorites(FAVORITES_PAGE_SIZE),
      ]);
      if (favoriteRequestRef.current !== requestId) return;
      setDashboard(dashboardResult);
      setWeeklyPlan(planResult);
      setFavorites(favoriteResult.favorites || []);
      setFavoriteMeta(favoritePageMeta(favoriteResult));
    } catch (error) {
      if (favoriteRequestRef.current === requestId) {
        setFavoriteLoadError(
          error.response?.data?.detail || '加载收藏夹失败。'
        );
      }
      message.error(error.response?.data?.detail || '加载今日首页失败。');
    } finally {
      if (favoriteRequestRef.current === requestId) {
        setFavoriteLoading(false);
      }
    }
  }, [message, open]);

  useEffect(() => {
    load();
  }, [load]);

  const handleQueryChange = (event) => {
    const nextQuery = event.target.value;
    setQuery(nextQuery);
    setResults([]);
    setHasSearched(false);
    if (!nextQuery.trim()) {
      searchRequestRef.current += 1;
      setSearching(false);
    }
  };

  const clearSearch = () => {
    searchRequestRef.current += 1;
    setQuery('');
    setResults([]);
    setHasSearched(false);
    setSearching(false);
  };

  const search = async (event) => {
    event.preventDefault();
    const normalizedQuery = query.trim();
    if (!normalizedQuery) {
      clearSearch();
      return;
    }
    const requestId = searchRequestRef.current + 1;
    searchRequestRef.current = requestId;
    setSearching(true);
    try {
      const response = await ChatAPI.searchPersonalData(normalizedQuery, 30);
      if (searchRequestRef.current === requestId) {
        setResults(response.results || []);
        setHasSearched(true);
      }
    } catch (error) {
      if (searchRequestRef.current === requestId) {
        setHasSearched(true);
        message.error(error.response?.data?.detail || '全局搜索失败。');
      }
    } finally {
      if (searchRequestRef.current === requestId) {
        setSearching(false);
      }
    }
  };

  const createPlan = async (item) => {
    try {
      await ChatAPI.createGrowthPlan({
        title: item.title,
        goal: item.goal,
        motivation: item.motivation,
        weekly_target: item.weekly_target,
        target_date: null,
      });
      message.success('本周计划已创建。');
      await load();
    } catch (error) {
      message.warning(
        error.response?.data?.detail || '创建本周计划失败。'
      );
    }
  };

  const dismissContinuity = async () => {
    if (!dashboard?.continuity_prompt) return;
    const confirmed = await confirm({
      title: '不再提起这个话题？',
      content: '这段记忆仍会保留，但不会再用作“上次聊到哪里”的提醒。',
      okText: '不再提起',
      cancelText: '保留提醒',
    });
    if (!confirmed) return;
    setContinuityBusy('dismiss');
    try {
      await ChatAPI.dismissContinuityPrompt(
        dashboard.continuity_prompt.source_memory_id,
        { forever: true }
      );
      message.success('已关闭这个话题的连续性提醒。');
      await load();
    } finally {
      setContinuityBusy('');
    }
  };

  const snoozeContinuity = async () => {
    if (!dashboard?.continuity_prompt) return;
    setContinuityBusy('snooze');
    try {
      await ChatAPI.snoozeContinuityPrompt(
        dashboard.continuity_prompt.source_memory_id,
        24
      );
      message.success('已安排明天再提醒。');
      await load();
    } catch (error) {
      message.error(error.response?.data?.detail || '稍后提醒设置失败。');
    } finally {
      setContinuityBusy('');
    }
  };

  const favoriteGroups = useMemo(() => {
    const groups = {};
    favorites.forEach((item) => {
      groups[item.resource_type] = groups[item.resource_type] || [];
      groups[item.resource_type].push(item);
    });
    return groups;
  }, [favorites]);

  const favoriteTypeTotal = Object.values(favoriteMeta.typeCounts).filter(
    (count) => Number(count) > 0
  ).length;

  const loadMoreFavorites = useCallback(async () => {
    if (
      favoriteLoading ||
      favoriteLoadingMoreRef.current ||
      !favoriteMeta.hasMore ||
      !favoriteMeta.nextCursor
    ) {
      return;
    }
    favoriteLoadingMoreRef.current = true;
    setFavoriteLoadingMore(true);
    setFavoriteLoadError('');
    try {
      const result = await ChatAPI.getPersonalFavorites(
        FAVORITES_PAGE_SIZE,
        favoriteMeta.nextCursor
      );
      setFavorites((current) => {
        const existingIds = new Set(
          current.map((favorite) => favorite.favorite_id)
        );
        return [
          ...current,
          ...(result.favorites || []).filter(
            (favorite) => !existingIds.has(favorite.favorite_id)
          ),
        ];
      });
      setFavoriteMeta(favoritePageMeta(result));
    } catch (error) {
      setFavoriteLoadError(
        error.response?.data?.detail || '加载更多收藏失败。'
      );
    } finally {
      favoriteLoadingMoreRef.current = false;
      setFavoriteLoadingMore(false);
    }
  }, [
    favoriteLoading,
    favoriteMeta.hasMore,
    favoriteMeta.nextCursor,
  ]);

  const handleBodyScroll = (event) => {
    const element = event.currentTarget;
    if (
      element.scrollHeight - element.scrollTop - element.clientHeight <
      240
    ) {
      loadMoreFavorites();
    }
  };

  const removeFavorite = async (item) => {
    if (!item?.favorite_id || favoriteBusyId) return;
    const confirmed = await confirm({
      title: '取消这条收藏？',
      content: '只会从收藏夹移出，不会删除原始回答、记忆或练习。',
      okText: '取消收藏',
      danger: true,
    });
    if (!confirmed) return;
    setFavoriteBusyId(item.favorite_id);
    try {
      await ChatAPI.togglePersonalFavorite({
        resource_type: item.resource_type,
        resource_id: item.resource_id,
        title: item.title || '',
        summary: item.summary || '',
        favorite: false,
      });
      setFavorites((current) =>
        current.filter((favorite) => favorite.favorite_id !== item.favorite_id)
      );
      setFavoriteMeta((current) => {
        const typeCounts = { ...current.typeCounts };
        const nextTypeCount = Math.max(
          0,
          Number(typeCounts[item.resource_type] || 0) - 1
        );
        if (nextTypeCount) typeCounts[item.resource_type] = nextTypeCount;
        else delete typeCounts[item.resource_type];
        return {
          ...current,
          total: Math.max(0, current.total - 1),
          typeCounts,
        };
      });
      message.success('已取消收藏。');
    } catch (error) {
      message.error(error.response?.data?.detail || '取消收藏失败。');
    } finally {
      setFavoriteBusyId('');
    }
  };

  const activePlans = (dashboard?.plans || []).filter(
    (plan) => plan.status === 'active'
  );

  return (
    <AnimatePresence>
      {open && (
        <Overlay
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <Panel
            role="dialog"
            aria-modal="true"
            aria-label="今日首页"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.99 }}
          >
            <Header>
              <div>
                <h2>今日首页</h2>
                <p>{dashboard?.date || '正在读取今天的状态…'}</p>
              </div>
              <CloseButton
                type="button"
                onClick={onClose}
                aria-label="关闭今日首页"
              >
                <X size={19} />
              </CloseButton>
            </Header>
            <Body
              data-testid="today-dashboard-body"
              onScroll={handleBodyScroll}
            >
              <OverviewGrid>
                <Card>
                  <Stat>
                    <span>当前情绪</span>
                    <strong>{dashboard?.emotional_state?.emotion || '暂无记录'}</strong>
                  </Stat>
                  <p>
                    强度 {dashboard?.emotional_state?.intensity ?? '—'} · 今日日记{' '}
                    {dashboard?.emotional_state?.journal_count || 0} 篇
                  </p>
                </Card>
                <CheckinCard
                  as="button"
                  type="button"
                  onClick={onOpenGrowth}
                  aria-label="打开成长计划并打卡"
                >
                  <Stat>
                    <span>今日打卡</span>
                    <strong>{dashboard?.today?.checkins || 0} 次已完成</strong>
                  </Stat>
                  <p>
                    平均进度 {dashboard?.today?.average_progress || 0}% · 待查看提醒{' '}
                    {dashboard?.today?.due_reminders || 0}
                  </p>
                  <CheckinHint>
                    {activePlans.length
                      ? `当前计划：${activePlans[0].title}`
                      : '还没有进行中的计划，先创建一个小目标。'}
                  </CheckinHint>
                  <CheckinCta>
                    <Check size={13} /> 去成长计划打卡 <ChevronRight size={13} />
                  </CheckinCta>
                </CheckinCard>
                <Card>
                  <Stat>
                    <span>最近对话</span>
                    <strong>{dashboard?.latest_session?.title || '还没有对话'}</strong>
                  </Stat>
                  <p>继续聊聊今天发生的事，或从下面的连续性提醒开始。</p>
                </Card>
              </OverviewGrid>

              {dashboard?.continuity_prompt && (
                <SectionBlock>
                  <SectionHeading>
                    <SectionTitle>上次聊到哪里</SectionTitle>
                  </SectionHeading>
                  <Card>
                    <p style={{ marginTop: 0 }}>{dashboard.continuity_prompt.prompt}</p>
                    <p style={{ color: 'var(--text-tertiary)', fontSize: 11 }}>
                      {formatSourceTime(dashboard.continuity_prompt.created_at)}
                    </p>
                    <div style={{ display: 'flex', gap: 7, marginTop: 10 }}>
                      <Action
                        type="button"
                        onClick={() => {
                          onContinueChat(dashboard.continuity_prompt.prompt);
                          onClose();
                        }}
                      >
                        <ChevronRight size={11} /> 继续聊
                      </Action>
                      <Action
                        type="button"
                        onClick={snoozeContinuity}
                        disabled={Boolean(continuityBusy)}
                      >
                        <Clock3 size={11} />{' '}
                        {continuityBusy === 'snooze' ? '安排中…' : '稍后提醒'}
                      </Action>
                      <Action
                        type="button"
                        onClick={dismissContinuity}
                        disabled={Boolean(continuityBusy)}
                      >
                        {continuityBusy === 'dismiss' ? '处理中…' : '不再提起'}
                      </Action>
                    </div>
                  </Card>
                </SectionBlock>
              )}

              <SectionBlock>
                <SectionHeading>
                  <SectionTitle>全局个人搜索</SectionTitle>
                  {searching ? (
                    <SearchMeta>正在搜索…</SearchMeta>
                  ) : hasSearched ? (
                    <SearchMeta>{results.length} 条结果</SearchMeta>
                  ) : null}
                </SectionHeading>
                <SearchRow onSubmit={search}>
                  <SearchField>
                    <Search size={15} />
                    <input
                      value={query}
                      onChange={handleQueryChange}
                      placeholder="搜索聊天、记忆、日记、计划、重要事件…"
                      aria-label="搜索个人数据"
                      autoComplete="off"
                    />
                    {query && (
                      <ClearSearchButton
                        type="button"
                        onClick={clearSearch}
                        aria-label="清空搜索"
                      >
                        <X size={14} />
                      </ClearSearchButton>
                    )}
                  </SearchField>
                  <SearchSubmit
                    type="primary"
                    htmlType="submit"
                    loading={searching}
                    disabled={!query.trim()}
                    icon={!searching ? <Search size={13} /> : undefined}
                  >
                    {searching ? '搜索中' : '搜索'}
                  </SearchSubmit>
                </SearchRow>
                {(searching || hasSearched) && (
                  <SearchResults aria-live="polite">
                    {results.map((item) => (
                      <Result
                        key={`${item.type}-${item.resource_id}`}
                        type="button"
                        onClick={() => {
                          if (item.type === 'message') {
                            onContinueChat(`继续讨论：${item.title}`);
                          } else if (item.type === 'plan') {
                            onOpenGrowth();
                          } else if (item.type === 'memory') {
                            onOpenMemoryGraph();
                          } else {
                            onOpenWellness();
                          }
                          onClose();
                        }}
                      >
                        <span>{TYPE_LABELS[item.type] || item.type}</span>
                        <span>
                          <strong>{item.title || '无标题'}</strong>
                          <small>{item.snippet}</small>
                        </span>
                        <ChevronRight size={13} />
                      </Result>
                    ))}
                    {searching && results.length === 0 && (
                      <SearchEmpty>正在查找相关记录…</SearchEmpty>
                    )}
                    {!searching && hasSearched && results.length === 0 && (
                      <SearchEmpty>没有找到匹配内容，换个关键词试试。</SearchEmpty>
                    )}
                  </SearchResults>
                )}
              </SectionBlock>

              <BottomGrid>
                <ResourceSection>
                  <ResourceHeader>
                    <ResourceIcon>
                      <Sparkles size={16} />
                    </ResourceIcon>
                    <div>
                      <h3>AI 本周最小计划</h3>
                      <p>结合近期状态，为你保留真正可执行的小目标。</p>
                    </div>
                    <ResourceCount>
                      {weeklyPlan?.recommendations?.length || 0} 项建议
                    </ResourceCount>
                  </ResourceHeader>
                  {weeklyPlan?.recommendations?.length ? (
                    <PlanGrid>
                      {weeklyPlan.recommendations.map((item) => (
                        <PlanCard key={`${item.category}-${item.title}`}>
                          <h3>{item.title}</h3>
                          <p>{item.goal}</p>
                          <p>
                            每周 {item.weekly_target} 次 · {item.adaptive_reason}
                          </p>
                          <PlanAction
                            type="button"
                            onClick={() => createPlan(item)}
                            disabled={(dashboard?.plans || []).some(
                              (plan) =>
                                plan.status !== 'archived' &&
                                normalizePlanTitle(plan.title) ===
                                  normalizePlanTitle(item.title)
                            )}
                          >
                            <Check size={11} />{' '}
                            {(dashboard?.plans || []).some(
                              (plan) =>
                                plan.status !== 'archived' &&
                                normalizePlanTitle(plan.title) ===
                                  normalizePlanTitle(item.title)
                            )
                              ? '已在计划中'
                              : '加入计划'}
                          </PlanAction>
                        </PlanCard>
                      ))}
                    </PlanGrid>
                  ) : (
                    <PlanCard>
                      <p style={{ marginTop: 0 }}>
                        暂时没有新的本周建议，保持当前节奏就好。
                      </p>
                    </PlanCard>
                  )}
                </ResourceSection>

                <ResourceSection>
                  <ResourceHeader>
                    <ResourceIcon>
                      <Bookmark size={16} />
                    </ResourceIcon>
                    <div>
                      <h3>我的收藏夹</h3>
                      <p>把想再次使用的对话、记忆和练习放在这里。</p>
                    </div>
                    <ResourceCount>
                      {favoriteTypeTotal} 类收藏 · {favoriteMeta.total} 条
                    </ResourceCount>
                  </ResourceHeader>
                  {favoriteLoading ? (
                    <FavoriteLoadStatus role="status">
                      <Loader2 size={13} className="spinner" />
                      正在加载收藏夹…
                    </FavoriteLoadStatus>
                  ) : favoriteLoadError && favoriteMeta.total === 0 ? (
                    <FavoriteLoadStatus role="alert">
                      {favoriteLoadError}
                      <button type="button" onClick={load}>
                        <RefreshCw size={12} /> 重新加载
                      </button>
                    </FavoriteLoadStatus>
                  ) : favoriteMeta.total === 0 ? (
                    <Card>
                      <p style={{ marginTop: 0 }}>
                        还没有收藏内容。可在消息、记忆和自助练习中收藏。
                      </p>
                    </Card>
                  ) : (
                    <FavoriteGroups>
                      {Object.entries(favoriteGroups).map(([type, rawItems]) => {
                        const items = rawItems as any[];
                        return (
                        <FavoriteCard key={type}>
                          <FavoriteType>
                            <strong>{TYPE_LABELS[type] || type}</strong>
                            <span>
                              {favoriteMeta.typeCounts[type] || items.length} 条
                            </span>
                          </FavoriteType>
                          {items.map((item) => (
                            <FavoriteItem key={item.favorite_id}>
                              <Bookmark size={12} />
                              <FavoriteCopy>
                                {item.title || item.resource_id}
                              </FavoriteCopy>
                              <FavoriteRemove
                                type="button"
                                aria-label={`取消收藏：${
                                  item.title || item.resource_id
                                }`}
                                title="取消收藏"
                                disabled={favoriteBusyId === item.favorite_id}
                                onClick={() => removeFavorite(item)}
                              >
                                <X size={12} />
                              </FavoriteRemove>
                            </FavoriteItem>
                          ))}
                        </FavoriteCard>
                        );
                      })}
                      <FavoriteLoadStatus aria-live="polite">
                        {favoriteLoadingMore ? (
                          <>
                            <Loader2 size={13} className="spinner" />
                            正在加载更多收藏…
                          </>
                        ) : favoriteLoadError ? (
                          <button
                            type="button"
                            onClick={loadMoreFavorites}
                          >
                            <RefreshCw size={12} /> 加载失败，点击重试
                          </button>
                        ) : favoriteMeta.hasMore ? (
                          <button
                            type="button"
                            onClick={loadMoreFavorites}
                          >
                            加载更多收藏
                          </button>
                        ) : (
                          `已加载全部 ${favoriteMeta.total} 条收藏`
                        )}
                      </FavoriteLoadStatus>
                    </FavoriteGroups>
                  )}
                </ResourceSection>
              </BottomGrid>
            </Body>
          </Panel>
        </Overlay>
      )}
    </AnimatePresence>
  );
};

export default TodayDashboardPanel;
