import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ExternalLink,
  MessageCircle,
  Newspaper,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import styled from 'styled-components';
import ChatAPI from '../services/ChatAPI';

type NewsArticle = {
  title: string;
  description: string;
  url: string;
  published_at: string;
  source: string;
};

type NewsResponse = {
  category: string;
  category_label: string;
  count: number;
  articles: NewsArticle[];
  source: string;
  fetched_at: string;
  cached: boolean;
  stale: boolean;
  warning: string;
};

type NewsPanelProps = {
  isOpen: boolean;
  onClose: () => void;
  onAskAboutNews?: (article: NewsArticle) => void;
};

const CATEGORIES = [
  { key: 'general', label: '综合' },
  { key: 'technology', label: '科技' },
  { key: 'health', label: '健康' },
  { key: 'entertainment', label: '娱乐' },
  { key: 'science', label: '科学' },
];

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 920;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.5);
  backdrop-filter: blur(7px);
`;

const Panel = styled(motion.section)`
  width: min(820px, 100%);
  max-height: min(84vh, 860px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 20px;
  box-shadow: 0 28px 80px rgba(15, 23, 42, 0.28);
`;

const Header = styled.header`
  flex: 0 0 auto;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  padding: 22px 24px 16px;
`;

const TitleGroup = styled.div`
  min-width: 0;
  display: flex;
  gap: 13px;

  h2 {
    margin: 0;
    font-size: 21px;
    line-height: 1.2;
    letter-spacing: -0.025em;
  }

  p {
    max-width: 60ch;
    margin: 6px 0 0;
    color: var(--text-secondary);
    font-size: 12px;
    line-height: 1.6;
  }
`;

const Mark = styled.div`
  width: 38px;
  height: 38px;
  flex: 0 0 38px;
  display: grid;
  place-items: center;
  color: var(--accent-primary);
  background: var(--accent-soft);
  border: 1px solid color-mix(in srgb, var(--accent-primary) 20%, transparent);
  border-radius: 12px;
`;

const HeaderActions = styled.div`
  display: flex;
  gap: 6px;
`;

const IconButton = styled.button`
  width: 34px;
  height: 34px;
  display: inline-grid;
  place-items: center;
  padding: 0;
  color: var(--text-secondary);
  background: transparent;
  border: 0;
  border-radius: 9px;
  cursor: pointer;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-primary);
    outline-offset: 2px;
  }

  &:disabled {
    cursor: wait;
    opacity: 0.55;
  }
`;

const CategoryBar = styled.nav`
  flex: 0 0 auto;
  min-height: 48px;
  display: flex;
  gap: 6px;
  padding: 0 24px 16px;
  overflow-x: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  button {
    min-width: 58px;
    height: 32px;
    padding: 0 13px;
    flex: 0 0 auto;
    color: var(--text-secondary);
    background: transparent;
    border: 1px solid var(--border-default);
    border-radius: 999px;
    cursor: pointer;
    font: inherit;
    font-size: 12px;
    font-weight: 650;
  }

  button[aria-pressed='true'] {
    color: var(--accent-primary);
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent-primary) 30%, transparent);
  }

  button:focus-visible {
    outline: 2px solid var(--accent-primary);
    outline-offset: 2px;
  }
`;

const MetaBar = styled.div`
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 24px;
  color: var(--text-tertiary);
  background: var(--bg-subtle);
  border-top: 1px solid var(--border-default);
  border-bottom: 1px solid var(--border-default);
  font-size: 11px;
`;

const Warning = styled.div`
  flex: 0 0 auto;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 14px 24px 0;
  padding: 10px 12px;
  color: #92400e;
  background: color-mix(in srgb, #f59e0b 10%, var(--bg-panel));
  border: 1px solid color-mix(in srgb, #f59e0b 28%, var(--border-default));
  border-radius: 10px;
  font-size: 12px;
  line-height: 1.55;
`;

const ArticleList = styled.div`
  min-height: 0;
  flex: 1;
  padding: 0 24px 24px;
  overflow-y: auto;
`;

const Article = styled.article`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 18px;
  padding: 18px 0;
  border-bottom: 1px solid var(--border-default);

  &:last-child {
    border-bottom: 0;
  }

  @media (max-width: 620px) {
    grid-template-columns: 1fr;
    gap: 12px;
  }
`;

const ArticleBody = styled.div`
  min-width: 0;

  h3 {
    margin: 0;
    color: var(--text-primary);
    font-size: 15px;
    line-height: 1.55;
    letter-spacing: -0.01em;
  }

  p {
    max-width: 72ch;
    margin: 7px 0 0;
    color: var(--text-secondary);
    font-size: 12px;
    line-height: 1.7;
  }
`;

const ArticleMeta = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 7px 12px;
  margin-top: 10px;
  color: var(--text-tertiary);
  font-size: 10px;
`;

const ArticleActions = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 5px;
`;

const ActionLink = styled.a`
  width: 32px;
  height: 32px;
  display: inline-grid;
  place-items: center;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 9px;
  text-decoration: none;

  &:hover {
    color: var(--accent-primary);
    background: var(--accent-soft);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-primary);
    outline-offset: 2px;
  }
`;

const AskButton = styled.button`
  height: 32px;
  padding: 0 11px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--accent-primary);
  background: var(--accent-soft);
  border: 1px solid
    color-mix(in srgb, var(--accent-primary) 24%, var(--border-default));
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 650;
  white-space: nowrap;

  &:focus-visible {
    outline: 2px solid var(--accent-primary);
    outline-offset: 2px;
  }
