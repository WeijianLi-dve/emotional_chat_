import styled from 'styled-components';
import { motion } from 'framer-motion';

export const InputWrapper = styled.div`
  max-width: 820px;
  margin: 0 auto;
  width: 100%;
`;

export const InputBox = styled.div`
  position: relative;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 16px;
  padding: 13px 15px;
  transition: all 0.25s ease;
  box-shadow: var(--shadow-composer);
  
  &:focus-within {
    border-color: color-mix(in srgb, var(--accent-primary) 45%, var(--border-default));
    box-shadow:
      0 0 0 3px var(--accent-soft),
      var(--shadow-composer);
  }

  body[data-theme='dark'] & {
    background: var(--bg-panel);
    border-color: var(--border-default);
    
    &:focus-within {
      border-color: var(--accent-primary);
      box-shadow: 0 0 0 3px var(--accent-soft), var(--shadow-composer);
    }
  }

  @media (max-width: 640px) {
    padding: 11px 11px 9px;
    border-radius: 14px;
  }
`;

export const MessageInput = styled.textarea`
  width: 100%;
  border: none;
  font-size: 15px;
  font-family: inherit;
  outline: none;
  resize: none;
  min-height: 24px;
  max-height: 200px;
  line-height: 1.5;
  color: var(--text-primary);
  background: transparent;
  transition: color 0.3s ease, height 0.1s ease;
  overflow-y: auto;
  
  &::placeholder {
    color: var(--text-tertiary);
    transition: color 0.3s ease;
  }

  body[data-theme='dark'] & {
    color: var(--text-primary);
    
    &::placeholder {
      color: var(--text-tertiary);
    }
  }

  @media (max-width: 640px) {
    font-size: 14px;
  }
`;

export const InputActions = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--border-default);
  transition: border-color 0.3s ease;

  body[data-theme='dark'] & {
    border-top-color: var(--border-default);
  }

  @media (max-width: 640px) {
    margin-top: 8px;
    padding-top: 8px;
    gap: 5px;
  }
`;

export const LeftActions = styled.div`
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 4px;
`;

export const RightActions = styled.div`
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 5px;

  @media (max-width: 640px) {
    .voice-settings-action {
      display: none;
    }
  }
`;

export const ActionButton = styled(motion.button)`
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: transparent;
  border: none;
  color: var(--text-tertiary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s ease;
  
  &:hover {
    background: var(--accent-soft);
    color: var(--accent-primary);
  }
  
  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  body[data-theme='dark'] & {
    color: var(--text-tertiary);
    
    &:hover {
      background: var(--accent-soft);
      color: var(--accent-primary);
    }
  }
`;

export const FeatureButton = styled(motion.button)`
  min-height: 34px;
  padding: 5px 11px;
  border-radius: 999px;
  background: ${props => props.$active ? 'var(--accent-soft)' : 'transparent'};
  border: 1px solid ${props => props.$active ? 'color-mix(in srgb, var(--accent-primary) 28%, var(--border-default))' : 'var(--border-default)'};
  color: ${props => props.$active ? 'var(--accent-primary)' : 'var(--text-tertiary)'};
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  transition: all 0.2s ease;
  
  &:hover {
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent-primary) 28%, var(--border-default));
    color: var(--accent-primary);
  }

  body[data-theme='dark'] & {
    background: ${props => props.$active ? 'var(--accent-soft)' : 'transparent'};
    border-color: ${props => props.$active ? 'color-mix(in srgb, var(--accent-primary) 30%, var(--border-default))' : 'var(--border-default)'};
    color: ${props => props.$active ? 'var(--accent-primary)' : 'var(--text-tertiary)'};
    
    &:hover {
      background: var(--accent-soft);
      border-color: var(--accent-primary);
      color: var(--accent-primary);
    }
  }

  @media (max-width: 640px) {
    width: 34px;
    min-width: 34px;
    height: 34px;
    padding: 0;
    justify-content: center;
    border-radius: 9px;
  }
