import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import {
  Activity,
  BookOpen,
  CalendarClock,
  Check,
  Clock3,
  HeartPulse,
  Moon,
  Pause,
  Play,
  Sparkles,
  Wind,
  X,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import GrowthArchivePanel from './GrowthArchivePanel';
import AdaptiveCoachPanel from './AdaptiveCoachPanel';
import SelfHelpLibraryPanel from './SelfHelpLibraryPanel';

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 3600;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.48);
  backdrop-filter: blur(6px);
`;

const Panel = styled(motion.section)`
  width: min(900px, 100%);
  max-height: min(86vh, 820px);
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
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 22px;
  border-bottom: 1px solid var(--border-default);
`;

const HeaderMain = styled.div`
  display: flex;
  align-items: center;
  gap: 11px;

  .mark {
    width: 40px;
    height: 40px;
    flex: 0 0 40px;
    display: grid;
    place-items: center;
    color: var(--accent-primary);
    background: var(--accent-soft);
    border: 1px solid
      color-mix(in srgb, var(--accent-primary) 18%, var(--border-default));
    border-radius: 12px;
  }

  h2 {
    margin: 0;
    font-size: 19px;
  }

  p {
    margin: 4px 0 0;
    color: var(--text-secondary);
    font-size: 11px;
  }
`;

const Close = styled.button`
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  color: var(--text-tertiary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 10px;
  cursor: pointer;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }
`;

const Tabs = styled.div`
  height: 56px;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 0 18px;
  overflow-x: auto;
  overflow-y: hidden;
  background: var(--bg-subtle);
  border-bottom: 1px solid var(--border-default);
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  -ms-overflow-style: none;

  &::-webkit-scrollbar {
    display: none;
    width: 0;
    height: 0;
  }

  button {
    min-width: max-content;
    height: 36px;
    padding: 0 12px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-secondary);
    background: transparent;
    border: 1px solid transparent;
    border-radius: 9px;
    cursor: pointer;
    font: inherit;
    font-size: 12px;
    font-weight: 650;
  }

  button.active {
    color: var(--text-primary);
    background: var(--bg-panel);
    border-color: var(--border-default);
    box-shadow: 0 1px 5px rgba(15, 23, 42, 0.08);

    svg {
      color: var(--accent-primary);
    }
  }
`;

const Body = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 20px 22px 26px;
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 700px) {
    grid-template-columns: 1fr;
  }
`;

const Card = styled.article`
  padding: 16px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 14px;

  h3 {
    margin: 9px 0 0;
    font-size: 15px;
  }

  p {
    margin: 7px 0 0;
    color: var(--text-secondary);
    font-size: 12px;
    line-height: 1.6;
  }
`;

const StatGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 14px;

  @media (max-width: 700px) {
    grid-template-columns: repeat(2, 1fr);
  }
`;

const Stat = styled.div`
  padding: 13px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 12px;

  span {
    color: var(--text-tertiary);
    font-size: 10px;
  }

  strong {
    display: block;
    margin-top: 5px;
    font-size: 20px;
  }
`;

const TrendRow = styled.div`
  display: grid;
  grid-template-columns: 76px minmax(140px, 1fr) minmax(120px, 150px);
  gap: 12px;
  align-items: center;
  margin-top: 9px;
  color: var(--text-secondary);
  font-size: 11px;

  @media (max-width: 620px) {
    grid-template-columns: 68px minmax(0, 1fr);
    row-gap: 6px;
  }
`;

const BarTrack = styled.div`
  min-width: 0;
  height: 8px;
  overflow: hidden;
  background: var(--border-default);
  border-radius: 999px;
