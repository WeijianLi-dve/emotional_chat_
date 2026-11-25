import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import {
  BarChart3,
  Bell,
  Brain,
  Copy,
  Download,
  Ear,
  Footprints,
  HeartHandshake,
  LifeBuoy,
  ListTree,
  MessageCircle,
  Moon,
  Share2,
  ShieldCheck,
  Wind,
  X,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { SwitchControl } from './FormControls';
import {
  buildWeeklyReviewMarkdown,
  weeklyReviewFilename,
} from '../utils/reviewExport';

const MODES = [
  {
    id: 'listen',
    label: '只听我说',
    description: '少建议、少提问，优先倾听和确认感受。',
    icon: Ear,
  },
  {
    id: 'organize',
    label: '帮我梳理',
    description: '区分事实、感受、需要和可能方向。',
    icon: ListTree,
  },
  {
    id: 'action',
    label: '陪我行动',
    description: '在共情后给出一个足够小的下一步。',
    icon: Footprints,
  },
  {
    id: 'quiet',
    label: '安静陪伴',
    description: '简短、低刺激、不连续追问。',
    icon: Moon,
  },
];

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 4600;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.48);
  backdrop-filter: blur(6px);
`;

const Panel = styled(motion.section)`
  width: min(840px, calc(100vw - 32px));
  max-height: min(82vh, 740px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 16px;
  box-shadow: 0 28px 80px rgba(15, 23, 42, 0.28);
`;

const Header = styled.header`
  padding: 15px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  border-bottom: 1px solid var(--border-default);

  h2 {
    margin: 0;
    font-size: 18px;
  }

  p {
    margin: 4px 0 0;
    color: var(--text-secondary);
    font-size: 11px;
  }
`;

const HeaderMain = styled.div`
  display: flex;
  align-items: center;
  gap: 11px;

  .mark {
    width: 36px;
    height: 36px;
    flex: 0 0 36px;
    display: grid;
    place-items: center;
    color: var(--accent-primary);
    background: var(--accent-soft);
    border: 1px solid
      color-mix(in srgb, var(--accent-primary) 18%, var(--border-default));
    border-radius: 10px;
  }
`;

const Close = styled.button`
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  color: var(--text-tertiary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 8px;
  cursor: pointer;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }
`;

const Tabs = styled.div`
  height: 48px;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 0 16px;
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
    flex: 0 0 auto;
    height: 32px;
    padding: 0 11px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-secondary);
    background: transparent;
    border: 1px solid transparent;
    border-radius: 7px;
    cursor: pointer;
    font: inherit;
    font-size: 11px;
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
  padding: 17px 20px 22px;
`;

const Section = styled.section`
  & + & {
    margin-top: 16px;
    padding-top: 15px;
    border-top: 1px solid var(--border-default);
  }

  h3 {
    margin: 0 0 4px;
    font-size: 13px;
  }

  > p {
    margin: 0 0 10px;
    color: var(--text-tertiary);
    font-size: 11px;
    line-height: 1.55;
  }
`;

const ModeGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 7px;

  @media (max-width: 720px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`;

const ModeCard = styled.button`
  min-height: 96px;
  padding: 11px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  color: ${({ $active }) =>
    $active ? 'var(--accent-primary)' : 'var(--text-secondary)'};
  background: ${({ $active }) =>
    $active ? 'var(--accent-soft)' : 'var(--bg-subtle)'};
  border: 1px solid
    ${({ $active }) =>
      $active ? 'var(--accent-primary)' : 'var(--border-default)'};
  border-radius: 10px;
  cursor: pointer;
  text-align: left;
  font: inherit;

  strong {
    color: var(--text-primary);
    font-size: 12px;
  }

  span {
    color: var(--text-tertiary);
    font-size: 10px;
    line-height: 1.45;
  }
`;

const SwitchRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 11px 12px;
  margin-top: 7px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 10px;

  div {
    min-width: 0;
  }

  strong {
    display: block;
    font-size: 11px;
  }

  span {
    display: block;
    margin-top: 3px;
    color: var(--text-tertiary);
    font-size: 9px;
    line-height: 1.45;
  }

`;

const MemoryList = styled.div`
  max-height: 248px;
  display: grid;
  gap: 7px;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 3px;
  scrollbar-width: thin;
