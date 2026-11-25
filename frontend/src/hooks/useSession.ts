import { useState, useEffect, useRef, useCallback } from 'react';
import ChatAPI from '../services/ChatAPI';
import { parseDateTime } from '../utils/formatters';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { apiCache } from '../utils/apiCache';
import { storage } from '../utils/storage';

export const useSession = (currentUserId) => {
  const { message, confirm } = useAppFeedback();
  const [sessionId, setSessionId] = useState(null);
  const [historySessions, setHistorySessions] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [isLoadingSession, setIsLoadingSession] = useState(false);
  
  const isLoadingHistoryRef = useRef(false);
  const currentLoadingSessionIdRef = useRef(null);
  const loadedSessionIdRef = useRef(null);

  // 会话ID改变时保存到localStorage
  useEffect(() => {
    if (sessionId) {
      storage.set('currentSession', sessionId);
    }
  }, [sessionId]);

  // 加载历史会话
  const loadHistorySessions = useCallback(async (force = false) => {
    setIsLoadingHistory(true);
    try {
      const response = await apiCache.get(
        `sessions:${currentUserId}`,
        () => ChatAPI.getUserSessions(currentUserId),
        15000,
        force
      );
      setHistorySessions(response.sessions || []);
    } catch (error) {
      console.error('加载历史会话失败:', error);
    } finally {
      setIsLoadingHistory(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    loadHistorySessions();
  }, [loadHistorySessions]);

  const loadSessionHistory = useCallback(async (targetSessionId, setMessages, setSuggestions) => {
    // 防止重复调用
    if (isLoadingHistoryRef.current && currentLoadingSessionIdRef.current === targetSessionId) {
      return;
    }
    
    if (targetSessionId === loadedSessionIdRef.current) {
      return;
    }
    
    isLoadingHistoryRef.current = true;
    currentLoadingSessionIdRef.current = targetSessionId;
    setIsLoadingSession(true);
    
    try {
      const response = await apiCache.get(
        `history:${targetSessionId}`,
        () => ChatAPI.getSessionHistory(targetSessionId, 500),
        10000
      );
      
      if (!response || !response.messages) {
        setMessages([]);
        return;
      }
      
      // 处理消息去重和排序
      const messageMap = new Map();
      const contentKeyMap = new Map();
      
      response.messages.forEach((msg, index) => {
        const dbId = msg.id;
        const contentKey = `${msg.role}_${msg.content}`;
        
        if (dbId) {
          if (messageMap.has(dbId) || contentKeyMap.has(contentKey)) {
            return;
          }
          
          const messageObj = {
            id: `history_${targetSessionId}_${dbId}_${msg.timestamp}`,
            role: msg.role,
            content: msg.content,
            emotion: msg.emotion,
            emotion_intensity: msg.emotion_intensity,
            emotionMeta: msg.emotion_meta || msg.metadata?.emotion_meta || null,
            sources: msg.sources || msg.metadata?.sources || [],
            activity: msg.activity || msg.metadata?.activity || null,
            ragMeta:
              msg.metadata?.rag_retrieval ||
              msg.metadata?.activity?.ragRetrieval ||
              null,
            intent: msg.intent || msg.metadata?.activity?.intent || null,
            usedRag: Boolean(
              msg.used_rag || msg.metadata?.activity?.usedRag
            ),
            modelStrategy:
              msg.model_strategy ||
              msg.metadata?.model_strategy ||
              'balanced',
            timestamp: parseDateTime(msg.timestamp),
            dbId: dbId,
            isHistory: true
          };
          
          messageMap.set(dbId, messageObj);
          contentKeyMap.set(contentKey, messageObj);
        } else {
          if (contentKeyMap.has(contentKey)) {
            return;
          }
          
          const messageObj = {
            id: `history_${targetSessionId}_${index}_${msg.timestamp}`,
            role: msg.role,
            content: msg.content,
            emotion: msg.emotion,
            emotion_intensity: msg.emotion_intensity,
            emotionMeta: msg.emotion_meta || msg.metadata?.emotion_meta || null,
            sources: msg.sources || msg.metadata?.sources || [],
            activity: msg.activity || msg.metadata?.activity || null,
            ragMeta:
              msg.metadata?.rag_retrieval ||
              msg.metadata?.activity?.ragRetrieval ||
              null,
            intent: msg.intent || msg.metadata?.activity?.intent || null,
            usedRag: Boolean(
              msg.used_rag || msg.metadata?.activity?.usedRag
            ),
            modelStrategy:
              msg.model_strategy ||
              msg.metadata?.model_strategy ||
              'balanced',
            timestamp: parseDateTime(msg.timestamp),
            dbId: null,
            isHistory: true
          };
          
          messageMap.set(`no_id_${index}`, messageObj);
          contentKeyMap.set(contentKey, messageObj);
        }
      });
      
      const sessionMessages = Array.from(messageMap.values());
      
      sessionMessages.sort((a, b) => {
        const timeDiff = a.timestamp - b.timestamp;
        if (timeDiff !== 0) return timeDiff;
        if (a.dbId !== undefined && b.dbId !== undefined) {
          return a.dbId - b.dbId;
        }
        if (a.role === 'user' && b.role === 'assistant') return -1;
        if (a.role === 'assistant' && b.role === 'user') return 1;
        return 0;
      });
      
      setMessages(sessionMessages);
      setSessionId(targetSessionId);
      loadedSessionIdRef.current = targetSessionId;
      setSuggestions([]);
    } catch (error) {
      console.error('加载会话历史失败:', error);
      message.error(
        error.response?.data?.detail ||
          '加载该对话失败，请稍后重试。',
      );
    } finally {
      isLoadingHistoryRef.current = false;
      currentLoadingSessionIdRef.current = null;
      setIsLoadingSession(false);
    }
  }, [message]);

  const deleteConversation = useCallback(async (targetSessionId, currentSessionId, setMessages, setSessionId, setSuggestions) => {
    const confirmed = await confirm({
      title: '删除这个对话？',
      content: '删除后将无法恢复，对话中的全部消息也会一并移除。',
      okText: '删除对话',
      cancelText: '保留对话',
      danger: true,
    });
    if (!confirmed) return;

    try {
      await ChatAPI.deleteSession(targetSessionId);
      apiCache.invalidate(`history:${targetSessionId}`);
      apiCache.invalidate(`sessions:${currentUserId}`);

      if (targetSessionId === currentSessionId) {
        setMessages([]);
        setSessionId(null);
        loadedSessionIdRef.current = null;
        setSuggestions([]);
      }

      loadHistorySessions(true);
      message.success('对话已删除。');
    } catch (error) {
      console.error('删除对话失败:', error);
      message.error(error.response?.data?.detail || '删除对话失败，请稍后重试。');
    }
  }, [confirm, loadHistorySessions, message, currentUserId]);

  const renameConversation = useCallback(async (targetSessionId, title) => {
    const normalizedTitle = title.trim();
    if (!normalizedTitle) {
      throw new Error('会话标题不能为空');
    }

    const response = await ChatAPI.renameSession(
      targetSessionId,
      currentUserId,
      normalizedTitle
    );
    apiCache.invalidate(`sessions:${currentUserId}`);
    apiCache.invalidate(`history:${targetSessionId}`);
    setHistorySessions((sessions) =>
      sessions.map((session) =>
        session.session_id === targetSessionId
          ? {
              ...session,
              title: response.title || normalizedTitle,
              updated_at: response.updated_at || session.updated_at,
            }
          : session
      )
    );
    return response;
  }, [currentUserId]);

  const updateConversationMetadata = useCallback(async (
    targetSessionId,
    updates
  ) => {
    const response = await ChatAPI.updateSessionMetadata(
      targetSessionId,
      updates
    );
    apiCache.invalidate(`sessions:${currentUserId}`);
    setHistorySessions((sessions) =>
      sessions.map((session) =>
        session.session_id === targetSessionId
          ? { ...session, ...response }
          : session
      )
    );
    return response;
  }, [currentUserId]);

  const startNewChat = useCallback((setMessages, setSessionId, setSuggestions, setAttachments, setDetectedURLs) => {
    setMessages([]);
    setSessionId(null);
    loadedSessionIdRef.current = null;
    setSuggestions([]);
    setAttachments([]);
    setDetectedURLs([]);
  }, []);

  return {
    sessionId,
    setSessionId,
    historySessions,
    isLoadingHistory,
    isLoadingSession,
    loadHistorySessions,
    loadSessionHistory,
    deleteConversation,
    renameConversation,
    updateConversationMetadata,
    startNewChat
  };
};

