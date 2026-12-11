import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import {
  Bookmark,
  BookOpen,
  Brain,
  Check,
  Edit3,
  GitMerge,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { parseDateTime } from '../utils/formatters';

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 3700;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.5);
  backdrop-filter: blur(6px);
`;

const Panel = styled(motion.section)`
  width: min(1120px, 100%);
  height: min(86vh, 850px);
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  overflow: hidden;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 20px;
  box-shadow: 0 30px 90px rgba(15, 23, 42, 0.3);
`;

const Header = styled.header`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 20px;
  border-bottom: 1px solid var(--border-default);

  h2 {
    margin: 0;
    font-size: 18px;
  }

  p {
    margin: 3px 0 0;
    color: var(--text-secondary);
    font-size: 11px;
  }
`;

const Toolbar = styled.div`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  padding: 12px 18px;
  background: linear-gradient(180deg, var(--bg-subtle), var(--bg-panel));
  border-bottom: 1px solid var(--border-default);

  @media (max-width: 760px) {
    grid-template-columns: 1fr;
  }
`;

const ModeSwitch = styled.div`
  display: inline-flex;
  flex: 0 0 auto;
  gap: 3px;
  padding: 3px;
  background: color-mix(in srgb, var(--bg-panel) 72%, transparent);
  border: 1px solid var(--border-default);
  border-radius: 11px;
`;

const ModeButton = styled.button`
  height: 32px;
  padding: 0 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: ${(props) =>
    props.$active ? 'var(--text-primary)' : 'var(--text-tertiary)'};
  background: ${(props) =>
    props.$active ? 'var(--bg-panel)' : 'transparent'};
  border: 0;
  border-radius: 8px;
  box-shadow: ${(props) =>
    props.$active ? '0 1px 5px rgba(15, 23, 42, 0.1)' : 'none'};
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
`;

const GraphTools = styled.div`
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 7px;

  @media (max-width: 760px) {
    align-items: stretch;
    flex-direction: column;
  }
`;

const SearchBox = styled.label`
  position: relative;
  min-width: 190px;
  flex: 1;

  svg {
    position: absolute;
    top: 50%;
    left: 11px;
    color: var(--text-tertiary);
    transform: translateY(-50%);
    pointer-events: none;
  }

  input {
    width: 100%;
    height: 36px;
    padding: 0 12px 0 34px;
    color: var(--text-primary);
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
    border-radius: 10px;
    outline: none;
    font: inherit;
    font-size: 11px;

    &:focus {
      border-color: var(--accent-primary);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }
  }
`;

const FilterGroup = styled.div`
  min-width: 0;
  display: flex;
  gap: 5px;
  overflow-x: auto;
  padding: 2px;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
`;

const ScopeSwitch = styled.div`
  display: inline-flex;
  flex: 0 0 auto;
  gap: 3px;
  padding: 3px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 10px;

  button {
    height: 28px;
    padding: 0 9px;
    color: var(--text-tertiary);
    background: transparent;
    border: 0;
    border-radius: 7px;
    cursor: pointer;
    font: inherit;
    font-size: 9px;
    font-weight: 700;
    white-space: nowrap;
  }

  button[data-active='true'] {
    color: var(--accent-primary);
    background: var(--accent-soft);
  }
`;

const Filter = styled.button`
  height: 32px;
  padding: 0 10px;
  color: ${(props) =>
    props.$active ? 'var(--accent-primary)' : 'var(--text-secondary)'};
  background: ${(props) =>
    props.$active ? 'var(--accent-soft)' : 'var(--bg-panel)'};
  border: 1px solid
    ${(props) =>
      props.$active ? 'color-mix(in srgb, var(--accent-primary) 28%, var(--border-default))' : 'var(--border-default)'};
  border-radius: 999px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 650;
  white-space: nowrap;
  transition: border-color 0.15s ease, background 0.15s ease;

  &:hover {
    border-color: var(--accent-primary);
  }
`;

const MergeButton = styled.button`
  height: 34px;
  padding: 0 11px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #fff;
  background: var(--accent-primary);
  border: 1px solid var(--accent-primary);
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
`;

const Content = styled.div`
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;

  @media (max-width: 840px) {
    grid-template-columns: 1fr;
  }
`;

const Graph = styled.div`
  min-height: 0;
  overflow: auto;
  padding: 12px;
  background:
    radial-gradient(circle at center, var(--accent-soft), transparent 55%),
    var(--bg-subtle);

  svg {
    display: block;
    min-width: 760px;
  }
