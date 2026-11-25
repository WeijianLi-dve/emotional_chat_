import {
  Columns,
  Download,
  FoldVertical,
  LifeBuoy,
  MoonStar,
  MoreHorizontal,
  Search,
  Settings2,
  Share2,
} from 'lucide-react';
import { Dropdown, Segmented } from 'antd';
import styled from 'styled-components';
import {
  ChatHeader,
  ChatSubtitle,
  ChatTitle,
} from '../styles';

type ChatConversationToolbarProps = {
  title: string;
  subtitle: string;
  incognito: boolean;
  onOpenCompanionHub: () => void;
  onOpenFirstAid: () => void;
  searchOpen: boolean;
  onToggleSearch: () => void;
  canCompare: boolean;
  onOpenNightlyReview: () => void;
  onCompare: () => void;
  onShare: () => void;
  onExport: () => void;
  conversationMode: string;
  onConversationModeChange: (value: string) => void;
  showFilters: boolean;
  messageFilter: string;
  onMessageFilterChange: (value: string) => void;
  topicFoldingAvailable: boolean;
  topicMode: boolean;
  onToggleTopicMode: () => void;
};

const HeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: 5px;

  @media (max-width: 600px) {
    gap: 2px;
  }
`;

const HeaderAction = styled.button`
  height: 32px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-secondary);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 650;

  &:hover,
  &[aria-pressed='true'] {
    color: var(--text-primary);
    background: var(--bg-subtle);
    border-color: var(--border-default);
  }

  @media (max-width: 600px) {
    width: 32px;
    height: 32px;
    padding: 0;
    justify-content: center;
  }
`;

const HeaderActionLabel = styled.span`
  @media (max-width: 600px) {
    display: none;
  }
`;

const FilterBar = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 18px;
  overflow-x: auto;
  background: var(--bg-panel);
  border-bottom: 1px solid var(--border-default);

  .ant-segmented {
    padding: 2px;
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 8px;
  }

  .ant-segmented-item {
    color: var(--text-secondary);
    font-size: 10px;
  }

  .ant-segmented-item-selected {
    color: var(--accent-primary);
    font-weight: 650;
  }
`;

const ModeBar = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 18px;
  overflow-x: auto;
  background: var(--bg-subtle);
  border-bottom: 1px solid var(--border-default);

  > span {
    flex: 0 0 auto;
    color: var(--text-tertiary);
    font-size: 9px;
    font-weight: 700;
  }

  .ant-segmented {
    padding: 2px;
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
    border-radius: 8px;
  }

  .ant-segmented-item {
    color: var(--text-secondary);
    font-size: 10px;
  }

  .ant-segmented-item-selected {
    color: var(--accent-primary);
    font-weight: 650;
  }
`;

const FilterChip = styled.button<{ $active: boolean }>`
  flex: 0 0 auto;
  height: 27px;
  padding: 0 10px;
  color: ${({ $active }) =>
    $active ? 'var(--accent-primary)' : 'var(--text-secondary)'};
  background: ${({ $active }) =>
    $active ? 'var(--accent-soft)' : 'var(--bg-panel)'};
  border: 1px solid var(--border-default);
  border-radius: 999px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 650;
`;

const ChatConversationToolbar = ({
  title,
  subtitle,
  incognito,
  onOpenCompanionHub,
  onOpenFirstAid,
  searchOpen,
  onToggleSearch,
  canCompare,
  onOpenNightlyReview,
  onCompare,
  onShare,
  onExport,
  conversationMode,
  onConversationModeChange,
  showFilters,
  messageFilter,
  onMessageFilterChange,
  topicFoldingAvailable,
  topicMode,
  onToggleTopicMode,
}: ChatConversationToolbarProps) => (
  <>
    <ChatHeader>
      <div>
        <ChatTitle>{title}</ChatTitle>
        <ChatSubtitle>{subtitle}</ChatSubtitle>
      </div>
      <HeaderActions>
        {incognito && (
          <span
            title="无痕模式不会写入会话历史、长期记忆或知识库"
            style={{
              padding: '4px 8px',
              color: 'var(--accent-primary)',
              background: 'var(--accent-soft)',
              borderRadius: 999,
              fontSize: 10,
              fontWeight: 700,
            }}
          >
            无痕模式
          </span>
        )}
        <HeaderAction
          type="button"
          aria-label="陪伴设置"
          onClick={onOpenCompanionHub}
        >
          <Settings2 size={14} />
          <HeaderActionLabel>陪伴设置</HeaderActionLabel>
        </HeaderAction>
        <HeaderAction type="button" aria-label="缓一缓" onClick={onOpenFirstAid}>
          <LifeBuoy size={14} />
          <HeaderActionLabel>缓一缓</HeaderActionLabel>
        </HeaderAction>
        <HeaderAction
          type="button"
          aria-pressed={searchOpen}
          aria-label="搜索当前对话"
          onClick={onToggleSearch}
        >
          <Search size={14} />
          <HeaderActionLabel>搜索</HeaderActionLabel>
        </HeaderAction>
        <Dropdown
          trigger={['click']}
          placement="bottomRight"
          menu={{
            items: [
              {
                key: 'review',
                icon: <MoonStar size={13} />,
                label: '一分钟晚间回顾',
              },
              {
                key: 'compare',
                icon: <Columns size={13} />,
                label: '对比回答',
                disabled: !canCompare,
              },
              {
                key: 'share',
                icon: <Share2 size={13} />,
                label: '分享会话',
              },
              {
                key: 'export',
                icon: <Download size={13} />,
                label: '导出会话',
              },
            ],
            onClick: ({ key }) => {
              if (key === 'review') onOpenNightlyReview();
              if (key === 'compare') onCompare();
              if (key === 'share') onShare();
              if (key === 'export') onExport();
            },
          }}
        >
          <HeaderAction type="button" aria-label="更多会话操作">
            <MoreHorizontal size={14} />
            <HeaderActionLabel>更多</HeaderActionLabel>
          </HeaderAction>
        </Dropdown>
      </HeaderActions>
    </ChatHeader>
    <ModeBar aria-label="对话模式快捷切换">
      <span>陪伴模式</span>
      <Segmented
        size="small"
        value={conversationMode}
        options={[
          { value: 'listen', label: '只听我说' },
          { value: 'organize', label: '帮我梳理' },
          { value: 'action', label: '陪我行动' },
          { value: 'quiet', label: '安静陪伴' },
        ]}
        onChange={(value) => onConversationModeChange(String(value))}
      />
    </ModeBar>
    {showFilters && (
      <FilterBar aria-label="会话消息筛选">
        <Segmented
          size="small"
          value={messageFilter}
          options={[
            { value: 'all', label: '全部' },
            { value: 'user', label: '用户消息' },
            { value: 'key', label: '关键节点' },
            { value: 'bookmarked', label: '已书签' },
          ]}
          onChange={(value) => onMessageFilterChange(String(value))}
        />
        {topicFoldingAvailable && (
          <FilterChip
            type="button"
            $active={topicMode}
            aria-pressed={topicMode}
            onClick={onToggleTopicMode}
          >
            <FoldVertical
              size={11}
              style={{ marginRight: 4, verticalAlign: -1 }}
            />
            主题折叠
          </FilterChip>
        )}
      </FilterBar>
    )}
  </>
);

export default ChatConversationToolbar;
