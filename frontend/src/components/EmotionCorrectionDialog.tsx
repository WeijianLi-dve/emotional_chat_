import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { HeartPulse, Loader2, X } from 'lucide-react';
import styled from 'styled-components';
import { emotionLabels } from '../constants/emotions';

const OPTIONS = [
  ['neutral', '平静'],
  ['happy', '开心'],
  ['grateful', '感恩'],
  ['excited', '兴奋'],
  ['sad', '难过'],
  ['anxious', '焦虑'],
  ['lonely', '孤独'],
  ['angry', '愤怒'],
  ['frustrated', '沮丧'],
  ['confused', '困惑'],
];

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 4150;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(4px);
`;

const Panel = styled(motion.section)`
  width: min(480px, 100%);
  padding: 19px;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 17px;
  box-shadow: 0 24px 70px rgba(15, 23, 42, 0.24);
`;

const Header = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;

  .mark {
    width: 34px;
    height: 34px;
    display: grid;
    place-items: center;
    color: var(--accent-primary);
    background: var(--accent-soft);
    border-radius: 10px;
  }

  h2 {
    margin: 0;
    font-size: 15px;
  }

  p {
    margin: 4px 0 0;
    color: var(--text-tertiary);
    font-size: 10px;
    line-height: 1.55;
  }

  > button {
    width: 28px;
    height: 28px;
    margin-left: auto;
    display: grid;
    place-items: center;
    color: var(--text-tertiary);
    background: transparent;
    border: 0;
    border-radius: 7px;
    cursor: pointer;
  }
`;

const Quote = styled.blockquote`
  margin: 14px 0 11px;
  padding: 9px 11px;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border-left: 3px solid var(--accent-primary);
  border-radius: 0 8px 8px 0;
  font-size: 11px;
  line-height: 1.55;
`;

const Options = styled.div`
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 7px;

  @media (max-width: 480px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`;

const Option = styled.button`
  min-height: 38px;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 650;

  &:hover,
  &[aria-pressed='true'] {
    color: var(--accent-primary);
    background: var(--accent-soft);
    border-color: var(--accent-primary);
  }

  &:disabled {
    cursor: wait;
    opacity: 0.6;
  }
`;

const Busy = styled.div`
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 11px;
  color: var(--text-tertiary);
  font-size: 10px;
`;

const EmotionCorrectionDialog = ({
  open,
  message,
  currentEmotion,
  busy,
  onSelect,
  onClose,
}) => {
  const [selected, setSelected] = useState(currentEmotion);

  useEffect(() => {
    setSelected(currentEmotion);
  }, [currentEmotion, open]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (event) => {
      if (event.key === 'Escape' && !busy) onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [busy, onClose, open]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <Overlay
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) onClose?.();
          }}
        >
          <Panel
            role="dialog"
            aria-modal="true"
            aria-label="纠正消息情绪"
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <Header>
              <span className="mark"><HeartPulse size={17} /></span>
              <div>
                <h2>这条消息更接近哪种心情？</h2>
                <p>只更新这条消息和对应情绪记录，不会改写对话内容。</p>
              </div>
              <button type="button" onClick={onClose} aria-label="关闭情绪纠正">
                <X size={16} />
              </button>
            </Header>
            <Quote>“{String(message?.content || '').slice(0, 220)}”</Quote>
            <Options aria-label="可选情绪">
              {OPTIONS.map(([value, fallback]) => (
                <Option
                  key={value}
                  type="button"
                  disabled={busy}
                  aria-pressed={selected === value}
                  onClick={() => {
                    setSelected(value);
                    onSelect?.(value);
                  }}
                >
                  {emotionLabels[value] || fallback}
                </Option>
              ))}
            </Options>
            {busy && (
              <Busy role="status">
                <Loader2 size={12} className="spinner" /> 正在同步情绪日历…
              </Busy>
            )}
          </Panel>
        </Overlay>
      )}
    </AnimatePresence>,
    document.body
  );
};

export { OPTIONS as EMOTION_CORRECTION_OPTIONS };
export default EmotionCorrectionDialog;
