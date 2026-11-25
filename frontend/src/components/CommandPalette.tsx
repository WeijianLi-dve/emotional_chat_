import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import { ArrowRight, Command, Search, X } from 'lucide-react';

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 5000;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: min(16vh, 140px) 20px 20px;
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(5px);
`;

const Palette = styled(motion.section)`
  width: min(640px, 100%);
  overflow: hidden;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 18px;
  box-shadow: 0 30px 90px rgba(15, 23, 42, 0.28);
`;

const SearchRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border-default);

  svg {
    flex: 0 0 auto;
    color: var(--text-tertiary);
  }

  input {
    min-width: 0;
    flex: 1;
    color: var(--text-primary);
    background: transparent;
    border: 0;
    outline: none;
    font: inherit;
    font-size: 15px;
  }
`;

const ResultList = styled.div`
  max-height: min(460px, 58vh);
  overflow-y: auto;
  padding: 7px;
`;

const Result = styled.button`
  width: 100%;
  min-height: 50px;
  padding: 9px 11px;
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) 20px;
  gap: 10px;
  align-items: center;
  color: ${(props) =>
    props.$active ? 'var(--text-primary)' : 'var(--text-secondary)'};
  text-align: left;
  background: ${(props) =>
    props.$active ? 'var(--bg-hover)' : 'transparent'};
  border: 0;
  border-radius: 11px;
  cursor: pointer;
  font: inherit;

  .icon {
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    color: var(--accent-primary);
    background: var(--accent-soft);
    border-radius: 9px;
  }

  strong {
    display: block;
    font-size: 13px;
  }

  small {
    display: block;
    margin-top: 2px;
    color: var(--text-tertiary);
    font-size: 10px;
  }
`;

const Empty = styled.div`
  padding: 34px 20px;
  color: var(--text-tertiary);
  text-align: center;
  font-size: 12px;
`;

const Footer = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 14px;
  color: var(--text-tertiary);
  background: var(--bg-subtle);
  border-top: 1px solid var(--border-default);
  font-size: 10px;
`;

const CommandPalette = ({
  open,
  onClose,
  actions,
  placeholder = '搜索功能或输入命令…',
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase();
    if (!value) return actions;
    return actions.filter((action) =>
      [action.label, action.description, ...(action.keywords || [])]
        .join(' ')
        .toLowerCase()
        .includes(value)
    );
  }, [actions, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    window.setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);

  useEffect(() => {
    setActiveIndex((current) =>
      Math.max(0, Math.min(current, filtered.length - 1))
    );
  }, [filtered.length]);

  const run = (action) => {
    onClose();
    window.setTimeout(() => action.run(), 0);
  };

  return (
    <AnimatePresence>
      {open && (
        <Overlay
          role="presentation"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <Palette
            role="dialog"
            aria-modal="true"
            aria-label="命令面板"
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
          >
            <SearchRow>
              <Search size={17} />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={placeholder}
                aria-label={placeholder}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    setActiveIndex((index) =>
                      Math.min(index + 1, filtered.length - 1)
                    );
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    setActiveIndex((index) => Math.max(0, index - 1));
                  } else if (event.key === 'Enter' && filtered[activeIndex]) {
                    event.preventDefault();
                    run(filtered[activeIndex]);
                  } else if (event.key === 'Escape') {
                    onClose();
                  }
                }}
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭命令面板"
                style={{
                  border: 0,
                  background: 'transparent',
                  color: 'var(--text-tertiary)',
                  cursor: 'pointer',
                }}
              >
                <X size={15} />
              </button>
            </SearchRow>
            <ResultList role="listbox">
              {filtered.length ? (
                filtered.map((action, index) => (
                  <Result
                    key={action.id}
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    $active={index === activeIndex}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => run(action)}
                  >
                    <span className="icon">{action.icon || <Command size={14} />}</span>
                    <span>
                      <strong>{action.label}</strong>
                      {action.description && <small>{action.description}</small>}
                    </span>
                    <ArrowRight size={14} />
                  </Result>
                ))
              ) : (
                <Empty>没有匹配的操作</Empty>
              )}
            </ResultList>
            <Footer>
              <span>↑ ↓ 选择 · Enter 执行 · Esc 关闭</span>
              <span>⌘ K / Ctrl K</span>
            </Footer>
          </Palette>
        </Overlay>
      )}
    </AnimatePresence>
  );
};

export default CommandPalette;
