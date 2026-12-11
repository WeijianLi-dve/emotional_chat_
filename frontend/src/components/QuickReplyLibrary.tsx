import React, { useEffect, useMemo, useState } from 'react';
import { Check, MessageCircle, Pencil, Plus, Trash2, X } from 'lucide-react';
import styled from 'styled-components';
import { storage } from '../utils/storage';

const DEFAULT_REPLIES = [
  { id: 'heard', text: '我现在只是想被听见' },
  { id: 'no-advice', text: '请先别给建议，陪我梳理一下' },
  { id: 'tiny-step', text: '我需要一个很小的行动' },
  { id: 'pause', text: '我想先停一下，慢慢说' },
];

const LibraryRoot = styled.div`
  position: relative;
`;

const Bar = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 9px;
  margin-bottom: 8px;
  overflow-x: auto;
  scrollbar-width: none;
  background: color-mix(in srgb, var(--accent-soft) 34%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent-primary) 12%, var(--border-default));
  border-radius: 10px;

  &::-webkit-scrollbar {
    display: none;
  }
`;

const Label = styled.span`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-tertiary);
  font-size: 9px;
  font-weight: 700;
  white-space: nowrap;
`;

const ReplyChip = styled.button`
  flex: 0 0 auto;
  min-height: 28px;
  padding: 0 9px;
  color: var(--text-secondary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 999px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  white-space: nowrap;

  &:hover {
    color: var(--accent-primary);
    border-color: var(--accent-primary);
  }
`;

const ManageButton = styled(ReplyChip)`
  margin-left: auto;
  color: var(--accent-primary);
  border-color: transparent;
  background: transparent;
`;

const Manager = styled.div`
  position: absolute;
  right: 0;
  bottom: calc(100% + 7px);
  z-index: 24;
  width: min(390px, calc(100vw - 34px));
  max-height: 380px;
  overflow-y: auto;
  padding: 13px;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 13px;
  box-shadow: var(--shadow-float);
`;

const ManagerHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;

  strong {
    font-size: 12px;
  }

  small {
    margin-left: auto;
    color: var(--text-tertiary);
    font-size: 9px;
  }

  button {
    width: 25px;
    height: 25px;
    display: grid;
    place-items: center;
    color: var(--text-tertiary);
    background: transparent;
    border: 0;
    border-radius: 7px;
    cursor: pointer;
  }
`;

const ReplyRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) repeat(2, 27px);
  gap: 6px;
  align-items: center;
  padding: 6px 0;
  border-top: 1px solid var(--border-default);

  span {
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.45;
  }

  button {
    width: 27px;
    height: 27px;
    display: grid;
    place-items: center;
    color: var(--text-tertiary);
    background: var(--bg-subtle);
    border: 0;
    border-radius: 7px;
    cursor: pointer;
  }
`;

const Editor = styled.form`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 34px;
  gap: 6px;
  margin-top: 9px;

  input {
    min-width: 0;
    height: 34px;
    padding: 0 9px;
    color: var(--text-primary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 8px;
    font: inherit;
    font-size: 11px;
  }

  button {
    height: 34px;
    display: grid;
    place-items: center;
    color: #fff;
    background: var(--accent-primary);
    border: 0;
    border-radius: 8px;
    cursor: pointer;
  }
`;

const readReplies = (userId) => {
  try {
    const parsed = storage.recover(
      'quickReplies',
      [],
      Array.isArray,
      { userId }
    );
    if (!Array.isArray(parsed)) return DEFAULT_REPLIES;
    const normalized = parsed
      .map((item) => ({
        id: String(item?.id || ''),
        text: String(item?.text || '').trim().slice(0, 160),
      }))
      .filter((item) => item.id && item.text)
      .slice(0, 12);
    return normalized.length ? normalized : DEFAULT_REPLIES;
  } catch {
    return DEFAULT_REPLIES;
  }
};

const QuickReplyLibrary = ({
  userId,
  onInsert,
  onRequestDelete = null,
}) => {
  const [open, setOpen] = useState(false);
  const [replies, setReplies] = useState(DEFAULT_REPLIES);
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState('');

  useEffect(() => {
    setReplies(readReplies(userId));
    setOpen(false);
    setDraft('');
    setEditingId('');
  }, [userId]);

  const persist = (next) => {
    const normalized = next
      .map((item) => ({
        id: item.id,
        text: String(item.text || '').trim().slice(0, 160),
      }))
      .filter((item) => item.text)
      .slice(0, 12);
    setReplies(normalized);
    try {
      storage.set('quickReplies', normalized, { userId });
    } catch {
      // Keep the current session usable when local storage is unavailable.
    }
  };

  const addOrUpdate = (event) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (editingId) {
      persist(
        replies.map((item) =>
          item.id === editingId ? { ...item, text } : item
        )
      );
    } else {
      persist([
        ...replies,
        {
          id: `reply_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          text,
        },
      ]);
    }
    setDraft('');
    setEditingId('');
  };

  const visibleReplies = useMemo(() => replies.slice(0, 4), [replies]);

  return (
    <LibraryRoot>
      <Bar aria-label="我的快捷表达">
        <Label>
          <MessageCircle size={11} /> 快捷表达
        </Label>
        {visibleReplies.map((item) => (
          <ReplyChip
            key={item.id}
            type="button"
            onClick={() => onInsert?.(item.text)}
            title={item.text}
          >
            {item.text}
          </ReplyChip>
        ))}
        <ManageButton
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
        >
          管理
        </ManageButton>
      </Bar>
      {open && (
        <Manager role="dialog" aria-label="管理快捷表达">
          <ManagerHeader>
            <strong>我的快捷表达</strong>
            <small>{replies.length}/12</small>
            <button
              type="button"
              aria-label="关闭快捷表达管理"
              onClick={() => setOpen(false)}
            >
              <X size={14} />
            </button>
          </ManagerHeader>
          {replies.map((item) => (
            <ReplyRow key={item.id}>
              <span>{item.text}</span>
              <button
                type="button"
                aria-label={`编辑：${item.text}`}
                onClick={() => {
                  setEditingId(item.id);
                  setDraft(item.text);
                }}
              >
                <Pencil size={12} />
              </button>
              <button
                type="button"
                aria-label={`删除：${item.text}`}
                onClick={async () => {
                  if (onRequestDelete && !(await onRequestDelete(item))) {
                    return;
                  }
                  persist(
                    replies.filter((reply) => reply.id !== item.id)
                  );
                }}
              >
                <Trash2 size={12} />
              </button>
            </ReplyRow>
          ))}
          <Editor onSubmit={addOrUpdate}>
            <input
              value={draft}
              maxLength={160}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={editingId ? '修改表达' : '新增一句自己的表达'}
              aria-label={editingId ? '修改快捷表达' : '新增快捷表达'}
            />
            <button type="submit" aria-label={editingId ? '保存修改' : '添加快捷表达'}>
              {editingId ? <Check size={14} /> : <Plus size={14} />}
            </button>
          </Editor>
        </Manager>
      )}
    </LibraryRoot>
  );
};

export { DEFAULT_REPLIES, readReplies };
export default QuickReplyLibrary;