`;

const Bar = styled.div`
  width: ${(props) => `${Math.max(0, props.$value || 0)}%`};
  height: 100%;
  background: linear-gradient(90deg, #60a5fa, #2563eb);
  border-radius: inherit;
`;

const TrendValue = styled.div`
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 7px;
  white-space: nowrap;

  strong {
    color: var(--text-secondary);
    font-size: 11px;
    font-weight: 650;
  }

  span {
    padding: 2px 7px;
    color: var(--accent-primary);
    background: var(--accent-soft);
    border-radius: 999px;
    font-size: 9px;
    font-weight: 700;
  }

  @media (max-width: 620px) {
    grid-column: 2;
    justify-content: flex-start;
    margin-top: -3px;
  }
`;

const ActionButton = styled.button`
  min-height: 34px;
  padding: 0 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--text-secondary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 650;

  &:disabled {
    opacity: 0.55;
    cursor: wait;
  }
`;

const ExerciseStage = styled.div`
  min-height: 310px;
  display: grid;
  place-items: center;
  padding: 24px;
  text-align: center;
  background:
    radial-gradient(circle at center, var(--accent-soft), transparent 64%),
    var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 18px;
`;

const BreathCircle = styled(motion.div)`
  width: 160px;
  height: 160px;
  display: grid;
  place-items: center;
  color: var(--accent-primary);
  background: var(--bg-panel);
  border: 1px solid var(--accent-primary);
  border-radius: 50%;
  box-shadow: 0 0 0 22px var(--accent-soft);
  font-size: 30px;
  font-weight: 760;
`;

const PLAN_TEMPLATES = [
  {
    title: '稳定睡前节律',
    goal: '每天记录入睡时间，并在固定时间开始睡前缓冲。',
    motivation: '先照顾睡眠，再逐步增加白天活动。',
    weekly_target: 5,
    icon: <Moon size={18} />,
  },
  {
    title: '三次轻量活动',
    goal: '每周选择三次散步、拉伸或轻运动，每次 10-20 分钟。',
    motivation: '用低门槛活动建立掌控感。',
    weekly_target: 3,
    icon: <Activity size={18} />,
  },
  {
    title: '每日一分钟呼吸',
    goal: '在压力升高时完成一分钟缓慢呼吸。',
    motivation: '短时练习比等待完整空闲更容易坚持。',
    weekly_target: 7,
    icon: <Wind size={18} />,
  },
  {
    title: '联系一个可信任的人',
    goal: '本周主动联系一次可信任的人，并记录感受。',
    motivation: '现实支持是情绪恢复的重要资源。',
    weekly_target: 1,
    icon: <HeartPulse size={18} />,
  },
];

const EXERCISES = [
  {
    id: 'breathing',
    title: '4-6 缓慢呼吸',
    description: '吸气 4 秒，呼气 6 秒。感到头晕时恢复自然呼吸。',
    seconds: 180,
  },
  {
    id: 'grounding',
    title: '5-4-3-2-1 感官着陆',
    description: '依次说出 5 个看到、4 个触摸到、3 个听到、2 个闻到和 1 个尝到的事物。',
    seconds: 240,
  },
  {
    id: 'stretch',
    title: '肩颈舒展',
    description: '动作保持轻柔，不追求幅度。疼痛时立即停止。',
    seconds: 120,
  },
];

const TREND_LABELS = {
  improving: '改善',
  declining: '下降',
  stable: '稳定',
  baseline: '基线',
};

const trendLabel = (value) => TREND_LABELS[value] || value || '基线';

const WellnessStudio = ({
  isOpen,
  onClose,
  userId,
  initialTab = 'insights',
  initialExerciseId = '',
}) => {
  const { message } = useAppFeedback();
  const [activeTab, setActiveTab] = useState('insights');
  const [trend, setTrend] = useState(null);
  const [dueReminders, setDueReminders] = useState([]);
  const [reminderStats, setReminderStats] = useState(null);
  const [selectedExercise, setSelectedExercise] = useState(EXERCISES[0]);
  const [exerciseSeconds, setExerciseSeconds] = useState(EXERCISES[0].seconds);
  const [exerciseRunning, setExerciseRunning] = useState(false);
  const [busy, setBusy] = useState('');
  const timerRef = useRef(null);
  const bodyRef = useRef(null);

  const load = useCallback(async () => {
    if (!isOpen) return;
    try {
      const [trendResult, dueResult, statsResult] = await Promise.all([
        ChatAPI.getGrowthLongTermTrends('month', 6),
        ChatAPI.getDueGrowthReminders(),
        ChatAPI.getGrowthReminderStats(30),
      ]);
      setTrend(trendResult);
      setDueReminders(dueResult.reminders || []);
      setReminderStats(statsResult);
    } catch (error) {
      message.error(error.response?.data?.detail || '加载身心工作台失败。');
    }
  }, [isOpen, message]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!isOpen) return;
    if (initialTab) setActiveTab(initialTab);
    const exercise = EXERCISES.find((item) => item.id === initialExerciseId);
    if (exercise) {
      setSelectedExercise(exercise);
      setExerciseSeconds(exercise.seconds);
      setExerciseRunning(false);
    }
  }, [initialExerciseId, initialTab, isOpen]);

  useEffect(() => {
    if (isOpen && bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [activeTab, isOpen]);

  useEffect(() => {
    if (!exerciseRunning) return undefined;
    timerRef.current = window.setInterval(() => {
      setExerciseSeconds((seconds) => {
        if (seconds <= 1) {
          window.clearInterval(timerRef.current);
          setExerciseRunning(false);
          return 0;
        }
        return seconds - 1;
      });
    }, 1000);
    return () => window.clearInterval(timerRef.current);
  }, [exerciseRunning]);

  const latest = trend?.periods?.[trend.periods.length - 1];
  const maxRecords = useMemo(
    () => Math.max(1, ...(trend?.periods || []).map((item) => item.records || 0)),
    [trend]
  );

  const createTemplate = async (template) => {
    setBusy(template.title);
    try {
      await ChatAPI.createGrowthPlan({
        title: template.title,
        goal: template.goal,
        motivation: template.motivation,
        weekly_target: template.weekly_target,
        target_date: null,
      });
      message.success(`已创建计划“${template.title}”。`);
    } catch (error) {
      message.error(error.response?.data?.detail || '创建计划模板失败。');
    } finally {
      setBusy('');
    }
  };

  const startExercise = (exercise) => {
    window.clearInterval(timerRef.current);
    setSelectedExercise(exercise);
    setExerciseSeconds(exercise.seconds);
    setExerciseRunning(true);
  };

  const snooze = async (reminderId, minutes) => {
    await ChatAPI.snoozeGrowthReminder(reminderId, minutes);
    message.success('提醒已延后。');
    await load();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <Overlay
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <Panel
            role="dialog"
            aria-modal="true"
            aria-label="身心工作台"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.99 }}
          >
            <Header>
              <HeaderMain>
                <div className="mark"><HeartPulse size={20} /></div>
                <div>
                  <h2>身心工作台</h2>
                  <p>情绪洞察、成长模板、练习与提醒</p>
                </div>
              </HeaderMain>
              <Close type="button" onClick={onClose} aria-label="关闭身心工作台">
                <X size={18} />
              </Close>
            </Header>
            <Tabs role="tablist">
              {[
                ['insights', '情绪洞察', <Activity size={13} />],
                ['archive', '成长档案', <BookOpen size={13} />],
                ['coach', '自适应教练', <HeartPulse size={13} />],
                ['templates', '计划模板', <Sparkles size={13} />],
                ['exercises', '快速练习', <Wind size={13} />],
                ['library', '自助内容库', <BookOpen size={13} />],
                ['reminders', '提醒中心', <CalendarClock size={13} />],
              ].map(([rawId, label, icon]) => {
                const id = String(rawId);
                return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === id}
                  className={activeTab === id ? 'active' : ''}
                  onClick={() => setActiveTab(id)}
                >
                  {icon}
                  {label}
                </button>
                );
              })}
            </Tabs>
            <Body ref={bodyRef}>
              {activeTab === 'insights' && (
                <>
                  <StatGrid>
                    <Stat><span>最新周期</span><strong>{latest?.period || '—'}</strong></Stat>
                    <Stat><span>记录数</span><strong>{latest?.records || 0}</strong></Stat>
                    <Stat><span>平均强度</span><strong>{latest?.average_intensity || 0}/10</strong></Stat>
                    <Stat><span>状态变化</span><strong>{trendLabel(trend?.trend)}</strong></Stat>
                  </StatGrid>
                  <Card>
                    <h3>近六个月记录与趋势</h3>
                    {(trend?.periods || []).map((period) => (
                      <TrendRow key={period.period}>
                        <span>{period.period}</span>
                        <BarTrack>
                          <Bar $value={(period.records / maxRecords) * 100} />
                        </BarTrack>
                        <TrendValue>
                          <strong>{period.records} 条</strong>
                          <span>{trendLabel(period.trend)}</span>
                        </TrendValue>
                      </TrendRow>
                    ))}
                    <p>{trend?.summary || '继续记录后即可看到长期变化。'}</p>
                  </Card>
                </>
              )}
              {activeTab === 'templates' && (
                <Grid>
                  {PLAN_TEMPLATES.map((template) => (
                    <Card key={template.title}>
                      <span style={{ color: 'var(--accent-primary)' }}>{template.icon}</span>
                      <h3>{template.title}</h3>
                      <p>{template.goal}</p>
                      <ActionButton
                        type="button"
                        disabled={busy === template.title}
                        style={{ marginTop: 12 }}
                        onClick={() => createTemplate(template)}
                      >
                        <Check size={12} /> 使用模板
                      </ActionButton>
                    </Card>
                  ))}
                </Grid>
              )}
              {activeTab === 'archive' && (
                <GrowthArchivePanel userId={userId} />
              )}
              {activeTab === 'coach' && (
                <AdaptiveCoachPanel userId={userId} />
              )}
              {activeTab === 'exercises' && (
                <Grid>
                  <div>
                    {EXERCISES.map((exercise) => (
                      <Card key={exercise.id} style={{ marginBottom: 9 }}>
                        <h3 style={{ marginTop: 0 }}>{exercise.title}</h3>
                        <p>{exercise.description}</p>
                        <ActionButton
                          type="button"
                          style={{ marginTop: 10 }}
                          onClick={() => startExercise(exercise)}
                        >
                          <Play size={12} /> 开始
                        </ActionButton>
                      </Card>
                    ))}
                  </div>
                  <ExerciseStage>
                    <div>
                      <BreathCircle
                        animate={
                          exerciseRunning
                            ? { scale: [0.9, 1.08, 0.9] }
                            : { scale: 1 }
                        }
                        transition={{ duration: 10, repeat: Infinity }}
                      >
                        {Math.floor(exerciseSeconds / 60)}:
                        {String(exerciseSeconds % 60).padStart(2, '0')}
                      </BreathCircle>
                      <h3 style={{ marginTop: 22 }}>{selectedExercise.title}</h3>
                      <p style={{ maxWidth: 320, color: 'var(--text-secondary)', fontSize: 11, lineHeight: 1.6 }}>
                        {selectedExercise.description}
                      </p>
                      <ActionButton
                        type="button"
                        onClick={() => setExerciseRunning((running) => !running)}
                        disabled={exerciseSeconds === 0}
                        style={{ marginTop: 12 }}
                      >
                        {exerciseRunning ? <Pause size={12} /> : <Play size={12} />}
                        {exerciseRunning ? '暂停' : '继续'}
                      </ActionButton>
                    </div>
                  </ExerciseStage>
                </Grid>
              )}
              {activeTab === 'library' && (
                <SelfHelpLibraryPanel userId={userId} />
              )}
              {activeTab === 'reminders' && (
                <>
                  <StatGrid>
                    <Stat><span>待查看</span><strong>{dueReminders.length}</strong></Stat>
                    <Stat><span>近 30 天投递</span><strong>{reminderStats?.total || 0}</strong></Stat>
                    <Stat><span>成功</span><strong>{reminderStats?.sent || 0}</strong></Stat>
                    <Stat><span>成功率</span><strong>{Math.round((reminderStats?.success_rate || 0) * 100)}%</strong></Stat>
                  </StatGrid>
                  {dueReminders.length === 0 ? (
                    <Card><p>当前没有待查看的成长提醒。</p></Card>
                  ) : (
                    dueReminders.map((item) => (
                      <Card key={item.reminder_id} style={{ marginBottom: 9 }}>
                        <h3 style={{ marginTop: 0 }}>{item.plan_title || '成长计划'}</h3>
                        <p>现在可以记录一次进度，完成多少都可以。</p>
                        <ActionButton type="button" onClick={() => snooze(item.reminder_id, 30)}>
                          <Clock3 size={12} /> 30 分钟后提醒
                        </ActionButton>
                      </Card>
                    ))
                  )}
                </>
              )}
            </Body>
          </Panel>
        </Overlay>
      )}
    </AnimatePresence>
  );
};

export default WellnessStudio;
