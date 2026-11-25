import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { Download, X } from 'lucide-react';

const Prompt = styled.aside`
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 2400;
  width: min(320px, calc(100vw - 36px));
  padding: 14px;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 14px;
  box-shadow: var(--shadow-float);

  strong {
    display: block;
    font-size: 13px;
  }

  p {
    margin: 5px 0 10px;
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.55;
  }
`;

const Actions = styled.div`
  display: flex;
  gap: 8px;

  button {
    min-height: 32px;
    padding: 0 10px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-secondary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 8px;
    cursor: pointer;
    font: inherit;
    font-size: 10px;
    font-weight: 650;
  }

  button.primary {
    color: #fff;
    background: var(--accent-primary);
    border-color: var(--accent-primary);
  }
`;

const PwaInstallPrompt = () => {
  const [event, setEvent] = useState(null);
  const [dismissed, setDismissed] = useState(
    () => localStorage.getItem('emotional_chat_pwa_dismissed') === '1'
  );

  useEffect(() => {
    const handler = (promptEvent) => {
      promptEvent.preventDefault();
      setEvent(promptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!event || dismissed) return null;
  return (
    <Prompt role="dialog" aria-label="安装心屿应用">
      <strong>把心屿安装到桌面</strong>
      <p>安装后可全屏使用，并保留离线页面和本地草稿能力。</p>
      <Actions>
        <button
          type="button"
          className="primary"
          onClick={async () => {
            await event.prompt();
            setEvent(null);
          }}
        >
          <Download size={12} /> 安装
        </button>
        <button
          type="button"
          onClick={() => {
            localStorage.setItem('emotional_chat_pwa_dismissed', '1');
            setDismissed(true);
          }}
        >
          <X size={12} /> 稍后
        </button>
      </Actions>
    </Prompt>
  );
};

export default PwaInstallPrompt;
