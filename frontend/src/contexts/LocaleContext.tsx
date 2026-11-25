import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

const LocaleContext = createContext<any>(null);

const MESSAGES = {
  zh: {
    newChat: '新对话',
    history: '历史对话',
    growth: '情绪与成长',
    skills: '技能中心',
    settings: '个性化',
    privacy: '隐私与数据',
    search: '搜索',
    tools: '工具与设置',
    language: '语言',
    chinese: '中文',
    english: 'English',
    chatTitle: '心屿对话',
    chatSubtitle: '安全、私密的情感陪伴空间',
    commandPlaceholder: '搜索功能或输入命令…',
    notifications: '通知中心',
  },
  en: {
    newChat: 'New chat',
    history: 'History',
    growth: 'Mood & growth',
    skills: 'Skills',
    settings: 'Preferences',
    privacy: 'Privacy & data',
    search: 'Search',
    tools: 'Tools & settings',
    language: 'Language',
    chinese: '中文',
    english: 'English',
    chatTitle: 'HeartHarbor chat',
    chatSubtitle: 'A safe and private emotional support space',
    commandPlaceholder: 'Search actions or type a command…',
    notifications: 'Notifications',
  },
};

export const LocaleProvider = ({ children }) => {
  const [locale, setLocale] = useState(
    () => localStorage.getItem('emotional_chat_locale') || 'zh'
  );

  useEffect(() => {
    localStorage.setItem('emotional_chat_locale', locale);
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  }, [locale]);

  const value = useMemo(
    () => ({
      locale,
      setLocale,
      toggleLocale: () =>
        setLocale((current) => (current === 'zh' ? 'en' : 'zh')),
      t: (key) => MESSAGES[locale]?.[key] || MESSAGES.zh[key] || key,
    }),
    [locale]
  );

  return (
    <LocaleContext.Provider value={value}>
      {children}
    </LocaleContext.Provider>
  );
};

export const useLocale = () => {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error('useLocale must be used within LocaleProvider');
  }
  return context;
};
