import { useState, useRef, useCallback } from 'react';
import ChatAPI from '../services/ChatAPI';
import { detectURLs } from '../utils/formatters';
import { requestBrowserLocation, requiresCurrentLocation } from '../utils/location';

export const useChat = (
  currentUserId: any,
  { onConversationSaved }: any = {},
) => {
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sessionId, setSessionId] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [locationNotice, setLocationNotice] = useState('');
  const [crisisSupport, setCrisisSupport] = useState(null);
  const messagesEndRef = useRef(null);
  const abortRef = useRef(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const stopGeneration = useCallback(() => {
    abortRef.current?.();
    abortRef.current = null;
    setIsLoading(false);
    setMessages(prev => prev.map(message =>
      message.streaming ? { ...message, streaming: false, stopped: true } : message
    ));
  }, []);

  const sendMessage = useCallback(async (
    inputValue,
    attachments,
    setInputValue,
    setAttachments,
    setDetectedURLs,
    deepThinking = false,
    activeSessionId = null,
    options: any = {}
  ) => {
    if ((!inputValue.trim() && attachments.length === 0) || isLoading) return;

    const userMessage = inputValue.trim();
    const sessionIdForRequest = activeSessionId || sessionId;
    const urls = detectURLs(userMessage);
    let coordinates = null;

    if (requiresCurrentLocation(userMessage)) {
      setLocationNotice('正在获取当前位置…');
      try {
        coordinates = await requestBrowserLocation();
        setLocationNotice('');
      } catch {
        setLocationNotice(
          '浏览器定位不可用，正在尝试城市级定位；也可以直接告诉我城市名。'
        );
      }
    } else {
      setLocationNotice('');
    }
    
    // 处理检测到的URL
    let urlContents = [];
    if (urls.length > 0) {
      for (const url of urls) {
        try {
          const urlContent = await ChatAPI.parseURL({ url });
          if (urlContent) {
            urlContents.push(urlContent);
          }
        } catch (error) {
          console.error('URL解析失败:', error);
        }
      }
    }

    setInputValue('');
    setIsLoading(true);

    // 添加用户消息
    const newUserMessage = {
      id: Date.now(),
      role: 'user',
      content: userMessage,
      attachments: attachments.map(att => ({
        id: att.id,
        name: att.name,
        type: att.type,
        size: att.size
      })),
      urls: urlContents,
      timestamp: new Date()
    };
    setMessages(prev => [...prev, newUserMessage]);

    // 准备FormData
    const formData = new FormData();
    formData.append('message', userMessage);
    formData.append('session_id', sessionIdForRequest || '');
    formData.append('user_id', currentUserId);
    formData.append('deep_thinking', deepThinking ? 'true' : 'false');
    formData.append('model_strategy', options.modelStrategy || 'balanced');
    formData.append('incognito', options.incognito ? 'true' : 'false');
    formData.append('conversation_mode', options.conversationMode || 'listen');
    formData.append(
      'use_long_term_memory',
      options.useLongTermMemory === false ? 'false' : 'true'
    );
    formData.append(
      'excluded_memory_ids',
      JSON.stringify(options.excludedMemoryIds || [])
    );
    if (coordinates) {
      formData.append('latitude', String(coordinates.latitude));
      formData.append('longitude', String(coordinates.longitude));
    }
    if (urlContents.length > 0) {
      formData.append('url_contents', JSON.stringify(urlContents));
    }
    attachments.forEach((attachment) => {
      formData.append('files', attachment.file, attachment.name);
    });

    // 预插入空的 AI 消息占位
    const botMsgId = Date.now() + 1;
    setMessages(prev => [...prev, {
      id: botMsgId,
      role: 'assistant',
      content: '',
      streaming: true,
      timestamp: new Date()
    }]);

    // 使用流式 API
    abortRef.current = ChatAPI.sendMessageStreaming(formData, {
      onToken: (token) => {
        setMessages(prev => prev.map(msg =>
          msg.id === botMsgId
            ? { ...msg, content: msg.content + token }
            : msg
        ));
      },
      onDone: (data) => {
        setSessionId(data.session_id);
        onConversationSaved?.(data.session_id, data);
        setSuggestions(data.suggestions || []);
        if (data.crisis?.requires_support_panel) {
          setCrisisSupport(data.crisis);
        }
        setMessages(prev => prev.map(msg =>
          msg.id === botMsgId
            ? {
                ...msg,
                streaming: false,
                emotion: data.emotion,
                emotion_intensity: data.emotion_intensity,
                emotionMeta: data.context?.emotion_meta || null,
                sources: data.context?.sources || [],
                runtimeSkills: data.context?.runtime_skills || null,
                intent: data.context?.intent || null,
                memoriesCount: data.context?.memories_count || 0,
                ragRetrieval: data.context?.rag_retrieval || null,
                ragCompliance: data.context?.rag_compliance || null,
                usedRag: Boolean(data.context?.used_rag),
                incognito: Boolean(data.context?.incognito),
                modelStrategy:
                  data.context?.model_strategy ||
                  options.modelStrategy ||
                  'balanced',
                activity: {
                  intent: data.context?.intent || null,
                  usedRag: Boolean(data.context?.used_rag),
                  sourceCount: data.context?.sources?.length || 0,
                  memoriesCount: data.context?.memories_count || 0,
                  memoryRefs:
                    data.context?.activity?.memoryRefs ||
                    data.context?.memory_refs ||
                    [],
                  safety:
                    data.context?.activity?.safety ||
                    data.context?.safety?.crisis ||
                    null,
                  ragRetrieval: data.context?.rag_retrieval || null,
                  ragCompliance: data.context?.rag_compliance || null,
                  skills: data.context?.runtime_skills || null,
                  tools: data.context?.tools || [],
                },
              }
            : msg
        ));
        setAttachments([]);
        setDetectedURLs([]);
        setIsLoading(false);
        abortRef.current = null;
        if (!data.context?.incognito) {
          ChatAPI.getSessionHistory(data.session_id, 10)
            .then((history) => {
              const persistedMessages = [...(history.messages || [])].sort(
                (left, right) =>
                  new Date(left.timestamp).getTime() -
                  new Date(right.timestamp).getTime()
              );
              const persisted = [...persistedMessages]
                .reverse()
                .find((item) => item.role === 'assistant');
              if (!persisted?.id) return;
              const persistedUser = [...persistedMessages]
                .reverse()
                .find(
                  (item) =>
                    item.role === 'user' &&
                    item.content === userMessage &&
                    item.id
                );
              setMessages((prev) =>
                prev.map((item) => {
                  if (item.id === botMsgId) {
                    return { ...item, dbId: persisted.id, isHistory: true };
                  }
                  if (item.id === newUserMessage.id && persistedUser?.id) {
                    return { ...item, dbId: persistedUser.id, isHistory: true };
                  }
                  return item;
                })
              );
            })
            .catch(() => {});
        }
        options.onDelivered?.(data);
      },
      onError: (errMsg) => {
        console.error('流式消息失败:', errMsg);
        setMessages(prev => prev.map(msg =>
          msg.id === botMsgId
            ? {
                ...msg,
                content:
                  msg.content || `抱歉，我现在无法回应。${errMsg}`,
                streaming: false,
                error: true,
              }
            : msg
        ));
        setIsLoading(false);
        abortRef.current = null;
        options.onFailed?.(errMsg);
      }
    });

  }, [isLoading, sessionId, currentUserId, onConversationSaved]);

  return {
    messages,
    setMessages,
    isLoading,
    sessionId,
    setSessionId,
    suggestions,
    setSuggestions,
    locationNotice,
    clearLocationNotice: () => setLocationNotice(''),
    crisisSupport,
    clearCrisisSupport: () => setCrisisSupport(null),
    messagesEndRef,
    scrollToBottom,
    stopGeneration,
    sendMessage
  };
};

