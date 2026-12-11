import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import styled from 'styled-components';
import {
  Accessibility,
  CalendarDays,
  Contrast,
  Download,
  EyeOff,
  HeartPulse,
  LayoutDashboard,
  Languages,
  LifeBuoy,
  MoonStar,
  Network,
  Newspaper,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Type,
  Zap,
} from 'lucide-react';
import { AppContainer } from './styles';
import Sidebar from './components/Sidebar';
import ChatContainer from './components/ChatContainer';
import FeedbackModal from './components/FeedbackModal';
import ContextRail from './components/ContextRail';
import AuthPage from './components/AuthPage';
import CrisisSupportModal from './components/CrisisSupportModal';
import CommandPalette from './components/CommandPalette';
import NotificationCenter from './components/NotificationCenter';
import NightlyReviewModal from './components/NightlyReviewModal';
import PwaInstallPrompt from './components/PwaInstallPrompt';
import AppLockGate from './components/AppLockGate';
import AppMobileNavigation from './components/AppMobileNavigation';
import { useTheme } from './contexts/ThemeContext';
import { useAuth } from './contexts/AuthContext';
import { useLocale } from './contexts/LocaleContext';
import { useAccessibility } from './contexts/AccessibilityContext';
import { useAppFeedback } from './contexts/AppFeedbackContext';
import { useChat, useFileUpload, useKeyboard, useSession, useFeedback, useURLDetection, useProactiveCare } from './hooks';
import ChatAPI from './services/ChatAPI';
import { apiCache } from './utils/apiCache';
import { emotionLabels } from './constants/emotions';
import { storage } from './utils/storage';
import {
  enqueueOfflineDraft,
  loadOfflineDrafts,
  removeOfflineDraft,
  saveOfflineDrafts,
} from './utils/offlineDrafts';
import { buildNewsQuestion } from './utils/newsPrompt';

const PersonalizationPanel = lazy(() => import('./components/PersonalizationPanel'));
const HistoryManagementModal = lazy(() => import('./components/HistoryManagementModal'));
const SkillsPanel = lazy(() => import('./components/SkillsPanel'));
const PrivacyDataPanel = lazy(() => import('./components/PrivacyDataPanel'));
const ABTestingPanel = lazy(() => import('./components/ABTestingPanel'));
const GrowthJourneyPanel = lazy(() => import('./components/GrowthJourneyPanel'));
const WellnessStudio = lazy(() => import('./components/WellnessStudio'));
const MemoryGraphPanel = lazy(() => import('./components/MemoryGraphPanel'));
const TodayDashboardPanel = lazy(() => import('./components/TodayDashboardPanel'));
const PersonalSecurityPanel = lazy(() => import('./components/PersonalSecurityPanel'));
const CompanionHubPanel = lazy(() => import('./components/CompanionHubPanel'));
const OnboardingWizard = lazy(() => import('./components/OnboardingWizard'));
const NewsPanel = lazy(() => import('./components/NewsPanel'));

const LazyFallback = styled.div`
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 4800;
  padding: 10px 14px;
  color: var(--text-secondary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 10px;
  box-shadow: var(--shadow-float);
  font-size: 11px;
`;

const OfflineBanner = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 5500;
  padding: 7px 12px;
  color: #fff;
  text-align: center;
  background: #b45309;
  font-size: 11px;
  font-weight: 650;
