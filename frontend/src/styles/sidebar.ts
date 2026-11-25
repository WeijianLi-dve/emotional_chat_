import styled from 'styled-components';
import { motion } from 'framer-motion';
import { Button } from 'antd';

export const SidebarHeader = styled.div`
  padding: 18px 16px 14px;
  display: flex;
  align-items: center;
  gap: 12px;
  border-bottom: 0;
  transition: border-color 0.3s ease;

  body[data-theme='dark'] & {
    border-bottom-color: rgba(255, 255, 255, 0.06);
  }
`;

export const UserAvatar = styled.div`
  width: 34px;
  height: 34px;
  border: 1px solid var(--nav-border);
  border-radius: 10px;
  background: var(--nav-accent-soft);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--nav-accent);
  font-size: 17px;
  box-shadow: none;
`;

export const UserName = styled.div`
  font-weight: 700;
  color: var(--text-primary);
  font-size: 16px;
  letter-spacing: -0.3px;
  transition: color 0.3s ease;

  body[data-theme='dark'] & {
    color: #f1f5f9;
  }
`;

export const AccountName = styled.div`
  margin-top: 2px;
  color: var(--text-tertiary);
  font-size: 11px;
  font-weight: 500;
`;

export const NewChatButton = styled(Button)`
  margin: 4px 12px 9px;
  min-height: 40px;
  justify-content: flex-start;
  background: var(--accent-primary);
  color: var(--nav-bg);
  border: 1px solid transparent;
  padding: 9px 12px;
  border-radius: 10px;
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.2s ease;
  box-shadow: 0 7px 18px color-mix(in srgb, var(--accent-primary) 24%, transparent);
  
  &:hover {
    background: var(--accent-hover);
    color: var(--nav-bg);
    box-shadow: none;
  }
`;

export const SidebarTools = styled.div`
  position: relative;
  margin: 0 12px 12px;
`;

export const ToolsButton = styled(motion.button)`
  width: 100%;
  height: 38px;
  padding: 0 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--text-secondary);
  background: color-mix(in srgb, var(--bg-panel) 82%, transparent);
  border: 1px solid var(--border-default);
  border-radius: 10px;
  cursor: pointer;
  transition:
    color 0.18s ease,
    background 0.18s ease,
    border-color 0.18s ease,
    box-shadow 0.18s ease;

  &:hover,
  &[aria-expanded='true'] {
    color: var(--text-primary);
    background: var(--bg-panel);
    border-color: ${(props) =>
      props.$open ? 'var(--accent-primary)' : 'var(--border-default)'};
    box-shadow: ${(props) =>
      props.$open ? '0 0 0 3px var(--accent-soft)' : 'none'};
  }
`;

export const ToolsButtonLabel = styled.span`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
`;

export const ToolsChevron = styled.span`
  display: flex;
  color: var(--text-tertiary);
  transform: rotate(${(props) => (props.$open ? '180deg' : '0deg')});
  transition: transform 0.2s ease;
`;

export const FeatureMenu = styled(motion.div)`
  position: absolute;
  top: ${(props) => (props.$openUp ? 'auto' : 'calc(100% + 7px)')};
  bottom: ${(props) => (props.$openUp ? 'calc(100% + 7px)' : 'auto')};
  right: 0;
  left: 0;
  z-index: 80;
  max-height: ${(props) => `${props.$maxHeight || 260}px`};
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 7px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 13px;
  box-shadow: var(--shadow-float);
  transform-origin: ${(props) =>
    props.$openUp ? 'bottom center' : 'top center'};
`;

export const FeatureMenuItem = styled.button`
  width: 100%;
  min-height: 40px;
  padding: 7px 9px;
  display: flex;
  align-items: center;
  gap: 10px;
  color: ${(props) => (props.$danger ? 'var(--danger)' : 'var(--text-secondary)')};
  text-align: left;
  background: transparent;
  border: 0;
  border-radius: 8px;
  cursor: pointer;
  transition:
    color 0.16s ease,
    background 0.16s ease;

  &:hover {
    color: ${(props) => (props.$danger ? 'var(--danger)' : 'var(--text-primary)')};
    background: ${(props) =>
      props.$danger ? 'rgba(239, 68, 68, 0.08)' : 'var(--bg-hover)'};
  }
`;

export const FeatureMenuIcon = styled.span`
  width: 26px;
  height: 26px;
  flex: 0 0 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: ${(props) => (props.$danger ? 'var(--danger)' : 'var(--accent-primary)')};
  background: ${(props) =>
    props.$danger ? 'rgba(239, 68, 68, 0.08)' : 'var(--accent-soft)'};
  border-radius: 7px;
`;

export const FeatureMenuText = styled.span`
  min-width: 0;
  flex: 1;
  font-size: 13px;
  font-weight: 550;
`;

