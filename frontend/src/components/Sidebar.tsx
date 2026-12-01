import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import styled from 'styled-components';
import {
  Plus,
  Clock,
  Settings,
  Moon,
  Sun,
  Trash2,
  FolderOpen,
  Heart,
  HeartPulse,
  Zap,
  Search,
  Brain,
  LogOut,
  ShieldCheck,
  FlaskConical,
  SlidersHorizontal,
  ChevronDown,
  MessageSquare,
  CalendarDays,
  Network,
  LayoutDashboard,
  Languages,
  Pin,
  Tag,
  Newspaper,
} from 'lucide-react';
import { Sidebar as SidebarStyled } from '../styles/layout';
import {
  SidebarHeader,
  UserAvatar,
  UserName,
  AccountName,
  NewChatButton,
  SidebarTools,
  ToolsButton,
  ToolsButtonLabel,
  ToolsChevron,
  FeatureMenu,
  FeatureMenuItem,
  FeatureMenuIcon,
  FeatureMenuText,
  FeatureMenuShortcut,
  FeatureMenuDivider,
  HistorySection,
  HistorySectionHeader,
  HistoryTitle,
  HistoryCount,
  HistoryList,
  HistoryItem,
  HistoryItemContent,
  HistoryItemActions,
  DeleteButton,
  HistoryItemTitle,
  HistoryItemMeta,
  HistoryItemTitleInput,
  RenameHint,
  EmptyHistoryState,
  EmptyHistoryIcon,
  EmptyHistoryText
} from '../styles/sidebar';
import { formatRelativeTime, parseDateTime } from '../utils/formatters';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { calculatePopoverPlacement } from './FormControls';
import { useLocale } from '../contexts/LocaleContext';

const SidebarSearch = styled.label`
  position: relative;
  display: block;
  margin: 2px 12px 10px;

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
    height: 36px;
    padding: 0 10px 0 34px;
    color: var(--text-primary);
    background: color-mix(in srgb, var(--bg-panel) 82%, transparent);
    border: 1px solid var(--border-default);
    border-radius: 10px;
    outline: none;
    font: inherit;
    font-size: 12px;
    transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;

    &::placeholder {
      color: var(--text-tertiary);
    }

    &:focus {
      background: var(--bg-panel);
      border-color: var(--accent-primary);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }
  }
`;

const ManageHistoryButton = styled.button`
  min-height: 28px;
  padding: 0 7px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-tertiary);
  background: transparent;
  border: 0;
  border-radius: 7px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 650;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }
`;

const HistoryGroupLabel = styled.div`
  padding: 11px 11px 5px;
  color: var(--text-tertiary);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
`;

const HistorySkeleton = styled.div`
  display: grid;
  gap: 2px;
  padding: 3px 0 10px;

  @media (prefers-reduced-motion: reduce) {
    .skeleton-line {
      animation: none;
    }
  }
`;

const SkeletonRow = styled.div`
  display: grid;
  gap: 7px;
  min-height: 58px;
  align-content: center;
  padding: 10px 11px 10px 13px;
  background: transparent;

  .skeleton-line {
    height: 9px;
    border-radius: 999px;
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--text-tertiary) 7%, transparent) 20%,
      color-mix(in srgb, var(--text-tertiary) 16%, transparent) 50%,
      color-mix(in srgb, var(--text-tertiary) 7%, transparent) 80%
    );
    background-size: 220% 100%;
    animation: history-shimmer 1.35s ease-in-out infinite;
  }

  .skeleton-line:last-child {
    width: 42%;
    height: 7px;
  }

  @keyframes history-shimmer {
    0% { background-position: 100% 0; }
    100% { background-position: -100% 0; }
  }
`;

