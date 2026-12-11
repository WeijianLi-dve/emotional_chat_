import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  Bot,
  Bookmark,
  BookOpen,
  Brain,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  EyeOff,
  GitBranch,
  Heart,
  Link,
  Loader2,
  MapPin,
  MessageCircle,
  Mic,
  Paperclip,
  PencilLine,
  PhoneCall,
  Play,
  Quote,
  RotateCcw,
  Search,
  Send,
  Settings2,
  Smile,
  Sparkles,
  Square,
  User,
  Info,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ChatContainer as ChatContainerStyled,
  MessagesContainer,
  MessageBubble,
  Avatar,
  MessageWrapper,
  MessageContent,
  FeedbackButtons,
  FeedbackButton,
  EmotionTag,
  MessageTimestamp,
  Suggestions,
  SuggestionChip,
  LoadingIndicator,
  InputContainer
} from '../styles';
import {
  InputWrapper,
  InputBox,
  MessageInput,
  InputActions,
  LeftActions,
  RightActions,
  AttachmentButton,
  SendButton,
  FileInput,
  AttachmentsPreview,
  AttachmentItem,
  AttachmentIcon,
  RemoveAttachmentButton,
  URLPreview,
  URLText,
  URLButton,
  FeatureButton,
} from '../styles/input';
import { emotionLabels } from '../constants/emotions';
import { formatTimestamp, formatFileSize } from '../utils/formatters';
import MarkdownRenderer from './MarkdownRenderer';
import { getFileIcon } from '../utils/fileUtils';
import ChatAPI from '../services/ChatAPI';
import styled from 'styled-components';
import { Dropdown, Segmented } from 'antd';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { useLocale } from '../contexts/LocaleContext';
import { SelectMenu } from './FormControls';
import VoiceCallMode from './VoiceCallMode';
import AttachmentWorkspace from './AttachmentWorkspace';
import MessageNavigationRail from './MessageNavigationRail';
import QuickReplyLibrary from './QuickReplyLibrary';
import OfflineDraftQueue from './OfflineDraftQueue';
import TopicFoldIndex from './TopicFoldIndex';
import EmotionCorrectionDialog from './EmotionCorrectionDialog';
import ChatConversationToolbar from './ChatConversationToolbar';
import {
  buildTopicGroups,
  shouldOfferTopicFolding,
} from '../utils/conversationTopics';

// WorkBuddy-style welcome components
const WelcomeContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 40px 20px;
  max-width: 680px;
  margin: 0 auto;
  width: 100%;
`;

const WelcomeAvatar = styled.div`
  width: 52px;
  height: 52px;
  border-radius: 16px;
  background: var(--bg-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary);
  margin-bottom: 20px;
  box-shadow: none;
`;

const SourceList = styled.div`
  margin-top: 10px;
  padding: 11px 12px;
  border: 1px solid var(--border-default);
  border-radius: 11px;
  background: color-mix(in srgb, var(--bg-subtle) 72%, var(--bg-panel));
  display: grid;
  gap: 8px;
`;

const SourceHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;

const SourceHeaderTitle = styled.span`
  color: var(--text-secondary);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
`;

const SourceToggle = styled.button`
  min-height: 24px;
  margin-left: auto;
  padding: 0 8px;
  color: var(--accent-primary);
  background: var(--accent-soft);
  border: 0;
  border-radius: 6px;
  cursor: pointer;
  font: inherit;
  font-size: 9px;
  font-weight: 700;
`;

const SourceItem = styled.a`
  display: grid;
  gap: 3px;
  padding: 10px 11px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  background: var(--bg-panel);
  color: var(--text-secondary);
  text-decoration: none;
  transition:
    border-color 0.16s ease,
    background 0.16s ease;

  &:hover {
    background: var(--bg-subtle);
    border-color: var(--border-strong);
  }
`;

const VoiceSettingsPanel = styled.div`
  position: absolute;
  right: 0;
  bottom: 58px;
  z-index: 20;
  width: min(340px, calc(100vw - 32px));
  overflow: visible;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 16px;
  box-shadow: var(--shadow-float);
`;

const VoicePanelHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 15px 16px 13px;
  border-bottom: 1px solid var(--border-default);

  .mark {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    color: var(--accent-primary);
    background: var(--accent-soft);
    border-radius: 10px;
  }

  .copy {
    min-width: 0;
    flex: 1;
  }

  strong {
    display: block;
    font-size: 13px;
  }

  span {
    display: block;
    margin-top: 2px;
    color: var(--text-tertiary);
    font-size: 10px;
  }
`;

const VoicePanelBody = styled.div`
  padding: 14px 16px 16px;
`;

const VoiceToggleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 11px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 11px;

  .copy {
    min-width: 0;
    flex: 1;
  }

  strong {
    display: block;
    font-size: 12px;
  }

  small {
    display: block;
    margin-top: 3px;
    color: var(--text-tertiary);
    font-size: 10px;
    line-height: 1.4;
  }
`;

const VoiceSwitch = styled.button`
  position: relative;
  width: 38px;
  height: 22px;
  flex: 0 0 38px;
  padding: 0;
  background: ${(props) => (props.$enabled ? 'var(--accent-primary)' : '#cbd5e1')};
  border: 0;
  border-radius: 999px;
  cursor: pointer;
  transition: background 0.2s ease;

  &::after {
    position: absolute;
    top: 3px;
    left: ${(props) => (props.$enabled ? '19px' : '3px')};
    width: 16px;
    height: 16px;
    content: '';
    background: #fff;
    border-radius: 50%;
    box-shadow: 0 1px 4px rgba(15, 23, 42, 0.2);
    transition: left 0.2s ease;
  }
`;

const VoiceField = styled.div`
  margin-top: 13px;

  .label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }

  label {
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 650;
  }

  .value {
    color: var(--accent-primary);
    font-size: 11px;
    font-weight: 700;
  }
`;

const VoiceRange = styled.input`
  width: 100%;
  height: 4px;
  margin: 7px 0 0;
  accent-color: var(--accent-primary);
  cursor: pointer;
`;

const VoiceScale = styled.div`
  display: flex;
  justify-content: space-between;
  margin-top: 4px;
  color: var(--text-tertiary);
  font-size: 9px;
`;

const VoicePanelActions = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 14px;

  button {
    height: 36px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    border-radius: 9px;
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 650;
  }

  .preview {
    color: var(--accent-primary);
    background: var(--accent-soft);
    border: 1px solid transparent;
  }

  .stop {
    color: var(--text-secondary);
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
  }
`;

const ChatWorkspace = styled.div`
  position: relative;
  min-height: 0;
  flex: 1;
  display: flex;
  overflow: hidden;
`;

const HeaderAction = styled.button`
  height: 32px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-secondary);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 650;

  &:hover,
  &[aria-pressed='true'] {
    color: var(--text-primary);
    background: var(--bg-subtle);
    border-color: var(--border-default);
  }

  @media (max-width: 600px) {
    width: 32px;
    height: 32px;
    padding: 0;
    justify-content: center;
  }
`;

const ComposerActionLabel = styled.span`
  @media (max-width: 640px) {
    display: none;
  }
`;

const ModelStrategyControl = styled.div`
  width: 94px;
  flex: 0 0 94px;

  @media (max-width: 640px) {
    width: 76px;
    flex-basis: 76px;
  }
`;

const ConversationSearch = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 18px;
  background: var(--bg-subtle);
  border-bottom: 1px solid var(--border-default);

  input {
    min-width: 0;
    flex: 1;
    height: 34px;
    padding: 0 10px;
    color: var(--text-primary);
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
    border-radius: 9px;
    outline: none;
    font: inherit;
    font-size: 12px;
  }
`;

const SearchResults = styled.div`
  max-height: 150px;
  overflow-y: auto;
  background: var(--bg-panel);
  border-bottom: 1px solid var(--border-default);

  button {
    width: 100%;
    padding: 8px 18px;
    display: grid;
    grid-template-columns: 46px minmax(0, 1fr);
    gap: 8px;
    color: var(--text-secondary);
    text-align: left;
    background: transparent;
    border: 0;
    border-bottom: 1px solid var(--border-default);
    cursor: pointer;
    font: inherit;
    font-size: 11px;
  }

  button:hover {
    background: var(--bg-hover);
  }
`;

const QuotePreview = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 9px;
  padding: 8px 10px;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border-left: 3px solid var(--accent-primary);
  border-radius: 8px;
  font-size: 11px;
  line-height: 1.45;

  button {
    margin-left: auto;
    border: 0;
    background: transparent;
    color: var(--text-tertiary);
    cursor: pointer;
  }
`;