`;

const downloadText = (content, filename, type = 'text/plain;charset=utf-8') => {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

function AuthenticatedApp({ user, onLogout }) {
  const currentUserId = user.user_id;
  const currentUsername = user.username;
  const isAdmin = ['admin', 'super_admin'].includes(user.role);
  useProactiveCare(currentUserId);
  const { t, toggleLocale, locale } = useLocale();
  const { message: uiMessage, confirm: uiConfirm } = useAppFeedback();
  const {
    largeText,
    highContrast,
    reducedMotion,
    toggleLargeText,
    toggleHighContrast,
    toggleReducedMotion,
  } = useAccessibility();

  // UI状态
  const [inputValue, setInputValue] = useState('');
  const [showPersonalizationPanel, setShowPersonalizationPanel] = useState(false);
  const [showHistoryManagement, setShowHistoryManagement] = useState(false);
  const [showGrowthPanel, setShowGrowthPanel] = useState(false);
  const [growthPanelTab, setGrowthPanelTab] = useState('calendar');
  const [growthEnteredFromToday, setGrowthEnteredFromToday] = useState(false);
  const [showWellnessStudio, setShowWellnessStudio] = useState(false);
  const [showMemoryGraph, setShowMemoryGraph] = useState(false);
  const [showTodayDashboard, setShowTodayDashboard] = useState(false);
  const [showPersonalSecurity, setShowPersonalSecurity] = useState(false);
  const [showCompanionHub, setShowCompanionHub] = useState(false);
  const [companionInitialTab, setCompanionInitialTab] = useState('conversation');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showNightlyReview, setShowNightlyReview] = useState(false);
  const [offlineDrafts, setOfflineDrafts] = useState([]);
  const [wellnessInitialTab, setWellnessInitialTab] = useState('insights');
  const [wellnessInitialExerciseId, setWellnessInitialExerciseId] = useState('');
  const [showSkillsPanel, setShowSkillsPanel] = useState(false);
  const [showNewsPanel, setShowNewsPanel] = useState(false);
  const [showPrivacyPanel, setShowPrivacyPanel] = useState(false);
  const [showABTestingPanel, setShowABTestingPanel] = useState(false);
  const [skillsCategory, setSkillsCategory] = useState('all');
  const [deepThinkActive, setDeepThinkActive] = useState(false);
  const [modelStrategy, setModelStrategy] = useState('balanced');
  const [incognito, setIncognito] = useState(false);
  const [conversationMode, setConversationMode] = useState('listen');
  const [useLongTermMemory, setUseLongTermMemory] = useState(true);
  const [excludedMemoryIds, setExcludedMemoryIds] = useState([]);
  const [contextMessage, setContextMessage] = useState(null);
  const [contextMemoryFocusRequest, setContextMemoryFocusRequest] = useState(0);
  const [quotedMessage, setQuotedMessage] = useState(null);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [modelInfo, setModelInfo] = useState(null);
  
  // 主题管理
  const { theme, toggleTheme } = useTheme();

  const openSkills = useCallback((category = 'all') => {
    setSkillsCategory(category);
    setShowSkillsPanel(true);
  }, []);

  const openNewsPanel = useCallback(() => {
    setShowNewsPanel(true);
  }, []);

  const openGrowthPanel = useCallback((tab = 'calendar') => {
    setGrowthPanelTab(tab);
    setGrowthEnteredFromToday(false);
    setShowGrowthPanel(true);
  }, []);

  const openCompanionHub = useCallback((tab = 'conversation') => {
    setCompanionInitialTab(tab);
    setShowCompanionHub(true);
  }, []);

  const openWellnessTab = useCallback((tab = 'insights', exerciseId = '') => {
    setWellnessInitialTab(tab);
    setWellnessInitialExerciseId(exerciseId);
    setShowWellnessStudio(true);
  }, []);

  const openGrowthFromToday = useCallback(() => {
    setGrowthPanelTab('plans');
    setGrowthEnteredFromToday(true);
    setShowTodayDashboard(false);
    setShowGrowthPanel(true);
  }, []);

  // Refs
  const inputRef = useRef(null);
  const attachmentButtonRef = useRef(null);
  const sendButtonRef = useRef(null);

  // 自定义Hooks
  const {
    sessionId: sessionIdFromHook,
    setSessionId: setSessionIdFromHook,
    historySessions,
    isLoadingHistory,
    isLoadingSession,
    loadHistorySessions,
    loadSessionHistory,
    deleteConversation: deleteConversationHook,
    renameConversation,
    updateConversationMetadata,
    startNewChat: startNewChatHook
  } = useSession(currentUserId);

  const handleConversationSaved = useCallback((savedSessionId, data) => {
    if (data?.context?.incognito) {
      return;
    }
    setSessionIdFromHook(savedSessionId);
    loadHistorySessions(true);
  }, [setSessionIdFromHook, loadHistorySessions]);

  const chatHook = useChat(currentUserId, {
    onConversationSaved: handleConversationSaved
  });
  const {
    messages,
    setMessages,
    isLoading,
    sessionId: chatSessionId,
    setSessionId: setChatSessionId,
    suggestions,
    locationNotice,
    clearLocationNotice,
    crisisSupport,
    clearCrisisSupport,
    setSuggestions,
    messagesEndRef,
    scrollToBottom,
    stopGeneration,
    sendMessage: sendMessageHook
  } = chatHook;

  const {
    attachments,
    setAttachments,
    fileInputRef,
    handleFileUpload,
    addFiles,
    removeAttachment
  } = useFileUpload(currentUserId);

  const {
    detectedURLs,
    setDetectedURLs,
    debouncedDetectURLs
  } = useURLDetection();

  const {
    showFeedbackModal,
    feedbackType,
    feedbackRating,
    feedbackComment,
    openFeedbackModal,
    closeFeedbackModal,
    setFeedbackType,
    setFeedbackRating,
    setFeedbackComment,
    submitFeedback,
    submitQuickFeedback
  } = useFeedback(sessionIdFromHook || chatSessionId, currentUserId, messages);

  // 使用统一的sessionId
  const sessionId = sessionIdFromHook || chatSessionId;
  const setSessionId = useCallback((id) => {
    setSessionIdFromHook(id);
    setChatSessionId(id);
  }, [setSessionIdFromHook, setChatSessionId]);

  // 发送消息
  const sendMessage = useCallback(async () => {
    const quotedText = quotedMessage
      ? `引用${quotedMessage.role === 'user' ? '我' : '心屿'}之前的内容：\n“${String(
          quotedMessage.content || ''
        ).slice(0, 1200)}”\n\n`
      : '';
    const outgoingText = `${quotedText}${inputValue}`;
    if (!online) {
      if (!inputValue.trim()) {
        uiMessage.warning('离线时可以保存文字草稿，但附件需要联网后重新选择。');
        return;
      }
      if (incognito) {
        uiMessage.warning('无痕模式不会把消息保存到本地离线队列。');
        return;
      }
      const hadAttachments = attachments.length > 0;
      const queued = enqueueOfflineDraft(currentUserId, {
        text: outgoingText,
        sessionId,
        hadAttachments,
        options: {
          modelStrategy,
          conversationMode,
          useLongTermMemory,
          excludedMemoryIds,
          deepThinkActive,
        },
      });
      setOfflineDrafts(queued.drafts);
      setInputValue('');
      setQuotedMessage(null);
      uiMessage.success(
        queued.duplicate
          ? '这条内容已经在离线队列中。'
          : hadAttachments
            ? '文字和附件已保存在当前设备，联网后可直接重试。'
            : '已保存到离线草稿，联网后可重试发送。'
      );
      return;
    }
    await sendMessageHook(
      outgoingText,
      attachments,
      setInputValue,
      setAttachments,
      setDetectedURLs,
      deepThinkActive,
      sessionId,
      {
        modelStrategy,
        incognito,
        conversationMode,
        useLongTermMemory,
        excludedMemoryIds,
      }
    );
    setQuotedMessage(null);
    // Reset textarea height after sending
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
    }
    setTimeout(() => inputRef.current?.focus(), 100);
  }, [
    inputValue,
    attachments,
    quotedMessage,
    online,
    currentUserId,
    uiMessage,
    sendMessageHook,
    setInputValue,
    setAttachments,
    setDetectedURLs,
    deepThinkActive,
    sessionId,
    modelStrategy,
    incognito,
    conversationMode,
    useLongTermMemory,
    excludedMemoryIds,
  ]);

  useEffect(() => {
    setOfflineDrafts(loadOfflineDrafts(currentUserId));
  }, [currentUserId]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const notificationId = url.searchParams.get('notification_id');
    if (!notificationId) return;
    ChatAPI.trackNotificationClick(notificationId).catch(() => {});
    url.searchParams.delete('notification_id');
    window.history.replaceState(
      null,
      '',
      `${url.pathname}${url.search}${url.hash}`
    );
  }, []);

  const handleDeleteOfflineDraft = useCallback(async (draftId) => {
    const accepted = await uiConfirm({
      title: '删除这条离线草稿？',
      content: '草稿正文会从本机删除，且无法恢复。',
      okText: '删除草稿',
      danger: true,
    });
    if (!accepted) return;
    setOfflineDrafts(removeOfflineDraft(currentUserId, draftId));
  }, [currentUserId, uiConfirm]);

  const handleRetryOfflineDraft = useCallback(async (draft) => {
    if (!online) {
      uiMessage.warning('网络恢复后才可以重试。');
      return;
    }
    if (draft.hadAttachments && attachments.length === 0) {
      uiMessage.warning('这条草稿依赖附件，请重新选择原附件后再重试。');
      return;
    }
    await sendMessageHook(
      draft.text,
      draft.hadAttachments ? attachments : [],
      setInputValue,
      setAttachments,
      setDetectedURLs,
      draft.options?.deepThinkActive || false,
      draft.sessionId || sessionId,
      {
        modelStrategy: draft.options?.modelStrategy || 'balanced',
        incognito: false,
        conversationMode: draft.options?.conversationMode || 'listen',
        useLongTermMemory: draft.options?.useLongTermMemory !== false,
        excludedMemoryIds: draft.options?.excludedMemoryIds || [],
        onDelivered: () => {
          setOfflineDrafts(removeOfflineDraft(currentUserId, draft.id));
          uiMessage.success('离线草稿已发送。');
        },
        onFailed: () => {
          const next = loadOfflineDrafts(currentUserId).map((item) =>
            item.id === draft.id
              ? { ...item, lastAttemptAt: new Date().toISOString() }
              : item
          );
          setOfflineDrafts(saveOfflineDrafts(currentUserId, next));
          uiMessage.error('离线草稿发送失败，仍保留在队列中。');
        },
      }
    );
  }, [
    attachments,
    currentUserId,
    online,
    sendMessageHook,
    sessionId,
    setAttachments,
    setDetectedURLs,
    setInputValue,
    uiMessage,
  ]);

  // 新建对话
  const startNewChat = useCallback(() => {
    startNewChatHook(setMessages, setSessionId, setSuggestions, setAttachments, setDetectedURLs);
    clearCrisisSupport();
    setContextMessage(null);
    setDeepThinkActive(false); // 重置深度思考状态
    setConversationMode('listen');
    setUseLongTermMemory(true);
    setExcludedMemoryIds([]);
  }, [
    startNewChatHook,
    setSessionId,
    setMessages,
    setSuggestions,
    setAttachments,
    setDetectedURLs,
    clearCrisisSupport,
  ]);

  // 加载会话历史
  const handleLoadSession = useCallback((targetSessionId) => {
    setContextMessage(null);
    loadSessionHistory(targetSessionId, setMessages, setSuggestions);
  }, [loadSessionHistory, setMessages, setSuggestions, setSessionId]);

  // 删除对话
  const handleDeleteSession = useCallback((targetSessionId, event) => {
    event?.stopPropagation();
    event?.preventDefault();
    if (targetSessionId === sessionId) setContextMessage(null);
    deleteConversationHook(targetSessionId, sessionId, setMessages, setSessionId, setSuggestions);
  }, [deleteConversationHook, sessionId, setSessionId, setMessages, setSuggestions]);

  // 处理历史消息管理中的会话选择
  const handleHistorySessionSelect = useCallback((targetSessionId) => {
    setContextMessage(null);
    loadSessionHistory(targetSessionId, setMessages, setSuggestions);
  }, [loadSessionHistory, setMessages, setSuggestions, setSessionId]);

  const handleSelectContextMessage = useCallback((messageItem) => {
    setContextMessage(messageItem);
    setContextMemoryFocusRequest((current) => current + 1);
  }, []);

  // 处理批量删除后的回调
  const handleSessionsDeleted = useCallback((deletedSessionIds) => {
    // 如果当前会话被删除，清空消息
    if (deletedSessionIds.includes(sessionId)) {
      setContextMessage(null);
      setMessages([]);
      setSessionId(null);
      setSuggestions([]);
    }
    // 刷新历史会话列表
    loadHistorySessions();
  }, [sessionId, setMessages, setSessionId, setSuggestions, loadHistorySessions]);

  // 键盘处理
  const { handleKeyPress, handleTabNavigation } = useKeyboard(
    startNewChat,
    sendMessage,
    inputRef,
    attachmentButtonRef,
    sendButtonRef
  );

  // 输入处理
  const handleInputChange = useCallback((e) => {
    const value = e.target.value;
    setInputValue(value);
    debouncedDetectURLs(value);

    // Auto-resize textarea
    const textarea = e.target;
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 200) + 'px';
  }, [debouncedDetectURLs]);

  // 快捷建议点击
  const handleSuggestionClick = useCallback((suggestion) => {
    setInputValue(suggestion);
    inputRef.current?.focus();
  }, []);

  const handleVoiceCallSend = useCallback(async (transcript) => {
    if (!transcript?.trim()) return;
    await sendMessageHook(
      transcript.trim(),
      [],
      setInputValue,
      setAttachments,
      setDetectedURLs,
      deepThinkActive,
      sessionId,
      {
        modelStrategy,
        incognito,
        conversationMode,
        useLongTermMemory,
        excludedMemoryIds,
      }
    );
  }, [
    sendMessageHook,
    setInputValue,
    setAttachments,
    setDetectedURLs,
    deepThinkActive,
    sessionId,
    modelStrategy,
    incognito,
    conversationMode,
    useLongTermMemory,
    excludedMemoryIds,
  ]);

  const handleModelStrategyChange = useCallback((strategy) => {
    setModelStrategy(strategy);
    setDeepThinkActive(strategy === 'deep');
  }, []);

  const handleBranchMessage = useCallback(async (messageItem) => {
    if (!sessionId || !messageItem?.dbId) {
      uiMessage.warning('当前消息尚未保存，暂时无法创建分支。');
      return;
    }
    try {
      const branch = await ChatAPI.branchSession(
        sessionId,
        messageItem.dbId
      );
      apiCache.invalidate(`sessions:${currentUserId}`);
      await loadHistorySessions(true);
      setSessionId(branch.session_id);
      setContextMessage(null);
      await loadSessionHistory(branch.session_id, setMessages, setSuggestions);
    } catch (error) {
      uiMessage.error(error.response?.data?.detail || '创建对话分支失败。');
    }
  }, [
    sessionId,
    currentUserId,
    loadHistorySessions,
    setSessionId,
    loadSessionHistory,
    setMessages,
    setSuggestions,
    uiMessage,
  ]);

  const handleCorrectEmotion = useCallback(async (messageItem, emotion) => {
    if (!sessionId || !messageItem?.dbId) {
      throw new Error('这条消息还没有同步到服务器，暂时无法纠正情绪。');
    }
    const intensity = ['neutral', 'calm'].includes(emotion)
      ? 3
      : messageItem.emotion_intensity || 6;
    const result = await ChatAPI.updateMessageEmotion(
      sessionId,
      messageItem.dbId,
      emotion,
      intensity
    );
    setMessages((current) =>
      current.map((item) =>
        String(item.dbId) === String(messageItem.dbId)
          ? {
              ...item,
              emotion,
              emotion_intensity: intensity,
              emotionMeta: {
                ...(item.emotionMeta || {}),
                source: 'user_corrected',
                confidence: 1,
              },
            }
          : item
      )
    );
    apiCache.invalidate(`history:${sessionId}`);
    uiMessage.success(
      `已把这句的心情改为“${
        emotionLabels[result?.message?.emotion || emotion] ||
        result?.message?.emotion ||
        emotion
      }”，情绪日历会按新标签更新。`
    );
  }, [sessionId, setMessages, uiMessage]);

  const handleEditResendMessage = useCallback(async (messageItem) => {
    if (messageItem?.role !== 'user') return;
    const index = messages.findIndex((item) => item.id === messageItem.id);
    const previousMessage = index > 0 ? messages[index - 1] : null;
    try {
      if (sessionId && previousMessage?.dbId) {
        const branch = await ChatAPI.branchSession(
          sessionId,
          previousMessage.dbId,
          '编辑后重发'
        );
        apiCache.invalidate(`sessions:${currentUserId}`);
        await loadHistorySessions(true);
        setSessionId(branch.session_id);
        setContextMessage(null);
        await loadSessionHistory(branch.session_id, setMessages, setSuggestions);
      } else {
        startNewChat();
      }
      setQuotedMessage(null);
      setInputValue(messageItem.content || '');
      setTimeout(() => {
        inputRef.current?.focus();
        const length = inputRef.current?.value?.length || 0;
        inputRef.current?.setSelectionRange?.(length, length);
      }, 80);
      uiMessage.info('已在分支中放入原消息，修改后即可重新发送。');
    } catch (error) {
      uiMessage.error(error.response?.data?.detail || '创建编辑分支失败。');
    }
  }, [
    currentUserId,
    loadHistorySessions,
    loadSessionHistory,
    messages,
    sessionId,
    setInputValue,
    setMessages,
    setSessionId,
    setSuggestions,
    startNewChat,
    uiMessage,
  ]);

  const handleRegenerateMessage = useCallback(async (messageItem) => {
    const index = messages.findIndex((item) => item.id === messageItem.id);
    const previousUser = [...messages.slice(0, index)]
      .reverse()
      .find((item) => item.role === 'user');
    if (!previousUser) return;
    await sendMessageHook(
      `请基于同一个问题重新给出一个不同角度的回答：\n${previousUser.content}`,
      [],
      setInputValue,
      setAttachments,
      setDetectedURLs,
      deepThinkActive,
      sessionId,
      {
        modelStrategy,
        incognito,
        conversationMode,
        useLongTermMemory,
        excludedMemoryIds,
      }
    );
  }, [
    messages,
    sendMessageHook,
    setInputValue,
    setAttachments,
    setDetectedURLs,
    deepThinkActive,
    sessionId,
    modelStrategy,
    incognito,
    conversationMode,
    useLongTermMemory,
    excludedMemoryIds,
  ]);

  const handleExportSession = useCallback(async () => {
    if (!sessionId) {
      uiMessage.warning('请先打开或创建一段对话。');
      return;
    }
    try {
      const content = await ChatAPI.exportSession(sessionId, 'markdown');
      downloadText(content, `心屿对话_${sessionId.slice(0, 8)}.md`, 'text/markdown');
    } catch (error) {
      uiMessage.error(error.response?.data?.detail || '导出对话失败。');
    }
  }, [sessionId, uiMessage]);

  const handleShareSession = useCallback(async () => {
    if (!sessionId) {
      uiMessage.warning('请先打开或创建一段对话。');
      return;
    }
    try {
      const content = await ChatAPI.exportSession(sessionId, 'markdown');
      if (navigator.share) {
        await navigator.share({
          title: '心屿对话',
          text: content.slice(0, 20000),
        });
      } else {
        await navigator.clipboard.writeText(content);
        uiMessage.success('对话内容已复制到剪贴板。');
      }
    } catch (error) {
      if (error.name !== 'AbortError') {
        uiMessage.error(error.response?.data?.detail || '分享对话失败。');
      }
    }
  }, [sessionId, uiMessage]);

  const handleNotificationNavigate = useCallback((destination) => {
    if (!destination) return;
    if (destination.kind === 'session' && destination.sessionId) {
      handleLoadSession(destination.sessionId);
      return;
    }
    if (destination.kind === 'growth') {
      openGrowthPanel(destination.tab || 'plans');
      return;
    }
    if (destination.kind === 'companion') {
      openCompanionHub(destination.tab || 'notifications');
      return;
    }
    if (destination.kind === 'wellness') {
      openWellnessTab(destination.tab || 'exercises');
      return;
    }
    setShowTodayDashboard(true);
  }, [handleLoadSession, openCompanionHub, openGrowthPanel, openWellnessTab]);

  const commandActions = useMemo(
    () => [
      {
        id: 'new-chat',
        label: t('newChat'),
        description: '开始一段全新对话',
        keywords: ['new', 'chat', '对话'],
        icon: <Plus size={14} />,
        run: startNewChat,
      },
      {
        id: 'today',
        label: '今日首页',
        description: '查看今日情绪、行动、连续性和全局搜索',
        keywords: ['today', 'dashboard', '今日'],
        icon: <LayoutDashboard size={14} />,
        run: () => setShowTodayDashboard(true),
      },
      {
        id: 'search',
        label: '搜索对话',
        description: '打开历史对话管理',
        keywords: ['search', 'history'],
        icon: <Search size={14} />,
        run: () => setShowHistoryManagement(true),
      },
      {
        id: 'growth',
        label: t('growth'),
        description: '查看情绪趋势、成长计划和练习',
        keywords: ['growth', 'mood', 'calendar'],
        icon: <CalendarDays size={14} />,
        run: () => openGrowthPanel(),
      },
      {
        id: 'skills',
        label: t('skills'),
        description: '浏览和执行技能',
        keywords: ['skills', 'tools'],
        icon: <Zap size={14} />,
        run: () => openSkills('all'),
      },
      {
        id: 'news',
        label: '今日资讯',
        description: '浏览公开新闻，并选择内容继续询问心屿',
        keywords: ['news', 'headline', '新闻', '资讯', '热点'],
        icon: <Newspaper size={14} />,
        run: openNewsPanel,
      },
      {
        id: 'wellness',
        label: '身心工作台',
        description: '打开情绪洞察、模板、练习和提醒',
        keywords: ['wellness', 'exercise', 'template', 'reminder'],
        icon: <HeartPulse size={14} />,
        run: () => setShowWellnessStudio(true),
      },
      {
        id: 'memory-graph',
        label: '记忆知识图谱',
        description: '查看人物、事件、偏好、目标和冲突关系',
        keywords: ['memory', 'graph', '记忆', '图谱'],
        icon: <Network size={14} />,
        run: () => setShowMemoryGraph(true),
      },
      {
        id: 'privacy',
        label: t('privacy'),
        description: '管理记忆、授权和隐私策略',
        keywords: ['privacy', 'data', 'memory'],
        icon: <ShieldCheck size={14} />,
        run: () => setShowPrivacyPanel(true),
      },
      {
        id: 'personal-security',
        label: '应用锁与安全联系人',
        description: '管理应用锁、安全计划、可信联系人和加密备份',
        keywords: ['lock', 'safety', 'contact', 'backup'],
        icon: <ShieldCheck size={14} />,
        run: () => setShowPersonalSecurity(true),
      },
      {
        id: 'companion-settings',
        label: '陪伴设置',
        description: '切换对话模式、会话记忆和通知节奏',
        keywords: ['mode', 'memory', 'notification', '陪伴', '记忆'],
        icon: <HeartPulse size={14} />,
        run: () => openCompanionHub('conversation'),
      },
      {
        id: 'first-aid',
        label: '我现在需要缓一缓',
        description: '快速进入呼吸、着陆和安全计划',
        keywords: ['help', 'panic', 'safety', '急救', '缓一缓'],
        icon: <LifeBuoy size={14} />,
        run: () => openCompanionHub('first-aid'),
      },
      {
        id: 'nightly-review',
        label: '一分钟晚间回顾',
        description: '收起今天聊过的主题、情绪线索和一小步行动',
        keywords: ['night', 'review', '晚间', '回顾', '总结'],
        icon: <MoonStar size={14} />,
        run: () => setShowNightlyReview(true),
      },
      {
        id: 'onboarding',
        label: '重新打开首次设置',
        description: '重新设置称呼、语气、边界、记忆和通知',
        keywords: ['onboarding', 'setup', '新手', '首次设置'],
        icon: <Settings size={14} />,
        run: () => setShowOnboarding(true),
      },
      {
        id: 'incognito',
        label: incognito ? '关闭无痕模式' : '开启无痕模式',
        description: '本轮不写入历史、记忆或知识库',
        keywords: ['incognito', 'private', '无痕'],
        icon: <EyeOff size={14} />,
        run: () => setIncognito((value) => !value),
      },
      {
        id: 'language',
        label: locale === 'zh' ? 'Switch to English' : '切换到中文',
        description: t('language'),
        keywords: ['language', 'locale', '中文', 'english'],
        icon: <Languages size={14} />,
        run: toggleLocale,
      },
      {
        id: 'large-text',
        label: largeText ? '关闭大字号' : '开启大字号',
        description: '无障碍文字大小',
        keywords: ['accessibility', 'font', 'large'],
        icon: <Type size={14} />,
        run: toggleLargeText,
      },
      {
        id: 'contrast',
        label: highContrast ? '关闭高对比度' : '开启高对比度',
        description: '增强文字和边框对比',
        keywords: ['contrast', 'accessibility'],
        icon: <Contrast size={14} />,
        run: toggleHighContrast,
      },
      {
        id: 'motion',
        label: reducedMotion ? '恢复动画' : '减少动画',
        description: '降低界面动态效果',
        keywords: ['motion', 'animation'],
        icon: <Accessibility size={14} />,
        run: toggleReducedMotion,
      },
      {
        id: 'export',
        label: '导出当前对话',
        description: '下载 Markdown 文件',
        keywords: ['export', 'download'],
        icon: <Download size={14} />,
        run: handleExportSession,
      },
    ],
    [
      t,
      startNewChat,
      openSkills,
      openGrowthPanel,
      openCompanionHub,
      incognito,
      locale,
      toggleLocale,
      largeText,
      toggleLargeText,
      highContrast,
      toggleHighContrast,
      reducedMotion,
      toggleReducedMotion,
      handleExportSession,
    ]
  );

  useEffect(() => {
    const handleKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setShowCommandPalette((open) => !open);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!sessionId || isLoading) return undefined;
    const checkNightlyReview = () => {
      if (new Date().getHours() < 20) return;
      const today = new Date();
      const key = `xinyu_nightly_review:${currentUserId}:${today
        .toISOString()
        .slice(0, 10)}`;
      if (localStorage.getItem(key)) return;
      const todayUserMessages = messages.filter((item) => {
        if (item.role !== 'user' || !item.content?.trim()) return false;
        const value = item.timestamp ? new Date(item.timestamp) : null;
        return (
          value &&
          !Number.isNaN(value.getTime()) &&
          value.getFullYear() === today.getFullYear() &&
          value.getMonth() === today.getMonth() &&
          value.getDate() === today.getDate()
        );
      });
      if (todayUserMessages.length >= 2) setShowNightlyReview(true);
    };
    const initialTimer = window.setTimeout(checkNightlyReview, 1200);
    const interval = window.setInterval(checkNightlyReview, 60000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [currentUserId, isLoading, messages, sessionId]);

  useEffect(() => {
    const savedDraft = storage.get('draft', '', {
      userId: currentUserId,
    });
    if (savedDraft) setInputValue(savedDraft);
  }, [currentUserId]);

  useEffect(() => {
    apiCache
      .get(
        'chat:models',
        () => ChatAPI.getAvailableChatModels(),
        60000
      )
      .then(setModelInfo)
      .catch(() => setModelInfo(null));
  }, []);

  useEffect(() => {
    if (inputValue && !incognito) {
      storage.set('draft', inputValue, { userId: currentUserId });
    } else {
      storage.remove('draft', { userId: currentUserId });
    }
  }, [currentUserId, incognito, inputValue]);

  useEffect(() => {
    let active = true;
    ChatAPI.getPersonalizationConfig(currentUserId)
      .then((result) => {
        if (!active) return;
        const preferences =
          result.config?.communication_preferences &&
          typeof result.config.communication_preferences === 'object'
            ? result.config.communication_preferences
            : {};
        setUseLongTermMemory(
          preferences.long_term_memory_policy !== 'disabled'
        );
        if (!preferences.onboarding_completed) {
          setShowOnboarding(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentUserId]);

  useEffect(() => {
    const active = [
      ['history', showHistoryManagement],
      ['growth', showGrowthPanel],
      ['wellness', showWellnessStudio],
      ['memory-graph', showMemoryGraph],
      ['today', showTodayDashboard],
      ['security', showPersonalSecurity],
      ['companion', showCompanionHub],
      ['skills', showSkillsPanel],
      ['news', showNewsPanel],
      ['personalization', showPersonalizationPanel],
      ['privacy', showPrivacyPanel],
      ['experiments', showABTestingPanel],
    ].find(([, open]) => open);
    const currentHash = window.location.hash.replace('#', '');
    const targetHash = active ? active[0] : '';
    if (targetHash !== currentHash) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}${targetHash ? `#${targetHash}` : ''}`
      );
    }
  }, [
    showHistoryManagement,
    showGrowthPanel,
    showWellnessStudio,
    showMemoryGraph,
    showTodayDashboard,
    showPersonalSecurity,
    showCompanionHub,
    showSkillsPanel,
    showNewsPanel,
    showPersonalizationPanel,
    showPrivacyPanel,
    showABTestingPanel,
  ]);

  useEffect(() => {
    const applyHash = () => {
      const [route, rawSubroute = ''] = window.location.hash
        .replace('#', '')
        .split('/');
      const subroute = decodeURIComponent(rawSubroute);
      const setters = {
        history: setShowHistoryManagement,
        growth: setShowGrowthPanel,
        wellness: setShowWellnessStudio,
        'memory-graph': setShowMemoryGraph,
        today: setShowTodayDashboard,
        security: setShowPersonalSecurity,
        companion: setShowCompanionHub,
        skills: setShowSkillsPanel,
        news: setShowNewsPanel,
        personalization: setShowPersonalizationPanel,
        privacy: setShowPrivacyPanel,
        experiments: setShowABTestingPanel,
      };
      Object.entries(setters).forEach(([name, setter]) => {
        setter(name === route && route !== 'companion');
      });
      if (route === 'companion') {
        openCompanionHub(subroute || 'conversation');
      } else if (route === 'growth') {
        openGrowthPanel(subroute || 'calendar');
      } else if (route === 'chat' && subroute) {
        setShowCompanionHub(false);
        handleLoadSession(subroute);
      } else {
        setShowCompanionHub(false);
      }
    };
    window.addEventListener('hashchange', applyHash);
    applyHash();
    return () => window.removeEventListener('hashchange', applyHash);
  }, [handleLoadSession, openCompanionHub, openGrowthPanel]);

  // 自动滚动
  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // 应用主题到body
  useEffect(() => {
    document.body.setAttribute('data-theme', theme);
  }, [theme]);

  return (
    <AppContainer>
      {!online && (
        <OfflineBanner role="status">
          当前离线，已发送失败的消息不会被服务器保存；恢复网络后可重试。
        </OfflineBanner>
      )}
      <AppMobileNavigation
        active={{
          today: showTodayDashboard,
          history: showHistoryManagement,
          growth: showGrowthPanel,
          skills: showSkillsPanel,
          news: showNewsPanel,
          settings: showPersonalizationPanel,
          privacy: showPrivacyPanel,
          security: showPersonalSecurity,
        }}
        onToday={() => setShowTodayDashboard(true)}
        onNewChat={startNewChat}
        onHistory={() => setShowHistoryManagement(true)}
        onGrowth={() => openGrowthPanel()}
        onSkills={() => openSkills('all')}
        onNews={openNewsPanel}
        onSettings={() => setShowPersonalizationPanel(true)}
        onPrivacy={() => setShowPrivacyPanel(true)}
        onSecurity={() => setShowPersonalSecurity(true)}
      />
      <Sidebar
        currentUserId={currentUserId}
        currentUsername={currentUsername}
        sessionId={sessionId}
        historySessions={historySessions}
        historyLoading={isLoadingHistory}
        onNewChat={startNewChat}
        onLoadSession={handleLoadSession}
        onDeleteSession={handleDeleteSession}
        onRenameSession={renameConversation}
        onOpenPersonalization={() => setShowPersonalizationPanel(true)}
        onOpenSkills={() => openSkills('all')}
        onOpenNews={openNewsPanel}
        onToggleTheme={toggleTheme}
        theme={theme}
        onOpenHistoryManagement={() => setShowHistoryManagement(true)}
        onOpenGrowth={() => openGrowthPanel()}
        onOpenWellness={() => setShowWellnessStudio(true)}
        onOpenMemoryGraph={() => setShowMemoryGraph(true)}
        onOpenToday={() => setShowTodayDashboard(true)}
        onOpenCompanionHub={() => openCompanionHub('conversation')}
        onOpenPersonalSecurity={() => setShowPersonalSecurity(true)}
        onOpenPrivacy={() => setShowPrivacyPanel(true)}
        onOpenABTesting={isAdmin ? () => setShowABTestingPanel(true) : undefined}
        onLogout={onLogout}
        onUpdateSession={updateConversationMetadata}
        notificationCenter={
          <NotificationCenter
            userId={currentUserId}
            onNavigate={handleNotificationNavigate}
          />
        }
      />

      <ChatContainer
        currentUserId={currentUserId}
        messages={messages}
        isLoading={isLoading}
        historyLoading={isLoadingSession}
        suggestions={suggestions}
        inputValue={inputValue}
        attachments={attachments}
        detectedURLs={detectedURLs}
        messagesEndRef={messagesEndRef}
        inputRef={inputRef}
        attachmentButtonRef={attachmentButtonRef}
        sendButtonRef={sendButtonRef}
        fileInputRef={fileInputRef}
        onInputChange={handleInputChange}
        onKeyPress={handleKeyPress}
        onTabNavigation={handleTabNavigation}
        onSendMessage={sendMessage}
        onStopGeneration={stopGeneration}
        onFileUpload={handleFileUpload}
        onRemoveAttachment={removeAttachment}
        onPasteFiles={addFiles}
        onSuggestionClick={handleSuggestionClick}
        onVoiceTranscript={(transcript) => {
          setInputValue((current) => `${current}${current ? ' ' : ''}${transcript}`);
          inputRef.current?.focus();
        }}
        onVoiceCallSend={handleVoiceCallSend}
        onOpenFeedbackModal={openFeedbackModal}
        onQuickFeedback={submitQuickFeedback}
        onOpenMemoryGraph={() => setShowMemoryGraph(true)}
        onOpenCompanionHub={() => openCompanionHub('conversation')}
        onOpenFirstAid={() => openCompanionHub('first-aid')}
        conversationMode={conversationMode}
        onConversationModeChange={setConversationMode}
        locationNotice={locationNotice}
        onDismissLocationNotice={clearLocationNotice}
        deepThinkActive={deepThinkActive}
        onDeepThinkChange={(active) => {
          setDeepThinkActive(active);
          setModelStrategy(active ? 'deep' : 'balanced');
        }}
        modelStrategy={modelStrategy}
        onModelStrategyChange={handleModelStrategyChange}
        modelInfo={modelInfo}
        incognito={incognito}
        onIncognitoChange={setIncognito}
        quotedMessage={quotedMessage}
        onClearQuote={() => setQuotedMessage(null)}
        onQuoteMessage={setQuotedMessage}
        onBranchMessage={handleBranchMessage}
        onEditResendMessage={handleEditResendMessage}
        onRegenerateMessage={handleRegenerateMessage}
        onCorrectEmotion={handleCorrectEmotion}
        onOpenNightlyReview={() => setShowNightlyReview(true)}
        onExportSession={handleExportSession}
        onShareSession={handleShareSession}
        contextMessage={contextMessage}
        onSelectContextMessage={handleSelectContextMessage}
        offlineDrafts={offlineDrafts}
        online={online}
        onRetryOfflineDraft={handleRetryOfflineDraft}
        onDeleteOfflineDraft={handleDeleteOfflineDraft}
      />

      <ContextRail
        currentUserId={currentUserId}
        sessionId={sessionId}
        messages={messages}
        suggestions={suggestions}
        attachments={attachments}
        onSuggestionClick={handleSuggestionClick}
        onOpenEmotionTools={() => openSkills('emotion')}
        onAddAttachment={() => fileInputRef.current?.click()}
        selectedMessage={contextMessage}
        onClearSelectedMessage={() => setContextMessage(null)}
        onBranchSelectedMessage={handleBranchMessage}
        memoryFocusRequest={contextMemoryFocusRequest}
      />

      <CommandPalette
        open={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        actions={commandActions}
        placeholder={t('commandPlaceholder')}
      />
      <PwaInstallPrompt />

      <Suspense fallback={<LazyFallback>正在加载功能模块…</LazyFallback>}>
        <PersonalizationPanel
          isOpen={showPersonalizationPanel}
          onClose={() => setShowPersonalizationPanel(false)}
          userId={currentUserId}
        />

        <FeedbackModal
        show={showFeedbackModal}
        feedbackType={feedbackType}
        feedbackRating={feedbackRating}
        feedbackComment={feedbackComment}
        onClose={closeFeedbackModal}
        onTypeChange={setFeedbackType}
        onRatingChange={setFeedbackRating}
        onCommentChange={setFeedbackComment}
        onSubmit={submitFeedback}
        />

        <HistoryManagementModal
        show={showHistoryManagement}
        onClose={() => setShowHistoryManagement(false)}
        userId={currentUserId}
        onSessionSelect={handleHistorySessionSelect}
        onSessionsDeleted={handleSessionsDeleted}
        />

        <GrowthJourneyPanel
        isOpen={showGrowthPanel}
        onClose={() => {
          setShowGrowthPanel(false);
          setGrowthEnteredFromToday(false);
        }}
        onBack={
          growthEnteredFromToday
            ? () => {
                setShowGrowthPanel(false);
                setGrowthEnteredFromToday(false);
                setShowTodayDashboard(true);
              }
            : undefined
        }
        userId={currentUserId}
        initialTab={growthPanelTab}
        />
        <WellnessStudio
          isOpen={showWellnessStudio}
          onClose={() => setShowWellnessStudio(false)}
          userId={currentUserId}
          initialTab={wellnessInitialTab}
          initialExerciseId={wellnessInitialExerciseId}
        />
        <CompanionHubPanel
          open={showCompanionHub}
          onClose={() => setShowCompanionHub(false)}
          userId={currentUserId}
          conversationMode={conversationMode}
          onConversationModeChange={setConversationMode}
          useLongTermMemory={useLongTermMemory}
          onUseLongTermMemoryChange={setUseLongTermMemory}
          excludedMemoryIds={excludedMemoryIds}
          onExcludedMemoryIdsChange={setExcludedMemoryIds}
          initialTab={companionInitialTab}
          onOpenExercise={() => {
            setShowCompanionHub(false);
            openWellnessTab('exercises', 'breathing');
          }}
          onOpenWellness={() => {
            setShowCompanionHub(false);
            openWellnessTab('exercises');
          }}
          onOpenSafety={() => {
            setShowCompanionHub(false);
            setShowPersonalSecurity(true);
          }}
        />
        <OnboardingWizard
          open={showOnboarding}
          userId={currentUserId}
          onClose={() => setShowOnboarding(false)}
          onComplete={(settings) => {
            setUseLongTermMemory(settings.memoryEnabled);
            setShowOnboarding(false);
          }}
        />
        <MemoryGraphPanel
          isOpen={showMemoryGraph}
          onClose={() => setShowMemoryGraph(false)}
          userId={currentUserId}
          messages={messages}
        />
        <TodayDashboardPanel
          open={showTodayDashboard}
          onClose={() => setShowTodayDashboard(false)}
          onContinueChat={(text) => {
            setInputValue(text);
            setShowTodayDashboard(false);
            setTimeout(() => inputRef.current?.focus(), 50);
          }}
          onOpenGrowth={openGrowthFromToday}
          onOpenWellness={() => {
            setShowTodayDashboard(false);
            setShowWellnessStudio(true);
          }}
          onOpenMemoryGraph={() => {
            setShowTodayDashboard(false);
            setShowMemoryGraph(true);
          }}
        />
        <PersonalSecurityPanel
          open={showPersonalSecurity}
          onClose={() => setShowPersonalSecurity(false)}
        />

        <SkillsPanel
        isOpen={showSkillsPanel}
        initialCategory={skillsCategory}
        onClose={() => setShowSkillsPanel(false)}
        onSelectSkill={(skill) => {
          const skillPrompt = `请使用“${skill.description || skill.name}”能力帮助我：`;
          setInputValue(skillPrompt);
          inputRef.current?.focus();
        }}
        />

        <NewsPanel
          isOpen={showNewsPanel}
          onClose={() => setShowNewsPanel(false)}
          onAskAboutNews={(article) => {
            setInputValue(buildNewsQuestion(article));
            setShowNewsPanel(false);
            setTimeout(() => inputRef.current?.focus(), 60);
          }}
        />

      <CrisisSupportModal
        crisis={crisisSupport}
        onClose={clearCrisisSupport}
      />

      <NightlyReviewModal
        open={showNightlyReview}
        onClose={() => setShowNightlyReview(false)}
        userId={currentUserId}
        sessionId={sessionId}
        messages={messages}
        onContinue={(prompt) => {
          setInputValue(prompt);
          setTimeout(() => inputRef.current?.focus(), 80);
        }}
      />

        <PrivacyDataPanel
        isOpen={showPrivacyPanel}
        onClose={() => setShowPrivacyPanel(false)}
        userId={currentUserId}
        username={currentUsername}
        onAccountDeleted={onLogout}
        />

        {isAdmin && (
          <ABTestingPanel
            isOpen={showABTestingPanel}
            onClose={() => setShowABTestingPanel(false)}
          />
        )}
      </Suspense>
    </AppContainer>
  );
}

function App() {
  const { user, initializing, logout } = useAuth();

  if (initializing) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: 'var(--bg-app)',
          color: 'var(--text-secondary)',
        }}
      >
        正在检查登录状态…
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  return (
    <AppLockGate user={user}>
      <AuthenticatedApp user={user} onLogout={logout} />
    </AppLockGate>
  );
}

export default App;
