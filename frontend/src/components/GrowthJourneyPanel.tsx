import React, { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import {
  Bookmark,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  FileText,
  FileImage,
  Music,
  Video,
  Plus,
  Target,
  X,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { emotionLabels } from '../constants/emotions';
import { DateField, SelectMenu } from './FormControls';

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.46);
  backdrop-filter: blur(7px);
`;

const Panel = styled.div`
  width: min(980px, 100%);
  max-height: min(82vh, 820px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 22px;
  box-shadow: 0 28px 80px rgba(15, 23, 42, 0.25);
`;

const Header = styled.header`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 24px 18px;
  border-bottom: 1px solid var(--border-default);

  h2 {
    margin: 0;
    font-size: 20px;
    letter-spacing: -0.02em;
  }

  p {
    margin: 5px 0 0;
    color: var(--text-secondary);
    font-size: 13px;
  }
`;

const HeaderTitle = styled.div`
  min-width: 0;
  flex: 1;
  display: flex;
  align-items: flex-start;
  gap: 12px;

  @media (max-width: 560px) {
    flex-direction: column;
    gap: 8px;
  }
`;

const BackButton = styled.button`
  min-height: 34px;
  margin-top: 1px;
  padding: 0 11px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-primary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  white-space: nowrap;

  &:hover {
    background: var(--bg-hover);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-primary);
    outline-offset: 2px;
  }
`;

const IconButton = styled.button`
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary);
  background: transparent;
  border: 0;
  border-radius: 9px;
  cursor: pointer;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }
`;

const Tabs = styled.div`
  display: flex;
  gap: 6px;
  padding: 12px 24px;
  border-bottom: 1px solid var(--border-default);

  button {
    height: 34px;
    padding: 0 14px;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: var(--text-secondary);
    background: transparent;
    border: 1px solid transparent;
    border-radius: 9px;
    cursor: pointer;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
  }

  button.active {
    color: var(--text-primary);
    background: var(--bg-hover);
    border-color: var(--border-default);
  }
`;

const Body = styled.div`
  min-height: 0;
  flex: 1;
  padding: 22px 24px 26px;
  overflow-y: auto;
`;

const CalendarToolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;

  h3 {
    margin: 0;
    font-size: 16px;
  }
`;

const CalendarMethod = styled.p`
  margin: -4px 0 14px;
  color: var(--text-tertiary);
  font-size: 10px;
  line-height: 1.55;
`;

const MonthControls = styled.div`
  display: flex;
  gap: 4px;
`;

const SummaryGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 16px;

  @media (max-width: 640px) {
    grid-template-columns: 1fr;
  }
`;

const SummaryCard = styled.div`
  padding: 13px 15px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 12px;

  span {
    display: block;
    margin-bottom: 5px;
    color: var(--text-tertiary);
    font-size: 11px;
  }

  strong {
    font-size: 18px;
  }
`;

const WeekHeader = styled.div`
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 7px;
  margin-bottom: 7px;

  span {
    padding: 4px 0;
    color: var(--text-tertiary);
    font-size: 11px;
    text-align: center;
  }
`;

const CalendarGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 7px;

  @media (max-width: 640px) {
    gap: 4px;
  }
`;

const DayCell = styled.div`
  min-height: 76px;
  padding: 8px;
  background: ${(props) => props.$background || 'var(--bg-subtle)'};
  border: 1px solid ${(props) => props.$border || 'var(--border-default)'};
  border-radius: 11px;
  opacity: ${(props) => (props.$empty ? 0 : 1)};

  @media (max-width: 640px) {
    min-height: 58px;
    padding: 5px;
  }
`;

const DayNumber = styled.div`
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 650;
`;

const DayEmotion = styled.div`
  margin-top: 8px;
  color: var(--text-primary);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.35;
`;

const DayMeta = styled.div`
  margin-top: 3px;
  color: var(--text-tertiary);
  font-size: 9px;
`;

const PlansHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
`;

const PrimaryButton = styled.button`
  height: 38px;
  padding: 0 14px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--bg-panel);
  background: var(--text-primary);
  border: 0;
  border-radius: 10px;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
  font-weight: 650;

  &:disabled {
    cursor: wait;
    opacity: 0.6;
  }
`;

const SecondaryButton = styled.button`
  height: 32px;
  padding: 0 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  color: var(--text-secondary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 7px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  transition:
    color 0.16s ease,
    background 0.16s ease,
    border-color 0.16s ease;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
    border-color: var(--border-strong);
  }
`;

const EmptyState = styled.div`
  padding: 40px 20px;
  color: var(--text-tertiary);
  text-align: center;
  border: 1px dashed var(--border-default);
  border-radius: 14px;
`;

const PlanGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
  }
`;

const BoardGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
`;

const CalendarMonthGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
  margin-top: 10px;

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
  }
`;

const CalendarPlanItem = styled.div`
  min-width: 0;
  padding: 12px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 11px;

  h4 {
    margin: 8px 0 0;
    color: var(--text-primary);
    font-size: 13px;
  }

  p {
    margin: 5px 0 0;
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.55;
  }
`;

const PlanCard = styled.article`
  padding: 14px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 12px;

  h3 {
    margin: 0;
    font-size: 15px;
  }

  p {
    margin: 7px 0 0;
    color: var(--text-secondary);
    font-size: 12px;
    line-height: 1.55;
  }
`;

const PlanMeta = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 13px;
  color: var(--text-tertiary);
  font-size: 11px;
`;

const CompactActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 11px;
`;

const MultimodalOptions = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
  }
`;

const MultimodalOption = styled.label`
  min-height: 118px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  color: var(--text-secondary);
  background: var(--bg-panel);
  border: 1px dashed var(--border-strong);
  border-radius: 10px;
  cursor: ${({ $disabled }) => ($disabled ? 'wait' : 'pointer')};
  transition:
    color 0.16s ease,
    background 0.16s ease,
    border-color 0.16s ease,
    transform 0.16s ease;

  &:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
    border-color: var(--accent-primary);
    transform: translateY(-1px);
  }
`;

const MultimodalOptionIcon = styled.span`
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  color: var(--accent-primary);
  background: var(--accent-soft);
  border-radius: 9px;
`;

const MultimodalOptionCopy = styled.span`
  strong {
    display: block;
    color: var(--text-primary);
    font-size: 12px;
  }

  small {
    display: block;
    margin-top: 4px;
    color: var(--text-tertiary);
    font-size: 10px;
  }
`;

const SegmentedControl = styled.div`
  display: inline-flex;
  gap: 3px;
  padding: 3px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 10px;

  button {
    height: 30px;
    padding: 0 11px;
    color: var(--text-tertiary);
    background: transparent;
    border: 0;
    border-radius: 7px;
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 650;
  }

  button.active {
    color: var(--text-primary);
    background: var(--bg-panel);
    box-shadow: 0 1px 4px rgba(15, 23, 42, 0.1);
  }
`;

const TagText = styled.span`
  padding: 2px 8px;
  color: var(--accent-primary);
  background: var(--accent-soft);
  border-radius: 999px;
  font-size: 10px;
  font-weight: 650;
`;

const Hint = styled.p`
  margin: 6px 0 0;
  color: var(--text-tertiary);
  font-size: 11px;
  line-height: 1.55;
`;

const ProgressTrack = styled.div`
  height: 7px;
  margin-top: 12px;
  overflow: hidden;
  background: var(--border-default);
  border-radius: 999px;