const Sidebar = ({
  currentUserId,
  currentUsername,
  sessionId,
  historySessions,
  historyLoading = false,
  onNewChat,
  onLoadSession,
  onDeleteSession,
  onRenameSession,
  onOpenPersonalization,
  onOpenSkills,
  onOpenNews,
  onToggleTheme,
  theme,
  onOpenHistoryManagement,
  onOpenGrowth,
  onOpenWellness,
  onOpenMemoryGraph,
  onOpenToday,
  onOpenCompanionHub,
  onOpenPersonalSecurity,
  onOpenPrivacy,
  onOpenABTesting,
  onLogout,
  onUpdateSession,
  notificationCenter,
}) => {
  const { message } = useAppFeedback();
  const { t, toggleLocale, locale } = useLocale();
  const [query, setQuery] = useState('');
  const [editingSessionId, setEditingSessionId] = useState(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [featureMenuOpen, setFeatureMenuOpen] = useState(false);
  const [metadataSessionId, setMetadataSessionId] = useState(null);
  const [folderDraft, setFolderDraft] = useState('');
  const [tagsDraft, setTagsDraft] = useState('');
  const [featureMenuPlacement, setFeatureMenuPlacement] = useState({
    openUp: false,
    maxHeight: 260,
  });
  const cancelRenameRef = useRef(false);
  const featureMenuRef = useRef(null);

  useEffect(() => {
    if (!featureMenuOpen) return undefined;

    const handlePointerDown = (event) => {
      if (!featureMenuRef.current?.contains(event.target)) {
        setFeatureMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setFeatureMenuOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [featureMenuOpen]);

  useEffect(() => {
    if (!featureMenuOpen) return undefined;
    const updatePlacement = () => {
      setFeatureMenuPlacement(
        calculatePopoverPlacement(featureMenuRef.current, 8)
      );
    };
    updatePlacement();
    window.addEventListener('resize', updatePlacement);
    window.addEventListener('scroll', updatePlacement, true);
    return () => {
      window.removeEventListener('resize', updatePlacement);
      window.removeEventListener('scroll', updatePlacement, true);
    };
  }, [featureMenuOpen]);

  const runFeatureAction = (action) => {
    setFeatureMenuOpen(false);
    action?.();
  };

  const togglePin = async (session, event) => {
    event?.stopPropagation();
    if (!onUpdateSession) return;
    try {
      await onUpdateSession(session.session_id, {
        pinned: !session.pinned,
      });
      message.success(session.pinned ? '已取消置顶。' : '对话已置顶。');
    } catch (error) {
      message.error(error.response?.data?.detail || '更新置顶状态失败。');
    }
  };

  const saveMetadata = async (session, event) => {
    event?.stopPropagation();
    try {
      await onUpdateSession?.(session.session_id, {
        folder: folderDraft.trim(),
        tags: tagsDraft
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      });
      setMetadataSessionId(null);
      message.success('文件夹和标签已更新。');
    } catch (error) {
      message.error(error.response?.data?.detail || '更新会话组织信息失败。');
    }
  };

  const beginRename = (session, event) => {
    if (!onRenameSession) return;
    event.stopPropagation();
    event.preventDefault();
    cancelRenameRef.current = false;
    setEditingSessionId(session.session_id);
    setDraftTitle(session.title || '新对话');
  };

  const commitRename = async (session) => {
    if (cancelRenameRef.current) {
      cancelRenameRef.current = false;
      return;
    }

    const nextTitle = draftTitle.trim();
    const previousTitle = session.title || '新对话';
    setEditingSessionId(null);
    if (!nextTitle || nextTitle === previousTitle) {
      setDraftTitle(previousTitle);
      return;
    }

    try {
      await onRenameSession(session.session_id, nextTitle);
      message.success('会话标题已更新。');
    } catch (error) {
      console.error('重命名会话失败:', error);
      setDraftTitle(previousTitle);
      message.error(error.response?.data?.detail || '重命名失败，请稍后重试。');
    }
  };
  const visibleSessions = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return historySessions;
    return historySessions.filter((session) =>
      `${session.title || ''} ${session.preview || ''} ${session.folder || ''} ${(session.tags || []).join(' ')}`
        .toLowerCase()
        .includes(keyword)
    );
  }, [historySessions, query]);
  const groupedSessions = useMemo(() => {
    const now = new Date();
    const groups = new Map();
    visibleSessions.forEach((session) => {
      const date = parseDateTime(session.updated_at || session.created_at);
      const days = Math.floor(
        (now.getTime() - date.getTime()) / 86400000
      );
      const label = session.pinned
        ? '置顶'
        : session.folder
          ? `文件夹 · ${session.folder}`
          : days <= 0
            ? '今天'
            : days === 1
              ? '昨天'
              : days <= 7
                ? '近 7 天'
                : '更早';
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(session);
    });
    return Array.from(groups.entries());
  }, [visibleSessions]);

  return (
    <SidebarStyled
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.3 }}
    >
      <SidebarHeader>
        <UserAvatar><Heart size={16} /></UserAvatar>
        <div>
          <UserName>心屿</UserName>
          <AccountName>{currentUsername}</AccountName>
        </div>
        <div style={{ marginLeft: 'auto' }}>{notificationCenter}</div>
      </SidebarHeader>

      <NewChatButton
        type="primary"
        icon={<Plus size={16} />}
        onClick={onNewChat}
      >
        {t('newChat')}
      </NewChatButton>

      <SidebarSearch>
        <Search size={15} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索对话"
          aria-label="搜索历史对话"
        />
      </SidebarSearch>

      <SidebarTools ref={featureMenuRef}>
        <ToolsButton
          type="button"
          $open={featureMenuOpen}
          aria-expanded={featureMenuOpen}
          aria-haspopup="menu"
          onClick={() => {
            if (!featureMenuOpen) {
              setFeatureMenuPlacement(
                calculatePopoverPlacement(featureMenuRef.current, 8)
              );
            }
            setFeatureMenuOpen((open) => !open);
          }}
          whileTap={{ scale: 0.99 }}
        >
          <ToolsButtonLabel>
            <SlidersHorizontal size={15} />
            {t('tools')}
          </ToolsButtonLabel>
          <ToolsChevron $open={featureMenuOpen}>
            <ChevronDown size={14} />
          </ToolsChevron>
        </ToolsButton>

        <AnimatePresence>
          {featureMenuOpen && (
            <FeatureMenu
              role="menu"
              aria-label="工具与设置"
              $openUp={featureMenuPlacement.openUp}
              $maxHeight={featureMenuPlacement.maxHeight}
              initial={{
                opacity: 0,
                y: featureMenuPlacement.openUp ? 6 : -6,
                scale: 0.98,
              }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{
                opacity: 0,
                y: featureMenuPlacement.openUp ? 4 : -4,
                scale: 0.99,
              }}
              transition={{ duration: 0.16 }}
            >
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(onOpenToday)}
              >
                <FeatureMenuIcon><LayoutDashboard size={14} /></FeatureMenuIcon>
                <FeatureMenuText>今日首页</FeatureMenuText>
                <FeatureMenuShortcut>今天</FeatureMenuShortcut>
              </FeatureMenuItem>
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(onOpenPersonalization)}
              >
                <FeatureMenuIcon><Settings size={14} /></FeatureMenuIcon>
                <FeatureMenuText>个性化配置</FeatureMenuText>
                <FeatureMenuShortcut>偏好</FeatureMenuShortcut>
              </FeatureMenuItem>
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(onOpenCompanionHub)}
              >
                <FeatureMenuIcon><SlidersHorizontal size={14} /></FeatureMenuIcon>
                <FeatureMenuText>陪伴设置</FeatureMenuText>
                <FeatureMenuShortcut>模式与提醒</FeatureMenuShortcut>
              </FeatureMenuItem>
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(onOpenSkills)}
              >
                <FeatureMenuIcon><Zap size={14} /></FeatureMenuIcon>
                <FeatureMenuText>技能中心</FeatureMenuText>
                <FeatureMenuShortcut>能力</FeatureMenuShortcut>
              </FeatureMenuItem>
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(onOpenNews)}
              >
                <FeatureMenuIcon><Newspaper size={14} /></FeatureMenuIcon>
                <FeatureMenuText>今日资讯</FeatureMenuText>
                <FeatureMenuShortcut>新闻</FeatureMenuShortcut>
              </FeatureMenuItem>
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(onOpenHistoryManagement)}
              >
                <FeatureMenuIcon><Brain size={14} /></FeatureMenuIcon>
                <FeatureMenuText>历史管理</FeatureMenuText>
                <FeatureMenuShortcut>整理</FeatureMenuShortcut>
              </FeatureMenuItem>
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(onOpenGrowth)}
              >
                <FeatureMenuIcon><CalendarDays size={14} /></FeatureMenuIcon>
                <FeatureMenuText>情绪日历与成长</FeatureMenuText>
                <FeatureMenuShortcut>回顾</FeatureMenuShortcut>
              </FeatureMenuItem>
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(onOpenWellness)}
              >
                <FeatureMenuIcon><HeartPulse size={14} /></FeatureMenuIcon>
                <FeatureMenuText>身心工作台</FeatureMenuText>
                <FeatureMenuShortcut>练习</FeatureMenuShortcut>
              </FeatureMenuItem>
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(onOpenMemoryGraph)}
              >
                <FeatureMenuIcon><Network size={14} /></FeatureMenuIcon>
                <FeatureMenuText>记忆知识图谱</FeatureMenuText>
                <FeatureMenuShortcut>记忆</FeatureMenuShortcut>
              </FeatureMenuItem>
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(onOpenPrivacy)}
              >
                <FeatureMenuIcon><ShieldCheck size={14} /></FeatureMenuIcon>
                <FeatureMenuText>隐私与数据</FeatureMenuText>
                <FeatureMenuShortcut>安全</FeatureMenuShortcut>
              </FeatureMenuItem>
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(onOpenPersonalSecurity)}
              >
                <FeatureMenuIcon><ShieldCheck size={14} /></FeatureMenuIcon>
                <FeatureMenuText>应用锁与安全联系人</FeatureMenuText>
                <FeatureMenuShortcut>保护</FeatureMenuShortcut>
              </FeatureMenuItem>
              {onOpenABTesting && (
                <FeatureMenuItem
                  type="button"
                  role="menuitem"
                  onClick={() => runFeatureAction(onOpenABTesting)}
                >
                  <FeatureMenuIcon><FlaskConical size={14} /></FeatureMenuIcon>
                  <FeatureMenuText>A/B 实验</FeatureMenuText>
                  <FeatureMenuShortcut>管理</FeatureMenuShortcut>
                </FeatureMenuItem>
              )}
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(toggleLocale)}
              >
                <FeatureMenuIcon><Languages size={14} /></FeatureMenuIcon>
                <FeatureMenuText>
                  {locale === 'zh' ? 'Switch to English' : '切换到中文'}
                </FeatureMenuText>
              </FeatureMenuItem>
              <FeatureMenuItem
                type="button"
                role="menuitem"
                onClick={() => runFeatureAction(onToggleTheme)}
              >
                <FeatureMenuIcon>
                  {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
                </FeatureMenuIcon>
                <FeatureMenuText>
                  {theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
                </FeatureMenuText>
              </FeatureMenuItem>
              <FeatureMenuDivider />
              <FeatureMenuItem
                type="button"
                role="menuitem"
                $danger
                onClick={() => runFeatureAction(onLogout)}
              >
                <FeatureMenuIcon $danger><LogOut size={14} /></FeatureMenuIcon>
                <FeatureMenuText>退出登录</FeatureMenuText>
              </FeatureMenuItem>
            </FeatureMenu>
          )}
        </AnimatePresence>
      </SidebarTools>

      <HistorySection>
        <HistorySectionHeader>
          <HistoryTitle>
            <Clock size={14} />
            历史对话
            <HistoryCount>{historyLoading ? '…' : visibleSessions.length}</HistoryCount>
          </HistoryTitle>
          {!historyLoading && historySessions.length > 0 && onOpenHistoryManagement && (
            <ManageHistoryButton
              onClick={onOpenHistoryManagement}
              title="管理对话记录"
            >
              <FolderOpen size={12} />
              管理
            </ManageHistoryButton>
          )}
        </HistorySectionHeader>
        <HistoryList>
          {historyLoading && historySessions.length === 0 ? (
            <HistorySkeleton role="status" aria-label="正在加载历史对话">
              {Array.from({ length: 6 }, (_, index) => (
                <SkeletonRow key={index}>
                  <div
                    className="skeleton-line"
                    style={{ width: `${78 - index * 5}%` }}
                  />
                  <div className="skeleton-line" />
                </SkeletonRow>
              ))}
            </HistorySkeleton>
          ) : visibleSessions.length === 0 ? (
            <EmptyHistoryState>
              <EmptyHistoryIcon><MessageSquare size={30} /></EmptyHistoryIcon>
              <EmptyHistoryText>
                <div style={{ fontWeight: 500, marginBottom: 4 }}>
                  {query ? '没有匹配的对话' : '还没有历史对话'}
                </div>
                <div>{query ? '换个关键词试试' : '开始一段新的对话吧'}</div>
              </EmptyHistoryText>
            </EmptyHistoryState>
          ) : (
            groupedSessions.map(([group, sessions]) => (
              <div key={group}>
                <HistoryGroupLabel>{group}</HistoryGroupLabel>
                <AnimatePresence>
                {sessions.map((session) => (
                <HistoryItem
                  key={session.session_id}
                  $active={session.session_id === sessionId}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    onLoadSession(session.session_id);
                  }}
                  onDoubleClick={(event) => beginRename(session, event)}
                  initial={false}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.15 }}
                >
                  <HistoryItemContent>
                    {editingSessionId === session.session_id ? (
                      <>
                        <HistoryItemTitleInput
                          autoFocus
                          value={draftTitle}
                          maxLength={80}
                          aria-label="修改会话标题"
                          onClick={(event) => event.stopPropagation()}
                          onDoubleClick={(event) => event.stopPropagation()}
                          onChange={(event) => setDraftTitle(event.target.value)}
                          onBlur={() => commitRename(session)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault();
                              event.currentTarget.blur();
                            }
                            if (event.key === 'Escape') {
                              event.preventDefault();
                              cancelRenameRef.current = true;
                              setEditingSessionId(null);
                              event.currentTarget.blur();
                            }
                          }}
                        />
                        <RenameHint>Enter 保存 · Esc 取消</RenameHint>
                      </>
                    ) : (
                      <HistoryItemTitle title="双击重命名">
                        {session.title || '新对话'}
                      </HistoryItemTitle>
                    )}
                    {metadataSessionId === session.session_id && (
                      <div
                        style={{ display: 'grid', gap: 5, marginTop: 6 }}
                        onClick={(event) => event.stopPropagation()}
                      >
                        <HistoryItemTitleInput
                          value={folderDraft}
                          placeholder="文件夹名称"
                          onChange={(event) => setFolderDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              saveMetadata(session, event);
                            }
                          }}
                        />
                        <HistoryItemTitleInput
                          value={tagsDraft}
                          placeholder="标签，用逗号分隔"
                          onChange={(event) => setTagsDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              saveMetadata(session, event);
                            }
                            if (event.key === 'Escape') {
                              setMetadataSessionId(null);
                            }
                          }}
                        />
                        <button
                          type="button"
                          onClick={(event) => saveMetadata(session, event)}
                          style={{
                            justifySelf: 'start',
                            border: 0,
                            background: 'transparent',
                            color: 'var(--accent-primary)',
                            cursor: 'pointer',
                            fontSize: 10,
                            fontWeight: 700,
                          }}
                        >
                          保存组织信息
                        </button>
                      </div>
                    )}
                    <HistoryItemMeta>
                      <span>{formatRelativeTime(session.updated_at)}</span>
                      {session.folder && <span>📁 {session.folder}</span>}
                      {(session.tags || []).slice(0, 2).map((tag) => (
                        <span key={tag}>#{tag}</span>
                      ))}
                    </HistoryItemMeta>
                  </HistoryItemContent>
                  <HistoryItemActions>
                    <DeleteButton
                      onClick={(event) => togglePin(session, event)}
                      title={session.pinned ? '取消置顶' : '置顶对话'}
                      aria-label={session.pinned ? '取消置顶' : '置顶对话'}
                    >
                      <Pin
                        size={13}
                        fill={session.pinned ? 'currentColor' : 'none'}
                      />
                    </DeleteButton>
                    <DeleteButton
                      onClick={(event) => {
                        event.stopPropagation();
                        setMetadataSessionId(session.session_id);
                        setFolderDraft(session.folder || '');
                        setTagsDraft((session.tags || []).join(', '));
                      }}
                      title="文件夹和标签"
                      aria-label="文件夹和标签"
                    >
                      <Tag size={13} />
                    </DeleteButton>
                    <DeleteButton
                      onClick={(e) => onDeleteSession(session.session_id, e)}
                      whileHover={{ scale: 1.1 }}
                      whileTap={{ scale: 0.9 }}
                      title="删除对话"
                    >
                      <Trash2 size={14} />
                    </DeleteButton>
                  </HistoryItemActions>
                </HistoryItem>
                ))}
                </AnimatePresence>
              </div>
            ))
          )}
        </HistoryList>
      </HistorySection>
    </SidebarStyled>
  );
};

export default Sidebar;

