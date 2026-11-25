import styled from 'styled-components';
import { motion } from 'framer-motion';
import { Layout } from 'antd';

export const AppContainer = styled(Layout)`
  min-height: 100dvh;
  background: var(--bg-app);
  display: flex;
  flex-direction: row;
  color: var(--text-primary);
  transition: background 0.3s ease;

  &.ant-layout {
    background: var(--bg-app);
  }
`;

export const Sidebar = styled(motion.div)`
  --bg-panel: #183136;
  --bg-subtle: #132a2e;
  --bg-hover: #1c383c;
  --text-primary: var(--nav-text);
  --text-secondary: var(--nav-text-secondary);
  --text-tertiary: var(--nav-text-tertiary);
  --border-default: var(--nav-border);
  --border-strong: rgba(207, 231, 224, 0.2);
  --accent-primary: var(--nav-accent);
  --accent-soft: var(--nav-accent-soft);
  width: var(--sidebar-width);
  flex: 0 0 var(--sidebar-width);
  background: var(--nav-bg);
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--border-default);
  height: 100vh;
  position: sticky;
  top: 0;
  transition: background 0.3s ease, border-color 0.3s ease;
  
  @media (max-width: 840px) {
    display: none;
  }
`;

export const ChatContainer = styled(motion.div)`
  flex: 1;
  min-width: 0;
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--bg-panel) 94%, var(--bg-subtle)), var(--bg-panel) 180px);
  display: flex;
  flex-direction: column;
  height: 100dvh;
  overflow: hidden;
  transition: background 0.3s ease;

  @media (max-width: 840px) {
    padding-bottom: calc(72px + env(safe-area-inset-bottom));
  }

`;

export const MessagesContainer = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding: 34px clamp(20px, 3vw, 42px) 24px;
  display: flex;
  flex-direction: column;
  gap: 26px;
  transition: background 0.3s ease;
  
  @media (max-width: 768px) {
    padding: 20px 14px 16px;
    gap: 20px;
  }
`;

export const InputContainer = styled.div`
  padding: 10px clamp(18px, 3vw, 42px) 22px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: linear-gradient(180deg, transparent, var(--bg-panel) 18%);
  
  @media (max-width: 768px) {
    padding: 8px 12px 12px;
  }
`;

export const InputRow = styled.div`
  display: flex;
  gap: 12px;
  align-items: flex-end;
`;

