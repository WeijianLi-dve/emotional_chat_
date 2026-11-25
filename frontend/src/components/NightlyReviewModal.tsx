import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { ArrowRight, MoonStar, Sparkles, X } from 'lucide-react';
import styled from 'styled-components';
import ChatAPI from '../services/ChatAPI';
import { emotionLabels } from '../constants/emotions';
import { buildTopicGroups } from '../utils/conversationTopics';

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 4100;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.48);
  backdrop-filter: blur(5px);
`;

const Panel = styled(motion.section)`
  width: min(620px, 100%);
  max-height: min(760px, calc(100vh - 40px));
  overflow-y: auto;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 20px;
  box-shadow: 0 28px 90px rgba(15, 23, 42, 0.28);
`;

const Header = styled.header`
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) 32px;
  gap: 13px;
  align-items: start;
  padding: 22px 22px 17px;
  border-bottom: 1px solid var(--border-default);

  .mark {
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    color: #fff;
    background: linear-gradient(145deg, #5967c9, #7c5fb4);
    border-radius: 14px;
  }

  h2 {
    margin: 0 0 5px;
    font-size: 18px;
    letter-spacing: -0.2px;
  }

  p {
    margin: 0;
    color: var(--text-secondary);
    font-size: 12px;
    line-height: 1.6;
  }

  button {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    color: var(--text-tertiary);
    background: transparent;
    border: 0;
    border-radius: 8px;
    cursor: pointer;
  }
`;

const Body = styled.div`
  display: grid;
  gap: 12px;
  padding: 18px 22px 22px;
`;

const Lead = styled.div`
  padding: 15px;
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--accent-primary) 8%, var(--bg-subtle)),
    var(--bg-subtle)
  );
  border: 1px solid var(--border-default);
  border-radius: 14px;

  strong {
    font-size: 14px;
    line-height: 1.55;
  }

  p {
    margin: 7px 0 0;
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.65;
  }
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 520px) {
    grid-template-columns: 1fr;
  }
`;

const Card = styled.div`
  padding: 13px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 12px;

  h3 {
    margin: 0 0 7px;
    color: var(--text-tertiary);
    font-size: 9px;
    font-weight: 750;
    letter-spacing: 0.07em;
    text-transform: uppercase;
  }

  p,
  li {
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.6;
  }

  ul {
    margin: 0;
    padding-left: 17px;
  }
`;

const Footnote = styled.p`
  margin: 0;
  color: var(--text-tertiary);
  font-size: 9px;
  line-height: 1.55;
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 3px;

  button {
    min-height: 37px;
    padding: 0 13px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-secondary);
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
    border-radius: 9px;
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 650;
  }

  button:last-child {
    color: #fff;
    background: var(--accent-primary);
    border-color: var(--accent-primary);
  }
`;

const sameLocalDay = (value) => {
  const date = value ? new Date(value) : null;
  const now = new Date();
  return (
    date &&
    !Number.isNaN(date.getTime()) &&
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
};

const NightlyReviewModal = ({
  open,
  onClose,
  userId,
  sessionId,
  messages = [],
  onContinue,
}) => {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !sessionId) {
      setSummary(null);
      return undefined;
    }
    let active = true;
    setLoading(true);
    ChatAPI.getSessionSummary(sessionId)
      .then((result) => active && setSummary(result))
      .catch(() => active && setSummary(null))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [open, sessionId]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const todayMessages = useMemo(
    () => messages.filter((item) => sameLocalDay(item.timestamp)),
    [messages]
  );
  const todayUserMessages = todayMessages.filter(
    (item) => item.role === 'user' && item.content?.trim()
  );
  const topics = useMemo(
    () => buildTopicGroups(todayMessages).slice(0, 4),
    [todayMessages]
  );
  const emotionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    todayUserMessages.forEach((item) => {
      if (item.emotion && !['neutral', 'calm'].includes(item.emotion)) {
        counts[item.emotion] = (counts[item.emotion] || 0) + 1;
      }
    });
    return Object.entries(counts)
      .sort((left, right) => right[1] - left[1])
      .slice(0, 3);
  }, [todayUserMessages]);

  const closeForToday = () => {
    const today = new Date().toISOString().slice(0, 10);
    try {
      window.localStorage.setItem(
        `xinyu_nightly_review:${userId}:${today}`,
        'seen'
      );
    } catch {
      // A review can still be closed when storage is unavailable.
    }
    onClose?.();
  };

  const leadingEmotion = emotionCounts[0]?.[0] || 'calm';
  const nextStep =
    leadingEmotion === 'anxious'
      ? '睡前只做三次缓慢呼气，不要求自己立刻放松。'
      : leadingEmotion === 'lonely'
        ? '如果愿意，给一个信任的人发一句“今天想和你说说话”。'
        : '把今天最想留下的一句话写成一句，不需要总结完整的一天。';

  return createPortal(
    <AnimatePresence>
      {open && (
        <Overlay
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeForToday();
          }}
        >
          <Panel
            role="dialog"
            aria-modal="true"
            aria-label="一分钟晚间回顾"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <Header>
              <div className="mark"><MoonStar size={22} /></div>
              <div>
                <h2>一分钟晚间回顾</h2>
                <p>只整理今天值得带走的内容，不评价你过得好不好。</p>
              </div>
              <button type="button" onClick={closeForToday} aria-label="跳过今晚回顾">
                <X size={18} />
              </button>
            </Header>
            <Body>
              <Lead>
                <strong>
                  {todayUserMessages.length
                    ? `今天你留下了 ${todayUserMessages.length} 条表达。`
                    : '今天还没有足够的新消息生成回顾。'}
                </strong>
                <p>
                  {loading
                    ? '正在整理今天的对话线索…'
                    : summary?.summary ||
                      '有些感受不需要被完整解释。留下一点线索，明天也能接着照顾自己。'}
                </p>
              </Lead>
              <Grid>
                <Card>
                  <h3>今天聊到的主题</h3>
                  {topics.length ? (
                    <ul>
                      {topics.map((topic) => (
                        <li key={topic.id}>
                          {topic.label} · {topic.messages.length} 条消息
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>今天还没有可归纳的主题。</p>
                  )}
                </Card>
                <Card>
                  <h3>情绪线索</h3>
                  <p>
                    {emotionCounts.length
                      ? emotionCounts
                          .map(
                            ([emotion, count]) =>
                              `${emotionLabels[emotion] || emotion} × ${count}`
                          )
                          .join(' · ')
                      : '今天更多是平静或尚未标记的片刻。'}
                  </p>
                </Card>
                <Card>
                  <h3>今天值得留下</h3>
                  <p>
                    {todayUserMessages.at(-1)?.content?.slice(0, 140) ||
                      '哪怕只是回来看看自己，也算一次有意义的停靠。'}
                  </p>
                </Card>
                <Card>
                  <h3>送给今晚的一小步</h3>
                  <p>{nextStep}</p>
                </Card>
              </Grid>
              <Footnote>
                这是基于使用记录的自动整理，不是情绪诊断，也不会替代专业支持。
              </Footnote>
              <Actions>
                <button type="button" onClick={closeForToday}>
                  今晚先到这里
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeForToday();
                    onContinue?.('我想用一句话记下今天：');
                  }}
                >
                  <Sparkles size={13} /> 写一句今天 <ArrowRight size={13} />
                </button>
              </Actions>
            </Body>
          </Panel>
        </Overlay>
      )}
    </AnimatePresence>,
    document.body
  );
};

export default NightlyReviewModal;