`;

export const AttachmentButton = styled(motion.button)`
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: ${props => props.$active ? 'var(--accent-soft)' : 'transparent'};
  border: none;
  color: ${props => props.$active ? 'var(--accent-primary)' : 'var(--text-tertiary)'};
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s ease;
  
  &:hover {
    background: var(--accent-soft);
    color: var(--accent-primary);
  }
  
  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  body[data-theme='dark'] & {
    color: var(--text-tertiary);
    
    &:hover {
      background: var(--accent-soft);
      color: var(--accent-primary);
    }
  }

  @media (max-width: 640px) {
    width: 34px;
    height: 34px;
  }
`;

export const SendButton = styled(motion.button)`
  width: 38px;
  height: 38px;
  border-radius: 12px;
  background: ${props => props.disabled
    ? 'var(--bg-hover)'
    : 'var(--accent-primary)'
  };
  border: none;
  color: ${props => props.disabled ? 'var(--text-tertiary)' : '#ffffff'};
  cursor: ${props => props.disabled ? 'not-allowed' : 'pointer'};
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
  box-shadow: ${props => props.disabled ? 'none' : '0 5px 14px color-mix(in srgb, var(--accent-primary) 24%, transparent)'};
  
  &:hover:not(:disabled) {
    background: var(--accent-hover);
    box-shadow: 0 7px 18px color-mix(in srgb, var(--accent-primary) 32%, transparent);
    transform: translateY(-1px);
  }

  body[data-theme='dark'] & {
    background: ${props => props.disabled
      ? 'var(--bg-hover)'
      : 'var(--accent-primary)'
    };
    color: ${props => props.disabled ? 'var(--text-tertiary)' : '#ffffff'};
  }
`;

export const FileInput = styled.input`
  display: none;
`;

export const AttachmentsPreview = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
  max-width: 820px;
  margin-left: auto;
  margin-right: auto;
`;

export const AttachmentItem = styled(motion.div)`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  background: var(--accent-soft);
  border: 1px solid color-mix(in srgb, var(--accent-primary) 14%, var(--border-default));
  border-radius: 12px;
  font-size: 13px;
  color: var(--text-secondary);
  max-width: 300px;
  transition: background 0.3s ease, color 0.3s ease;

  ${props => props.$isImage && `
    padding: 6px 10px;
  `}
  body[data-theme='dark'] & {
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent-primary) 18%, var(--border-default));
    color: var(--text-secondary);
  }
`;

export const AttachmentIcon = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--accent-primary);
`;

export const RemoveAttachmentButton = styled.button`
  background: none;
  border: none;
  color: #94a3b8;
  cursor: pointer;
  padding: 2px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  
  &:hover {
    background: rgba(239, 68, 68, 0.08);
    color: #ef4444;
  }
`;

export const URLPreview = styled(motion.div)`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  background: rgba(16, 185, 129, 0.06);
  border: 1px solid rgba(16, 185, 129, 0.15);
  border-radius: 12px;
  font-size: 13px;
  color: #059669;
  margin-bottom: 12px;
  max-width: 820px;
  margin-left: auto;
  margin-right: auto;
`;

export const URLText = styled.span`
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export const URLButton = styled.button`
  background: none;
  border: none;
  color: #059669;
  cursor: pointer;
  padding: 2px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  
  &:hover {
    background: rgba(16, 185, 129, 0.1);
  }
`;

// 快捷功能按钮区域
export const QuickActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
  margin-top: 16px;
  max-width: 820px;
  margin-left: auto;
  margin-right: auto;
`;

export const QuickActionButton = styled(motion.button)`
  padding: 8px 16px;
  border-radius: 24px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  transition: all 0.2s ease;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
  
  &:hover {
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent-primary) 22%, var(--border-default));
    color: var(--accent-primary);
    transform: translateY(-1px);
  }
  
  svg {
    width: 16px;
    height: 16px;
  }

  body[data-theme='dark'] & {
    background: var(--bg-panel);
    border-color: var(--border-default);
    color: var(--text-secondary);
    
    &:hover {
      background: var(--accent-soft);
      border-color: color-mix(in srgb, var(--accent-primary) 30%, var(--border-default));
      color: var(--accent-primary);
    }
  }
`;