const ActivityStrip = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;

  span {
    min-height: 24px;
    padding: 0 8px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--text-tertiary);
    background: color-mix(in srgb, var(--bg-subtle) 78%, var(--bg-panel));
    border: 1px solid var(--border-default);
    border-radius: 7px;
    font-size: 10px;
    line-height: 1;
    white-space: nowrap;
  }
`;

const DateDivider = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 2px 0 -8px;
  color: var(--text-tertiary);
  font-size: 10px;
  font-weight: 650;

  &::before,
  &::after {
    content: '';
    height: 1px;
    flex: 1;
    background: var(--border-default);
  }

  span {
    padding: 0 10px;
  }
`;

const RationaleToggle = styled.button`
  margin-top: 8px;
  padding: 4px 8px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-tertiary);
  background: transparent;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 650;
`;

const RationalePanel = styled.div`
  margin-top: 8px;
  padding: 11px 12px;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 10px;
  font-size: 11px;
  line-height: 1.55;

  section + section {
    margin-top: 10px;
    padding-top: 9px;
    border-top: 1px solid var(--border-default);
  }

  h4 {
    margin: 0 0 5px;
    color: var(--text-primary);
    font-size: 11px;
  }
`;

const RationaleItem = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 6px 0;

  p {
    margin: 0;
    flex: 1;
  }

  button {
    flex: 0 0 auto;
    padding: 2px 6px;
    color: var(--text-tertiary);
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
    border-radius: 6px;
    cursor: pointer;
    font: inherit;
    font-size: 9px;
  }
`;

const QuickFeedbackRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 7px;
  opacity: 0;
  transition: opacity 0.16s ease;

  ${MessageBubble}:hover &,
  &:focus-within {
    opacity: 1;
  }

  @media (hover: none), (max-width: 720px) {
    opacity: 0.8;
  }
`;

const QuickFeedbackButton = styled.button`
  padding: 3px 8px;
  color: var(--text-tertiary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 999px;
  cursor: pointer;
  font: inherit;
  font-size: 9px;

  &:hover {
    color: var(--accent-primary);
    border-color: color-mix(
      in srgb,
      var(--accent-primary) 30%,
      var(--border-default)
    );
  }

  &:disabled {
    cursor: default;
    opacity: 0.55;
  }
`;

const FilteredEmpty = styled.div`
  margin: 40px auto;
  color: var(--text-tertiary);
  font-size: 12px;
  text-align: center;
`;

const EvidenceOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 4500;
  display: flex;
  justify-content: flex-end;
  background: rgba(15, 23, 42, 0.34);
  backdrop-filter: blur(4px);
`;

const EvidencePanel = styled.aside`
  width: min(460px, 100%);
  height: 100%;
  overflow-y: auto;
  padding: 20px;
  color: var(--text-primary);
  background: var(--bg-panel);
  border-left: 1px solid var(--border-default);
  box-shadow: -24px 0 70px rgba(15, 23, 42, 0.22);

  h2 {
    margin: 0;
    font-size: 18px;
  }
`;

const ConversationSkeleton = styled.div`
  display: grid;
  gap: 14px;
  padding: 24px 8px;

  div {
    height: ${(props) => `${props.$height || 74}px`};
    max-width: ${(props) => props.$width || '78%'};
    margin-left: ${(props) => (props.$user ? 'auto' : '0')};
    background: linear-gradient(
      90deg,
      var(--bg-subtle) 20%,
      var(--bg-hover) 50%,
      var(--bg-subtle) 80%
    );
    background-size: 220% 100%;
    border-radius: 16px;
    animation: skeletonShimmer 1.4s linear infinite;
  }

  @keyframes skeletonShimmer {
    from { background-position: 100% 0; }
    to { background-position: -100% 0; }
  }
`;

const SourcePlain = styled(SourceItem).attrs({ as: 'div' })``;

const SourceTitle = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--text-primary);
  font-size: 11px;
  font-weight: 650;
`;

const SourceSnippet = styled.div`
  color: var(--text-tertiary);
  font-size: 11px;
  line-height: 1.5;
`;

const SourceActions = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 2px;

  button,
  a {
    padding: 0;
    color: var(--accent-primary);
    background: transparent;
    border: 0;
    cursor: pointer;
    font: inherit;
    font-size: 9px;
    font-weight: 700;
    text-decoration: none;
  }
`;

const WelcomeTitle = styled.h2`
  font-family: var(--font-display);
  font-size: clamp(28px, 4vw, 38px);
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: 8px;
  letter-spacing: -0.02em;
  text-align: center;
  
  body[data-theme='dark'] & {
    color: #f1f5f9;
  }
`;

const WelcomeSubtitle = styled.p`
  font-size: 15px;
  color: var(--text-secondary);
  margin-bottom: 36px;
  text-align: center;
  line-height: 1.6;
  
  body[data-theme='dark'] & {
    color: #64748b;
  }
`;

const QuickStartGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  width: 100%;
  
  @media (max-width: 520px) {
    grid-template-columns: 1fr;
  }
`;

const QuickStartCard = styled.button`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 12px;
  cursor: pointer;
  text-align: left;
  transition: all 0.2s ease;
  box-shadow: none;
  
  &:hover {
    border-color: var(--text-tertiary);
    background: var(--bg-subtle);
  }
  
  body[data-theme='dark'] & {
    background: var(--bg-panel);
    border-color: var(--border-default);
    box-shadow: var(--shadow-card);
    
    &:hover {
      border-color: color-mix(in srgb, var(--accent-primary) 30%, var(--border-default));
      box-shadow: 0 4px 16px color-mix(in srgb, var(--accent-primary) 12%, transparent);
    }
  }
`;

const CardIcon = styled.div`
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: ${props => props.$bg || 'var(--accent-soft)'};
  color: ${props => props.$color || 'var(--accent-primary)'};
`;

const CardContent = styled.div`
  flex: 1;
  min-width: 0;
`;

const CardTitle = styled.div`
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 4px;
  
  body[data-theme='dark'] & {
    color: #e2e8f0;
  }
`;

const CardDesc = styled.div`
  font-size: 12px;
  color: #94a3b8;
  line-height: 1.4;
  
  body[data-theme='dark'] & {
    color: #64748b;
  }
`;

const ImageThumbnail = styled.img`
  width: 48px;
  height: 48px;
  border-radius: 8px;
  object-fit: cover;
  cursor: pointer;
  transition: transform 0.2s ease;
  border: 1px solid rgba(0, 0, 0, 0.08);
  
  &:hover {
    transform: scale(1.1);
  }

  body[data-theme='dark'] & {
    border-color: rgba(255, 255, 255, 0.1);
  }
`;

const LocationNotice = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border: 1px solid var(--border-default);
  border-radius: 10px;
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.5;

  button {
    margin-left: auto;
    border: 0;
    background: transparent;
    color: var(--text-tertiary);
    cursor: pointer;
    display: flex;
    padding: 2px;
  }
