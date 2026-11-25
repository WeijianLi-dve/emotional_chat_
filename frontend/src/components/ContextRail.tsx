import React, { useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import {
  Brain,
  ChevronRight,
  HeartPulse,
  Lightbulb,
  Loader2,
  Paperclip,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { emotionLabels } from '../constants/emotions';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { apiCache } from '../utils/apiCache';
import { formatTimestamp } from '../utils/formatters';
import AsyncState from './AsyncState';

const Rail = styled.aside`
  width: var(--rail-width);
  flex: 0 0 var(--rail-width);
  height: 100dvh;
  overflow-y: auto;
  padding: 18px 14px 26px;
  background: var(--bg-subtle);
  border-left: 1px solid var(--border-default);

  @media (max-width: 1180px) {
    display: none;
  }
`;

const RailHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 3px 5px 14px;
  color: var(--text-primary);
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 700;
`;

const Status = styled.span`
  color: var(--text-tertiary);
  font-size: 11px;
  font-weight: 500;
`;

const Card = styled.section`
  padding: 13px;
  margin-bottom: 8px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 10px;
  box-shadow: none;
  transition: border-color 0.15s ease, background 0.15s ease;

  ${props => props.$interactive && `
    cursor: pointer;
    &:hover {
      border-color: var(--border-strong);
      background: color-mix(in srgb, var(--bg-panel) 82%, var(--bg-subtle));
    }
    &:focus-visible {
      outline: 2px solid var(--accent-primary);
      outline-offset: 2px;
    }
  `}

  ${(props) =>
    props.$focus &&
    `
    border-color: var(--accent-primary);
    background: color-mix(in srgb, var(--accent-soft) 40%, var(--bg-panel));
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-primary) 14%, transparent);
  `}
`;

const CardTitle = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 11px;
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.01em;
`;

const MemoryHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: ${(props) => (props.$open ? '12px' : '0')};

  ${CardTitle} {
    margin-bottom: 0;
  }
`;

const MemoryToggle = styled.button`
  min-width: 60px;
  height: 28px;
  padding: 0 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: ${(props) => (props.$open ? 'var(--accent-primary)' : 'var(--text-tertiary)')};
  background: ${(props) => (props.$open ? 'var(--accent-soft)' : 'transparent')};
  border: 0;
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 600;

  &:hover {
    color: var(--accent-primary);
    background: var(--accent-soft);
  }

  svg {
    transform: rotate(${(props) => (props.$open ? '-90deg' : '90deg')});
    transition: transform 0.18s ease;
  }
`;

const Emotion = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  font-weight: 650;
`;

const Dot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--success);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--success) 13%, transparent);
`;

const MemoryItem = styled.div`
  padding: 9px 0;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.5;
  border-top: 1px solid var(--border-default);

  &:first-of-type { border-top: 0; padding-top: 0; }
`;

const MemoryResult = styled.div`
  margin-top: 8px;
  padding: 10px 11px;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border: 1px solid transparent;
  border-radius: 9px;
  font-size: 12px;
  line-height: 1.55;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background 0.15s ease;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-panel);
    border-color: var(--border-default);
  }
`;

const MemoryTime = styled.div`
  margin-top: 5px;
  color: var(--text-tertiary);
  font-size: 10px;
  line-height: 1.45;
`;

const Suggestion = styled.button`
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 0;
  background: transparent;
  border: 0;
  border-top: 1px solid var(--border-default);
  color: var(--text-secondary);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;

  &:first-of-type { border-top: 0; padding-top: 0; }
  &:hover { color: var(--accent-primary); }
`;

const Empty = styled.div`
  color: var(--text-tertiary);
  font-size: 12px;
  line-height: 1.5;