`;

const MemoryItem = styled.label`
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 10px;
  color: var(--text-secondary);
  background: ${({ $excluded }) =>
    $excluded ? 'var(--accent-soft)' : 'var(--bg-subtle)'};
  border: 1px solid
    ${({ $excluded }) =>
      $excluded ? 'var(--accent-primary)' : 'var(--border-default)'};
  border-radius: 9px;
  font-size: 10px;
  line-height: 1.5;
  cursor: pointer;

  input {
    position: relative;
    width: 17px;
    height: 17px;
    flex: 0 0 17px;
    margin-top: 2px;
    appearance: none;
    background: var(--bg-panel);
    border: 1px solid var(--text-tertiary);
    border-radius: 5px;
    cursor: pointer;
  }

  input:checked {
    background: var(--accent-primary);
    border-color: var(--accent-primary);
  }

  input:checked::after {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    content: '✓';
    color: #fff;
    font-size: 11px;
    font-weight: 800;
  }

  .memory-copy {
    min-width: 0;
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
`;

const MemoryToolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 9px;
  color: var(--text-tertiary);
  font-size: 9px;

  button {
    padding: 3px 7px;
    color: var(--accent-primary);
    background: transparent;
    border: 0;
    border-radius: 6px;
    cursor: pointer;
    font: inherit;
    font-size: 9px;
    font-weight: 700;
  }
`;

const FieldGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;

  @media (max-width: 620px) {
    grid-template-columns: 1fr;
  }
`;

const Field = styled.label`
  display: grid;
  gap: 5px;
  color: var(--text-secondary);
  font-size: 10px;
  font-weight: 650;

  input,
  select {
    width: 100%;
    height: 36px;
    padding: 0 9px;
    color: var(--text-primary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 8px;
    font: inherit;
    font-size: 11px;
  }
`;

const LimitOptions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 5px;

  button {
    min-width: 42px;
    height: 34px;
    padding: 0 9px;
    color: var(--text-secondary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 8px;
    cursor: pointer;
    font: inherit;
    font-size: 10px;
    font-weight: 650;
  }

  button[data-active='true'] {
    color: var(--accent-primary);
    background: var(--accent-soft);
    border-color: var(--accent-primary);
  }
`;

const ActionRow = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px;
  margin-top: 10px;

  button {
    min-height: 38px;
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
    transition:
      color 0.16s ease,
      background 0.16s ease,
      border-color 0.16s ease;
  }

  button:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
    border-color: var(--border-strong);
  }

  ${({ $spotlight }) =>
    $spotlight
      ? `
    button:first-child {
      color: var(--accent-primary);
      background: var(--accent-soft);
      border-color: color-mix(in srgb, var(--accent-primary) 28%, var(--border-default));
    }
  `
      : ''}

  @media (max-width: 560px) {
    grid-template-columns: 1fr;
  }
`;

const ReviewGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;

  @media (max-width: 650px) {
    grid-template-columns: repeat(2, 1fr);
  }
`;

const ReviewStat = styled.div`
  padding: 12px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 10px;

  span {
    color: var(--text-tertiary);
    font-size: 9px;
  }

  strong {
    display: block;
    margin-top: 4px;
    font-size: 18px;
  }
`;

const ExportOptions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 9px 14px;
  margin-top: 12px;
  padding: 10px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 9px;

  label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--text-secondary);
    font-size: 10px;
  }

  input {
    accent-color: var(--accent-primary);
  }
`;

const PracticeCard = styled.div`
  padding: 10px 11px;
  margin-top: 7px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 9px;

  strong {
    font-size: 11px;
  }

  p {
    margin: 4px 0 0;
    color: var(--text-tertiary);
    font-size: 10px;
  }
