import styled from 'styled-components';
import { motion } from 'framer-motion';
import { emotionColors } from '../constants/emotions';

// 顶部对话标题栏
export const ChatHeader = styled.div`
  min-height: var(--header-height);
  padding: 11px clamp(16px, 2.4vw, 28px);
  border-bottom: 1px solid var(--border-default);
  background: color-mix(in srgb, var(--bg-panel) 94%, transparent);
  backdrop-filter: blur(14px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  transition: background 0.3s ease, border-color 0.3s ease;
  
  body[data-theme='dark'] & {
    background: rgba(20, 20, 34, 0.8);
    border-bottom-color: rgba(255, 255, 255, 0.04);
  }
  
  @media (max-width: 768px) {
    min-height: 58px;
    padding: 9px 12px;
  }
`;

export const ChatTitle = styled.h2`
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 700;
  color: var(--text-primary);
  margin: 0 0 4px 0;
  letter-spacing: 0.01em;
  transition: color 0.3s ease;

  body[data-theme='dark'] & {
    color: #f1f5f9;
  }
`;

export const ChatSubtitle = styled.p`
  font-size: 12px;
  color: var(--text-secondary);
  margin: 0;
  transition: color 0.3s ease;

  body[data-theme='dark'] & {
    color: #475569;
  }

  @media (max-width: 600px) {
    display: none;
  }
`;

// 隐藏旧的 Header 组件
export const Header = styled.div`
  display: none;
`;

export const Title = styled.h1`
  display: none;
`;

export const Subtitle = styled.p`
  display: none;
`;

export const MessageBubble = styled(motion.div)`
  display: flex;
  align-items: flex-start;
  gap: 13px;
  max-width: 820px;
  margin: 0 auto;
  width: 100%;
  ${props => props.isUser ? 'flex-direction: row-reverse;' : ''}
`;

export const Avatar = styled.div`
  width: 30px;
  height: 30px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${props => props.isUser
    ? 'var(--accent-primary)'
    : 'var(--accent-soft)'
  };
  color: ${props => props.isUser ? 'white' : 'var(--accent-primary)'};
  flex-shrink: 0;
  font-size: 15px;
  transition: background 0.3s ease, color 0.3s ease;
  box-shadow: none;

`;

export const MessageWrapper = styled.div`
  display: flex;
  flex-direction: column;
  max-width: min(calc(100% - 48px), 760px);
  min-width: 0;
`;

export const MessageContent = styled.div`
  width: fit-content;
  max-width: 100%;
  padding: ${props => props.isUser ? '11px 15px' : '3px 0'};
  margin-left: ${props => props.isUser ? 'auto' : '0'};
  border-radius: 14px;
  background: ${props => props.isUser
    ? 'var(--accent-soft)'
    : 'transparent'
  };
  border: ${props => props.isUser
    ? '1px solid color-mix(in srgb, var(--accent-primary) 12%, var(--border-default))'
    : '0'};
  color: var(--text-primary);
  line-height: 1.7;
  word-wrap: break-word;
  overflow-wrap: anywhere;
  font-size: 15px;
  transition: background 0.3s ease, color 0.3s ease, box-shadow 0.3s ease;
  box-shadow: none;
  
  body[data-theme='dark'] & {
    color: ${props => props.isUser ? '#ffffff' : '#e2e8f0'};
    background: ${props => props.isUser
      ? 'color-mix(in srgb, var(--accent-primary) 18%, var(--bg-panel))'
      : 'transparent'
    };
    border-color: ${props => props.isUser
      ? 'color-mix(in srgb, var(--accent-primary) 24%, var(--border-default))'
      : 'transparent'};
  }
  
  ${props => !props.isUser && props.emotion && props.emotion !== 'neutral' && `
    border-left: 3px solid ${emotionColors[props.emotion] || emotionColors.neutral};
    padding-left: 16px;
  `}
`;

// 思考状态指示器
export const ThinkingStatus = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 12px;
  font-size: 13px;
  color: var(--text-secondary);
  margin-bottom: 12px;
  transition: background 0.3s ease, border-color 0.3s ease, color 0.3s ease;
  
  svg {
    color: var(--accent-primary);
  }

  body[data-theme='dark'] & {
    background: var(--bg-panel);
    border-color: var(--border-default);
    color: var(--text-secondary);
  }
