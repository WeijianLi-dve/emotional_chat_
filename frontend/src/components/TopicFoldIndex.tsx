import React from 'react';
import { ChevronRight, FoldVertical, ListTree } from 'lucide-react';
import styled from 'styled-components';

const Panel = styled.section`
  padding: 10px 18px 11px;
  background: var(--bg-subtle);
  border-bottom: 1px solid var(--border-default);
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 8px;
  color: var(--text-secondary);
  font-size: 10px;
  font-weight: 700;

  span {
    margin-left: auto;
    color: var(--text-tertiary);
    font-weight: 500;
  }

  button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--accent-primary);
    background: transparent;
    border: 0;
    cursor: pointer;
    font: inherit;
    font-size: 9px;
    font-weight: 700;
  }
`;

const Groups = styled.div`
  display: flex;
  gap: 7px;
  overflow-x: auto;
  padding-bottom: 2px;
  scrollbar-width: thin;
`;

const Group = styled.button`
  width: 190px;
  min-height: 72px;
  flex: 0 0 190px;
  padding: 10px;
  text-align: left;
  color: var(--text-secondary);
  background: var(--bg-panel);
  border: 1px solid
    ${(props) =>
      props.$active ? 'var(--accent-primary)' : 'var(--border-default)'};
  border-radius: 10px;
  cursor: pointer;
  font: inherit;

  strong {
    display: flex;
    align-items: center;
    gap: 5px;
    color: ${(props) =>
      props.$active ? 'var(--accent-primary)' : 'var(--text-primary)'};
    font-size: 11px;
  }

  span {
    display: -webkit-box;
    overflow: hidden;
    margin-top: 5px;
    color: var(--text-tertiary);
    font-size: 9px;
    line-height: 1.45;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  small {
    display: block;
    margin-top: 5px;
    color: var(--text-tertiary);
    font-size: 8px;
  }
`;

const TopicFoldIndex = ({
  groups = [],
  activeId,
  onToggle,
  onExit,
}) => (
  <Panel aria-label="长会话主题折叠">
    <Header>
      <FoldVertical size={12} />
      长会话主题收纳
      <span>展开一组查看完整消息</span>
      <button type="button" onClick={onExit}>
        <ListTree size={11} /> 回到时间线
      </button>
    </Header>
    <Groups>
      {groups.map((group) => (
        <Group
          key={group.id}
          type="button"
          $active={activeId === group.id}
          aria-expanded={activeId === group.id}
          onClick={() => onToggle?.(group.id)}
        >
          <strong>
            <ChevronRight size={12} />
            {group.label}
          </strong>
          <span>{group.preview || '这组消息正在整理中'}</span>
          <small>
            {group.messages.length} 条消息
            {group.emotions.length
              ? ` · ${group.emotions.slice(0, 2).join(' / ')}`
              : ''}
          </small>
        </Group>
      ))}
    </Groups>
  </Panel>
);

export default TopicFoldIndex;
