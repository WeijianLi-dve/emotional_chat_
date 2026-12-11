import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import {
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { formatFileSize } from '../utils/formatters';

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 4300;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(5px);
`;

const Panel = styled(motion.section)`
  width: min(720px, 100%);
  max-height: min(76vh, 680px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 18px;
  box-shadow: var(--shadow-float);
`;

const Header = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px;
  border-bottom: 1px solid var(--border-default);
`;

const Grid = styled.div`
  flex: 1;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  overflow-y: auto;
  padding: 16px 20px 22px;

  @media (max-width: 620px) {
    grid-template-columns: 1fr;
  }
`;

const FileCard = styled.article`
  min-width: 0;
  padding: 12px;
  display: grid;
  grid-template-columns: 62px minmax(0, 1fr) 30px;
  gap: 11px;
  align-items: center;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 12px;

  .preview {
    width: 62px;
    height: 62px;
    display: grid;
    place-items: center;
    overflow: hidden;
    color: var(--accent-primary);
    background: var(--accent-soft);
    border-radius: 9px;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  strong {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
  }

  span,
  small {
    display: block;
    margin-top: 4px;
    color: var(--text-tertiary);
    font-size: 10px;
  }

  button {
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    color: var(--text-tertiary);
    background: transparent;
    border: 0;
    border-radius: 8px;
    cursor: pointer;
  }
`;

const Footer = styled.footer`
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 20px;
  border-top: 1px solid var(--border-default);

  button {
    min-height: 34px;
    padding: 0 12px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-secondary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 8px;
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 650;
  }
`;

const iconFor = (type = '') => {
  if (type.startsWith('image/')) return <FileImage size={24} />;
  if (type.startsWith('audio/')) return <FileAudio size={24} />;
  if (type.startsWith('video/')) return <FileVideo size={24} />;
  return <FileText size={24} />;
};

const AttachmentWorkspace = ({
  open,
  onClose,
  attachments,
  onRemove,
  onAdd,
  onRequestRemove,
}) => (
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
          aria-label="附件工作区"
          initial={{ opacity: 0, y: 10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.99 }}
        >
          <Header>
            <div>
              <h2 style={{ margin: 0, fontSize: 17 }}>附件工作区</h2>
              <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 11 }}>
                共 {attachments.length} 个附件，将随下一条消息一起发送。
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭附件工作区"
              style={{
                border: 0,
                background: 'transparent',
                color: 'var(--text-tertiary)',
                cursor: 'pointer',
              }}
            >
              <X size={18} />
            </button>
          </Header>
          <Grid>
            {attachments.map((attachment) => (
              <FileCard key={attachment.id}>
                <span className="preview">
                  {attachment.previewUrl ? (
                    <img src={attachment.previewUrl} alt="" />
                  ) : (
                    iconFor(attachment.type)
                  )}
                </span>
                <div>
                  <strong title={attachment.name}>{attachment.name}</strong>
                  <span>{attachment.type || '未知类型'}</span>
                  <small>
                    {formatFileSize(attachment.size)} · 等待发送
                  </small>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (
                      onRequestRemove &&
                      !(await onRequestRemove(attachment))
                    ) {
                      return;
                    }
                    onRemove(attachment.id);
                  }}
                  aria-label={`移除 ${attachment.name}`}
                >
                  <Trash2 size={14} />
                </button>
              </FileCard>
            ))}
          </Grid>
          <Footer>
            <button type="button" onClick={onAdd}>
              <Plus size={13} /> 继续添加
            </button>
            <button type="button" onClick={onClose}>完成</button>
          </Footer>
        </Panel>
      </Overlay>
    )}
  </AnimatePresence>
);

export default AttachmentWorkspace;