`;

const CompanionHubPanel = ({
  open,
  onClose,
  userId,
  conversationMode,
  onConversationModeChange,
  useLongTermMemory,
  onUseLongTermMemoryChange,
  excludedMemoryIds,
  onExcludedMemoryIdsChange,
  onOpenExercise,
  onOpenSafety,
  onOpenWellness,
  initialTab = 'conversation',
}) => {
  const { message } = useAppFeedback();
  const bodyRef = useRef(null);
  const [activeTab, setActiveTab] = useState('conversation');
  const [memories, setMemories] = useState([]);
  const [care, setCare] = useState(null);
  const [weeklyReview, setWeeklyReview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [savingCare, setSavingCare] = useState(false);
  const [reviewSections, setReviewSections] = useState({
    stats: true,
    practices: true,
    privacy: true,
  });

  const load = useCallback(async () => {
    if (!open || !userId) return;
    setLoading(true);
    try {
      const [memoryResult, careResult, reviewResult] = await Promise.all([
        ChatAPI.getUserMemories(userId, 12),
        ChatAPI.getCareSettings(),
        ChatAPI.getWeeklyHelpfulReview(),
      ]);
      setMemories(memoryResult.memories || []);
      setCare(careResult);
      setWeeklyReview(reviewResult);
    } catch (error) {
      message.error(error.response?.data?.detail || '加载陪伴设置失败。');
    } finally {
      setLoading(false);
    }
  }, [message, open, userId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (open) setActiveTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    if (open && bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [activeTab, open]);

  const updateCare = async (updates) => {
    setSavingCare(true);
    try {
      setCare(await ChatAPI.updateCareSettings(updates));
      message.success('通知设置已更新。');
    } catch (error) {
      message.error(error.response?.data?.detail || '更新通知设置失败。');
    } finally {
      setSavingCare(false);
    }
  };

  const pauseCare = async (minutes) => {
    setSavingCare(true);
    try {
      setCare(await ChatAPI.pauseCare(minutes));
      message.success(minutes ? '主动关怀已暂停。' : '已恢复提醒。');
    } catch (error) {
      message.error(error.response?.data?.detail || '暂停提醒失败。');
    } finally {
      setSavingCare(false);
    }
  };

  const toggleExcludedMemory = (memoryId) => {
    onExcludedMemoryIdsChange(
      excludedMemoryIds.includes(memoryId)
        ? excludedMemoryIds.filter((item) => item !== memoryId)
        : [...excludedMemoryIds, memoryId]
    );
  };

  const reviewMarkdown = () =>
    buildWeeklyReviewMarkdown(weeklyReview, reviewSections);

  const downloadWeeklyReview = () => {
    const content = reviewMarkdown();
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = weeklyReviewFilename(weeklyReview);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    message.success('周回顾已导出为 Markdown。');
  };

  const copyWeeklyReview = async () => {
    try {
      await navigator.clipboard.writeText(reviewMarkdown());
      message.success('已复制不含聊天原文的周回顾摘要。');
    } catch {
      message.error('复制失败，请使用“导出 Markdown”。');
    }
  };

  const shareWeeklyReview = async () => {
    const text = reviewMarkdown();
    if (navigator.share) {
      try {
        await navigator.share({
          title: '我的心屿周回顾',
          text,
        });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      message.success('当前浏览器不支持系统分享，已复制周回顾。');
    } catch {
      message.error('分享失败，请改为导出 Markdown。');
    }
  };

  if (!open) return null;

  return createPortal(
    <AnimatePresence>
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
          aria-label="陪伴设置"
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8 }}
        >
          <Header>
            <HeaderMain>
              <div className="mark"><HeartHandshake size={20} /></div>
              <div>
                <h2>陪伴设置</h2>
                <p>控制本轮怎么聊、记忆边界以及提醒节奏。</p>
              </div>
            </HeaderMain>
            <Close type="button" onClick={onClose} aria-label="关闭陪伴设置">
              <X size={18} />
            </Close>
          </Header>
          <Tabs role="tablist">
            {[
              ['conversation', '对话方式', <MessageCircle size={13} />],
              ['first-aid', '缓一缓', <LifeBuoy size={13} />],
              ['notifications', '通知与关怀', <Bell size={13} />],
              ['review', '本周帮助', <BarChart3 size={13} />],
            ].map(([rawId, label, icon]) => {
              const id = String(rawId);
              return (
              <button
                key={id}
                type="button"
                role="tab"
                className={activeTab === id ? 'active' : ''}
                aria-selected={activeTab === id}
                onClick={() => setActiveTab(id)}
              >
                {icon}
                {label}
              </button>
              );
            })}
          </Tabs>
          <Body ref={bodyRef}>
            {activeTab === 'conversation' && (
              <>
                <Section>
                  <h3>这一轮希望我怎么陪你？</h3>
                  <p>模式只影响表达方式，危机识别和安全策略始终优先。</p>
                  <ModeGrid>
                    {MODES.map((mode) => {
                      const Icon = mode.icon;
                      return (
                        <ModeCard
                          key={mode.id}
                          type="button"
                          $active={conversationMode === mode.id}
                          onClick={() => onConversationModeChange(mode.id)}
                        >
                          <Icon size={17} />
                          <strong>{mode.label}</strong>
                          <span>{mode.description}</span>
                        </ModeCard>
                      );
                    })}
                  </ModeGrid>
                </Section>
                <Section>
                  <h3>当前会话记忆权限</h3>
                  <p>这些设置只作用于当前会话，不会删除已有记忆。</p>
                  <SwitchRow>
                    <div>
                      <strong>使用长期记忆</strong>
                      <span>关闭后本轮不检索，也不会新增长期记忆。</span>
                    </div>
                    <SwitchControl
                      checked={useLongTermMemory}
                      onChange={onUseLongTermMemoryChange}
                      ariaLabel="使用长期记忆"
                    />
                  </SwitchRow>
                  {useLongTermMemory && (
                    <>
                      <MemoryToolbar>
                        <span>
                          已临时排除 {excludedMemoryIds.length} 条
                          {memories.length ? ` · 共 ${memories.length} 条` : ''}
                        </span>
                        {excludedMemoryIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onExcludedMemoryIdsChange([])}
                          >
                            全部参与本轮
                          </button>
                        )}
                      </MemoryToolbar>
                      <MemoryList style={{ marginTop: 7 }}>
                        {memories.length ? (
                          memories.map((memory) => {
                            const excluded = excludedMemoryIds.includes(memory.id);
                            return (
                              <MemoryItem key={memory.id} $excluded={excluded}>
                                <input
                                  type="checkbox"
                                  checked={excluded}
                                  onChange={() => toggleExcludedMemory(memory.id)}
                                  aria-label={`本轮不使用：${memory.summary || memory.content}`}
                                />
                                <span className="memory-copy">
                                  {memory.summary || memory.content}
                                </span>
                              </MemoryItem>
                            );
                          })
                        ) : (
                          <p style={{ color: 'var(--text-tertiary)', fontSize: 10 }}>
                            当前没有可选的长期记忆。
                          </p>
                        )}
                      </MemoryList>
                    </>
                  )}
                </Section>
                <Section>
                  <h3>现在我更需要缓一缓</h3>
                  <p>快速进入呼吸、感官着陆、安全计划或求助联系人。</p>
                  <ActionRow $spotlight>
                    <button type="button" onClick={onOpenExercise}>
                      <Wind size={12} /> 开始呼吸
                    </button>
                    <button type="button" onClick={onOpenWellness}>
                      身体扫描与练习
                    </button>
                    <button type="button" onClick={onOpenSafety}>
                      <ShieldCheck size={12} /> 安全计划与联系人
                    </button>
                  </ActionRow>
                </Section>
              </>
            )}

            {activeTab === 'notifications' && care && (
              <>
                <Section>
                  <h3>分类开关</h3>
                  <p>可分别控制主动关怀、成长提醒和周回顾。</p>
                  <SwitchRow>
                    <div>
                      <strong>主动关怀</strong>
                      <span>情绪波动后的低打扰问候。</span>
                    </div>
                    <SwitchControl
                      checked={care.enabled}
                      disabled={savingCare}
                      onChange={(enabled) => updateCare({ enabled })}
                      ariaLabel="主动关怀"
                    />
                  </SwitchRow>
                  <SwitchRow>
                    <div>
                      <strong>成长计划提醒</strong>
                      <span>按照计划时间提醒打卡。</span>
                    </div>
                    <SwitchControl
                      checked={care.growth_reminders_enabled}
                      disabled={savingCare}
                      onChange={(growth_reminders_enabled) =>
                        updateCare({ growth_reminders_enabled })
                      }
                      ariaLabel="成长计划提醒"
                    />
                  </SwitchRow>
                  <SwitchRow>
                    <div>
                      <strong>周回顾提醒</strong>
                      <span>每周提醒查看“什么对我有帮助”。</span>
                    </div>
                    <SwitchControl
                      checked={care.weekly_review_enabled}
                      disabled={savingCare}
                      onChange={(weekly_review_enabled) =>
                        updateCare({ weekly_review_enabled })
                      }
                      ariaLabel="周回顾提醒"
                    />
                  </SwitchRow>
                </Section>
                <Section>
                  <h3>免打扰与频率</h3>
                  <FieldGrid>
                    <Field>
                      免打扰开始
                      <input
                        type="time"
                        value={care.quiet_start || '22:00'}
                        onChange={(event) =>
                          updateCare({ quiet_start: event.target.value })
                        }
                      />
                    </Field>
                    <Field>
                      免打扰结束
                      <input
                        type="time"
                        value={care.quiet_end || '08:00'}
                        onChange={(event) =>
                          updateCare({ quiet_end: event.target.value })
                        }
                      />
                    </Field>
                    <Field as="div">
                      每日最多
                      <LimitOptions role="group" aria-label="每日通知上限">
                        {[0, 1, 2, 3, 5].map((value) => (
                          <button
                            key={value}
                            type="button"
                            data-active={Number(care.daily_limit) === value}
                            aria-pressed={Number(care.daily_limit) === value}
                            disabled={savingCare}
                            onClick={() => updateCare({ daily_limit: value })}
                          >
                            {value}
                          </button>
                        ))}
                      </LimitOptions>
                    </Field>
                  </FieldGrid>
                  <ActionRow $spotlight>
                    <button type="button" onClick={() => pauseCare(60)}>
                      暂停 1 小时
                    </button>
                    <button type="button" onClick={() => pauseCare(1440)}>
                      暂停今天
                    </button>
                    <button type="button" onClick={() => pauseCare(0)}>
                      恢复默认
                    </button>
                  </ActionRow>
                </Section>
              </>
            )}

            {activeTab === 'first-aid' && (
              <>
                <Section>
                  <h3>现在先让自己缓一缓</h3>
                  <p>
                    不需要完整描述发生了什么。先选择一个现在能做到的小动作。
                    如果存在立即危险，请联系当地紧急服务或可信任的人。
                  </p>
                  <ActionRow>
                    <button type="button" onClick={onOpenExercise}>
                      <Wind size={12} /> 缓慢呼吸
                    </button>
                    <button type="button" onClick={onOpenWellness}>
                      <Brain size={12} /> 身体扫描与感官着陆
                    </button>
                    <button type="button" onClick={onOpenSafety}>
                      <ShieldCheck size={12} /> 打开安全计划
                    </button>
                  </ActionRow>
                </Section>
                <Section>
                  <h3>如果你愿意</h3>
                  <p>也可以回到对话，只发一句“我现在需要缓一缓”。</p>
                </Section>
              </>
            )}

            {activeTab === 'review' && weeklyReview && (
              <>
                <Section>
                  <h3>最近 7 天，什么真的帮到了你？</h3>
                  <p>{weeklyReview.privacy_note}</p>
                  <ReviewGrid>
                    <ReviewStat>
                      <span>有帮助的反馈</span>
                      <strong>{weeklyReview.helpful_feedback_count || 0}</strong>
                    </ReviewStat>
                    <ReviewStat>
                      <span>完成打卡</span>
                      <strong>{weeklyReview.checkins || 0}</strong>
                    </ReviewStat>
                    <ReviewStat>
                      <span>完成计划</span>
                      <strong>{weeklyReview.completed_plans || 0}</strong>
                    </ReviewStat>
                    <ReviewStat>
                      <span>推荐有帮助</span>
                      <strong>{weeklyReview.positive_recommendations || 0}</strong>
                    </ReviewStat>
                  </ReviewGrid>
                </Section>
                <Section>
                  <h3>练习效果</h3>
                  {weeklyReview.practices?.length ? (
                    weeklyReview.practices.map((item) => (
                      <PracticeCard key={item.content_id}>
                        <strong>{item.content_id}</strong>
                        <p>
                          练习 {item.practice_count} 次
                          {item.average_rating
                            ? ` · 平均评分 ${item.average_rating}/5`
                            : ''}
                          {` · 有帮助 ${Math.round(
                            (item.helpful_rate || 0) * 100
                          )}%`}
                        </p>
                      </PracticeCard>
                    ))
                  ) : (
                    <p style={{ color: 'var(--text-tertiary)', fontSize: 10 }}>
                      本周还没有带评分的练习记录。
                    </p>
                  )}
                  <ActionRow>
                    <button type="button" onClick={onOpenWellness}>
                      打开完整身心工作台
                    </button>
                  </ActionRow>
                </Section>
                <Section>
                  <h3>分享这周的收获</h3>
                  <p>
                    导出内容只包含聚合数据和练习反馈，不包含聊天原文、联系人或诊断标签。
                  </p>
                  <ExportOptions aria-label="周回顾导出内容">
                    {[
                      ['stats', '本周数据'],
                      ['practices', '练习反馈'],
                      ['privacy', '隐私说明'],
                    ].map(([key, label]) => (
                      <label key={key}>
                        <input
                          type="checkbox"
                          checked={reviewSections[key]}
                          onChange={(event) =>
                            setReviewSections((current) => ({
                              ...current,
                              [key]: event.target.checked,
                            }))
                          }
                        />
                        {label}
                      </label>
                    ))}
                  </ExportOptions>
                  <ActionRow>
                    <button type="button" onClick={downloadWeeklyReview}>
                      <Download size={12} /> 导出 Markdown
                    </button>
                    <button type="button" onClick={copyWeeklyReview}>
                      <Copy size={12} /> 复制摘要
                    </button>
                    <button type="button" onClick={shareWeeklyReview}>
                      <Share2 size={12} /> 系统分享
                    </button>
                  </ActionRow>
                </Section>
              </>
            )}

            {loading && (
              <p style={{ color: 'var(--text-tertiary)', fontSize: 11 }}>
                正在加载设置…
              </p>
            )}
          </Body>
        </Panel>
      </Overlay>
    </AnimatePresence>,
    document.body
  );
};

export default CompanionHubPanel;