export const FeatureMenuShortcut = styled.span`
  color: var(--text-tertiary);
  font-size: 11px;
`;

export const FeatureMenuDivider = styled.div`
  height: 1px;
  margin: 5px 4px;
  background: var(--border-default);
`;

export const SettingsButton = styled(motion.button)`
  margin: 0 12px 2px;
  background: transparent;
  border: none;
  color: var(--text-secondary);
  padding: 9px 10px;
  border-radius: 9px;
  font-weight: 500;
  font-size: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 10px;
  transition: all 0.2s ease;
  
  &:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  body[data-theme='dark'] & {
    color: var(--text-secondary);
    
    &:hover {
      background: var(--accent-soft);
      color: var(--accent-primary);
    }
  }
`;

export const HistorySection = styled.div`
  min-height: 0;
  flex: 1;
  padding: 0 8px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  
  &::-webkit-scrollbar {
    width: 4px;
  }
  
  &::-webkit-scrollbar-thumb {
    background: rgba(0, 0, 0, 0.08);
    border-radius: 4px;
  }
`;

export const HistoryTitle = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  color: var(--text-tertiary);
  font-size: 11px;
  letter-spacing: 0.2px;
  padding: 14px 10px 7px;
  transition: color 0.3s ease;

  body[data-theme='dark'] & {
    color: #475569;
  }
`;

export const HistorySectionHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 6px 5px 4px;

  ${HistoryTitle} {
    padding: 12px 8px 6px;
  }
`;

export const HistoryCount = styled.span`
  min-width: 20px;
  height: 18px;
  padding: 0 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0;
`;

export const HistoryList = styled.div`
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding-bottom: 10px;
  overflow-y: auto;

  &::-webkit-scrollbar {
    width: 4px;
  }

  &::-webkit-scrollbar-thumb {
    background: rgba(0, 0, 0, 0.08);
    border-radius: 4px;
  }
`;

export const HistoryItem = styled(motion.div)`
  position: relative;
  padding: 10px 11px 10px 13px;
  border-radius: 11px;
  cursor: pointer;
  transition: all 0.15s ease;
  background: ${props => props.$active ? 'var(--accent-soft)' : 'transparent'};
  box-shadow: ${props => props.$active ? 'inset 3px 0 0 var(--accent-primary)' : 'none'};
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  
  &:hover {
    background: ${props => props.$active ? 'var(--accent-soft)' : 'var(--bg-hover)'};
  }
`;

export const HistoryItemContent = styled.div`
  flex: 1;
  min-width: 0;
`;

export const HistoryItemActions = styled.div`
  display: flex;
  align-items: center;
  opacity: 0;
  transition: opacity 0.15s ease;
  
  ${HistoryItem}:hover & {
    opacity: 1;
  }
`;

export const DeleteButton = styled(motion.button)`
  background: none;
  border: none;
  color: var(--text-tertiary);
  cursor: pointer;
  padding: 4px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s ease;
  
  &:hover {
    background: color-mix(in srgb, var(--danger) 8%, transparent);
    color: var(--danger);
  }
`;

export const HistoryItemTitle = styled.div`
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color 0.3s ease;

  body[data-theme='dark'] & {
    color: #e2e8f0;
  }
`;

export const HistoryItemTitleInput = styled.input`
  width: 100%;
  min-width: 0;
  padding: 3px 6px;
  border: 1px solid var(--accent-primary);
  border-radius: 6px;
  background: var(--bg-panel);
  color: var(--text-primary);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  outline: none;
  box-shadow: 0 0 0 3px var(--accent-soft);
`;

export const RenameHint = styled.div`
  margin-top: 4px;
  color: var(--text-tertiary);
  font-size: 10px;
`;

export const HistoryItemTime = styled.div`
  font-size: 12px;
  color: #94a3b8;
`;

export const HistoryItemPreview = styled.div`
  font-size: 12px;
  color: #94a3b8;
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

export const HistoryItemMeta = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
  font-size: 11px;
  color: var(--text-tertiary);
  transition: color 0.3s ease;

  body[data-theme='dark'] & {
    color: #475569;
  }
`;

export const MessageCountBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  background: var(--accent-soft);
  color: var(--accent-primary);
  border-radius: 10px;
  font-weight: 500;
  font-size: 11px;
`;

export const EmptyHistoryState = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
  color: #cbd5e1;
  text-align: center;
  transition: color 0.3s ease;

  body[data-theme='dark'] & {
    color: #475569;
  }
`;

export const EmptyHistoryIcon = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  margin-bottom: 12px;
  color: var(--text-tertiary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 15px;
  opacity: 0.8;
`;

export const EmptyHistoryText = styled.div`
  font-size: 13px;
  line-height: 1.6;
`;