`;

// 获取问候语
const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 6) return '夜深了';
  if (hour < 9) return '早上好';
  if (hour < 12) return '上午好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  if (hour < 22) return '晚上好';
  return '夜深了';
};

const copyText = async (text) => {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('copy_failed');
};

const quickStartItems = [
  {
    icon: <Heart size={18} />,
    bg: 'rgba(239, 68, 68, 0.08)',
    color: '#ef4444',
    title: '情感倾诉',
    desc: '聊聊最近的心情和感受',
    message: '我想聊聊最近的心情'
  },
  {
    icon: <Brain size={18} />,
    bg: 'rgba(37, 99, 235, 0.09)',
    color: '#2563eb',
    title: '心理调适',
    desc: '获得科学的心理健康建议',
    message: '最近压力有点大，有什么好的调节方法吗？'
  },
  {
    icon: <MessageCircle size={18} />,
    bg: 'rgba(16, 185, 129, 0.08)',
    color: '#10b981',
    title: '日常对话',
    desc: '轻松地聊天，放松心情',
    message: '你好，今天过得怎么样？'
  },
  {
    icon: <Smile size={18} />,
    bg: 'rgba(245, 158, 11, 0.08)',
    color: '#f59e0b',
    title: '正念练习',
    desc: '一起做呼吸和冥想练习',
    message: '可以带我做一个正念呼吸练习吗？'
  }
];

const slashCommands = [
  {
    command: '/weather',
    label: '查询天气',
    prompt: '请帮我查询当前城市的实时天气和今天的出行建议。',
  },
  {
    command: '/breath',
    label: '呼吸练习',
    prompt: '请带我做一个 3 分钟的缓慢呼吸练习。',
  },
  {
    command: '/journal',
    label: '记录心情',
    prompt: '请引导我用几句话记录此刻的心情。',
  },
  {
    command: '/growth',
    label: '成长建议',
    prompt: '请结合我最近的情绪记录，给我一个足够小的成长行动。',
  },
  {
    command: '/safety',
    label: '安全支持',
    prompt: '我现在很不好，需要先保证安全，请陪我做第一步。',
  },
];

const getMessageKey = (message) =>
  String(message?.dbId ?? message?.id ?? '');

const getMessageDayKey = (message) => {
  const value = message?.timestamp ? new Date(message.timestamp) : new Date();
  return Number.isNaN(value.getTime()) ? 'unknown' : value.toDateString();
};

const formatMessageDay = (message) => {
  const value = message?.timestamp ? new Date(message.timestamp) : new Date();
  if (Number.isNaN(value.getTime())) return '日期未知';
  return value.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });
};

const ChatContainer = ({
  currentUserId,
  messages,
  isLoading,
  historyLoading,
  suggestions,
  inputValue,
  attachments,
  detectedURLs,
  messagesEndRef,
  inputRef,
  attachmentButtonRef,
  sendButtonRef,
  fileInputRef,
  onInputChange,
  onKeyPress,
  onTabNavigation,
  onSendMessage,
  onStopGeneration,
  onFileUpload,
  onRemoveAttachment,
  onPasteFiles,
  onSuggestionClick,
  onVoiceTranscript,
  onVoiceCallSend,
  onOpenFeedbackModal,
  onQuickFeedback,
  onOpenMemoryGraph,
  onOpenCompanionHub,
  onOpenFirstAid,
  conversationMode,
  onConversationModeChange,
  locationNotice,
  onDismissLocationNotice,
  deepThinkActive,
  onDeepThinkChange,
  modelStrategy,
  onModelStrategyChange,
  modelInfo,
  incognito,
  onIncognitoChange,
  quotedMessage,
  onClearQuote,
  onQuoteMessage,
  onBranchMessage,
  onEditResendMessage,
  onRegenerateMessage,
  onCorrectEmotion,
  onOpenNightlyReview,
  onExportSession,
  onShareSession,
  contextMessage,
  onSelectContextMessage,
  offlineDrafts,
  online,
  onRetryOfflineDraft,
  onDeleteOfflineDraft,
}) => {
  const { message: appMessage, confirm: appConfirm } = useAppFeedback();
  const { t, locale } = useLocale();
  const isComposingRef = useRef(false);
  const recognitionRef = useRef(null);
  const [isListening, setIsListening] = useState(false);
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);
  const [voiceNames, setVoiceNames] = useState([]);
  const [selectedVoice, setSelectedVoice] = useState('');
  const [voiceRate, setVoiceRate] = useState(1);
  const [autoRead, setAutoRead] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);
  const [showVoiceCall, setShowVoiceCall] = useState(false);
  const [showAttachmentWorkspace, setShowAttachmentWorkspace] = useState(false);
  const [evidenceSources, setEvidenceSources] = useState(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [favoriteAnswerIds, setFavoriteAnswerIds] = useState([]);
  const [bookmarkedMessageIds, setBookmarkedMessageIds] = useState([]);
  const [messageFilter, setMessageFilter] = useState('all');
  const [openRationaleId, setOpenRationaleId] = useState(null);
  const [expandedSourceMessageIds, setExpandedSourceMessageIds] = useState([]);
  const [emotionCorrectionTarget, setEmotionCorrectionTarget] = useState(null);
  const [correctingEmotion, setCorrectingEmotion] = useState('');
  const [topicMode, setTopicMode] = useState(false);
  const [expandedTopicId, setExpandedTopicId] = useState('');
  const [quickFeedbackSent, setQuickFeedbackSent] = useState({});
  const lastAutoReadRef = useRef(null);
  const messagesContainerRef = useRef(null);

  const searchMatches = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];
    return messages.filter((item) =>
      String(item.content || '').toLowerCase().includes(query)
    );
  }, [messages, searchQuery]);

  const visibleMessages = useMemo(() => {
    return messages.filter((message) => {
      const key = getMessageKey(message);
      if (messageFilter === 'user') return message.role === 'user';
      if (messageFilter === 'bookmarked') {
        return bookmarkedMessageIds.includes(key);
      }
      if (messageFilter === 'key') {
        return (
          bookmarkedMessageIds.includes(key) ||
          Boolean(message.sources?.length) ||
          Boolean(message.activity?.safety?.requiresIntervention) ||
          message.activity?.intent === 'crisis' ||
          (message.role === 'user' &&
            message.attachments?.length > 0) ||
          Number(message.emotionMeta?.intensity || 0) >= 7
        );
      }
      return true;
    });
  }, [bookmarkedMessageIds, messageFilter, messages]);

  const topicFoldingAvailable = useMemo(
    () => shouldOfferTopicFolding(messages),
    [messages]
  );
  const topicGroups = useMemo(
    () => buildTopicGroups(messages),
    [messages]
  );
  const renderedMessages = useMemo(() => {
    if (!topicMode) return visibleMessages;
    const group = topicGroups.find((item) => item.id === expandedTopicId);
    if (!group) return [];
    const visibleIds = new Set(visibleMessages.map(getMessageKey));
    return group.messages.filter((item) => visibleIds.has(getMessageKey(item)));
  }, [expandedTopicId, topicGroups, topicMode, visibleMessages]);

  useEffect(() => {
    if (!topicFoldingAvailable && topicMode) {
      setTopicMode(false);
      setExpandedTopicId('');
    }
  }, [topicFoldingAvailable, topicMode]);

  const slashMatches = useMemo(() => {
    if (!/^\/[^\s]*$/.test(inputValue || '')) return [];
    const value = inputValue.toLowerCase();
    return slashCommands.filter((item) =>
      item.command.startsWith(value)
    );
  }, [inputValue]);

  const latestAssistantMessage = useMemo(
    () =>
      [...messages]
        .reverse()
        .find((item) => item.role === 'assistant' && !item.streaming && item.content),
    [messages]
  );
  const recentAssistantMessages = useMemo(
    () =>
      messages
        .filter(
          (item) =>
            item.role === 'assistant' && !item.streaming && item.content
        )
        .slice(-2),
    [messages]
  );

  const jumpToSearchResult = (direction = 0) => {
    if (!searchMatches.length) return;
    const next =
      (searchIndex + direction + searchMatches.length) % searchMatches.length;
    setSearchIndex(next);
    document
      .getElementById(`message-${searchMatches[next].id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  useEffect(() => {
    if (!window.speechSynthesis) return undefined;
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      const chineseVoices = voices.filter((voice) =>
        /^zh|Chinese|中文/i.test(`${voice.lang} ${voice.name}`)
      );
      const resolved = chineseVoices.length ? chineseVoices : voices;
      setVoiceNames(resolved);
      setSelectedVoice((current) => current || resolved[0]?.name || '');
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.cancel();
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, []);

  useEffect(() => {
    let active = true;
    ChatAPI.getPersonalFavorites()
      .then((result) => {
        if (!active) return;
        setFavoriteAnswerIds(
          (result.favorites || [])
            .filter((item) => item.resource_type === 'answer')
            .map((item) => item.resource_id)
        );
        setBookmarkedMessageIds(
          (result.favorites || [])
            .filter((item) => item.resource_type === 'message')
            .map((item) => item.resource_id)
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const stopSpeaking = () => {
    window.speechSynthesis?.cancel();
    setSpeakingMessageId(null);
  };

  const speakMessage = (messageItem) => {
    if (!window.speechSynthesis || !messageItem?.content) {
      appMessage.warning('当前浏览器不支持语音播报。');
      return;
    }
    if (speakingMessageId === messageItem.id) {
      stopSpeaking();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(messageItem.content);
    const voice = window.speechSynthesis
      .getVoices()
      .find((item) => item.name === selectedVoice);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || 'zh-CN';
    utterance.rate = voiceRate;
    utterance.onend = () => setSpeakingMessageId(null);
    utterance.onerror = () => setSpeakingMessageId(null);
    setSpeakingMessageId(messageItem.id);
    window.speechSynthesis.speak(utterance);
  };

  const toggleAnswerFavorite = async (messageItem) => {
    const resourceId = messageItem?.dbId
      ? String(messageItem.dbId)
      : null;
    if (!resourceId) {
      appMessage.warning('消息保存完成后才能收藏。');
      return;
    }
    const isFavorite = favoriteAnswerIds.includes(resourceId);
    if (isFavorite) {
      const accepted = await appConfirm({
        title: '取消收藏这条回答？',
        content: '回答只会从收藏夹移出，原始对话不会被删除。',
        okText: '取消收藏',
        danger: true,
      });
      if (!accepted) return;
    }
    try {
      const result = await ChatAPI.togglePersonalFavorite({
        resource_type: 'answer',
        resource_id: resourceId,
        title: `心屿回答 · ${String(messageItem.content || '').slice(0, 60)}`,
        summary: String(messageItem.content || '').slice(0, 500),
        favorite: !isFavorite,
      });
      setFavoriteAnswerIds((current) =>
        result.favorite
          ? Array.from(new Set([...current, resourceId]))
          : current.filter((item) => item !== resourceId)
      );
      appMessage.success(result.favorite ? '回答已加入收藏夹。' : '已取消收藏。');
    } catch (error) {
      appMessage.error(error.response?.data?.detail || '更新收藏失败。');
    }
  };

  const toggleMessageBookmark = async (messageItem) => {
    if (!messageItem?.dbId) {
      appMessage.warning('消息保存完成后才能加入书签。');
      return;
    }
    const resourceId = String(messageItem.dbId);
    const isBookmarked = bookmarkedMessageIds.includes(resourceId);
    if (isBookmarked) {
      const accepted = await appConfirm({
        title: '移出这条会话书签？',
        content: '只会移除书签标记，原始消息仍会保留在会话中。',
        okText: '移出书签',
        danger: true,
      });
      if (!accepted) return;
    }
    try {
      const result = await ChatAPI.togglePersonalFavorite({
        resource_type: 'message',
        resource_id: resourceId,
        title: `${messageItem.role === 'user' ? '我的消息' : '心屿回答'} · ${String(
          messageItem.content || ''
        ).slice(0, 60)}`,
        summary: String(messageItem.content || '').slice(0, 500),
        favorite: !isBookmarked,
      });
      setBookmarkedMessageIds((current) =>
        result.favorite
          ? Array.from(new Set([...current, resourceId]))
          : current.filter((item) => item !== resourceId)
      );
      appMessage.success(
        result.favorite ? '已加入会话书签。' : '已移出会话书签。'
      );
    } catch (error) {
      appMessage.error(
        error.response?.data?.detail || '更新会话书签失败。'
      );
    }
  };

  const handleQuickFeedback = async (messageItem, feedbackType) => {
    const key = `${getMessageKey(messageItem)}:${feedbackType}`;
    if (quickFeedbackSent[key] || !onQuickFeedback) return;
    const submitted = await onQuickFeedback(messageItem, feedbackType);
    if (submitted) {
      setQuickFeedbackSent((current) => ({ ...current, [key]: true }));
    }
  };

  const citationDomKey = (messageItem) =>
    String(getMessageKey(messageItem)).replace(/[^a-zA-Z0-9_-]/g, '_');

  const revealCitationSource = (messageItem, citationNumber) => {
    const messageKey = getMessageKey(messageItem);
    setExpandedSourceMessageIds((current) =>
      current.includes(messageKey)
        ? current
        : [...current, messageKey]
    );
    window.setTimeout(() => {
      document
        .getElementById(
          `rag-source-${citationDomKey(messageItem)}-${citationNumber}`
        )
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  const scrollToCitation = (messageItem, citationNumber) => {
    const citationTarget = document.getElementById(
      `rag-citation-${citationDomKey(messageItem)}-${citationNumber}`
    );
    const messageTarget = document.getElementById(
      `message-${messageItem?.id}`
    );
    const target = citationTarget || messageTarget;
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (citationTarget) {
      const previousShadow = citationTarget.style.boxShadow;
      citationTarget.style.boxShadow =
        '0 0 0 4px color-mix(in srgb, var(--accent-primary) 22%, transparent)';
      window.setTimeout(() => {
        citationTarget.style.boxShadow = previousShadow;
      }, 1200);
    }
  };

  const correctEmotion = async (emotion) => {
    if (!emotionCorrectionTarget || correctingEmotion) return;
    setCorrectingEmotion(emotion);
    try {
      await onCorrectEmotion?.(emotionCorrectionTarget, emotion);
      setEmotionCorrectionTarget(null);
    } catch (error) {
      appMessage.error(
        error.response?.data?.detail ||
          error.message ||
          '情绪纠正失败，请稍后重试。'
      );
    } finally {
      setCorrectingEmotion('');
    }
  };

  useEffect(() => {
    if (!autoRead) return;
    const latestAssistant = [...messages]
      .reverse()
      .find((item) => item.role === 'assistant' && !item.streaming && item.content);
    if (latestAssistant && lastAutoReadRef.current !== latestAssistant.id) {
      lastAutoReadRef.current = latestAssistant.id;
      speakMessage(latestAssistant);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, autoRead]);

  const toggleVoiceInput = () => {
    stopSpeaking();
    if (isListening) {
      recognitionRef.current?.stop();
      return;
    }

    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      appMessage.warning('当前浏览器暂不支持语音输入，请使用最新版 Chrome 或 Edge。');
      return;
    }

    const recognition = new Recognition();
    recognition.lang = 'zh-CN';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };
    recognition.onerror = (event) => {
      setIsListening(false);
      recognitionRef.current = null;
      if (event.error !== 'aborted') {
        const errorMessages = {
          'not-allowed': '麦克风权限被拒绝，请在浏览器设置中允许访问。',
          'audio-capture': '未检测到可用麦克风，请检查设备连接。',
          network: '语音识别网络异常，请稍后重试。',
          'no-speech': '没有识别到语音，请靠近麦克风后重试。',
        };
        appMessage.error(
          errorMessages[event.error] || `语音识别失败：${event.error || '未知错误'}`
        );
      }
    };
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript || '')
        .join('')
        .trim();
      if (transcript) onVoiceTranscript?.(transcript);
    };
    recognitionRef.current = recognition;
    recognition.start();
  };

  // 处理粘贴事件 - 支持粘贴图片
  const handlePaste = (e) => {
    const clipboardItems = e.clipboardData?.items;
    if (!clipboardItems) return;

    const imageFiles = [];
    for (let i = 0; i < clipboardItems.length; i++) {
      const item = clipboardItems[i];
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          // 为粘贴的图片生成文件名
          const ext = item.type.split('/')[1] || 'png';
          const namedFile = new File([file], `粘贴图片_${Date.now()}.${ext}`, { type: item.type });
          imageFiles.push(namedFile);
        }
      }
    }

    if (imageFiles.length > 0) {
      e.preventDefault();
      onPasteFiles?.(imageFiles);
    }
  };

  const handleKeyDown = (e) => {
    const isComposing =
      isComposingRef.current ||
      e.nativeEvent?.isComposing ||
      e.isComposing ||
      e.keyCode === 229;

    if (isComposing) {
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      stopSpeaking();
      onSendMessage();
    }
    if (onTabNavigation) {
      onTabNavigation(e);
    }
  };

  return (
    <ChatContainerStyled
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      <ChatConversationToolbar
        title={t('chatTitle')}
        subtitle={t('chatSubtitle')}
        incognito={incognito}
        onOpenCompanionHub={onOpenCompanionHub}
        onOpenFirstAid={onOpenFirstAid}
        searchOpen={searchOpen}
        onToggleSearch={() => {
          setSearchOpen((open) => !open);
          setSearchQuery('');
        }}
        canCompare={recentAssistantMessages.length >= 2}
        onOpenNightlyReview={onOpenNightlyReview}
        onCompare={() => setCompareOpen(true)}
        onShare={onShareSession}
        onExport={onExportSession}
        conversationMode={conversationMode}
        onConversationModeChange={onConversationModeChange}
        showFilters={messages.length > 0}
        messageFilter={messageFilter}
        onMessageFilterChange={(value) => setMessageFilter(value)}
        topicFoldingAvailable={topicFoldingAvailable}
        topicMode={topicMode}
        onToggleTopicMode={() => {
          setTopicMode((current) => !current);
          setExpandedTopicId('');
        }}
      />
      {topicMode && (
        <TopicFoldIndex
          groups={topicGroups}
          activeId={expandedTopicId}
          onToggle={(topicId) =>
            setExpandedTopicId((current) =>
              current === topicId ? '' : topicId
            )
          }
          onExit={() => {
            setTopicMode(false);
            setExpandedTopicId('');
          }}
        />
      )}
      {searchOpen && (
        <>
          <ConversationSearch>
            <Search size={14} />
            <input
              autoFocus
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setSearchIndex(0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  jumpToSearchResult(event.shiftKey ? -1 : 1);
                }
                if (event.key === 'Escape') setSearchOpen(false);
              }}
              placeholder={locale === 'zh' ? '搜索当前对话中的消息' : 'Search messages in this conversation'}
              aria-label={locale === 'zh' ? '搜索当前对话中的消息' : 'Search messages in this conversation'}
            />
            <span style={{ color: 'var(--text-tertiary)', fontSize: 10 }}>
              {searchMatches.length
                ? `${searchIndex + 1}/${searchMatches.length}`
                : '0 条'}
            </span>
            <HeaderAction
              type="button"
              aria-label="上一条搜索结果"
              onClick={() => jumpToSearchResult(-1)}
              disabled={!searchMatches.length}
            >
              <ChevronUp size={13} />
            </HeaderAction>
            <HeaderAction
              type="button"
              aria-label="下一条搜索结果"
              onClick={() => jumpToSearchResult(1)}
              disabled={!searchMatches.length}
            >
              <ChevronDown size={13} />
            </HeaderAction>
            <HeaderAction
              type="button"
              aria-label="关闭搜索"
              onClick={() => setSearchOpen(false)}
            >
              <X size={13} />
            </HeaderAction>
          </ConversationSearch>
          {searchMatches.length > 0 && (
            <SearchResults>
              {searchMatches.slice(0, 20).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    document
                      .getElementById(`message-${item.id}`)
                      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                >
                  <span>{item.role === 'user' ? '你' : '心屿'}</span>
                  <span>{String(item.content || '').slice(0, 90)}</span>
                </button>
              ))}
            </SearchResults>
          )}
        </>
      )}
      <ChatWorkspace>
        <MessageNavigationRail
          messages={renderedMessages}
          scrollContainerRef={messagesContainerRef}
        />
        <MessagesContainer ref={messagesContainerRef}>
          <AnimatePresence initial={false}>
          {historyLoading ? (
            <ConversationSkeleton aria-label="正在加载会话历史">
              <div $user $width="62%" $height="58px" />
              <div $width="84%" $height="96px" />
              <div $user $width="48%" $height="52px" />
            </ConversationSkeleton>
          ) : messages.length === 0 ? (
            <WelcomeContainer>
              <WelcomeAvatar>
                <Heart size={28} />
              </WelcomeAvatar>
              <WelcomeTitle>今天想聊些什么？</WelcomeTitle>
              <WelcomeSubtitle>
                {getGreeting()}。我会认真倾听，也会记住对你重要的事情。
              </WelcomeSubtitle>
              <QuickStartGrid>
                {quickStartItems.map((item, index) => (
                  <QuickStartCard
                    key={index}
                    onClick={() => {
                      onSuggestionClick(item.message);
                    }}
                  >
                    <CardIcon $bg={item.bg} $color={item.color}>
                      {item.icon}
                    </CardIcon>
                    <CardContent>
                      <CardTitle>{item.title}</CardTitle>
                      <CardDesc>{item.desc}</CardDesc>
                    </CardContent>
                  </QuickStartCard>
                ))}
              </QuickStartGrid>
            </WelcomeContainer>
          ) : renderedMessages.length === 0 ? (
            <FilteredEmpty>
              {topicMode
                ? '长会话已按主题收起，展开上方任意主题即可阅读。'
                : '当前筛选下没有消息，可以切换到“全部”查看完整会话。'}
            </FilteredEmpty>
          ) : (
            renderedMessages.map((message, index) => (
              <React.Fragment key={message.id}>
                {(index === 0 ||
                  getMessageDayKey(renderedMessages[index - 1]) !==
                    getMessageDayKey(message)) && (
                  <DateDivider>
                    <span>{formatMessageDay(message)}</span>
                  </DateDivider>
                )}
                <MessageBubble
                id={`message-${message.id}`}
                isUser={message.role === 'user'}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={(event) => {
                  if (message.streaming) return;
                  if (
                    (event.target as Element).closest?.(
                      'button, a, input, textarea, select, [role="button"]'
                    )
                  ) {
                    return;
                  }
                  onSelectContextMessage?.(message);
                }}
                title={
                  message.streaming
                    ? undefined
                    : '点击此消息，按它检索当前会话相关记忆'
                }
                style={{
                  cursor: message.streaming ? 'default' : 'pointer',
                }}
              >
                <Avatar isUser={message.role === 'user'}>
                  {message.role === 'user' ? <User size={18} /> : <Bot size={18} />}
                </Avatar>
                <MessageWrapper>
                  <MessageContent 
                    isUser={message.role === 'user'}
                    emotion={message.emotion}
                  >
                    {message.role === 'assistant' ? (
                      message.streaming ? (
                        <>
                          <MarkdownRenderer
                            content={message.content}
                            messageId={getMessageKey(message)}
                            onCitationClick={(citationNumber) =>
                              revealCitationSource(message, citationNumber)
                            }
                          />
                          <span className="streaming-cursor" style={{
                            display: 'inline-block',
                            width: '2px',
                            height: '1em',
                            background: 'var(--accent-primary)',
                            marginLeft: '2px',
                            animation: 'blink 0.8s infinite',
                            verticalAlign: 'text-bottom'
                          }} />
                        </>
                      ) : (
                        <MarkdownRenderer
                          content={message.content}
                          messageId={getMessageKey(message)}
                          onCitationClick={(citationNumber) =>
                            revealCitationSource(message, citationNumber)
                          }
                        />
                      )
                    ) : (
                      message.content
                    )}
                    {message.emotion && message.emotion !== 'neutral' && (
                      <EmotionTag
                        emotion={message.emotion}
                        title={
                          message.emotionMeta?.confidence != null
                            ? `识别置信度 ${Math.round(
                                message.emotionMeta.confidence * 100
                              )}%，来源 ${
                                message.emotionMeta.source || '模型'
                              }`
                            : undefined
                        }
                      >
                        {emotionLabels[message.emotion] || message.emotion}
                        {message.emotionMeta?.dominant_emotions?.length > 1
                          ? ' / 混合'
                          : ''}
                      </EmotionTag>
                    )}
                    {message.role === 'assistant' && message.sources?.length > 0 && (
                      <SourceList>
                        <SourceHeader>
                          <SourceHeaderTitle>
                            RAG 引用与证据 · {message.sources.length}
                          </SourceHeaderTitle>
                          <SourceToggle
                            type="button"
                            aria-expanded={expandedSourceMessageIds.includes(
                              getMessageKey(message)
                            )}
                            onClick={() =>
                              setExpandedSourceMessageIds((current) =>
                                current.includes(getMessageKey(message))
                                  ? current.filter(
                                      (item) => item !== getMessageKey(message)
                                    )
                                  : [...current, getMessageKey(message)]
                              )
                            }
                          >
                            {expandedSourceMessageIds.includes(
                              getMessageKey(message)
                            )
                              ? '收起'
                              : '展开'}
                          </SourceToggle>
                        </SourceHeader>
                        {expandedSourceMessageIds.includes(
                          getMessageKey(message)
                        ) && (
                          <>
                            {message.sources.map((source, index) => {
                              const safeUrl =
                                typeof source.url === 'string' &&
                                /^https?:\/\//i.test(source.url)
                                  ? source.url
                                  : null;
                              const confidence =
                                source.confidence ??
                                source.relevance_score ??
                                source.score;
                              return (
                                <SourcePlain
                                  key={`${source.title}-${index}`}
                                  id={`rag-source-${citationDomKey(
                                    message
                                  )}-${index + 1}`}
                                  role="button"
                                  tabIndex={0}
                                  style={{ cursor: 'pointer' }}
                                  onClick={(event) => {
                                    if (
                                      (event.target as Element).closest?.('a, button')
                                    ) {
                                      return;
                                    }
                                    scrollToCitation(message, index + 1);
                                  }}
                                  onKeyDown={(event) => {
                                    if (
                                      event.key === 'Enter' ||
                                      event.key === ' '
                                    ) {
                                      event.preventDefault();
                                      scrollToCitation(message, index + 1);
                                    }
                                  }}
                                >
                                  <SourceTitle>
                                    <BookOpen size={12} />
                                    {source.title || '知识库'}
                                    {typeof confidence === 'number' && (
                                      <span
                                        title={
                                          source.rerank_score != null
                                            ? '经向量、关键词融合与交叉编码器精排'
                                            : '经向量与关键词融合排序'
                                        }
                                        style={{ marginLeft: 'auto', opacity: 0.7 }}
                                      >
                                        置信{' '}
                                        {Math.round(
                                          confidence <= 1
                                            ? confidence * 100
                                            : Math.min(confidence, 100)
                                        )}
                                        %
                                      </span>
                                    )}
                                  </SourceTitle>
                                  <SourceSnippet>{source.snippet}</SourceSnippet>
                                  <SourceActions>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        scrollToCitation(message, index + 1)
                                      }
                                    >
                                      定位正文
                                    </button>
                                    {safeUrl && (
                                      <a
                                        href={safeUrl}
                                        target="_blank"
                                        rel="noreferrer noopener"
                                      >
                                        <ExternalLink size={9} /> 打开来源
                                      </a>
                                    )}
                                  </SourceActions>
                                </SourcePlain>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => setEvidenceSources(message.sources)}
                              style={{
                                justifySelf: 'start',
                                padding: 0,
                                color: 'var(--accent-primary)',
                                background: 'transparent',
                                border: 0,
                                cursor: 'pointer',
                                font: 'inherit',
                                fontSize: 9,
                                fontWeight: 700,
                              }}
                            >
                              查看完整证据
                            </button>
                          </>
                        )}
                      </SourceList>
                    )}
                    {message.role === 'assistant' && message.activity && (
                      <ActivityStrip aria-label="本轮处理活动">
                        {message.activity.usedRag && (
                          <span>
                            <BookOpen size={9} /> 检索{' '}
                            {message.activity.sourceCount || 0} 条证据
                          </span>
                        )}
                        {message.activity.ragRetrieval && (
                          <span>
                            <Sparkles size={9} />{' '}
                            {message.activity.ragRetrieval.rerank_applied
                              ? '混合检索 · 精排'
                              : '混合检索'}
                            {message.activity.ragRetrieval.cache_hit
                              ? ' · 缓存命中'
                              : ''}
                          </span>
                        )}
                        {message.activity.memoriesCount > 0 && (
                          <span>
                            <Brain size={9} /> 使用{' '}
                            {message.activity.memoriesCount} 条记忆
                          </span>
                        )}
                        {message.activity.intent && (
                          <span>意图 · {message.activity.intent}</span>
                        )}
                        {(message.activity.tools || []).map((tool, index) => (
                          <span key={`${tool.name}-${index}`}>
                            <Sparkles size={9} /> {tool.name} · {tool.status}
                          </span>
                        ))}
                        {message.modelStrategy && (
                          <span>策略 · {message.modelStrategy}</span>
                        )}
                      </ActivityStrip>
                    )}
                    {message.role === 'assistant' &&
                      !message.streaming &&
                      message.activity && (
                        <>
                          <RationaleToggle
                            type="button"
                            aria-expanded={openRationaleId === message.id}
                            onClick={() =>
                              setOpenRationaleId((current) =>
                                current === message.id ? null : message.id
                              )
                            }
                          >
                            <Info size={11} />
                            {openRationaleId === message.id
                              ? '收起回答依据'
                              : '为什么这样回答'}
                          </RationaleToggle>
                          {openRationaleId === message.id && (
                            <RationalePanel>
                              <section>
                                <h4>本轮参考</h4>
                                <div>
                                  记忆 {message.activity.memoriesCount || 0} 条 ·
                                  知识证据 {message.activity.sourceCount || 0} 条
                                  {message.activity.intent
                                    ? ` · 意图 ${message.activity.intent}`
                                    : ''}
                                  {message.modelStrategy
                                    ? ` · 策略 ${message.modelStrategy}`
                                    : ''}
                                </div>
                              </section>
                              {message.activity.memoryRefs?.length > 0 && (
                                <section>
                                  <h4>使用的记忆</h4>
                                  {message.activity.memoryRefs.map(
                                    (memory, index) => (
                                      <RationaleItem
                                        key={memory.id || `${index}`}
                                      >
                                        <p>
                                          {memory.summary}
                                          {memory.memory_type
                                            ? ` · ${memory.memory_type}`
                                            : ''}
                                        </p>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleQuickFeedback(
                                              message,
                                              'memory_inaccurate'
                                            )
                                          }
                                        >
                                          {quickFeedbackSent[
                                            `${getMessageKey(
                                              message
                                            )}:memory_inaccurate`
                                          ]
                                            ? '已反馈'
                                            : '不准确'}
                                        </button>
                                      </RationaleItem>
                                    )
                                  )}
                                  <button
                                    type="button"
                                    onClick={onOpenMemoryGraph}
                                  >
                                    打开记忆管理
                                  </button>
                                </section>
                              )}
                              <section>
                                <h4>安全判断</h4>
                                <div>
                                  {message.activity.safety
                                    ?.requiresIntervention
                                    ? `已启用危机安全策略（${
                                        message.activity.safety.riskLevel ||
                                        'elevated'
                                      }）`
                                    : '本轮未触发危机升级策略'}
                                </div>
                              </section>
                            </RationalePanel>
                          )}
                        </>
                      )}
                  </MessageContent>
                  <MessageTimestamp isUser={message.role === 'user'}>
                    {formatTimestamp(message.timestamp)}
                  </MessageTimestamp>
                  {getMessageKey(contextMessage) === getMessageKey(message) && (
                    <div
                      role="status"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '3px 8px',
                        marginBottom: 6,
                        color: 'var(--accent-primary)',
                        background: 'var(--accent-soft)',
                        borderRadius: 999,
                        fontSize: 9,
                        fontWeight: 700,
                      }}
                    >
                      <Brain size={10} /> 当前记忆检索依据
                    </div>
                  )}
                  <FeedbackButtons>
                    <FeedbackButton
                      type="button"
                      aria-pressed={
                        getMessageKey(contextMessage) === getMessageKey(message)
                      }
                      title="按这条消息检索当前会话相关记忆"
                      onClick={() => onSelectContextMessage?.(message)}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <Brain size={13} />
                      {getMessageKey(contextMessage) === getMessageKey(message)
                        ? '记忆依据'
                        : '按此检索'}
                    </FeedbackButton>
                    <FeedbackButton
                      onClick={async () => {
                        try {
                          await copyText(message.content || '');
                          appMessage.success('消息已复制。');
                        } catch {
                          appMessage.error('复制失败，请手动选择文本。');
                        }
                      }}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <Copy size={13} /> 复制
                    </FeedbackButton>
                    <FeedbackButton
                      onClick={() => onQuoteMessage?.(message)}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <Quote size={13} /> 引用
                    </FeedbackButton>
                    <FeedbackButton
                      type="button"
                      disabled={!message.dbId}
                      title={
                        message.dbId
                          ? '加入或移出会话书签'
                          : '消息保存后可加入书签'
                      }
                      onClick={() => toggleMessageBookmark(message)}
                      aria-pressed={bookmarkedMessageIds.includes(
                        getMessageKey(message)
                      )}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                    >
                      <Bookmark
                        size={13}
                        fill={
                          bookmarkedMessageIds.includes(getMessageKey(message))
                            ? 'currentColor'
                            : 'none'
                        }
                      />
                      {bookmarkedMessageIds.includes(getMessageKey(message))
                        ? '已书签'
                        : '书签'}
                    </FeedbackButton>
                    {message.role === 'user' && (
                      <>
                        <FeedbackButton
                          type="button"
                          onClick={() => onEditResendMessage?.(message)}
                          title="在独立分支中修改这条消息并重新发送"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                        >
                          <PencilLine size={13} /> 编辑重发
                        </FeedbackButton>
                        <FeedbackButton
                          type="button"
                          disabled={!message.dbId}
                          onClick={() => setEmotionCorrectionTarget(message)}
                          title={
                            message.dbId
                              ? '纠正这条消息的情绪标签'
                              : '消息保存后才能纠正情绪'
                          }
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.98 }}
                        >
                          <Smile size={13} /> 情绪不对
                        </FeedbackButton>
                      </>
                    )}
                    {message.role === 'assistant' && (
                      <>
                      <FeedbackButton
                        type="button"
                        disabled={!message.dbId}
                        title={
                          message.dbId
                            ? '加入统一收藏夹'
                            : '消息保存后可收藏'
                        }
                        onClick={() => toggleAnswerFavorite(message)}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                      >
                        <Bookmark
                          size={13}
                          fill={
                            message.dbId &&
                            favoriteAnswerIds.includes(String(message.dbId))
                              ? 'currentColor'
                              : 'none'
                          }
                        />
                        收藏
                      </FeedbackButton>
                      <FeedbackButton
                        onClick={() => speakMessage(message)}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        aria-label={speakingMessageId === message.id ? '停止播报' : '朗读回复'}
                      >
                        {speakingMessageId === message.id ? <VolumeX size={13} /> : <Volume2 size={13} />}
                        {speakingMessageId === message.id ? '停止' : '朗读'}
                      </FeedbackButton>
                      <FeedbackButton
                        onClick={() => onOpenFeedbackModal(message)}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                      >
                        反馈
                      </FeedbackButton>
                      <FeedbackButton
                        type="button"
                        disabled={!message.dbId}
                        title={
                          message.dbId
                            ? '从此消息创建分支'
                            : '消息保存后可创建分支'
                        }
                        onClick={() => onBranchMessage?.(message)}
                      >
                        <GitBranch size={13} /> 分支
                      </FeedbackButton>
                      <FeedbackButton
                        type="button"
                        onClick={() => onRegenerateMessage?.(message)}
                      >
                        <RotateCcw size={13} /> {message.error ? '重试' : '重答'}
                      </FeedbackButton>
                      </>
                    )}
                  </FeedbackButtons>
                  {message.role === 'assistant' && !message.streaming && (
                    <QuickFeedbackRow aria-label="快捷回应反馈">
                      {[
                        ['felt_heard', '说中了'],
                        ['too_long', '太长了'],
                        ['too_preachy', '太说教'],
                        ['not_this', '别说这个'],
                        ['need_space', '想先静静'],
                      ].map(([value, label]) => {
                        const sent = Boolean(
                          quickFeedbackSent[
                            `${getMessageKey(message)}:${value}`
                          ]
                        );
                        return (
                          <QuickFeedbackButton
                            key={value}
                            type="button"
                            disabled={sent}
                            onClick={() =>
                              handleQuickFeedback(message, value)
                            }
                          >
                            {sent ? '已记录' : label}
                          </QuickFeedbackButton>
                        );
                      })}
                    </QuickFeedbackRow>
                  )}
                </MessageWrapper>
                </MessageBubble>
              </React.Fragment>
            ))
          )}
          </AnimatePresence>

          {isLoading && !messages.some(m => m.streaming && m.content) && (
            <LoadingIndicator
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <Loader2 size={16} className="spinner" />
              <span>正在思考中</span>
              <span className="dots">
                <span>.</span>
                <span>.</span>
                <span>.</span>
              </span>
            </LoadingIndicator>
          )}

          {suggestions.length > 0 && (
            <Suggestions>
              <AnimatePresence>
                {suggestions.map((suggestion, index) => (
                  <SuggestionChip
                    key={index}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{ delay: index * 0.05 }}
                    onClick={() => onSuggestionClick(suggestion)}
                  >
                    {suggestion}
                  </SuggestionChip>
                ))}
              </AnimatePresence>
            </Suggestions>
          )}

          <div ref={messagesEndRef} />
        </MessagesContainer>
      </ChatWorkspace>

      <OfflineDraftQueue
        drafts={offlineDrafts}
        online={online}
        onRetry={onRetryOfflineDraft}
        onDelete={onDeleteOfflineDraft}
      />

      <InputContainer>
        {/* URL预览 */}
        {detectedURLs.length > 0 && (
          <URLPreview
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
          >
            <Link size={14} />
            <URLText>{detectedURLs[0]}</URLText>
            <URLButton onClick={() => window.open(detectedURLs[0], '_blank')}>
              <ExternalLink size={14} />
            </URLButton>
          </URLPreview>
        )}

        {/* 附件预览 */}
        {attachments.length > 0 && (
          <AttachmentsPreview>
            <button
              type="button"
              onClick={() => setShowAttachmentWorkspace(true)}
              style={{
                minHeight: 30,
                padding: '0 9px',
                color: 'var(--accent-primary)',
                background: 'var(--accent-soft)',
                border: 0,
                borderRadius: 8,
                cursor: 'pointer',
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              附件 {attachments.length} · 管理
            </button>
            <AnimatePresence>
              {attachments.map((attachment) => (
                <AttachmentItem
                  key={attachment.id}
                  $isImage={attachment.type?.startsWith('image/')}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                >
                  {attachment.type?.startsWith('image/') && attachment.previewUrl ? (
                    <ImageThumbnail
                      src={attachment.previewUrl}
                      alt={attachment.name}
                      onClick={() => {
                        if (attachment.previewUrl) window.open(attachment.previewUrl, '_blank');
                      }}
                    />
                  ) : (
                    <AttachmentIcon>
                      {getFileIcon(attachment.type)}
                    </AttachmentIcon>
                  )}
                  <span>{attachment.name}</span>
                  <span style={{ color: '#999' }}>({formatFileSize(attachment.size)})</span>
                  <RemoveAttachmentButton
                    onClick={() => onRemoveAttachment(attachment.id)}
                  >
                    <X size={12} />
                  </RemoveAttachmentButton>
                </AttachmentItem>
              ))}
            </AnimatePresence>
          </AttachmentsPreview>
        )}

        {locationNotice && (
          <LocationNotice role="status">
            <MapPin size={14} />
            <span>{locationNotice}</span>
            <button
              type="button"
              aria-label="关闭定位提示"
              onClick={onDismissLocationNotice}
            >
              <X size={13} />
            </button>
          </LocationNotice>
        )}

        <InputWrapper>
          <InputBox>
            <QuickReplyLibrary
              userId={currentUserId}
              onInsert={(text) => {
                onSuggestionClick(text);
                inputRef.current?.focus();
              }}
              onRequestDelete={(item) =>
                appConfirm({
                  title: '删除这条快捷表达？',
                  content: `“${String(item.text || '').slice(0, 80)}”会从本机快捷表达中移除。`,
                  okText: '删除表达',
                  danger: true,
                })
              }
            />
            {quotedMessage && (
              <QuotePreview>
                <Quote size={14} />
                <span>
                  引用{quotedMessage.role === 'user' ? '你' : '心屿'}：
                  {String(quotedMessage.content || '').slice(0, 120)}
                </span>
                <button
                  type="button"
                  aria-label="取消引用"
                  onClick={onClearQuote}
                >
                  <X size={12} />
                </button>
              </QuotePreview>
            )}
            {slashMatches.length > 0 && (
              <div
                role="listbox"
                aria-label="快捷命令"
                style={{
                  display: 'grid',
                  gap: 4,
                  marginBottom: 8,
                  padding: 6,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-default)',
                  borderRadius: 10,
                }}
              >
                {slashMatches.map((item) => (
                  <button
                    key={item.command}
                    type="button"
                    role="option"
                    aria-selected="false"
                    onClick={() => onSuggestionClick(item.prompt)}
                    style={{
                      display: 'flex',
                      gap: 8,
                      padding: '7px 9px',
                      color: 'var(--text-secondary)',
                      textAlign: 'left',
                      background: 'transparent',
                      border: 0,
                      borderRadius: 7,
                      cursor: 'pointer',
                      font: 'inherit',
                      fontSize: 11,
                    }}
                  >
                    <strong style={{ color: 'var(--accent-primary)' }}>
                      {item.command}
                    </strong>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            )}
            <MessageInput
              ref={inputRef}
              value={inputValue}
              onChange={onInputChange}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={() => {
                isComposingRef.current = false;
              }}
              placeholder={
                locale === 'zh'
                  ? '发消息或输入 / 选择技能，可粘贴图片'
                  : 'Send a message, type / for commands, or paste an image'
              }
              disabled={isLoading}
              rows={1}
            />
            <InputActions>
              <LeftActions>
                <AttachmentButton
                  ref={attachmentButtonRef}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  title="添加附件"
                >
                  <Paperclip size={18} />
                </AttachmentButton>
                <FeatureButton
                  $active={deepThinkActive}
                  onClick={() => onDeepThinkChange && onDeepThinkChange(!deepThinkActive)}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <Sparkles size={14} />
                  <ComposerActionLabel>深度思考</ComposerActionLabel>
                </FeatureButton>
                <ModelStrategyControl
                  title={
                    modelInfo?.default_model
                      ? `当前网关模型：${modelInfo.default_model}`
                      : '模型策略'
                  }
                >
                  <SelectMenu
                    compact
                    ariaLabel="模型策略"
                    value={modelStrategy || 'balanced'}
                    onChange={onModelStrategyChange}
                    options={(modelInfo?.strategies || [
                      { id: 'fast', label: '快速' },
                      { id: 'balanced', label: '均衡' },
                      { id: 'deep', label: '深度' },
                    ]).map((strategy) => ({
                      value: strategy.id,
                      label: strategy.label,
                    }))}
                  />
                </ModelStrategyControl>
                <FeatureButton
                  type="button"
                  $active={incognito}
                  onClick={() => onIncognitoChange?.(!incognito)}
                  title="无痕模式不会写入会话历史、长期记忆或知识库"
                >
                  <EyeOff size={14} />
                  <ComposerActionLabel>无痕</ComposerActionLabel>
                </FeatureButton>
              </LeftActions>
              <RightActions>
                <AttachmentButton
                  className="voice-settings-action"
                  onClick={() => setShowVoiceSettings((open) => !open)}
                  $active={showVoiceSettings}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  title="语音播报设置"
                  aria-label="语音播报设置"
                >
                  <Settings2 size={17} />
                </AttachmentButton>
                <AttachmentButton
                  onClick={toggleVoiceInput}
                  $active={isListening}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  title={isListening ? '停止语音输入' : '语音输入'}
                  aria-label={isListening ? '停止语音输入' : '开始语音输入'}
                >
                  <Mic size={18} />
                </AttachmentButton>
                <AttachmentButton
                  onClick={() => {
                    stopSpeaking();
                    setShowVoiceCall(true);
                  }}
                  title="实时语音通话"
                  aria-label="开始实时语音通话"
                >
                  <PhoneCall size={17} />
                </AttachmentButton>
                <SendButton
                  ref={sendButtonRef}
                  onClick={() => {
                    stopSpeaking();
                    if (isLoading) onStopGeneration();
                    else onSendMessage();
                  }}
                  disabled={!isLoading && !inputValue.trim() && attachments.length === 0}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  title={isLoading ? '停止生成' : '发送消息'}
                >
                  {isLoading ? <Square size={14} fill="currentColor" /> : <Send size={16} />}
                </SendButton>
              </RightActions>
            </InputActions>
            {showVoiceSettings && (
              <VoiceSettingsPanel role="dialog" aria-label="语音播报设置">
                <VoicePanelHeader>
                  <span className="mark"><Volume2 size={16} /></span>
                  <div className="copy">
                    <strong>语音播报</strong>
                    <span>让心屿用更自然的方式陪伴你</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowVoiceSettings(false)}
                    aria-label="关闭语音设置"
                    style={{
                      width: 28,
                      height: 28,
                      display: 'grid',
                      placeItems: 'center',
                      border: 0,
                      borderRadius: 8,
                      background: 'transparent',
                      color: 'var(--text-tertiary)',
                      cursor: 'pointer',
                    }}
                  >
                    <X size={15} />
                  </button>
                </VoicePanelHeader>
                <VoicePanelBody>
                  <VoiceToggleRow>
                    <div className="copy">
                      <strong>自动朗读新回复</strong>
                      <small>每次回复完成后自动播放，可在播放中随时打断</small>
                    </div>
                    <VoiceSwitch
                      type="button"
                      $enabled={autoRead}
                      aria-pressed={autoRead}
                      aria-label={autoRead ? '关闭自动朗读' : '开启自动朗读'}
                      onClick={() => setAutoRead((enabled) => !enabled)}
                    />
                  </VoiceToggleRow>

                  <VoiceField>
                    <div className="label-row">
                      <label htmlFor="voice-select">音色</label>
                      <span className="value">{voiceNames.length || 0} 个可用</span>
                    </div>
                    <SelectMenu
                      value={selectedVoice}
                      onChange={setSelectedVoice}
                      placeholder="系统默认音色"
                      options={voiceNames.map((voice) => ({
                        value: voice.name,
                        label: `${voice.name} · ${voice.lang}`,
                      }))}
                    />
                  </VoiceField>

                  <VoiceField>
                    <div className="label-row">
                      <label htmlFor="voice-rate">语速</label>
                      <span className="value">{voiceRate.toFixed(1)}x</span>
                    </div>
                    <VoiceRange
                      id="voice-rate"
                      type="range"
                      min="0.6"
                      max="1.8"
                      step="0.1"
                      value={voiceRate}
                      onChange={(event) => setVoiceRate(Number(event.target.value))}
                    />
                    <VoiceScale>
                      <span>慢速 0.6x</span>
                      <span>标准 1.0x</span>
                      <span>快速 1.8x</span>
                    </VoiceScale>
                  </VoiceField>

                  <VoicePanelActions>
                    <button
                      type="button"
                      className="preview"
                      onClick={() => speakMessage({ id: 'voice-preview', content: '你好，我是心屿。我会在这里陪你聊聊。' })}
                    >
                      <Play size={14} /> 试听音色
                    </button>
                    <button type="button" className="stop" onClick={stopSpeaking}>
                      <VolumeX size={14} /> 停止播报
                    </button>
                  </VoicePanelActions>
                </VoicePanelBody>
              </VoiceSettingsPanel>
            )}
            <VoiceCallMode
              open={showVoiceCall}
              onClose={() => setShowVoiceCall(false)}
              onSend={onVoiceCallSend}
              latestAssistant={latestAssistantMessage}
              voiceName={selectedVoice}
              voiceRate={voiceRate}
            />
            <AttachmentWorkspace
              open={showAttachmentWorkspace}
              onClose={() => setShowAttachmentWorkspace(false)}
              attachments={attachments}
              onRemove={onRemoveAttachment}
              onRequestRemove={(attachment) =>
                appConfirm({
                  title: '移除这个附件？',
                  content: `“${attachment.name}”会从当前待发送消息中移除，需要时可以重新选择。`,
                  okText: '移除附件',
                  danger: true,
                })
              }
              onAdd={() => fileInputRef.current?.click()}
            />
          </InputBox>

        </InputWrapper>

        {evidenceSources && (
          <EvidenceOverlay
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setEvidenceSources(null);
            }}
          >
            <EvidencePanel role="dialog" aria-modal="true" aria-label="RAG 证据面板">
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <h2>RAG 证据面板</h2>
                <button
                  type="button"
                  onClick={() => setEvidenceSources(null)}
                  aria-label="关闭证据面板"
                  style={{
                    marginLeft: 'auto',
                    border: 0,
                    background: 'transparent',
                    color: 'var(--text-tertiary)',
                    cursor: 'pointer',
                  }}
                >
                  <X size={18} />
                </button>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: 11, lineHeight: 1.6 }}>
                以下内容来自本轮知识库检索。回答中的结论应与证据逐项核对。
              </p>
              <div style={{ display: 'grid', gap: 10, marginTop: 16 }}>
                {evidenceSources.map((source, index) => {
                  const confidence =
                    source.confidence ??
                    source.relevance_score ??
                    source.score;
                  return (
                    <SourceItem
                      key={`${source.title}-${index}`}
                      {...(typeof source.url === 'string' &&
                      /^https?:\/\//i.test(source.url)
                        ? {
                            href: source.url,
                            target: '_blank',
                            rel: 'noreferrer noopener',
                          }
                        : { as: 'div' })}
                    >
                      <SourceTitle>
                        <BookOpen size={13} />
                        {source.title || '知识库'}
                        {typeof confidence === 'number' && (
                          <span style={{ marginLeft: 'auto', opacity: 0.7 }}>
                            置信{' '}
                            {Math.round(
                              confidence <= 1
                                ? confidence * 100
                                : Math.min(confidence, 100)
                            )}
                            %
                          </span>
                        )}
                      </SourceTitle>
                      <SourceSnippet>{source.snippet || '无摘要'}</SourceSnippet>
                    </SourceItem>
                  );
                })}
              </div>
            </EvidencePanel>
          </EvidenceOverlay>
        )}

        {compareOpen && (
          <EvidenceOverlay
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setCompareOpen(false);
            }}
          >
            <EvidencePanel
              role="dialog"
              aria-modal="true"
              aria-label="回答对比"
              style={{ width: 'min(820px, 100%)' }}
            >
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <h2>最近两次回答对比</h2>
                <button
                  type="button"
                  onClick={() => setCompareOpen(false)}
                  aria-label="关闭回答对比"
                  style={{
                    marginLeft: 'auto',
                    border: 0,
                    background: 'transparent',
                    color: 'var(--text-tertiary)',
                    cursor: 'pointer',
                  }}
                >
                  <X size={18} />
                </button>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 12,
                  marginTop: 16,
                }}
              >
                {recentAssistantMessages.map((item, index) => (
                  <article
                    key={item.id}
                    style={{
                      padding: 14,
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-default)',
                      borderRadius: 12,
                    }}
                  >
                    <strong style={{ fontSize: 12 }}>
                      回答 {index + 1} ·{' '}
                      {formatTimestamp(item.timestamp)}
                    </strong>
                    <div style={{ marginTop: 9, fontSize: 12, lineHeight: 1.65 }}>
                      <MarkdownRenderer content={item.content} />
                    </div>
                  </article>
                ))}
              </div>
            </EvidencePanel>
          </EvidenceOverlay>
        )}

        <FileInput
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,application/pdf,.doc,.docx,.txt"
          onChange={onFileUpload}
        />
        <EmotionCorrectionDialog
          open={Boolean(emotionCorrectionTarget)}
          message={emotionCorrectionTarget}
          currentEmotion={
            emotionCorrectionTarget?.emotion || 'neutral'
          }
          busy={Boolean(correctingEmotion)}
          onSelect={correctEmotion}
          onClose={() => {
            if (!correctingEmotion) setEmotionCorrectionTarget(null);
          }}
        />
      </InputContainer>
    </ChatContainerStyled>
  );
};

export default ChatContainer;

