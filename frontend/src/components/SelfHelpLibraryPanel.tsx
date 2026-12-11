import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import {
  Bookmark,
  Check,
  Heart,
  Pause,
  Play,
  Star,
  TrendingUp,
  Volume2,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';

const Filters = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;

  button {
    height: 30px;
    padding: 0 10px;
    color: var(--text-secondary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 999px;
    cursor: pointer;
    font: inherit;
    font-size: 10px;
    font-weight: 650;
  }

  button.active {
    color: #fff;
    background: var(--accent-primary);
    border-color: var(--accent-primary);
  }
`;

const Layout = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 12px;

  @media (max-width: 760px) {
    grid-template-columns: 1fr;
  }
`;

const Cards = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }
`;

const Card = styled.article`
  padding: 14px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 12px;

  h3 {
    margin: 8px 0 0;
    font-size: 14px;
  }

  p {
    margin: 6px 0 0;
    color: var(--text-secondary);
    font-size: 10px;
    line-height: 1.55;
  }
`;

const PracticeActions = styled.div`
  display: flex;
  align-items: center;
  gap: 9px;
  margin-top: 11px;
  padding-top: 10px;
  border-top: 1px solid var(--border-default);
`;

const PracticeCount = styled.span`
  color: var(--text-tertiary);
  font-size: 10px;
`;

const CardTop = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--text-tertiary);
  font-size: 9px;
`;

const IconButton = styled.button`
  min-height: 30px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: ${(props) => (props.$active ? 'var(--accent-primary)' : 'var(--text-secondary)')};
  background: ${(props) => (props.$active ? 'var(--accent-soft)' : 'var(--bg-panel)')};
  border: 1px solid var(--border-default);
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 9px;
  font-weight: 650;

  &:hover {
    color: var(--accent-primary);
    border-color: color-mix(
      in srgb,
      var(--accent-primary) 28%,
      var(--border-default)
    );
    background: var(--accent-soft);
  }
`;

const Player = styled.aside`
  padding: 15px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 13px;

  h3 {
    margin: 0;
    font-size: 14px;
  }
`;

const Timer = styled.div`
  width: 140px;
  height: 140px;
  margin: 18px auto;
  display: grid;
  place-items: center;
  color: var(--accent-primary);
  background: var(--bg-panel);
  border: 1px solid var(--accent-primary);
  border-radius: 50%;
  box-shadow: 0 0 0 18px var(--accent-soft);
  font-size: 28px;
  font-weight: 750;
`;

const History = styled.div`
  padding: 12px;
  margin-top: 9px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 9px;
  color: var(--text-secondary);
  font-size: 10px;
  line-height: 1.5;
`;

const ReviewCard = styled.section`
  padding: 13px;
  margin-top: 12px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 11px;

  h3 {
    margin: 0 0 9px;
    font-size: 13px;
  }

  p {
    margin: 0;
    color: var(--text-secondary);
    font-size: 10px;
    line-height: 1.6;
  }
`;

const EffectRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  gap: 8px;
  align-items: center;
  padding: 8px 0;
  color: var(--text-secondary);
  border-top: 1px solid var(--border-default);
  font-size: 10px;

  &:first-of-type {
    border-top: 0;
  }

  strong {
    overflow: hidden;
    color: var(--text-primary);
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11px;
  }

  span {
    white-space: nowrap;
  }

  @media (max-width: 520px) {
    grid-template-columns: minmax(0, 1fr) auto;

    span:last-child {
      grid-column: 2;
    }
  }
`;

const Textarea = styled.textarea`
  width: 100%;
  min-height: 90px;
  margin-top: 8px;
  padding: 8px 9px;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 8px;
  font: inherit;
  font-size: 11px;
  line-height: 1.55;
  resize: vertical;
`;

const CATEGORY_LABELS = {
  breathing: '呼吸',
  meditation: '冥想',
  sleep: '睡眠',
  exercise: '轻运动',
  grounding: '情绪稳定',
  social: '社交连接',
  journal: '情绪记录',
};

const SelfHelpLibraryPanel = ({ userId }) => {
  const { message, confirm } = useAppFeedback();
  const [library, setLibrary] = useState(null);
  const [effects, setEffects] = useState([]);
  const [category, setCategory] = useState('all');
  const [selected, setSelected] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [rating, setRating] = useState(4);
  const [helpful, setHelpful] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [journalDraft, setJournalDraft] = useState('');
  const timerRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const [libraryResult, effectResult] = await Promise.all([
        ChatAPI.getSelfHelpLibrary(),
        ChatAPI.getPracticeEffects(),
      ]);
      setLibrary(libraryResult);
      setEffects(effectResult.effects || []);
    } catch (error) {
      message.error(error.response?.data?.detail || '加载自助内容库失败。');
    }
  }, [message]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!running) return undefined;
    timerRef.current = window.setInterval(() => {
      setSeconds((value) => {
        if (value <= 1) {
          window.clearInterval(timerRef.current);
          setRunning(false);
          setCompleted(true);
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => window.clearInterval(timerRef.current);
  }, [running]);

  const effectByContent = useMemo(
    () => new Map(effects.map((item) => [item.content_id, item])),
    [effects]
  );

  const items = useMemo(
    () =>
      (library?.items || [])
        .filter(
          (item) => category === 'all' || item.category === category
        )
        .sort((left, right) => {
          const leftEffect = effectByContent.get(left.content_id);
          const rightEffect = effectByContent.get(right.content_id);
          return (
            (rightEffect?.average_rating || 0) -
              (leftEffect?.average_rating || 0) ||
            (rightEffect?.helpful_rate || 0) -
              (leftEffect?.helpful_rate || 0) ||
            (rightEffect?.practice_count || 0) -
              (leftEffect?.practice_count || 0)
          );
        }),
    [category, effectByContent, library]
  );

  const reviewedEffects = useMemo(() => {
    const titles = new Map(
      (library?.items || []).map((item) => [item.content_id, item.title])
    );
    return effects
      .filter((item) => item.practice_count > 0)
      .slice(0, 5)
      .map((item) => ({
        ...item,
        title: titles.get(item.content_id) || item.content_id,
      }));
  }, [effects, library]);

  const openItem = (item) => {
    window.speechSynthesis?.cancel();
    setSelected(item);
    setSeconds(item.duration_seconds || 0);
    setRunning(false);
    setCompleted(false);
    setRating(4);
    setHelpful(true);
    setFeedback('');
    setJournalDraft(item.journal_template || '');
  };

  const start = () => {
    if (!selected) return;
    if (selected.media_type === 'guided_audio') {
      const utterance = new SpeechSynthesisUtterance(
        selected.instructions.join('。')
      );
      utterance.lang = 'zh-CN';
      utterance.rate = 0.9;
      window.speechSynthesis?.cancel();
      window.speechSynthesis?.speak(utterance);
    }
    setCompleted(false);
    setRunning(true);
  };

  const toggleFavorite = async (item) => {
    if (item.favorite) {
      const accepted = await confirm({
        title: '取消收藏这项练习？',
        content: '练习内容不会被删除，只会从收藏中移除。',
        okText: '取消收藏',
        danger: true,
      });
      if (!accepted) return;
    }
    try {
      const result = await ChatAPI.toggleSelfHelpFavorite(item.content_id);
      setLibrary((current) => ({
        ...current,
        items: current.items.map((entry) =>
          entry.content_id === item.content_id
            ? { ...entry, favorite: result.favorite }
            : entry
        ),
      }));
    } catch (error) {
      message.error(error.response?.data?.detail || '更新收藏失败。');
    }
  };

  const saveJournal = async () => {
    if (!journalDraft.trim()) return;
    await ChatAPI.createMoodJournal({
      mood: '平静',
      intensity: 5,
      note: journalDraft,
      tags: ['自助模板'],
    });
    message.success('已保存为心情日记。');
    await load();
  };

  const savePractice = async () => {
    if (!selected) return;
    try {
      await ChatAPI.recordSelfHelpPractice(selected.content_id, {
        duration_seconds: selected.duration_seconds - seconds,
        completed: true,
        rating,
        helpful,
        feedback,
      });
      message.success('练习记录已保存。');
      setCompleted(false);
      await load();
    } catch (error) {
      message.error(error.response?.data?.detail || '保存练习反馈失败。');
    }
  };

  return (
    <Layout>
      <div>
        <Filters>
          <button
            type="button"
            className={category === 'all' ? 'active' : ''}
            onClick={() => setCategory('all')}
          >
            全部
          </button>
          {(library?.categories || []).map((value) => (
            <button
              key={value}
              type="button"
              className={category === value ? 'active' : ''}
              onClick={() => setCategory(value)}
            >
              {CATEGORY_LABELS[value] || value}
            </button>
          ))}
        </Filters>
        <Cards>
          {items.map((item) => (
            <Card key={item.content_id}>
              <CardTop>
                <span>
                  {CATEGORY_LABELS[item.category] || item.category} ·{' '}
                  {Math.round(item.duration_seconds / 60)} 分钟
                </span>
                <IconButton
                  type="button"
                  $active={item.favorite}
                  onClick={() => toggleFavorite(item)}
                >
                  <Bookmark size={11} fill={item.favorite ? 'currentColor' : 'none'} />
                  {item.favorite ? '已收藏' : '收藏'}
                </IconButton>
              </CardTop>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
              <PracticeActions>
                <IconButton type="button" onClick={() => openItem(item)}>
                  <Play size={10} /> 打开
                </IconButton>
                <PracticeCount>已练 {item.history.count} 次</PracticeCount>
              </PracticeActions>
            </Card>
          ))}
        </Cards>
        <ReviewCard>
          <h3><TrendingUp size={12} /> 练习效果回顾</h3>
          {reviewedEffects.length === 0 ? (
            <p>
              完成练习并记录感受后，这里会优先展示对你更有效的练习。
            </p>
          ) : (
            reviewedEffects.map((item) => (
              <EffectRow key={item.content_id}>
                <strong>{item.title}</strong>
                <span>
                  {item.average_rating
                    ? `${item.average_rating}/5 分`
                    : '未评分'}
                </span>
                <span>
                  {Math.round((item.helpful_rate || 0) * 100)}% 有帮助 ·{' '}
                  {item.practice_count} 次
                </span>
              </EffectRow>
            ))
          )}
        </ReviewCard>
        {library?.recent_records?.length > 0 && (
          <Card style={{ marginTop: 12 }}>
            <h3>最近练习</h3>
            {library.recent_records.slice(0, 6).map((record) => (
              <History key={record.record_id}>
                {record.content_title} · {Math.round(record.duration_seconds / 60)} 分钟 ·{' '}
                {record.rating ? `${record.rating}/5` : '未评分'} ·{' '}
                {new Date(record.created_at).toLocaleString()}
              </History>
            ))}
          </Card>
        )}
      </div>
      <Player>
        {!selected ? (
          <p>选择一项练习后开始计时、引导音频、收藏或记录效果。</p>
        ) : (
          <>
            <h3>{selected.title}</h3>
            <p>{selected.description}</p>
            <Timer>
              {Math.floor(seconds / 60)}:
              {String(seconds % 60).padStart(2, '0')}
            </Timer>
            {selected.media_type !== 'journal' && (
              <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
                <IconButton type="button" onClick={() => setRunning((value) => !value)}>
                  {running ? <Pause size={11} /> : <Play size={11} />}
                  {running ? '暂停' : '开始'}
                </IconButton>
                {selected.media_type === 'guided_audio' && (
                  <IconButton type="button" onClick={start}>
                    <Volume2 size={11} /> 重新播放引导
                  </IconButton>
                )}
              </div>
            )}
            {selected.instructions.map((item) => (
              <p key={item}>• {item}</p>
            ))}
            {selected.media_type === 'journal' && (
              <>
                <Textarea
                  value={journalDraft}
                  onChange={(event) => setJournalDraft(event.target.value)}
                />
                <IconButton type="button" onClick={saveJournal}>
                  <Check size={11} /> 保存心情日记
                </IconButton>
              </>
            )}
            {completed && selected.media_type !== 'journal' && (
              <History>
                <strong>练习完成，记录一下效果：</strong>
                <div style={{ marginTop: 6 }}>
                  {[1, 2, 3, 4, 5].map((value) => (
                    <IconButton
                      key={value}
                      type="button"
                      $active={rating >= value}
                      onClick={() => setRating(value)}
                    >
                      <Star size={10} fill={rating >= value ? 'currentColor' : 'none'} />
                    </IconButton>
                  ))}
                </div>
                <Textarea
                  value={feedback}
                  onChange={(event) => setFeedback(event.target.value)}
                  placeholder="练习后的感受或困难"
                />
                <IconButton type="button" $active={helpful} onClick={() => setHelpful((value) => !value)}>
                  <Heart size={10} fill={helpful ? 'currentColor' : 'none'} />
                  {helpful ? '有帮助' : '暂无帮助'}
                </IconButton>
                <IconButton type="button" onClick={savePractice}>
                  <Check size={10} /> 保存效果
                </IconButton>
              </History>
            )}
          </>
        )}
      </Player>
    </Layout>
  );
};

export default SelfHelpLibraryPanel;