`;

const Detail = styled.aside`
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
  background: var(--bg-panel);
  border-left: 1px solid var(--border-default);

  h3 {
    margin: 0 0 10px;
    font-size: 15px;
  }
`;

const SummaryCard = styled.article`
  padding: 15px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 13px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.035);

  &:hover {
    border-color: color-mix(in srgb, var(--accent-primary) 22%, var(--border-default));
  }
`;

const SummaryWorkspace = styled.div`
  min-height: 0;
  overflow-y: auto;
  padding: 18px;
  background: var(--bg-subtle);
`;

const SummaryToolbar = styled.div`
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;

  h3 {
    margin: 0;
    font-size: 15px;
  }

  p {
    margin: 4px 0 0;
    color: var(--text-secondary);
    font-size: 10px;
  }

  @media (max-width: 560px) {
    align-items: stretch;
    flex-direction: column;
  }
`;

const SummaryPolicy = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 11px;
  margin-bottom: 12px;
  color: var(--text-secondary);
  background: var(--accent-soft);
  border: 1px solid
    color-mix(in srgb, var(--accent-primary) 16%, var(--border-default));
  border-radius: 10px;
  font-size: 10px;
  line-height: 1.55;

  svg {
    flex: 0 0 auto;
    margin-top: 1px;
    color: var(--accent-primary);
  }
`;

const SummaryActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
`;

const SummaryAction = styled.button`
  height: 34px;
  padding: 0 11px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: ${(props) =>
    props.$primary ? '#fff' : 'var(--text-secondary)'};
  background: ${(props) =>
    props.$primary ? 'var(--accent-primary)' : 'var(--bg-panel)'};
  border: 1px solid
    ${(props) =>
      props.$primary ? 'var(--accent-primary)' : 'var(--border-default)'};
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
`;

const SummaryGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
  }
`;

const SummaryText = styled.p`
  margin: 10px 0 0;
  color: var(--text-secondary);
  font-size: 11px;
  line-height: 1.65;
  white-space: pre-wrap;
`;

const SummaryImpact = styled.p`
  margin: 8px 0 0;
  color: var(--text-tertiary);
  font-size: 9px;
  line-height: 1.55;
`;

const SummaryStatus = styled.span`
  padding: 3px 8px;
  color: ${(props) =>
    props.$confirmed ? 'var(--accent-primary)' : 'var(--text-tertiary)'};
  background: ${(props) =>
    props.$confirmed ? 'var(--accent-soft)' : 'var(--bg-subtle)'};
  border-radius: 999px;
  font-size: 9px;
  font-weight: 700;
`;

const SummaryTitleInput = styled.input`
  width: 100%;
  height: 38px;
  padding: 0 10px;
  color: var(--text-primary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 9px;
  outline: none;
  font: inherit;
  font-size: 11px;

  &:focus {
    border-color: var(--accent-primary);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
`;

const Meta = styled.div`
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr);
  gap: 7px;
  margin-top: 8px;
  color: var(--text-secondary);
  font-size: 10px;
  line-height: 1.5;

  span:nth-child(odd) {
    color: var(--text-tertiary);
  }
`;

const NodeSummary = styled.textarea`
  width: 100%;
  min-height: 110px;
  margin-top: 10px;
  padding: 9px 10px;
  color: var(--text-primary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 9px;
  font: inherit;
  font-size: 12px;
  line-height: 1.6;
  resize: vertical;
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 10px;

  button {
    min-height: 32px;
    padding: 0 10px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--text-secondary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 8px;
    cursor: pointer;
    font: inherit;
    font-size: 10px;
    font-weight: 650;
  }

  button.danger {
    color: var(--danger);
  }

  button.confirm {
    color: var(--accent-primary);
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent-primary) 22%, var(--border-default));
  }
`;

const Empty = styled.div`
  display: grid;
  place-items: center;
  padding: 30px;
  color: var(--text-tertiary);
  text-align: center;
  font-size: 12px;
`;

const KIND_META = {
  person: { label: '人物与关系', color: '#f59e0b' },
  event: { label: '事件', color: '#60a5fa' },
  preference: { label: '偏好', color: '#10b981' },
  goal: { label: '目标', color: '#8b5cf6' },
  emotion: { label: '情绪与关注', color: '#f87171' },
};