`;

export const FeedbackButtons = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
  opacity: 0;
  transition: opacity 0.2s;
  
  ${MessageBubble}:hover & {
    opacity: 1;
  }

  @media (hover: none), (max-width: 720px) {
    opacity: 0.72;
  }
`;

export const FeedbackButton = styled(motion.button)`
  background: transparent;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  padding: 4px 12px;
  font-size: 12px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--text-tertiary);
  transition: all 0.15s;
  
  &:hover {
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent-primary) 24%, var(--border-default));
    color: var(--accent-primary);
  }

  body[data-theme='dark'] & {
    border-color: var(--border-default);
    color: var(--text-tertiary);
    
    &:hover {
      background: var(--accent-soft);
      border-color: color-mix(in srgb, var(--accent-primary) 30%, var(--border-default));
      color: var(--accent-primary);
    }
  }
`;

export const EmotionTag = styled.span`
  display: inline-block;
  background: ${props => emotionColors[props.emotion] || emotionColors.neutral};
  color: white;
  padding: 2px 10px;
  border-radius: 12px;
  font-size: 11px;
  margin-left: 8px;
  font-weight: 600;
  letter-spacing: 0.3px;
`;

export const MessageTimestamp = styled.div`
  font-size: 10px;
  color: var(--text-tertiary);
  margin-top: 6px;
  text-align: ${props => props.isUser ? 'right' : 'left'};
  transition: color 0.3s ease;

  body[data-theme='dark'] & {
    color: #475569;
  }
`;

export const Suggestions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
  max-width: 820px;
  margin-left: auto;
  margin-right: auto;
`;

export const SuggestionChip = styled(motion.button)`
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  color: var(--text-secondary);
  padding: 8px 16px;
  border-radius: 24px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
  
  &:hover {
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent-primary) 30%, var(--border-default));
    color: var(--accent-primary);
    box-shadow: 0 2px 8px color-mix(in srgb, var(--accent-primary) 10%, transparent);
    transform: translateY(-1px);
  }

  body[data-theme='dark'] & {
    background: var(--bg-panel);
    border-color: var(--border-default);
    color: var(--text-secondary);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
    
    &:hover {
      background: var(--accent-soft);
      border-color: color-mix(in srgb, var(--accent-primary) 30%, var(--border-default));
      color: var(--accent-primary);
    }
  }
`;

export const WelcomeMessage = styled(motion.div)`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  text-align: center;
  padding: 60px 20px;
  
  h3 {
    font-size: 32px;
    font-weight: 700;
    color: #1a1a2e;
    margin-bottom: 12px;
    letter-spacing: -0.5px;
    transition: color 0.3s ease;
  }
  
  p {
    font-size: 15px;
    color: #94a3b8;
    line-height: 1.8;
    max-width: 420px;
    transition: color 0.3s ease;
  }

  body[data-theme='dark'] & {
    h3 {
      color: #f1f5f9;
    }
    
    p {
      color: #64748b;
    }
  }
`;

export const LoadingIndicator = styled(motion.div)`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--text-secondary);
  font-size: 13px;
  padding: 10px 18px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 14px;
  max-width: 820px;
  margin: 0 auto;
  box-shadow: var(--shadow-card);
  transition: background 0.3s ease, border-color 0.3s ease, color 0.3s ease;

  body[data-theme='dark'] & {
    background: var(--bg-panel);
    border-color: var(--border-default);
    color: var(--text-secondary);
  }
  
  .spinner {
    animation: spin 1s linear infinite;
  }
  
  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  
  .dots span {
    animation: pulse 1.4s ease-in-out infinite;
    margin: 0 1px;
  }
  
  .dots span:nth-child(2) {
    animation-delay: 0.2s;
  }
  
  .dots span:nth-child(3) {
    animation-delay: 0.4s;
  }
  
  @keyframes pulse {
    0%, 80%, 100% { opacity: 0.3; }
    40% { opacity: 1; }
  }
`;