`;

const MemorySearch = styled.form`
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 4px;
`;

const SearchField = styled.div`
  position: relative;
  flex: 1;
  min-width: 0;

  > svg {
    position: absolute;
    top: 50%;
    left: 11px;
    color: var(--text-tertiary);
    transform: translateY(-50%);
    pointer-events: none;
  }

  input {
    width: 100%;
    min-width: 0;
    height: 40px;
    padding: 0 34px 0 34px;
    border: 1px solid var(--border-default);
    border-radius: 10px;
    background: var(--bg-subtle);
    color: var(--text-primary);
    font: inherit;
    font-size: 12px;
    outline: none;
    transition: border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;

    &:focus {
      background: var(--bg-panel);
      border-color: var(--accent-primary);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }

    &::placeholder {
      color: var(--text-tertiary);
    }
  }

  .clear-search {
    position: absolute;
    top: 50%;
    right: 8px;
    width: 24px;
    height: 24px;
    display: grid;
    place-items: center;
    color: var(--text-tertiary);
    background: transparent;
    border: 0;
    border-radius: 6px;
    cursor: pointer;
    transform: translateY(-50%);

    &:hover {
      color: var(--text-primary);
      background: var(--bg-hover);
    }
  }
`;

const SearchButton = styled.button`
    width: 40px;
    height: 40px;
    flex: 0 0 40px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 10px;
    background: var(--accent-primary);
    color: white;
    cursor: pointer;

    &:hover {
      background: var(--accent-hover);
    }

    &:disabled {
      cursor: wait;
      opacity: 0.65;
    }
`;

const SearchMeta = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 8px 2px 2px;
  color: var(--text-tertiary);
  font-size: 10px;
`;

const MemoryBasis = styled.div`
  margin: 8px 2px 2px;
  padding: 7px 9px;
  color: var(--text-tertiary);
  background: var(--bg-subtle);
  border-radius: 8px;
  font-size: 9px;
  line-height: 1.45;

  > div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  strong {
    color: var(--text-secondary);
    font-weight: 650;
  }

  button {
    padding: 2px 0;
    color: var(--accent-primary);
    background: transparent;
    border: 0;
    cursor: pointer;
    font: inherit;
    font-size: 9px;
    font-weight: 700;
  }

  span {
    display: -webkit-box;
    overflow: hidden;
    margin-top: 2px;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
`;

const ActionHint = styled.span`
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  color: var(--text-tertiary);
  font-size: 11px;
  font-weight: 500;
`;

const activateOnKeyboard = (handler) => (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    handler();
  }
};