const VALIDITY_LABELS = {
  valid: '有效',
  expiring: '即将到期',
  expired: '已过期',
};

const MemoryGraphPanel = ({ isOpen, onClose, userId, messages = [] }) => {
  const { message, confirm } = useAppFeedback();
  const [graph, setGraph] = useState(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('all');
  const [graphScope, setGraphScope] = useState('related');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState('');
  const [mergeSelection, setMergeSelection] = useState([]);
  const [summaryMode, setSummaryMode] = useState(false);
  const [summaries, setSummaries] = useState([]);
  const [selectedSummary, setSelectedSummary] = useState(null);
  const [summaryTitle, setSummaryTitle] = useState('');
  const [summaryDraft, setSummaryDraft] = useState('');
  const [summaryConfirmed, setSummaryConfirmed] = useState(false);
  const [favoriteKeys, setFavoriteKeys] = useState([]);
  const latestUserQuery = useMemo(
    () =>
      [...messages]
        .reverse()
        .find((item) => item.role === 'user' && item.content?.trim())
        ?.content?.trim() || '',
    [messages]
  );
  const load = useCallback(async () => {
    if (!isOpen) return;
    setLoading(true);
    try {
      const [graphResult, summaryResult, favoriteResult] = await Promise.all([
        ChatAPI.getMemoryKnowledgeGraph(userId, {
          scope: graphScope,
          query: latestUserQuery,
        }),
        ChatAPI.getMemorySummaries(),
        ChatAPI.getPersonalFavorites(),
      ]);
      setGraph(graphResult);
      setSummaries(summaryResult.summaries || []);
      setFavoriteKeys(
        (favoriteResult.favorites || [])
          .filter((item) => item.resource_type === 'memory')
          .map((item) => item.resource_id)
      );
    } catch (error) {
      message.error(error.response?.data?.detail || '加载记忆图谱失败');
    } finally {
      setLoading(false);
    }
  }, [
    graphScope,
    isOpen,
    latestUserQuery,
    message,
    userId,
  ]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!isOpen) return;
    setGraphScope(latestUserQuery ? 'related' : 'all');
  }, [isOpen, latestUserQuery]);

  const visibleNodes = useMemo(() => {
    const value = query.trim().toLowerCase();
    return (graph?.nodes || []).filter(
      (node) =>
        (filter === 'all' || node.kind === filter) &&
        (!value ||
          `${node.label} ${node.summary}`.toLowerCase().includes(value))
    );
  }, [graph, filter, query]);

  const positions = useMemo(() => {
    const grouped = new Map();
    visibleNodes.forEach((node) => {
      if (!grouped.has(node.kind)) grouped.set(node.kind, []);
      grouped.get(node.kind).push(node);
    });
    const result = new Map();
    Array.from(grouped.entries()).forEach(([kind, nodes], column) => {
      nodes.forEach((node, row) => {
        result.set(node.id, {
          x: 120 + column * 155,
          y: 62 + row * 82,
        });
      });
    });
    return result;
  }, [visibleNodes]);

  const graphHeight = Math.max(
    420,
    90 + Math.max(0, ...visibleNodes.map((_, index) => index)) * 82
  );

  const selectNode = (node) => {
    setSelected(node);
    setDraft(node.summary);
  };

  const saveNode = async () => {
    if (!selected || !draft.trim()) return;
    try {
      await ChatAPI.updateMemory(userId, selected.id, draft.trim(), draft.trim());
      message.success('记忆节点已更新。');
      await load();
      setSelected(null);
    } catch (error) {
      message.error(error.response?.data?.detail || '更新记忆节点失败。');
    }
  };

  const deleteNode = async () => {
    if (!selected) return;
    const accepted = await confirm({
      title: '删除这个记忆节点？',
      content: '删除后会同时从长期记忆和向量索引中失效。',
      okText: '删除节点',
      danger: true,
    });
    if (!accepted) return;
    await ChatAPI.deleteMemory(userId, selected.id);
    message.success('记忆节点已删除。');
    setSelected(null);
    await load();
  };

  const toggleMerge = (node) => {
    setMergeSelection((current) => {
      if (current.includes(node.id)) {
        return current.filter((id) => id !== node.id);
      }
      return [...current.slice(-1), node.id];
    });
  };

  const openNewSummary = () => {
    setSelectedSummary(null);
    setSummaryTitle('');
    setSummaryDraft('');
    setSummaryConfirmed(false);
  };

  const openSummary = (item) => {
    setSelectedSummary(item);
    setSummaryTitle(item.title);
    setSummaryDraft(item.summary);
    setSummaryConfirmed(item.user_confirmed);
  };

  const saveSummary = async () => {
    if (!summaryTitle.trim()) return;
    const payload = {
      title: summaryTitle,
      summary: summaryDraft,
      tags: selectedSummary?.tags || [],
      source_memory_ids: selectedSummary?.source_memory_ids || [],
      user_confirmed: summaryConfirmed,
    };
    if (selectedSummary) {
      await ChatAPI.updateMemorySummary(selectedSummary.summary_id, payload);
    } else {
      await ChatAPI.createMemorySummary(payload);
    }
    message.success('长期记忆摘要已保存。');
    setSelectedSummary(null);
    await load();
  };

  const generateSummaries = async () => {
    await ChatAPI.generateMemorySummaries();
    message.success('已从现有记忆生成待确认摘要。');
    await load();
  };

  const setSummaryConfirmation = async (summaryItem, nextConfirmed) => {
    const accepted = await confirm({
      title: nextConfirmed ? '确认用于后续对话？' : '取消这条摘要的确认状态？',
      content: nextConfirmed
        ? '确认后，这条长期记忆摘要会作为后续对话的上下文参考。它不会发送给可信联系人，也不会替代原始记忆；你可以随时编辑或取消确认。'
        : '取消后，这条摘要仍会保留在你的摘要列表中，但不会参与后续对话的上下文构建。',
      okText: nextConfirmed ? '确认并启用' : '取消确认',
      danger: !nextConfirmed,
    });
    if (!accepted) return;
    try {
      await ChatAPI.updateMemorySummary(summaryItem.summary_id, {
        title: summaryItem.title,
        summary: summaryItem.summary,
        tags: summaryItem.tags || [],
        source_memory_ids: summaryItem.source_memory_ids || [],
        user_confirmed: nextConfirmed,
      });
      message.success(
        nextConfirmed
          ? '摘要已确认，后续对话会参考这条摘要。'
          : '已取消确认，这条摘要不会再进入对话上下文。'
      );
      await load();
    } catch (error) {
      message.error(error.response?.data?.detail || '更新摘要确认状态失败。');
    }
  };

  const toggleMemoryFavorite = async (resourceId, title, summary) => {
    const isFavorite = favoriteKeys.includes(String(resourceId));
    if (isFavorite) {
      const accepted = await confirm({
        title: '取消收藏这条记忆？',
        content: '只会从收藏夹移出，原始记忆不会被删除。',
        okText: '取消收藏',
        danger: true,
      });
      if (!accepted) return;
    }
    try {
      const result = await ChatAPI.togglePersonalFavorite({
        resource_type: 'memory',
        resource_id: String(resourceId),
        title,
        summary,
        favorite: !isFavorite,
      });
      setFavoriteKeys((current) =>
        result.favorite
          ? Array.from(new Set([...current, String(resourceId)]))
          : current.filter((item) => item !== String(resourceId))
      );
      message.success(result.favorite ? '已加入收藏夹。' : '已取消收藏。');
    } catch (error) {
      message.error(error.response?.data?.detail || '更新收藏失败。');
    }
  };

  const deleteSummary = async (summaryItem) => {
    const accepted = await confirm({
      title: '删除这条长期记忆摘要？',
      content: '摘要删除后无法恢复，原始记忆不会因此被删除。',
      okText: '删除摘要',
      danger: true,
    });
    if (!accepted) return;
    try {
      await ChatAPI.deleteMemorySummary(summaryItem.summary_id);
      message.success('长期记忆摘要已删除。');
      await load();
    } catch (error) {
      message.error(error.response?.data?.detail || '删除摘要失败。');
    }
  };

  const mergeNodes = async () => {
    if (mergeSelection.length !== 2) return;
    const accepted = await confirm({
      title: '合并并移除所选记忆节点？',
      content: '系统会保留一条记忆并移除另一条，此操作无法恢复。',
      okText: '确认合并',
      danger: true,
    });
    if (!accepted) return;
    await ChatAPI.batchReviewMemories(userId, {
      delete_ids: [],
      confirm_ids: [],
      merge_pairs: [
        { keep_id: mergeSelection[0], remove_id: mergeSelection[1] },
      ],
    });
    message.success('记忆节点已合并。');
    setMergeSelection([]);
    setSelected(null);
    await load();
  };

  return (
    <AnimatePresence>
      {isOpen && (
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
            aria-label="个人记忆知识图谱"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.99 }}
          >
            <Header>
              <span
                style={{
                  width: 38,
                  height: 38,
                  display: 'grid',
                  placeItems: 'center',
                  color: 'var(--accent-primary)',
                  background: 'var(--accent-soft)',
                  borderRadius: 11,
                }}
              >
                <Brain size={19} />
              </span>
              <div>
                <h2>个人记忆知识图谱</h2>
                <p>
                  {graph?.scope_label || '全部记忆'} ·{' '}
                  {graph?.summary?.nodes || 0} 个节点 ·{' '}
                  {graph?.summary?.edges || 0} 条关系 ·{' '}
                  {graph?.summary?.conflicts || 0} 个冲突
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭记忆图谱"
                style={{ marginLeft: 'auto', border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--text-tertiary)' }}
              >
                <X size={19} />
              </button>
            </Header>
            <Toolbar>
              <ModeSwitch aria-label="记忆视图">
                <ModeButton
                  type="button"
                  $active={!summaryMode}
                  onClick={() => {
                    setSummaryMode(false);
                    setSelectedSummary(null);
                  }}
                >
                  <Brain size={13} /> 知识图谱
                </ModeButton>
                <ModeButton
                  type="button"
                  $active={summaryMode}
                  onClick={() => {
                    setSummaryMode(true);
                    setSelected(null);
                  }}
                >
                  <BookOpen size={13} /> 可编辑摘要
                </ModeButton>
              </ModeSwitch>
              {!summaryMode ? (
                <GraphTools>
                  <ScopeSwitch aria-label="记忆范围">
                    <button
                      type="button"
                      data-active={graphScope === 'related'}
                      onClick={() => setGraphScope('related')}
                    >
                      与当前话题相关
                    </button>
                    <button
                      type="button"
                      data-active={graphScope === 'recent_7d'}
                      onClick={() => setGraphScope('recent_7d')}
                    >
                      最近 7 天
                    </button>
                    <button
                      type="button"
                      data-active={graphScope === 'all'}
                      onClick={() => setGraphScope('all')}
                    >
                      全部记忆
                    </button>
                  </ScopeSwitch>
                  <SearchBox>
                    <Search size={14} />
                    <input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="搜索人物、事件、偏好、目标或情绪"
                    />
                  </SearchBox>
                  <FilterGroup>
                    <Filter
                      $active={filter === 'all'}
                      onClick={() => setFilter('all')}
                    >
                      全部
                    </Filter>
                    {Object.entries(KIND_META).map(([kind, meta]) => (
                      <Filter
                        key={kind}
                        $active={filter === kind}
                        onClick={() => setFilter(kind)}
                      >
                        {meta.label}
                      </Filter>
                    ))}
                  </FilterGroup>
                  {mergeSelection.length === 2 && (
                    <MergeButton type="button" onClick={mergeNodes}>
                      <GitMerge size={13} /> 合并所选
                    </MergeButton>
                  )}
                </GraphTools>
              ) : (
                <span
                  style={{
                    color: 'var(--text-tertiary)',
                    fontSize: 10,
                    textAlign: 'right',
                  }}
                >
                  整理长期主题，确认后会参与后续对话上下文
                </span>
              )}
            </Toolbar>
            <Content>
              {summaryMode ? (
                <SummaryWorkspace>
                  <SummaryToolbar>
                    <div>
                      <h3>长期记忆摘要</h3>
                      <p>
                        共 {summaries.length} 条，只有你确认的摘要会进入聊天上下文。
                      </p>
                    </div>
                    <SummaryActions>
                      <SummaryAction type="button" onClick={openNewSummary}>
                        <Plus size={12} /> 新建摘要
                      </SummaryAction>
                      <SummaryAction
                        type="button"
                        $primary
                        onClick={generateSummaries}
                      >
                        <RefreshCw size={12} /> 从记忆生成
                      </SummaryAction>
                    </SummaryActions>
                  </SummaryToolbar>
                  <SummaryPolicy>
                    <ShieldAlert size={14} />
                    <span>
                      “待确认”摘要不会进入对话。点击卡片上的“确认用于对话”后，
                      心屿才会在后续对话中参考该摘要；原记忆和其他用户数据不会因此改变。
                    </span>
                  </SummaryPolicy>
                  {summaries.length === 0 ? (
                    <Empty>还没有可编辑的长期记忆摘要。</Empty>
                  ) : (
                    <SummaryGrid>
                      {summaries.map((item) => (
                        <SummaryCard key={item.summary_id}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                            }}
                          >
                            <strong style={{ flex: 1, fontSize: 13 }}>
                              {item.title}
                            </strong>
                            <SummaryStatus $confirmed={item.user_confirmed}>
                              {item.user_confirmed ? '已确认' : '待确认'}
                            </SummaryStatus>
                          </div>
                          <SummaryText>{item.summary}</SummaryText>
                          <SummaryImpact>
                            {item.user_confirmed
                              ? '当前已启用：后续对话可参考此摘要。'
                              : '当前未启用：仅在当前列表中可见，不参与后续对话。'}
                          </SummaryImpact>
                          <Actions>
                            <button
                              type="button"
                              className={item.user_confirmed ? '' : 'confirm'}
                              onClick={() =>
                                setSummaryConfirmation(
                                  item,
                                  !item.user_confirmed
                                )
                              }
                            >
                              <Check size={11} />
                              {item.user_confirmed
                                ? '取消确认'
                                : '确认用于对话'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openSummary(item)}
                            >
                              <Edit3 size={11} /> 编辑
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                toggleMemoryFavorite(
                                  item.summary_id,
                                  item.title,
                                  item.summary
                                )
                              }
                            >
                              <Bookmark
                                size={11}
                                fill={
                                  favoriteKeys.includes(item.summary_id)
                                    ? 'currentColor'
                                    : 'none'
                                }
                              />{' '}
                              {favoriteKeys.includes(item.summary_id)
                                ? '已收藏'
                                : '收藏'}
                            </button>
                            <button
                              type="button"
                              className="danger"
                              onClick={() => deleteSummary(item)}
                            >
                              <Trash2 size={11} /> 删除
                            </button>
                          </Actions>
                        </SummaryCard>
                      ))}
                    </SummaryGrid>
                  )}
                </SummaryWorkspace>
              ) : (
              <Graph>
                {loading ? (
                  <Empty>正在构建知识图谱…</Empty>
                ) : visibleNodes.length === 0 ? (
                  <Empty>
                    {graphScope === 'related'
                      ? '当前话题没有匹配的长期记忆。聊天记录仍会保存在当前会话中。'
                      : graphScope === 'recent_7d'
                        ? '最近 7 天没有生成长期记忆。'
                        : '当前筛选条件下没有记忆节点。'}
                  </Empty>
                ) : (
                  <svg
                    width={Math.max(780, 120 + 155 * Object.keys(KIND_META).length)}
                    height={graphHeight}
                    role="img"
                    aria-label="记忆节点与关系图"
                  >
                    {(graph?.edges || []).map((edge) => {
                      const source = positions.get(edge.source);
                      const target = positions.get(edge.target);
                      if (!source || !target) return null;
                      return (
                        <line
                          key={edge.id}
                          x1={source.x}
                          y1={source.y}
                          x2={target.x}
                          y2={target.y}
                          stroke={edge.relation === 'conflict' ? '#ef4444' : '#94a3b8'}
                          strokeWidth={edge.relation === 'conflict' ? 2 : 1}
                          strokeOpacity={0.55}
                          strokeDasharray={edge.relation === 'related' ? '4 4' : undefined}
                        />
                      );
                    })}
                    {visibleNodes.map((node) => {
                      const point = positions.get(node.id);
                      const meta = KIND_META[node.kind] || KIND_META.event;
                      const active = selected?.id === node.id;
                      const mergeActive = mergeSelection.includes(node.id);
                      return (
                        <g
                          key={node.id}
                          transform={`translate(${point.x}, ${point.y})`}
                          onClick={() => selectNode(node)}
                          style={{ cursor: 'pointer' }}
                        >
                          <circle
                            r={active || mergeActive ? 22 : 18}
                            fill={meta.color}
                            stroke={mergeActive ? 'var(--text-primary)' : '#fff'}
                            strokeWidth={mergeActive ? 4 : 2}
                            opacity={0.94}
                          />
                          {node.conflicts?.length > 0 && (
                            <circle cx={16} cy={-16} r={7} fill="#dc2626" />
                          )}
                          <text
                            x={0}
                            y={38}
                            textAnchor="middle"
                            fill="var(--text-primary)"
                            fontSize={10}
                            fontWeight={active ? 700 : 550}
                          >
                            {String(node.label).slice(0, 12)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                )}
              </Graph>
              )}
              <Detail>
                {summaryMode ? (
                  <>
                    <h3>{selectedSummary ? '编辑记忆摘要' : '新建记忆摘要'}</h3>
                    <SummaryTitleInput
                      value={summaryTitle}
                      onChange={(event) => setSummaryTitle(event.target.value)}
                      placeholder="摘要标题，例如：重要关系"
                    />
                    <NodeSummary
                      value={summaryDraft}
                      onChange={(event) => setSummaryDraft(event.target.value)}
                      placeholder="整理后的长期记忆摘要"
                    />
                    <label style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 9, color: 'var(--text-secondary)', fontSize: 10 }}>
                      <input type="checkbox" checked={summaryConfirmed} onChange={(event) => setSummaryConfirmed(event.target.checked)} />
                      我确认此摘要可用于后续对话
                    </label>
                    <SummaryImpact>
                      勾选并保存后，摘要会参与后续对话上下文；未勾选时只保存在摘要列表中。
                    </SummaryImpact>
                    <Actions>
                      <button type="button" onClick={saveSummary}><Check size={11} /> 保存摘要</button>
                    </Actions>
                  </>
                ) : !selected ? (
                  <Empty>
                    点击节点查看来源、有效期、冲突并进行修改、合并或删除。
                  </Empty>
                ) : (
                  <>
                    <h3>{selected.label}</h3>
                    <Meta>
                      <span>类型</span>
                      <span>{KIND_META[selected.kind]?.label || selected.kind}</span>
                      <span>来源会话</span>
                      <span>{selected.source?.session_id || '未知'}</span>
                      <span>来源消息</span>
                      <span>{selected.source?.message_id || '未知'}</span>
                      <span>创建时间</span>
                      <span>{selected.created_at ? parseDateTime(selected.created_at).toLocaleString() : '未知'}</span>
                      <span>有效期</span>
                      <span>
                        {VALIDITY_LABELS[selected.validity] || selected.validity}
                        {selected.expires_at ? ` · ${parseDateTime(selected.expires_at).toLocaleDateString()}` : ''}
                      </span>
                      <span>确认状态</span>
                      <span>{selected.user_confirmed ? '已确认' : '未确认'}</span>
                      <span>重要度</span>
                      <span>{Math.round((selected.importance || 0) * 100)}%</span>
                      <span>敏感等级</span>
                      <span>{selected.sensitivity === 'sensitive' ? '敏感' : '普通'}</span>
                    </Meta>
                    {selected.conflicts?.length > 0 && (
                      <div
                        style={{
                          marginTop: 12,
                          padding: 10,
                          color: 'var(--danger)',
                          background: 'rgba(220,38,38,.06)',
                          border: '1px solid rgba(220,38,38,.2)',
                          borderRadius: 9,
                          fontSize: 10,
                        }}
                      >
                        <ShieldAlert size={12} /> 发现 {selected.conflicts.length} 个冲突，
                        建议在隐私面板中审核。
                      </div>
                    )}
                    <NodeSummary
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      aria-label="编辑记忆节点内容"
                    />
                    <Actions>
                      <button type="button" onClick={saveNode}>
                        <Check size={12} /> 保存修改
                      </button>
                      <button type="button" onClick={() => toggleMerge(selected)}>
                        <GitMerge size={12} />
                        {mergeSelection.includes(selected.id) ? '取消合并选择' : '加入合并'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          toggleMemoryFavorite(
                            selected.id,
                            selected.label,
                            selected.summary
                          )
                        }
                      >
                        <Bookmark
                          size={12}
                          fill={
                            favoriteKeys.includes(String(selected.id))
                              ? 'currentColor'
                              : 'none'
                          }
                        />{' '}
                        {favoriteKeys.includes(String(selected.id))
                          ? '已收藏'
                          : '收藏'}
                      </button>
                      <button type="button" className="danger" onClick={deleteNode}>
                        <Trash2 size={12} /> 删除节点
                      </button>
                    </Actions>
                  </>
                )}
              </Detail>
            </Content>
          </Panel>
        </Overlay>
      )}
    </AnimatePresence>
  );
};

export default MemoryGraphPanel;
