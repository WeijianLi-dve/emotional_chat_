import React from 'react';
import { CloudOff, RefreshCw, Trash2, Wifi } from 'lucide-react';
import styled from 'styled-components';

const Panel = styled.section`
  margin: 0 18px 8px;
  padding: 10px;
  background: color-mix(in srgb, #f59e0b 8%, var(--bg-panel));
  border: 1px solid color-mix(in srgb, #f59e0b 24%, var(--border-default));
  border-radius: 11px;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--text-secondary);
  font-size: 10px;
  font-weight: 700;

  span {
    margin-left: auto;
    color: var(--text-tertiary);
    font-weight: 500;
  }
`;

const Draft = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
  padding: 8px 0;
  border-top: 1px solid color-mix(in srgb, #f59e0b 17%, var(--border-default));

  &:first-of-type {
    margin-top: 7px;
  }
`;

const DraftText = styled.div`
  min-width: 0;
  color: var(--text-secondary);
  font-size: 11px;
  line-height: 1.45;

  p {
    margin: 0;
    overflow: hidden;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  small {
    display: block;
    margin-top: 3px;
    color: var(--text-tertiary);
    font-size: 9px;
  }
`;

const Actions = styled.div`
  display: flex;
  gap: 5px;

  button {
    min-height: 29px;
    padding: 0 8px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--text-secondary);
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
    border-radius: 7px;
    cursor: pointer;
    font: inherit;
    font-size: 9px;
    font-weight: 650;
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }
`;

const OfflineDraftQueue = ({ drafts = [], online, onRetry, onDelete }) => {
  if (!drafts.length) return null;
  return (
    <Panel aria-label="离线待发送队列">
      <Header>
        {online ? <Wifi size={13} /> : <CloudOff size={13} />}
        离线草稿
        <span>
          {online ? '已恢复网络，可选择重试' : `${drafts.length} 条等待网络`}
        </span>
      </Header>
      {drafts.map((draft) => (
        <Draft key={draft.id}>
          <DraftText>
            <p>{draft.text}</p>
            <small>
              待发送
              {draft.hadAttachments ? ' · 附件需重新选择' : ''}
            </small>
          </DraftText>
          <Actions>
            <button
              type="button"
              disabled={!online}
              onClick={() => onRetry?.(draft)}
              aria-label={`重试发送：${draft.text.slice(0, 30)}`}
            >
              <RefreshCw size={11} /> 重试
            </button>
            <button
              type="button"
              onClick={() => onDelete?.(draft.id)}
              aria-label={`删除离线草稿：${draft.text.slice(0, 30)}`}
            >
              <Trash2 size={11} />
            </button>
          </Actions>
        </Draft>
      ))}
    </Panel>
  );
};

export default OfflineDraftQueue;