const ContextRail = ({
  currentUserId,
  sessionId,
  messages,
  selectedMessage = null,
  suggestions,
  attachments,
  onSuggestionClick,
  onOpenEmotionTools,
  onAddAttachment,
  onClearSelectedMessage = (..._args: any[]) => {},
  onBranchSelectedMessage = (..._args: any[]) => {},
  memoryFocusRequest = 0,
}) => {
  const [memories, setMemories] = useState([]);
  const [memoryExpanded, setMemoryExpanded] = useState(false);
  const [memoryFocusActive, setMemoryFocusActive] = useState(false);
  const [memoryQuery, setMemoryQuery] = useState('');
  const [memorySearching, setMemorySearching] = useState(false);
  const [memorySearched, setMemorySearched] = useState(false);
  const [memoryError, setMemoryError] = useState('');
  const [memoryRetryNonce, setMemoryRetryNonce] = useState(0);
  const { message } = useAppFeedback();
  const memoryCardRef = useRef(null);
  const memoryFocusTimerRef = useRef(null);
  const latestEmotion = useMemo(
    () => [...messages].reverse().find((message) => message.emotion)?.emotion || 'neutral',
    [messages]
  );
  const visibleSuggestions = suggestions.length ? suggestions.slice(0, 3) : [
    '我想聊聊最近的心情',
    '带我做一次正念呼吸',
    '帮我梳理一下最近的压力'
  ];
  const latestUserMessage = useMemo(
    () =>
      [...messages]
        .reverse()
        .find((item) => item.role === 'user' && item.content?.trim()),
    [messages]
  );
  const selectedQuery = selectedMessage?.content?.trim() || '';
  const contextQuery = selectedQuery || latestUserMessage?.content?.trim() || '';
  const contextBasis = selectedQuery ? '已选消息' : '最新一条用户消息';

  useEffect(() => {
    let active = true;
    setMemorySearched(false);
    setMemoryError('');
    if (!contextQuery) {
      setMemories([]);
      return () => {
        active = false;
      };
    }
    apiCache
      .get(
        `context-memories:${currentUserId}:${contextQuery}`,
        () => ChatAPI.searchUserMemories(currentUserId, contextQuery, 3),
        10000
      )
      .then((result) => {
        if (!active) return;
        setMemories(result.memories || []);
      })
      .catch(() => {
        if (!active) return;
        setMemories([]);
        setMemoryError('记忆检索暂时不可用，请稍后重试。');
      });
    return () => { active = false; };
  }, [contextQuery, currentUserId, memoryRetryNonce]);

  useEffect(() => {
    if (!memoryFocusRequest || !selectedMessage) return undefined;
    setMemoryExpanded(true);
    setMemorySearched(false);
    setMemoryQuery('');
    setMemoryFocusActive(true);
    window.clearTimeout(memoryFocusTimerRef.current);
    const scrollTimer = window.setTimeout(() => {
      memoryCardRef.current?.scrollIntoView?.({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
    memoryFocusTimerRef.current = window.setTimeout(() => {
      setMemoryFocusActive(false);
    }, 1400);
    return () => window.clearTimeout(scrollTimer);
  }, [memoryFocusRequest, selectedMessage]);

  useEffect(
    () => () => window.clearTimeout(memoryFocusTimerRef.current),
    []
  );

  const searchMemories = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const query = memoryQuery.trim();
    if (!query || memorySearching) return;
    setMemories([]);
    setMemorySearching(true);
    setMemorySearched(true);
    setMemoryError('');
    try {
      const result = await apiCache.get(
        `memory-search:${currentUserId}:${query}`,
        () => ChatAPI.searchUserMemories(currentUserId, query),
        30000
      );
      setMemories(result.memories || []);
    } catch (error) {
      setMemories([]);
      setMemoryError('记忆搜索失败，请检查网络后重试。');
      message.error(error.response?.data?.detail || '搜索记忆失败，请稍后重试。');
    } finally {
      setMemorySearching(false);
    }
  };

  const clearMemorySearch = async () => {
    setMemoryQuery('');
    setMemorySearched(false);
    if (!contextQuery) {
      setMemories([]);
      return;
    }
    try {
      setMemoryError('');
      const result = await ChatAPI.searchUserMemories(
        currentUserId,
        contextQuery,
        3
      );
      setMemories(result.memories || []);
    } catch {
      setMemories([]);
      setMemoryError('记忆检索暂时不可用，请稍后重试。');
    }
  };

  return (
    <Rail aria-label="对话上下文">
      <RailHeader>
        对话上下文
        <Status>{sessionId ? '已同步' : '新对话'}</Status>
      </RailHeader>

      <Card
        $interactive
        role="button"
        tabIndex={0}
        onClick={onOpenEmotionTools}
        onKeyDown={activateOnKeyboard(onOpenEmotionTools)}
        aria-label="打开情绪分析技能"
      >
        <CardTitle><HeartPulse size={15} /> 当前情绪 <ActionHint>查看 <ChevronRight size={13} /></ActionHint></CardTitle>
        <Emotion>
          <span>{emotionLabels[latestEmotion] || '平静'}</span>
          <Dot />
        </Emotion>
      </Card>

      <Card
        ref={memoryCardRef}
        $focus={memoryFocusActive}
        tabIndex={-1}
        aria-label="当前会话相关记忆"
      >
        <MemoryHeader $open={memoryExpanded}>
          <CardTitle><Brain size={15} /> 当前会话相关记忆</CardTitle>
          <MemoryToggle
            type="button"
            $open={memoryExpanded}
            aria-expanded={memoryExpanded}
            aria-controls="related-memories-content"
            onClick={() => setMemoryExpanded((expanded) => !expanded)}
          >
            {memoryExpanded ? '收起' : '展开'}
            <ChevronRight size={13} />
          </MemoryToggle>
        </MemoryHeader>
        {memoryExpanded && (
          <div id="related-memories-content">
            <MemorySearch onSubmit={searchMemories} onClick={(event) => event.stopPropagation()}>
              <SearchField>
                <Search size={15} />
                <input
                  value={memoryQuery}
                  onChange={(event) => setMemoryQuery(event.target.value)}
                  placeholder="搜索真实记忆"
                  aria-label="搜索记忆"
                />
                {memoryQuery && (
                  <button
                    type="button"
                    className="clear-search"
                    aria-label="清除搜索"
                    onClick={clearMemorySearch}
                  >
                    <X size={13} />
                  </button>
                )}
              </SearchField>
              <SearchButton type="submit" disabled={memorySearching} aria-label="搜索记忆">
                {memorySearching ? <Loader2 size={16} className="spinner" /> : <Search size={16} />}
              </SearchButton>
            </MemorySearch>
            {memorySearched && (
              <SearchMeta>
                <span>{memorySearching ? '正在搜索…' : `找到 ${memories.length} 条相关记忆`}</span>
                <span>{memoryQuery}</span>
              </SearchMeta>
            )}
            {!memorySearched && contextQuery && (
              <MemoryBasis title={contextQuery}>
                <div>
                  <strong>检索依据：{contextBasis}</strong>
                  {selectedQuery && (
                    <>
                      {selectedMessage?.dbId && onBranchSelectedMessage && (
                        <button
                          type="button"
                          style={{ marginRight: 9 }}
                          onClick={() => onBranchSelectedMessage(selectedMessage)}
                        >
                          从此消息分支
                        </button>
                      )}
                      {onClearSelectedMessage && (
                        <button
                          type="button"
                          onClick={onClearSelectedMessage}
                        >
                          跟随最新消息
                        </button>
                      )}
                    </>
                  )}
                </div>
                <span>“{contextQuery}”</span>
              </MemoryBasis>
            )}
            {!memorySearched && memoryExpanded && (
              <SearchMeta>
                <span>
                  {memories.length
                    ? `当前话题匹配 ${memories.length} 条记忆`
                    : '当前话题没有匹配的长期记忆'}
                </span>
                <span>按相关性筛选</span>
              </SearchMeta>
            )}
            {memorySearching ? (
              <AsyncState
                compact
                kind="loading"
                title="正在检索真实记忆…"
              />
            ) : memoryError ? (
              <AsyncState
                compact
                kind="error"
                title={memoryError}
                detail="已有对话和记忆不会被修改。"
                onRetry={() => setMemoryRetryNonce((value) => value + 1)}
              />
            ) : memories.length ? memories.map((memory) => (
              <MemoryResult key={memory.id}>
                <div>{memory.summary || memory.content}</div>
                {memory.temporal_note && (
                  <MemoryTime>{memory.temporal_note}</MemoryTime>
                )}
                {!memory.temporal_note && memory.created_at && (
                  <MemoryTime>{formatTimestamp(memory.created_at)}</MemoryTime>
                )}
              </MemoryResult>
            )) : (
              <AsyncState
                compact
                kind="empty"
                title={
                  memorySearched && memoryQuery
                    ? '没有找到匹配的记忆'
                    : '当前话题没有匹配的长期记忆'
                }
                detail={
                  memorySearched && memoryQuery
                    ? '换一个更具体的词，或继续聊几句后再查看。'
                    : '相关记忆会在话题有足够证据时出现。'
                }
              />
            )}
          </div>
        )}
      </Card>

      <Card>
        <CardTitle><Lightbulb size={15} /> 接下来可以聊</CardTitle>
        {visibleSuggestions.map((suggestion) => (
          <Suggestion key={suggestion} onClick={() => onSuggestionClick(suggestion)}>
            <span>{suggestion}</span><ChevronRight size={14} />
          </Suggestion>
        ))}
      </Card>

      <Card
        $interactive
        role="button"
        tabIndex={0}
        onClick={onAddAttachment}
        onKeyDown={activateOnKeyboard(onAddAttachment)}
        aria-label="添加附件"
      >
        <CardTitle>
          {attachments.length ? <Paperclip size={15} /> : <Sparkles size={15} />} 当前材料
          <ActionHint>添加 <ChevronRight size={13} /></ActionHint>
        </CardTitle>
        {attachments.length ? attachments.map((attachment) => (
          <MemoryItem key={attachment.id}>{attachment.name}</MemoryItem>
        )) : <Empty>本轮还没有附件或链接。</Empty>}
      </Card>
    </Rail>
  );
};

export default ContextRail;