`;

const Status = styled.div`
  min-height: 260px;
  display: grid;
  place-items: center;
  align-content: center;
  gap: 9px;
  padding: 32px 20px;
  color: var(--text-secondary);
  text-align: center;

  strong {
    color: var(--text-primary);
    font-size: 14px;
  }

  span {
    max-width: 48ch;
    font-size: 12px;
    line-height: 1.65;
  }
`;

const formatPublishedAt = (value: string) => {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
};

const describeError = (error: unknown) => {
  const detail = (error as { response?: { data?: { detail?: string } } })
    ?.response?.data?.detail;
  return typeof detail === 'string' && detail
    ? detail
    : '新闻加载失败，请稍后重试。';
};

export default function NewsPanel({
  isOpen,
  onClose,
  onAskAboutNews,
}: NewsPanelProps) {
  const [activeCategory, setActiveCategory] = useState('general');
  const [news, setNews] = useState<NewsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestSequence = useRef(0);

  const loadNews = useCallback(
    async (category: string, refresh = false) => {
      const requestId = ++requestSequence.current;
      setLoading(true);
      setError('');
      if (!refresh) {
        setNews(null);
      }
      try {
        const result = await ChatAPI.getNews(category, 8, refresh);
        if (requestId === requestSequence.current) {
          setNews(result);
        }
      } catch (loadError) {
        if (requestId === requestSequence.current) {
          setError(describeError(loadError));
        }
      } finally {
        if (requestId === requestSequence.current) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!isOpen) return;
    loadNews(activeCategory);
  }, [activeCategory, isOpen, loadNews]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <Overlay
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <Panel
            role="dialog"
            aria-modal="true"
            aria-labelledby="news-panel-title"
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.99 }}
            transition={{ duration: 0.18 }}
          >
            <Header>
              <TitleGroup>
                <Mark>
                  <Newspaper size={19} />
                </Mark>
                <div>
                  <h2 id="news-panel-title">今日资讯</h2>
                  <p>
                    浏览公开新闻标题和摘要，再选择感兴趣的内容继续询问心屿。
                  </p>
                </div>
              </TitleGroup>
              <HeaderActions>
                <IconButton
                  type="button"
                  aria-label="刷新新闻"
                  title="刷新新闻"
                  disabled={loading}
                  onClick={() => loadNews(activeCategory, true)}
                >
                  <RefreshCw size={15} />
                </IconButton>
                <IconButton
                  type="button"
                  aria-label="关闭新闻"
                  title="关闭"
                  onClick={onClose}
                >
                  <X size={16} />
                </IconButton>
              </HeaderActions>
            </Header>

            <CategoryBar aria-label="新闻分类">
              {CATEGORIES.map((category) => (
                <button
                  key={category.key}
                  type="button"
                  aria-pressed={activeCategory === category.key}
                  onClick={() => setActiveCategory(category.key)}
                >
                  {category.label}
                </button>
              ))}
            </CategoryBar>

            <MetaBar>
              <span>
                {news?.source ? `来源：${news.source}` : '公开新闻源'}
              </span>
              <span>
                {news?.cached
                  ? news.stale
                    ? '缓存内容'
                    : '刚刚更新'
                  : loading
                    ? '正在获取'
                    : '实时资讯'}
              </span>
            </MetaBar>

            {(news?.warning || error) && news && (
              <Warning role="status">
                <AlertCircle size={14} />
                <span>{news.warning || error}</span>
              </Warning>
            )}

            <ArticleList>
              {loading && !news ? (
                <Status role="status">
                  <Sparkles size={24} />
                  <strong>正在整理最新资讯</strong>
                  <span>从已配置的新闻服务和 RSS 源获取内容。</span>
                </Status>
              ) : error && !news ? (
                <Status role="alert">
                  <AlertCircle size={24} />
                  <strong>暂时无法加载新闻</strong>
                  <span>{error}</span>
                  <AskButton
                    type="button"
                    onClick={() => loadNews(activeCategory, true)}
                  >
                    <RefreshCw size={12} />
                    重新加载
                  </AskButton>
                </Status>
              ) : news?.articles?.length ? (
                news.articles.map((article, index) => (
                  <Article key={`${article.title}-${index}`}>
                    <ArticleBody>
                      <h3>{article.title}</h3>
                      {article.description && <p>{article.description}</p>}
                      <ArticleMeta>
                        <span>{article.source}</span>
                        {article.published_at && (
                          <span>{formatPublishedAt(article.published_at)}</span>
                        )}
                        <span>仅作资讯展示</span>
                      </ArticleMeta>
                    </ArticleBody>
                    <ArticleActions>
                      {onAskAboutNews && (
                        <AskButton
                          type="button"
                          onClick={() => onAskAboutNews(article)}
                        >
                          <MessageCircle size={12} />
                          问心屿
                        </AskButton>
                      )}
                      {article.url && (
                        <ActionLink
                          href={article.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`打开原文：${article.title}`}
                          title="打开原文"
                        >
                          <ExternalLink size={14} />
                        </ActionLink>
                      )}
                    </ArticleActions>
                  </Article>
                ))
              ) : (
                <Status>
                  <Newspaper size={24} />
                  <strong>暂时没有内容</strong>
                  <span>可以切换分类或稍后刷新。</span>
                </Status>
              )}
            </ArticleList>
          </Panel>
        </Overlay>
      )}
    </AnimatePresence>
  );
}