`;

const ProgressFill = styled.div`
  width: ${(props) => `${props.$value || 0}%`};
  height: 100%;
  background: linear-gradient(90deg, #60a5fa, #2563eb);
  border-radius: inherit;
`;

const Modal = styled.div`
  width: min(480px, calc(100vw - 32px));
  padding: 22px;
  color: var(--text-primary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 18px;
  box-shadow: var(--shadow-float);

  h3 {
    margin: 0 0 16px;
  }
`;

const Field = styled.label`
  display: grid;
  gap: 6px;
  margin-bottom: 12px;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 600;

  input,
  textarea,
  select {
    width: 100%;
    padding: 10px 11px;
    color: var(--text-primary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 9px;
    font: inherit;
    resize: vertical;
  }

  input:focus,
  textarea:focus,
  select:focus {
    outline: none;
    border-color: var(--accent-primary);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
`;

const ModalActions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
`;

const EMOTION_LABELS = {
  ...emotionLabels,
  joy: '开心',
  happy: '开心',
  calm: '平静',
  neutral: '平静',
  sadness: '难过',
  anxiety: '焦虑',
  fear: '紧张',
  anger: '愤怒',
};

const MOOD_OPTIONS = [
  { value: '平静', label: '平静' },
  { value: '开心', label: '开心' },
  { value: '焦虑', label: '焦虑' },
  { value: '低落', label: '低落' },
  { value: '生气', label: '生气' },
  { value: '疲惫', label: '疲惫' },
  { value: '有压力', label: '有压力' },
];

const REVIEW_OPTIONS = [
  { value: 'weekly', label: '周回顾' },
  { value: 'stage', label: '阶段回顾' },
  { value: 'monthly', label: '月度回顾' },
];

const INCOMPLETE_REASON_OPTIONS = [
  { value: '时间不足', label: '时间不足' },
  { value: '身体不适', label: '身体不适' },
  { value: '情绪低落', label: '情绪低落' },
  { value: '忘记了', label: '忘记了' },
  { value: '任务太难', label: '任务太难' },
  { value: '其他', label: '其他' },
];

const REMINDER_FREQUENCY_OPTIONS = [
  { value: 'once', label: '仅提醒一次' },
  { value: 'daily', label: '每天提醒' },
  { value: 'weekly', label: '每周提醒' },
];

const REMINDER_CHANNEL_OPTIONS = [
  { value: 'in_app', label: '仅应用内' },
  { value: 'email', label: '应用内 + 邮件' },
  { value: 'sms', label: '应用内 + 短信' },
];

const TREND_OPTIONS = [
  { value: 'month', label: '月度' },
  { value: 'quarter', label: '季度' },
  { value: 'year', label: '年度' },
];

const emotionLabel = (value) => EMOTION_LABELS[value] || value || '';

const normalizePlanTitle = (value) =>
  String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

const dayTone = (day) => {
  if (!day?.analysis_count) return {};
  const intensity = Number(day.average_intensity || 0);
  if (intensity >= 8) {
    return {
      $background: 'rgba(239, 68, 68, 0.1)',
      $border: 'rgba(239, 68, 68, 0.24)',
    };
  }
  if (intensity >= 5) {
    return {
      $background: 'rgba(245, 158, 11, 0.1)',
      $border: 'rgba(245, 158, 11, 0.24)',
    };
  }
  return {
    $background: 'rgba(16, 185, 129, 0.08)',
    $border: 'rgba(16, 185, 129, 0.2)',
  };
};

const GrowthJourneyPanel = ({
  isOpen,
  onClose,
  onBack,
  userId,
  initialTab = 'calendar',
}) => {
  const { message, confirm } = useAppFeedback();
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const formatDateInput = (value) => {
    const offset = value.getTimezoneOffset() * 60000;
    return new Date(value.getTime() - offset).toISOString().slice(0, 10);
  };
  const [activeTab, setActiveTab] = useState(initialTab);
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [year, setYear] = useState(today.getFullYear());
  const [calendarData, setCalendarData] = useState<any>(null);
  const [plans, setPlans] = useState([]);
  const [favoritePlanIds, setFavoritePlanIds] = useState([]);
  const [journalEntries, setJournalEntries] = useState([]);
  const [weeklyReport, setWeeklyReport] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [weeklyInsight, setWeeklyInsight] = useState<any>(null);
  const [generatingInsight, setGeneratingInsight] = useState(false);
  const [multimodalResult, setMultimodalResult] = useState(null);
  const [multimodalType, setMultimodalType] = useState('');
  const [analyzingMedia, setAnalyzingMedia] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showCreatePlan, setShowCreatePlan] = useState(false);
  const [checkinPlan, setCheckinPlan] = useState(null);
  const [showJournalForm, setShowJournalForm] = useState(false);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [planDraft, setPlanDraft] = useState(null);
  const [planTargetDate, setPlanTargetDate] = useState('');
  const [checkinMood, setCheckinMood] = useState('平静');
  const [checkinProgress, setCheckinProgress] = useState(0);
  const [checkinReason, setCheckinReason] = useState('时间不足');
  const [journalMood, setJournalMood] = useState('平静');
  const [reviewType, setReviewType] = useState('stage');
  const [reviewStart, setReviewStart] = useState(formatDateInput(monday));
  const [reviewEnd, setReviewEnd] = useState(formatDateInput(sunday));
  const [reminders, setReminders] = useState([]);
  const [dueReminders, setDueReminders] = useState([]);
  const [reminderPlan, setReminderPlan] = useState(null);
  const [reminderTime, setReminderTime] = useState('20:00');
  const [reminderFrequency, setReminderFrequency] = useState('daily');
  const [quietStart, setQuietStart] = useState('22:00');
  const [quietEnd, setQuietEnd] = useState('08:00');
  const [reminderChannel, setReminderChannel] = useState('in_app');
  const [reminderStats, setReminderStats] = useState<any>(null);
  const [longTermTrends, setLongTermTrends] = useState(null);
  const [trendGranularity, setTrendGranularity] = useState('month');
  const [blockerPatterns, setBlockerPatterns] = useState(null);
  const [feedbackBusy, setFeedbackBusy] = useState('');
  const [planView, setPlanView] = useState('list');

  useEffect(() => {
    if (isOpen) setActiveTab(initialTab);
  }, [initialTab, isOpen]);

  const loadCalendar = async (targetYear = year, targetMonth = month) => {
    const data = await ChatAPI.getEmotionCalendar(targetYear, targetMonth);
    setCalendarData(data);
  };

  const loadPlans = async () => {
    const [data, favorites] = await Promise.all([
      ChatAPI.getGrowthPlans(),
      ChatAPI.getPersonalFavorites(),
    ]);
    setPlans(data.plans || []);
    setFavoritePlanIds(
      (favorites.favorites || [])
        .filter((item) => item.resource_type === 'plan')
        .map((item) => item.resource_id)
    );
  };

  const togglePlanFavorite = async (plan) => {
    const resourceId = String(plan.plan_id);
    const isFavorite = favoritePlanIds.includes(resourceId);
    if (isFavorite) {
      const accepted = await confirm({
        title: '取消收藏这个计划？',
        content: '计划本身不会被删除，只会从收藏夹移出。',
        okText: '取消收藏',
        danger: true,
      });
      if (!accepted) return;
    }
    try {
      const result = await ChatAPI.togglePersonalFavorite({
        resource_type: 'plan',
        resource_id: resourceId,
        title: plan.title,
        summary: plan.goal || plan.motivation || '',
        favorite: !isFavorite,
      });
      setFavoritePlanIds((current) =>
        result.favorite
          ? Array.from(new Set([...current, resourceId]))
          : current.filter((item) => item !== resourceId)
      );
      message.success(result.favorite ? '计划已收藏。' : '已取消收藏。');
    } catch (error) {
      message.error(error.response?.data?.detail || '更新计划收藏失败。');
    }
  };

  const loadReminders = async () => {
    const [allReminders, due, stats] = await Promise.all([
      ChatAPI.getGrowthReminders(),
      ChatAPI.getDueGrowthReminders(),
      ChatAPI.getGrowthReminderStats(30),
    ]);
    setReminders(allReminders.reminders || []);
    setDueReminders(due.reminders || []);
    setReminderStats(stats);
  };

  const loadJournal = async () => {
    const data = await ChatAPI.getMoodJournal(100);
    setJournalEntries(data.entries || []);
  };

  const loadReports = async () => {
    const [
      report,
      reviewResult,
      recommendationResult,
      trendResult,
      blockerResult,
    ] = await Promise.all([
      ChatAPI.getWeeklyGrowthReport(),
      ChatAPI.getGrowthReviews(),
      ChatAPI.getGrowthRecommendations(30),
      ChatAPI.getGrowthLongTermTrends(trendGranularity, 6),
      ChatAPI.getGrowthBlockerPatterns(90),
    ]);
    setWeeklyReport(report);
    setReviews(reviewResult.reviews || []);
    setRecommendations(recommendationResult.recommendations || []);
    setLongTermTrends(trendResult);
    setBlockerPatterns(blockerResult);
  };

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    Promise.all([
      loadCalendar(year, month),
      loadPlans(),
      loadJournal(),
      loadReports(),
      loadReminders(),
    ])
      .catch((error) => {
        message.error(error.response?.data?.detail || '加载情绪与成长数据失败');
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, userId]);

  useEffect(() => {
    if (!isOpen) return;
    loadCalendar(year, month).catch(() => {
      message.error('加载情绪日历失败');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, month]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(year, month - 1, 1).getDay();
    const offset = (firstDay + 6) % 7;
    const daysInMonth = new Date(year, month, 0).getDate();
    const cells: Array<{
      empty?: boolean;
      day?: number;
      data?: any;
    }> = Array.from({ length: offset }, () => ({ empty: true }));
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push({
        day,
        data: calendarData?.days?.[day - 1],
      });
    }
    return cells;
  }, [calendarData, month, year]);

  const planCalendarGroups = useMemo(() => {
    const groups = new Map();
    plans.forEach((plan) => {
      const target = plan.target_date ? new Date(plan.target_date) : null;
      const key =
        target && !Number.isNaN(target.getTime())
          ? `${target.getFullYear()} 年 ${target.getMonth() + 1} 月`
          : '未设置截止日期';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(plan);
    });
    return Array.from(groups.entries());
  }, [plans]);

  const moveMonth = (delta) => {
    const next = new Date(year, month - 1 + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth() + 1);
  };

  const createPlan = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await ChatAPI.createGrowthPlan({
        title: form.get('title'),
        goal: form.get('goal'),
        motivation: form.get('motivation'),
        target_date: form.get('target_date') || null,
        weekly_target: Number(form.get('weekly_target') || 3),
      });
      message.success('成长计划已创建');
      setShowCreatePlan(false);
      setPlanDraft(null);
      await loadPlans();
    } catch (error) {
      message.error(error.response?.data?.detail || '创建成长计划失败');
    } finally {
      setSaving(false);
    }
  };

  const submitCheckin = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const reason = form.get('incomplete_reason') || '';
      const reasonDetail = form.get('incomplete_detail') || '';
      const result = await ChatAPI.addGrowthCheckin(checkinPlan.plan_id, {
        progress: checkinProgress,
        mood: form.get('mood') || '',
        note: form.get('note') || '',
        incomplete_reason:
          checkinProgress < 100
            ? [reason, reasonDetail].filter(Boolean).join(' - ')
            : '',
      });
      message.success(
        result.difficulty_level
          ? `今日进度已记录，当前难度 ${result.difficulty_level}，每周目标 ${result.weekly_target} 次。`
          : '今日进度已记录'
      );
      setCheckinPlan(null);
      await Promise.all([loadPlans(), loadCalendar(year, month)]);
    } catch (error) {
      message.error(error.response?.data?.detail || '记录进度失败');
    } finally {
      setSaving(false);
    }
  };

  const submitJournal = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await ChatAPI.createMoodJournal({
        mood: form.get('mood'),
        intensity: Number(form.get('intensity') || 5),
        note: form.get('note') || '',
        tags: String(form.get('tags') || '')
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      });
      message.success('心情日记已保存');
      setShowJournalForm(false);
      await Promise.all([loadJournal(), loadCalendar(year, month), loadReports()]);
    } catch (error) {
      message.error(error.response?.data?.detail || '保存心情日记失败');
    } finally {
      setSaving(false);
    }
  };

  const submitReview = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!form.get('period_start') || !form.get('period_end')) {
      message.warning('请选择开始和结束日期。');
      return;
    }
    setSaving(true);
    try {
      await ChatAPI.createGrowthReview({
        period_start: form.get('period_start'),
        period_end: form.get('period_end'),
        review_type: form.get('review_type') || 'stage',
        summary: form.get('summary') || '',
        highlights: form.get('highlights') || '',
        next_focus: form.get('next_focus') || '',
      });
      message.success('阶段回顾已保存');
      setShowReviewForm(false);
      await loadReports();
    } catch (error) {
      message.error(error.response?.data?.detail || '保存阶段回顾失败');
    } finally {
      setSaving(false);
    }
  };

  const generateInsight = async () => {
    setGeneratingInsight(true);
    try {
      setWeeklyInsight(await ChatAPI.generateWeeklyInsight(weeklyReport?.week_start));
      message.success('智能周报已生成');
    } catch (error) {
      message.error(error.response?.data?.detail || '生成智能周报失败');
    } finally {
      setGeneratingInsight(false);
    }
  };

  const openReminder = (plan) => {
    const existing = reminders.find((item) => item.plan_id === plan.plan_id);
    setReminderPlan(plan);
    setReminderTime(existing?.schedule_time || '20:00');
    setReminderFrequency(existing?.frequency || 'daily');
    setQuietStart(existing?.quiet_start || '22:00');
    setQuietEnd(existing?.quiet_end || '08:00');
    setReminderChannel(existing?.external_channel || 'in_app');
  };

  const saveReminder = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await ChatAPI.upsertGrowthReminder(reminderPlan.plan_id, {
        schedule_time: reminderTime,
        frequency: reminderFrequency,
        enabled: true,
        quiet_start: quietStart,
        quiet_end: quietEnd,
        external_channel: reminderChannel,
      });
      message.success('成长计划提醒已保存');
      setReminderPlan(null);
      await loadReminders();
    } catch (error) {
      message.error(error.response?.data?.detail || '保存提醒失败');
    } finally {
      setSaving(false);
    }
  };

  const snoozeReminder = async (reminderId, minutes = 30) => {
    try {
      await ChatAPI.snoozeGrowthReminder(reminderId, minutes);
      message.success(`已稍后提醒：${minutes} 分钟后再次通知。`);
      await loadReminders();
    } catch (error) {
      message.error(error.response?.data?.detail || '稍后提醒设置失败');
    }
  };

  const submitRecommendationFeedback = async (item, signal) => {
    setFeedbackBusy(`${item.category}-${signal}`);
    try {
      await ChatAPI.submitGrowthRecommendationFeedback(item.category, signal);
      message.success(
        signal === 'not_for_me'
          ? '已记录“暂不适合我”，后续会降低类似建议。'
          : '反馈已记录，后续推荐会结合偏好调整。'
      );
      await loadReports();
    } catch (error) {
      message.error(error.response?.data?.detail || '提交建议反馈失败');
    } finally {
      setFeedbackBusy('');
    }
  };

  const changeTrendGranularity = async (value) => {
    setTrendGranularity(value);
    try {
      setLongTermTrends(await ChatAPI.getGrowthLongTermTrends(value, 6));
    } catch (error) {
      message.error(error.response?.data?.detail || '加载长期趋势失败');
    }
  };

  const cancelReminder = async () => {
    const existing = reminders.find((item) => item.plan_id === reminderPlan?.plan_id);
    if (!existing) {
      setReminderPlan(null);
      return;
    }
    try {
      await ChatAPI.cancelGrowthReminder(existing.reminder_id);
      message.success('提醒已取消');
      setReminderPlan(null);
      await loadReminders();
    } catch (error) {
      message.error(error.response?.data?.detail || '取消提醒失败');
    }
  };

  const analyzeMultimodal = async (file) => {
    if (!file) return;
    setAnalyzingMedia(true);
    setMultimodalResult(null);
    try {
      if (file.type.startsWith('image/')) {
        setMultimodalType('image');
        setMultimodalResult(await ChatAPI.analyzeImageEmotion(file));
      } else if (file.type.startsWith('video/')) {
        setMultimodalType('video');
        setMultimodalResult(await ChatAPI.analyzeVideoEmotion(file));
      } else if (file.name.toLowerCase().endsWith('.wav')) {
        setMultimodalType('audio');
        setMultimodalResult(await ChatAPI.analyzeAudioEmotion(file));
      } else {
        message.warning('当前支持图片、视频和 WAV 音频。');
      }
    } catch (error) {
      message.error(error.response?.data?.detail || '多模态情绪分析失败');
    } finally {
      setAnalyzingMedia(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Overlay onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <Panel role="dialog" aria-modal="true" aria-label="情绪日历与成长计划">
        <Header>
          <HeaderTitle>
            {onBack && (
              <BackButton type="button" onClick={onBack}>
                <ChevronLeft size={15} /> 返回今日首页
              </BackButton>
            )}
            <div>
              <h2>情绪日历与成长计划</h2>
              <p>回看情绪变化，用可持续的小目标陪伴自己。</p>
            </div>
          </HeaderTitle>
          <IconButton type="button" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </IconButton>
        </Header>

        <Tabs>
          <button
            type="button"
            className={activeTab === 'calendar' ? 'active' : ''}
            onClick={() => setActiveTab('calendar')}
          >
            <CalendarDays size={15} /> 情绪日历
          </button>
          <button
            type="button"
            className={activeTab === 'plans' ? 'active' : ''}
            onClick={() => setActiveTab('plans')}
          >
            <Target size={15} /> 成长计划
          </button>
          <button
            type="button"
            className={activeTab === 'journal' ? 'active' : ''}
            onClick={() => setActiveTab('journal')}
          >
            <BookOpen size={15} /> 心情日记
          </button>
          <button
            type="button"
            className={activeTab === 'reports' ? 'active' : ''}
            onClick={() => setActiveTab('reports')}
          >
            <FileText size={15} /> 周报回顾
          </button>
          <button
            type="button"
            className={activeTab === 'multimodal' ? 'active' : ''}
            onClick={() => setActiveTab('multimodal')}
          >
            <FileImage size={15} /> 多模态情绪
          </button>
        </Tabs>

        <Body aria-busy={loading}>
          {activeTab === 'calendar' ? (
            <>
              <CalendarToolbar>
                <h3>{year} 年 {month} 月</h3>
                <MonthControls>
                  <IconButton type="button" aria-label="上个月" onClick={() => moveMonth(-1)}>
                    <ChevronLeft size={17} />
                  </IconButton>
                  <IconButton type="button" aria-label="下个月" onClick={() => moveMonth(1)}>
                    <ChevronRight size={17} />
                  </IconButton>
                </MonthControls>
              </CalendarToolbar>

              <SummaryGrid>
                <SummaryCard>
                  <span>本月记录天数</span>
                  <strong>{calendarData?.active_days || 0} 天</strong>
                </SummaryCard>
                <SummaryCard>
                  <span>平均情绪强度</span>
                  <strong>{Number(calendarData?.average_intensity || 0).toFixed(1)} / 10</strong>
                </SummaryCard>
                <SummaryCard>
                  <span>主要情绪</span>
                  <strong>{emotionLabel(calendarData?.dominant_emotion) || '暂无'}</strong>
                </SummaryCard>
              </SummaryGrid>
              <CalendarMethod>
                日历来自每条用户消息的情绪识别。当天存在非平静情绪时，
                会按各类情绪的总强度选出主要标签；只有全部为平静时才显示“平静”。
              </CalendarMethod>

              <WeekHeader>
                {['一', '二', '三', '四', '五', '六', '日'].map((item) => (
                  <span key={item}>周{item}</span>
                ))}
              </WeekHeader>
              <CalendarGrid>
                {calendarCells.map((cell, index) => (
                  <DayCell
                    key={`${cell.day || 'empty'}-${index}`}
                    $empty={cell.empty}
                    {...(cell.data ? dayTone(cell.data) : {})}
                  >
                    {!cell.empty && (
                      <>
                        <DayNumber>{cell.day}</DayNumber>
                        {cell.data?.analysis_count ? (
                          <>
                            <DayEmotion
                              title={
                                cell.data.emotion_mix?.length
                                  ? cell.data.emotion_mix
                                      .map(
                                        (item) =>
                                          `${emotionLabel(item.emotion)} ${item.count} 次`
                                      )
                                      .join(' · ')
                                  : undefined
                              }
                            >
                              {emotionLabel(cell.data.dominant_emotion)}
                              {cell.data.mixed_emotion ? ' · 混合' : ''}
                            </DayEmotion>
                            <DayMeta>
                              强度 {Number(cell.data.average_intensity).toFixed(1)}
                              {cell.data.checkins ? ` · ${cell.data.checkins} 次打卡` : ''}
                              {cell.data.checkin_dominant_emotion
                                ? ` · 打卡心情：${emotionLabel(
                                  cell.data.checkin_dominant_emotion
                                )}`
                                : ''}
                            </DayMeta>
                          </>
                        ) : cell.data?.checkins ? (
                          <>
                            {cell.data.checkin_dominant_emotion && (
                              <DayEmotion>
                                打卡心情：{emotionLabel(cell.data.checkin_dominant_emotion)}
                              </DayEmotion>
                            )}
                            <DayMeta>{cell.data.checkins} 次打卡</DayMeta>
                          </>
                        ) : null}
                      </>
                    )}
                  </DayCell>
                ))}
              </CalendarGrid>
            </>
          ) : activeTab === 'plans' ? (
            <>
              <PlansHeader>
                <div>
                  <strong>我的成长计划</strong>
                  <div style={{ marginTop: 4, color: 'var(--text-tertiary)', fontSize: 12 }}>
                    不追求完美，只记录每一次真实的前进。
                  </div>
                </div>
                <PrimaryButton
                  type="button"
                  onClick={() => {
                    setPlanDraft(null);
                    setPlanTargetDate('');
                    setShowCreatePlan(true);
                  }}
                >
                  <Plus size={15} /> 新建计划
                </PrimaryButton>
              </PlansHeader>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                <SegmentedControl>
                  {[
                    ['list', '列表'],
                    ['board', '看板'],
                    ['calendar', '日历'],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={planView === value ? 'active' : ''}
                      onClick={() => setPlanView(value)}
                    >
                      {label}
                    </button>
                  ))}
                </SegmentedControl>
              </div>

              {dueReminders.length > 0 && (
                <PlanCard style={{ marginBottom: 14 }}>
                  <PlanMeta>
                    <TagText>计划提醒</TagText>
                    <span>{dueReminders.length} 条待查看</span>
                  </PlanMeta>
                  {dueReminders.map((item) => (
                    <div key={item.reminder_id}>
                      <p>
                        {item.plan_title || '成长计划'}：现在可以记录一次进度，完成多少都可以。
                      </p>
                      <CompactActions>
                        <SecondaryButton
                          type="button"
                          onClick={() => snoozeReminder(item.reminder_id, 30)}
                        >
                          30 分钟后提醒
                        </SecondaryButton>
                        <SecondaryButton
                          type="button"
                          onClick={() => snoozeReminder(item.reminder_id, 120)}
                        >
                          2 小时后提醒
                        </SecondaryButton>
                      </CompactActions>
                    </div>
                  ))}
                </PlanCard>
              )}

              {reminderStats?.total > 0 && (
                <PlanCard style={{ marginBottom: 14 }}>
                  <PlanMeta style={{ marginTop: 0 }}>
                    <TagText>提醒投递</TagText>
                    <span>
                      近 30 天成功率{' '}
                      {Math.round((reminderStats.success_rate || 0) * 100)}%
                    </span>
                  </PlanMeta>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 12,
                      marginTop: 10,
                      color: 'var(--text-secondary)',
                      fontSize: 11,
                    }}
                  >
                    <span>成功 {reminderStats.sent}</span>
                    <span>失败 {reminderStats.failed}</span>
                    {Object.entries(reminderStats.by_channel || {}).map(
                      ([channel, value]) => {
                        const channelStats = value as {
                          sent: number;
                          total: number;
                        };
                        return (
                        <span key={channel}>
                          {channel} · {channelStats.sent}/{channelStats.total}
                        </span>
                        );
                      }
                    )}
                  </div>
                </PlanCard>
              )}

              {plans.length ? (
                planView === 'board' ? (
                  <BoardGrid>
                    {['active', 'paused', 'completed'].map((status) => {
                      const statusPlans = plans.filter(
                        (plan) => plan.status === status
                      );
                      return (
                        <PlanCard key={status}>
                          <PlanMeta style={{ marginTop: 0 }}>
                            <TagText>
                              {status === 'active'
                                ? '进行中'
                                : status === 'paused'
                                  ? '已暂停'
                                  : '已完成'}
                            </TagText>
                            <span>{statusPlans.length} 个计划</span>
                          </PlanMeta>
                          <PlanGrid style={{ marginTop: 10 }}>
                            {statusPlans.map((plan) => (
                              <PlanCard key={plan.plan_id}>
                                <h3 style={{ marginTop: 0 }}>{plan.title}</h3>
                                <p>{plan.goal || '暂无目标说明'}</p>
                                <ProgressTrack>
                                  <ProgressFill $value={plan.latest_progress || 0} />
                                </ProgressTrack>
                                <PlanMeta>
                                  <span>{plan.latest_progress || 0}%</span>
                                  <span>每周 {plan.weekly_target} 次</span>
                                </PlanMeta>
                              </PlanCard>
                            ))}
                          </PlanGrid>
                        </PlanCard>
                      );
                    })}
                  </BoardGrid>
                ) : planView === 'calendar' ? (
                  <div style={{ display: 'grid', gap: 12 }}>
                    {planCalendarGroups.map(([monthLabel, monthPlans]) => (
                      <PlanCard key={monthLabel}>
                        <PlanMeta style={{ marginTop: 0 }}>
                          <TagText>{monthLabel}</TagText>
                          <span>{monthPlans.length} 个计划</span>
                        </PlanMeta>
                        <CalendarMonthGrid>
                          {[...monthPlans]
                            .sort((left, right) =>
                              String(left.target_date || '9999').localeCompare(
                                String(right.target_date || '9999')
                              )
                            )
                            .map((plan) => (
                              <CalendarPlanItem key={plan.plan_id}>
                                <PlanMeta style={{ marginTop: 0 }}>
                                  <span>
                                    {plan.target_date
                                      ? new Date(
                                          plan.target_date
                                        ).toLocaleDateString()
                                      : '无截止日期'}
                                  </span>
                                  <span>
                                    {plan.status === 'active'
                                      ? '进行中'
                                      : plan.status === 'paused'
                                        ? '已暂停'
                                        : plan.status === 'completed'
                                          ? '已完成'
                                          : plan.status}
                                  </span>
                                </PlanMeta>
                                <h4>{plan.title}</h4>
                                <p>{plan.goal || '按自己的节奏完成。'}</p>
                                <ProgressTrack>
                                  <ProgressFill
                                    $value={plan.latest_progress || 0}
                                  />
                                </ProgressTrack>
                                <PlanMeta>
                                  <span>进度 {plan.latest_progress || 0}%</span>
                                  <span>每周 {plan.weekly_target} 次</span>
                                </PlanMeta>
                              </CalendarPlanItem>
                            ))}
                        </CalendarMonthGrid>
                      </PlanCard>
                    ))}
                  </div>
                ) : (
                <PlanGrid>
                  {plans.map((plan) => (
                    <PlanCard key={plan.plan_id}>
                      <PlanMeta>
                        <span>
                          {plan.status === 'completed' ? '已完成' : '进行中'} ·{' '}
                          {plan.difficulty_level || 'standard'}
                        </span>
                        <span>
                          每周 {plan.weekly_target} 次
                          {plan.adaptive_difficulty ? ' · 自适应' : ''}
                        </span>
                      </PlanMeta>
                      <h3>{plan.title}</h3>
                      {plan.goal && <p>{plan.goal}</p>}
                      <CompactActions>
                        <SecondaryButton
                          type="button"
                          onClick={() => togglePlanFavorite(plan)}
                        >
                          <Bookmark
                            size={12}
                            fill={
                              favoritePlanIds.includes(String(plan.plan_id))
                                ? 'currentColor'
                                : 'none'
                            }
                          />
                          {favoritePlanIds.includes(String(plan.plan_id))
                            ? '已收藏'
                            : '收藏计划'}
                        </SecondaryButton>
                      </CompactActions>
                      <ProgressTrack>
                        <ProgressFill $value={plan.latest_progress || 0} />
                      </ProgressTrack>
                      <PlanMeta>
                        <span>当前进度 {plan.latest_progress || 0}%</span>
                        <span>{plan.checkin_count || 0} 次打卡</span>
                      </PlanMeta>
                      {plan.status !== 'completed' && (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
                          <SecondaryButton
                            type="button"
                            onClick={() => {
                              setCheckinMood('平静');
                              setCheckinProgress(plan.latest_progress || 0);
                              setCheckinReason('时间不足');
                              setCheckinPlan(plan);
                            }}
                          >
                            记录进度
                          </SecondaryButton>
                          <SecondaryButton type="button" onClick={() => openReminder(plan)}>
                            {reminders.some((item) => item.plan_id === plan.plan_id && item.enabled)
                              ? '修改提醒'
                              : '设置提醒'}
                          </SecondaryButton>
                        </div>
                      )}
                    </PlanCard>
                  ))}
                </PlanGrid>
                )
              ) : (
                <EmptyState>
                  <Target size={26} style={{ marginBottom: 9 }} />
                  <div>还没有成长计划</div>
                  <div style={{ marginTop: 4, fontSize: 12 }}>从一个很小、可以完成的目标开始。</div>
                </EmptyState>
              )}
              {recommendations.length > 0 && (
                <div style={{ marginTop: 18 }}>
                  <div style={{ marginBottom: 8, fontSize: 12, fontWeight: 650 }}>
                    根据近 30 天趋势推荐
                  </div>
                  <PlanGrid>
                    {recommendations.slice(0, 3).map((item) => (
                      <PlanCard key={`${item.category}-${item.title}`}>
                        <PlanMeta>
                          <TagText>{item.priority}</TagText>
                          <span>
                            {item.difficulty || 'standard'} · 每周 {item.weekly_target} 次
                          </span>
                        </PlanMeta>
                        <h3 style={{ marginTop: 9 }}>{item.title}</h3>
                        <p>{item.goal}</p>
                        <PlanMeta>
                          <span>{item.evidence}</span>
                          <span>
                            近期完成率 {Math.round((item.completion_rate || 0) * 100)}%
                          </span>
                        </PlanMeta>
                        <p>{item.adaptive_reason}</p>
                        <PlanMeta>
                          <span>
                            偏好与反馈综合排序{' '}
                            {Math.round((item.ranking_score || 0) * 100)}%
                          </span>
                          <span>
                            {item.feedback?.positive || 0} 正向 /{' '}
                            {item.feedback?.negative || 0} 负向反馈
                          </span>
                        </PlanMeta>
                        <SecondaryButton
                          type="button"
                          style={{ width: '100%', marginTop: 10 }}
                          disabled={plans.some(
                            (plan) =>
                              plan.status !== 'archived' &&
                              normalizePlanTitle(plan.title) ===
                                normalizePlanTitle(item.title)
                          )}
                          onClick={() => {
                            setPlanDraft(item);
                            setPlanTargetDate('');
                            setShowCreatePlan(true);
                          }}
                        >
                          {plans.some(
                            (plan) =>
                              plan.status !== 'archived' &&
                              normalizePlanTitle(plan.title) ===
                                normalizePlanTitle(item.title)
                          )
                            ? '已在计划中'
                            : '采用此建议'}
                        </SecondaryButton>
                        <CompactActions>
                          <SecondaryButton
                            type="button"
                            disabled={
                              feedbackBusy === `${item.category}-helpful`
                            }
                            onClick={() =>
                              submitRecommendationFeedback(item, 'helpful')
                            }
                          >
                            适合我
                          </SecondaryButton>
                          <SecondaryButton
                            type="button"
                            disabled={
                              feedbackBusy === `${item.category}-not_for_me`
                            }
                            onClick={() =>
                              submitRecommendationFeedback(item, 'not_for_me')
                            }
                          >
                            暂不适合
                          </SecondaryButton>
                        </CompactActions>
                      </PlanCard>
                    ))}
                  </PlanGrid>
                </div>
              )}
            </>
          ) : activeTab === 'journal' ? (
            <>
              <PlansHeader>
                <div>
                  <strong>心情日记</strong>
                  <div style={{ marginTop: 4, color: 'var(--text-tertiary)', fontSize: 12 }}>
                    写下当下的一点点感受，不需要组织得很完整。
                  </div>
                </div>
                <PrimaryButton
                  type="button"
                  onClick={() => {
                    setJournalMood('平静');
                    setShowJournalForm(true);
                  }}
                >
                  <Plus size={15} /> 写日记
                </PrimaryButton>
              </PlansHeader>
              {journalEntries.length ? (
                <PlanGrid>
                  {journalEntries.map((entry) => (
                    <PlanCard key={entry.entry_id}>
                      <PlanMeta>
                        <TagText>{entry.mood}</TagText>
                        <span>{new Date(entry.created_at).toLocaleString()}</span>
                      </PlanMeta>
                      <h3 style={{ marginTop: 10 }}>{emotionLabel(entry.mood)} · 强度 {entry.intensity}/10</h3>
                      <p>{entry.note || '今天没有填写文字。'}</p>
                      {entry.tags?.length > 0 && (
                        <PlanMeta>
                          <span>{entry.tags.join(' · ')}</span>
                        </PlanMeta>
                      )}
                    </PlanCard>
                  ))}
                </PlanGrid>
              ) : (
                <EmptyState>
                  <BookOpen size={26} style={{ marginBottom: 9 }} />
                  <div>还没有心情日记</div>
                  <div style={{ marginTop: 4, fontSize: 12 }}>用一句真实的话记录今天。</div>
                </EmptyState>
              )}
            </>
          ) : activeTab === 'reports' ? (
            <>
              <PlansHeader>
                <div>
                  <strong>本周情绪回顾</strong>
                  <div style={{ marginTop: 4, color: 'var(--text-tertiary)', fontSize: 12 }}>
                    {weeklyReport
                      ? `${weeklyReport.week_start} 至 ${weeklyReport.week_end}`
                      : '正在生成周报…'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <SecondaryButton
                    type="button"
                    disabled={generatingInsight}
                    onClick={generateInsight}
                  >
                    {generatingInsight ? '生成中…' : '生成智能总结'}
                  </SecondaryButton>
                  <PrimaryButton
                    type="button"
                    onClick={() => {
                      setReviewType('stage');
                      setReviewStart(formatDateInput(monday));
                      setReviewEnd(formatDateInput(sunday));
                      setShowReviewForm(true);
                    }}
                  >
                    <Plus size={15} /> 阶段回顾
                  </PrimaryButton>
                </div>
              </PlansHeader>
              <SummaryGrid>
                <SummaryCard>
                  <span>心情日记</span>
                  <strong>{weeklyReport?.journal_entries || 0} 篇</strong>
                </SummaryCard>
                <SummaryCard>
                  <span>成长打卡</span>
                  <strong>{weeklyReport?.checkins || 0} 次</strong>
                </SummaryCard>
                <SummaryCard>
                  <span>主要情绪</span>
                  <strong>{emotionLabel(weeklyReport?.dominant_emotion) || '暂无'}</strong>
                </SummaryCard>
              </SummaryGrid>
              {weeklyReport?.summary && (
                <PlanCard style={{ marginBottom: 14 }}>
                  <h3>本周小结</h3>
                  <p>{weeklyReport.summary}</p>
                </PlanCard>
              )}
              {weeklyInsight && (
                <PlanCard style={{ marginBottom: 14 }}>
                  <PlanMeta>
                    <TagText>
                      {weeklyInsight.generated_by === 'llm' ? '智能总结' : '本地总结'}
                    </TagText>
                    <span>{weeklyInsight.overall_tone}</span>
                  </PlanMeta>
                  <h3 style={{ marginTop: 10 }}>{weeklyInsight.summary}</h3>
                  <div style={{ display: 'grid', gap: 9, marginTop: 10 }}>
                    {weeklyInsight.insights?.map((insight, index) => (
                      <div
                        key={`${insight.title}-${index}`}
                        style={{
                          padding: 10,
                          background: 'var(--bg-panel)',
                          border: '1px solid var(--border-default)',
                          borderRadius: 10,
                        }}
                      >
                        <strong style={{ fontSize: 12 }}>{insight.title}</strong>
                        <p>{insight.detail}</p>
                        <PlanMeta>
                          <span>{insight.rationale}</span>
                          <span>
                            {insight.evidence_ids?.length
                              ? `证据 ${insight.evidence_ids.join(', ')}`
                              : '统计证据'}
                          </span>
                        </PlanMeta>
                      </div>
                    ))}
                  </div>
                  {weeklyInsight.next_steps?.length > 0 && (
                    <p style={{ marginTop: 10 }}>
                      下一步：{weeklyInsight.next_steps.join('；')}
                    </p>
                  )}
                  <div style={{ marginTop: 9, color: 'var(--text-tertiary)', fontSize: 10 }}>
                    {weeklyInsight.privacy_note}
                  </div>
                </PlanCard>
              )}
              {weeklyInsight?.long_term_trends?.length > 0 && (
                <PlanCard style={{ marginBottom: 14 }}>
                  <PlanMeta>
                    <TagText>近 90 天趋势</TagText>
                    <span>跨月对比</span>
                  </PlanMeta>
                  <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                    {weeklyInsight.long_term_trends.map((month) => (
                      <div
                        key={month.month}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '8px 10px',
                          background: 'var(--bg-panel)',
                          border: '1px solid var(--border-default)',
                          borderRadius: 9,
                        }}
                      >
                        <strong style={{ fontSize: 12 }}>{month.month}</strong>
                        <span style={{ color: 'var(--text-secondary)', fontSize: 11 }}>
                          {month.records} 条 · 强度 {month.average_intensity} ·{' '}
                          {emotionLabel(month.dominant_emotion) || '暂无'}
                        </span>
                      </div>
                    ))}
                  </div>
                  {weeklyInsight.themes && (
                    <PlanMeta>
                      {Object.entries(weeklyInsight.themes).map(([theme, count]) => (
                        <TagText key={theme}>
                          {theme} · {String(count)}
                        </TagText>
                      ))}
                      <span>睡眠 / 运动 / 社交主题</span>
                    </PlanMeta>
                  )}
                </PlanCard>
              )}
              <PlanCard style={{ marginBottom: 14 }}>
                <PlansHeader style={{ marginBottom: 10 }}>
                  <div>
                    <h3>长期趋势报告</h3>
                    <p>{longTermTrends?.summary || '正在汇总长期记录…'}</p>
                  </div>
                  <SegmentedControl>
                    {TREND_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={
                          trendGranularity === option.value ? 'active' : ''
                        }
                        onClick={() => changeTrendGranularity(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </SegmentedControl>
                </PlansHeader>
                <div style={{ display: 'grid', gap: 8 }}>
                  {(longTermTrends?.periods || []).slice(-6).map((period) => (
                    <div
                      key={period.period}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(82px, 0.7fr) 1.3fr 0.8fr',
                        gap: 10,
                        alignItems: 'center',
                        padding: '9px 10px',
                        background: 'var(--bg-panel)',
                        border: '1px solid var(--border-default)',
                        borderRadius: 9,
                      }}
                    >
                      <strong style={{ fontSize: 12 }}>{period.period}</strong>
                      <span style={{ color: 'var(--text-secondary)', fontSize: 11 }}>
                        {period.records} 条记录 · 强度 {period.average_intensity} ·
                        完成率 {Math.round((period.completion_rate || 0) * 100)}%
                      </span>
                      <span
                        style={{
                          justifySelf: 'end',
                          color:
                            period.trend === 'improving'
                              ? '#059669'
                              : period.trend === 'declining'
                                ? 'var(--danger)'
                                : 'var(--text-tertiary)',
                          fontSize: 10,
                          fontWeight: 700,
                        }}
                      >
                        {period.trend === 'improving'
                          ? '改善'
                          : period.trend === 'declining'
                            ? '下降'
                            : period.trend === 'stable'
                              ? '稳定'
                              : '基线'}
                      </span>
                    </div>
                  ))}
                </div>
              </PlanCard>
              {blockerPatterns && (
                <PlanCard style={{ marginBottom: 14 }}>
                  <PlanMeta style={{ marginTop: 0 }}>
                    <TagText>未完成原因模式</TagText>
                    <span>
                      近 {blockerPatterns.window_days} 天 · 原因覆盖率{' '}
                      {Math.round((blockerPatterns.reason_coverage || 0) * 100)}%
                    </span>
                  </PlanMeta>
                  {blockerPatterns.detected_patterns?.length ? (
                    <>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                          gap: 8,
                          marginTop: 10,
                        }}
                      >
                        {blockerPatterns.detected_patterns.map((pattern) => (
                          <div
                            key={pattern.category}
                            style={{
                              padding: 10,
                              background: 'var(--bg-panel)',
                              border: '1px solid var(--border-default)',
                              borderRadius: 9,
                            }}
                          >
                            <strong style={{ fontSize: 12 }}>{pattern.label}</strong>
                            <div
                              style={{
                                marginTop: 4,
                                color: 'var(--text-tertiary)',
                                fontSize: 10,
                              }}
                            >
                              {pattern.count} 次 ·{' '}
                              {Math.round((pattern.share || 0) * 100)}%
                            </div>
                          </div>
                        ))}
                      </div>
                      {blockerPatterns.recommendations?.length > 0 && (
                        <p style={{ marginTop: 10 }}>
                          调整建议：{blockerPatterns.recommendations.join('；')}
                        </p>
                      )}
                    </>
                  ) : (
                    <p>
                      当前未完成打卡中没有足够的原因记录。记录原因有助于识别长期阻塞因素。
                    </p>
                  )}
                  <Hint>{blockerPatterns.privacy_note}</Hint>
                </PlanCard>
              )}
              <div style={{ marginBottom: 10, fontWeight: 650 }}>我的阶段回顾</div>
              {reviews.length ? (
                <PlanGrid>
                  {reviews.map((review) => (
                    <PlanCard key={review.review_id}>
                      <PlanMeta>
                        <TagText>{review.review_type}</TagText>
                        <span>{new Date(review.created_at).toLocaleDateString()}</span>
                      </PlanMeta>
                      <h3 style={{ marginTop: 10 }}>{review.summary || '阶段回顾'}</h3>
                      {review.highlights && <p>亮点：{review.highlights}</p>}
                      {review.next_focus && <p>下一步：{review.next_focus}</p>}
                    </PlanCard>
                  ))}
                </PlanGrid>
              ) : (
                <EmptyState>还没有阶段回顾，可以在完成一个周期后写下来。</EmptyState>
              )}
            </>
          ) : (
            <>
              <PlansHeader>
                <div>
                  <strong>多模态情绪线索</strong>
                  <div style={{ marginTop: 4, color: 'var(--text-tertiary)', fontSize: 12 }}>
                    支持图片、视频和 WAV 音频，仅作为辅助线索，不作心理诊断。
                  </div>
                </div>
              </PlansHeader>
              <PlanCard>
                <MultimodalOptions>
                  {[
                    { accept: 'image/*', icon: <FileImage size={18} />, label: '图片情绪' },
                    { accept: '.wav,audio/wav', icon: <Music size={18} />, label: '音频情绪' },
                    { accept: 'video/*', icon: <Video size={18} />, label: '视频情绪' },
                  ].map((item) => (
                    <MultimodalOption
                      key={item.label}
                      $disabled={analyzingMedia}
                    >
                      <MultimodalOptionIcon>{item.icon}</MultimodalOptionIcon>
                      <MultimodalOptionCopy>
                        <strong>{item.label}</strong>
                        <small>选择文件进行分析</small>
                      </MultimodalOptionCopy>
                      <input
                        type="file"
                        accept={item.accept}
                        hidden
                        disabled={analyzingMedia}
                        onChange={(event) => analyzeMultimodal(event.target.files?.[0])}
                      />
                    </MultimodalOption>
                  ))}
                </MultimodalOptions>
                {analyzingMedia && (
                  <div style={{ marginTop: 14, color: 'var(--text-secondary)', fontSize: 12 }}>
                    正在提取视觉或声学情绪线索…
                  </div>
                )}
              </PlanCard>
              {multimodalResult && (
                <PlanGrid style={{ marginTop: 14 }}>
                  <PlanCard>
                    <PlanMeta>
                      <TagText>{multimodalType}</TagText>
                      <span>置信度 {Math.round(Number(multimodalResult.confidence || 0) * 100)}%</span>
                    </PlanMeta>
                    <h3>{emotionLabel(multimodalResult.emotion)}</h3>
                    <p>情绪强度 {Number(multimodalResult.intensity || 0).toFixed(1)} / 10</p>
                  </PlanCard>
                  <PlanCard>
                    <h3>分析说明</h3>
                    <p>{multimodalResult.warning}</p>
                    {multimodalResult.visual_cues && (
                      <p>
                        亮度 {multimodalResult.visual_cues.average_brightness} · 饱和度{' '}
                        {multimodalResult.visual_cues.average_saturation}
                      </p>
                    )}
                    {multimodalResult.features && (
                      <p>
                        RMS {multimodalResult.features.rms} · 过零率{' '}
                        {multimodalResult.features.zero_crossing_rate}
                      </p>
                    )}
                    {multimodalResult.timeline && (
                      <>
                        <p>
                          采样 {multimodalResult.sampled_frames} 帧 · 时长{' '}
                          {multimodalResult.duration_seconds || '未知'} 秒
                        </p>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'flex-end',
                            gap: 4,
                            height: 48,
                            marginTop: 10,
                          }}
                        >
                          {multimodalResult.timeline.map((frame) => (
                            <span
                              key={frame.second}
                              title={`${frame.second}s · ${frame.emotion}`}
                              style={{
                                flex: 1,
                                height: `${Math.max(8, frame.brightness * 0.35)}px`,
                                borderRadius: 3,
                                background: frame.emotion === 'calm' ? '#34d399' : '#60a5fa',
                              }}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </PlanCard>
                </PlanGrid>
              )}
            </>
          )}
        </Body>
      </Panel>

      {showCreatePlan && (
        <Overlay
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowCreatePlan(false);
              setPlanDraft(null);
            }
          }}
        >
          <Modal as="form" onSubmit={createPlan}>
            <h3>新建成长计划</h3>
            <Field>
              计划名称
              <input
                name="title"
                maxLength={200}
                required
                placeholder="例如：每天睡前做 3 分钟呼吸练习"
                defaultValue={planDraft?.title || ''}
              />
            </Field>
            <Field>
              目标说明
              <textarea
                name="goal"
                rows={3}
                maxLength={3000}
                placeholder="想通过这个计划改善什么？"
                defaultValue={planDraft?.goal || ''}
              />
            </Field>
            <Field>
              给自己的提醒
              <textarea
                name="motivation"
                rows={2}
                maxLength={2000}
                placeholder="为什么这件事对你重要？"
                defaultValue={planDraft?.motivation || ''}
              />
            </Field>
            <Field>
              目标日期
              <DateField
                name="target_date"
                value={planTargetDate}
                onChange={setPlanTargetDate}
                placeholder="选择目标日期（可选）"
              />
            </Field>
            <Field>
              每周目标次数
              <input
                name="weekly_target"
                type="number"
                min="1"
                max="21"
                defaultValue={planDraft?.weekly_target || 3}
              />
            </Field>
            <ModalActions>
              <SecondaryButton
                type="button"
                onClick={() => {
                  setShowCreatePlan(false);
                  setPlanDraft(null);
                }}
              >
                取消
              </SecondaryButton>
              <PrimaryButton type="submit" disabled={saving}>
                <Check size={15} /> {saving ? '保存中…' : '创建计划'}
              </PrimaryButton>
            </ModalActions>
          </Modal>
        </Overlay>
      )}

      {checkinPlan && (
        <Overlay onMouseDown={(event) => event.target === event.currentTarget && setCheckinPlan(null)}>
          <Modal as="form" onSubmit={submitCheckin}>
            <h3>记录进度 · {checkinPlan.title}</h3>
            <Field>
              今日进度
              <input
                name="progress"
                type="range"
                min="0"
                max="100"
                value={checkinProgress}
                onChange={(event) => {
                  setCheckinProgress(Number(event.target.value));
                }}
              />
              <strong>{checkinProgress}%</strong>
            </Field>
            <Field>
              当前心情
              <SelectMenu
                name="mood"
                value={checkinMood}
                onChange={setCheckinMood}
                options={MOOD_OPTIONS}
              />
            </Field>
            {checkinProgress < 100 && (
              <>
                <Field>
                  未完成原因
                  <SelectMenu
                    name="incomplete_reason"
                    value={checkinReason}
                    onChange={setCheckinReason}
                    options={INCOMPLETE_REASON_OPTIONS}
                  />
                </Field>
                <Field>
                  补充说明（可选）
                  <input
                    name="incomplete_detail"
                    maxLength={500}
                    placeholder="例如：今天加班到很晚"
                  />
                </Field>
              </>
            )}
            <Field>
              今日记录
              <textarea name="note" rows={3} maxLength={2000} placeholder="记录一点点变化即可。" />
            </Field>
            <ModalActions>
              <SecondaryButton type="button" onClick={() => setCheckinPlan(null)}>取消</SecondaryButton>
              <PrimaryButton type="submit" disabled={saving}>
                <Check size={15} /> {saving ? '保存中…' : '保存进度'}
              </PrimaryButton>
            </ModalActions>
          </Modal>
        </Overlay>
      )}

      {showJournalForm && (
        <Overlay onMouseDown={(event) => event.target === event.currentTarget && setShowJournalForm(false)}>
          <Modal as="form" onSubmit={submitJournal}>
            <h3>写一篇心情日记</h3>
            <Field>
              此刻心情
              <SelectMenu
                name="mood"
                value={journalMood}
                onChange={setJournalMood}
                options={MOOD_OPTIONS}
              />
            </Field>
            <Field>
              情绪强度
              <input name="intensity" type="range" min="1" max="10" defaultValue="5" />
            </Field>
            <Field>
              想写下的话
              <textarea name="note" rows={5} maxLength={5000} placeholder="发生了什么？你此刻最需要什么？" />
            </Field>
            <Field>
              标签（英文逗号分隔）
              <input name="tags" placeholder="工作, 睡眠, 关系" />
            </Field>
            <ModalActions>
              <SecondaryButton type="button" onClick={() => setShowJournalForm(false)}>取消</SecondaryButton>
              <PrimaryButton type="submit" disabled={saving}>
                <Check size={15} /> {saving ? '保存中…' : '保存日记'}
              </PrimaryButton>
            </ModalActions>
          </Modal>
        </Overlay>
      )}

      {showReviewForm && (
        <Overlay onMouseDown={(event) => event.target === event.currentTarget && setShowReviewForm(false)}>
          <Modal as="form" onSubmit={submitReview}>
            <h3>新建阶段回顾</h3>
            <Field>
              回顾类型
              <SelectMenu
                name="review_type"
                value={reviewType}
                onChange={setReviewType}
                options={REVIEW_OPTIONS}
              />
            </Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field>
                开始日期
                <DateField
                  name="period_start"
                  value={reviewStart}
                  onChange={setReviewStart}
                />
              </Field>
              <Field>
                结束日期
                <DateField
                  name="period_end"
                  value={reviewEnd}
                  onChange={setReviewEnd}
                />
              </Field>
            </div>
            <Field>
              这次回顾的总结
              <textarea name="summary" rows={4} maxLength={5000} placeholder="这段时间有什么变化？" />
            </Field>
            <Field>
              值得记住的亮点
              <textarea name="highlights" rows={3} maxLength={5000} />
            </Field>
            <Field>
              下一阶段的重点
              <textarea name="next_focus" rows={2} maxLength={3000} />
            </Field>
            <ModalActions>
              <SecondaryButton type="button" onClick={() => setShowReviewForm(false)}>取消</SecondaryButton>
              <PrimaryButton type="submit" disabled={saving}>
                <Check size={15} /> {saving ? '保存中…' : '保存回顾'}
              </PrimaryButton>
            </ModalActions>
          </Modal>
        </Overlay>
      )}

      {reminderPlan && (
        <Overlay
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setReminderPlan(null);
          }}
        >
          <Modal as="form" onSubmit={saveReminder}>
            <h3>计划提醒 · {reminderPlan.title}</h3>
            <Field>
              提醒时间
              <input
                type="time"
                value={reminderTime}
                onChange={(event) => setReminderTime(event.target.value)}
                required
              />
            </Field>
            <Field>
              提醒频率
              <SelectMenu
                value={reminderFrequency}
                onChange={setReminderFrequency}
                options={REMINDER_FREQUENCY_OPTIONS}
              />
            </Field>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 10,
              }}
            >
              <Field>
                免打扰开始
                <input
                  type="time"
                  value={quietStart}
                  onChange={(event) => setQuietStart(event.target.value)}
                  required
                />
              </Field>
              <Field>
                免打扰结束
                <input
                  type="time"
                  value={quietEnd}
                  onChange={(event) => setQuietEnd(event.target.value)}
                  required
                />
              </Field>
            </div>
            <Field>
              通知渠道
              <SelectMenu
                value={reminderChannel}
                onChange={setReminderChannel}
                options={REMINDER_CHANNEL_OPTIONS}
              />
            </Field>
            <Hint>
              邮件或短信仅在账号已验证对应联系方式时发送；外部投递失败仍会保留应用内提醒。
            </Hint>
            <ModalActions>
              {reminders.some(
                (item) => item.plan_id === reminderPlan.plan_id && item.enabled
              ) && (
                <SecondaryButton type="button" onClick={cancelReminder}>
                  取消提醒
                </SecondaryButton>
              )}
              <SecondaryButton type="button" onClick={() => setReminderPlan(null)}>
                返回
              </SecondaryButton>
              <PrimaryButton type="submit" disabled={saving}>
                <Check size={15} /> {saving ? '保存中…' : '保存提醒'}
              </PrimaryButton>
            </ModalActions>
          </Modal>
        </Overlay>
      )}
    </Overlay>
  );
};

export default GrowthJourneyPanel;
