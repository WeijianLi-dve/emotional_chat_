import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AppLockGate from './AppLockGate';
import GrowthJourneyPanel from './GrowthJourneyPanel';
import SelfHelpLibraryPanel from './SelfHelpLibraryPanel';
import TodayDashboardPanel from './TodayDashboardPanel';
import { AppFeedbackProvider } from '../contexts/AppFeedbackContext';
import ChatAPI from '../services/ChatAPI';

jest.mock('../services/ChatAPI', () => ({
  getAppLockStatus: jest.fn(),
  getPersonalDashboard: jest.fn(),
  getPersonalWeeklyPlan: jest.fn(),
  getPersonalFavorites: jest.fn(),
  togglePersonalFavorite: jest.fn(),
  searchPersonalData: jest.fn(),
  getSelfHelpLibrary: jest.fn(),
  getPracticeEffects: jest.fn(),
  getEmotionCalendar: jest.fn(),
  getGrowthPlans: jest.fn(),
  getMoodJournal: jest.fn(),
  getWeeklyGrowthReport: jest.fn(),
  getGrowthReviews: jest.fn(),
  getGrowthRecommendations: jest.fn(),
  getGrowthLongTermTrends: jest.fn(),
  getGrowthBlockerPatterns: jest.fn(),
  getGrowthReminders: jest.fn(),
  getDueGrowthReminders: jest.fn(),
  getGrowthReminderStats: jest.fn(),
}));

const renderWithFeedback = (component) =>
  render(<AppFeedbackProvider>{component}</AppFeedbackProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(ChatAPI.getPersonalFavorites).mockResolvedValue({ favorites: [] });
  jest.mocked(ChatAPI.togglePersonalFavorite).mockResolvedValue({ favorite: false });
  jest.mocked(ChatAPI.getPersonalWeeklyPlan).mockResolvedValue({ recommendations: [] });
  jest.mocked(ChatAPI.getEmotionCalendar).mockResolvedValue({ days: [] });
  jest.mocked(ChatAPI.getGrowthPlans).mockResolvedValue({ plans: [] });
  jest.mocked(ChatAPI.getMoodJournal).mockResolvedValue({ entries: [] });
  jest.mocked(ChatAPI.getWeeklyGrowthReport).mockResolvedValue({});
  jest.mocked(ChatAPI.getGrowthReviews).mockResolvedValue({ reviews: [] });
  jest.mocked(ChatAPI.getGrowthRecommendations).mockResolvedValue({ recommendations: [] });
  jest.mocked(ChatAPI.getGrowthLongTermTrends).mockResolvedValue({});
  jest.mocked(ChatAPI.getGrowthBlockerPatterns).mockResolvedValue({});
  jest.mocked(ChatAPI.getGrowthReminders).mockResolvedValue({ reminders: [] });
  jest.mocked(ChatAPI.getDueGrowthReminders).mockResolvedValue({ reminders: [] });
  jest.mocked(ChatAPI.getGrowthReminderStats).mockResolvedValue({});
});

test('today dashboard loads the personal state and submits global search', async () => {
  const onOpenGrowth = jest.fn();
  jest.mocked(ChatAPI.getPersonalDashboard).mockResolvedValue({
    date: '2026-11-20',
    emotional_state: {
      emotion: 'calm',
      intensity: 4,
      journal_count: 1,
    },
    today: { checkins: 2, average_progress: 60, due_reminders: 1 },
    latest_session: { title: '昨天的对话' },
  });
  jest.mocked(ChatAPI.searchPersonalData).mockResolvedValue({
    results: [
      {
        type: 'memory',
        resource_id: 'memory-1',
        title: '最近睡眠',
        snippet: '睡眠有所改善',
      },
    ],
  });

  renderWithFeedback(
    <TodayDashboardPanel
      open
      onClose={jest.fn()}
      onOpenGrowth={onOpenGrowth}
    />
  );

  expect(await screen.findByText('昨天的对话')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '打开成长计划并打卡' }));
  expect(onOpenGrowth).toHaveBeenCalledTimes(1);
  fireEvent.change(
    screen.getByPlaceholderText('搜索聊天、记忆、日记、计划、重要事件…'),
    { target: { value: '睡眠' } }
  );
  fireEvent.click(screen.getByRole('button', { name: '搜索' }));

  await waitFor(() =>
    expect(ChatAPI.searchPersonalData).toHaveBeenCalledWith('睡眠', 30)
  );
  expect(await screen.findByText('最近睡眠')).toBeTruthy();

  fireEvent.change(
    screen.getByPlaceholderText('搜索聊天、记忆、日记、计划、重要事件…'),
    { target: { value: '' } }
  );
  expect(screen.queryByText('最近睡眠')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '搜索' }));
  expect(ChatAPI.searchPersonalData).toHaveBeenCalledTimes(1);
});

test('today dashboard can remove a favorite from its source card', async () => {
  jest.mocked(ChatAPI.getPersonalDashboard).mockResolvedValue({
    date: '2026-11-23',
    emotional_state: {},
    today: {},
  });
  jest.mocked(ChatAPI.getPersonalFavorites).mockResolvedValue({
    favorites: [
      {
        favorite_id: 'favorite-1',
        resource_type: 'answer',
        resource_id: '42',
        title: '一段想再次查看的回答',
        summary: '摘要',
      },
    ],
  });

  renderWithFeedback(
    <TodayDashboardPanel
      open
      onClose={jest.fn()}
      onOpenGrowth={jest.fn()}
    />
  );

  fireEvent.click(
    await screen.findByRole('button', {
      name: '取消收藏：一段想再次查看的回答',
    })
  );
  fireEvent.click(
    await screen.findByRole('button', { name: '取消收藏' })
  );

  await waitFor(() =>
    expect(ChatAPI.togglePersonalFavorite).toHaveBeenCalledWith({
      resource_type: 'answer',
      resource_id: '42',
      title: '一段想再次查看的回答',
      summary: '摘要',
      favorite: false,
    })
  );
  await waitFor(() =>
    expect(screen.queryByText('一段想再次查看的回答')).toBeNull()
  );
});

test('favorite groups load the next cursor page without replacing previous items', async () => {
  jest.mocked(ChatAPI.getPersonalDashboard).mockResolvedValue({
    date: '2026-11-23',
    emotional_state: {},
    today: {},
  });
  jest
    .mocked(ChatAPI.getPersonalFavorites)
    .mockResolvedValueOnce({
      favorites: [
        {
          favorite_id: 'favorite-1',
          resource_type: 'answer',
          resource_id: '41',
          title: '第一页回答',
        },
      ],
      total: 3,
      type_counts: { answer: 2, practice: 1 },
      has_more: true,
      next_cursor: 'cursor-page-2',
    })
    .mockResolvedValueOnce({
      favorites: [
        {
          favorite_id: 'favorite-2',
          resource_type: 'answer',
          resource_id: '42',
          title: '第二页回答',
        },
        {
          favorite_id: 'favorite-3',
          resource_type: 'practice',
          resource_id: 'breathing',
          title: '4-6 缓慢呼吸',
        },
      ],
      total: 3,
      type_counts: { answer: 2, practice: 1 },
      has_more: false,
      next_cursor: null,
    });

  renderWithFeedback(
    <TodayDashboardPanel
      open
      onClose={jest.fn()}
      onOpenGrowth={jest.fn()}
    />
  );

  expect(await screen.findByText('第一页回答')).toBeTruthy();
  expect(screen.getByText('2 类收藏 · 3 条')).toBeTruthy();
  fireEvent.scroll(screen.getByTestId('today-dashboard-body'));

  expect(await screen.findByText('第二页回答')).toBeTruthy();
  expect(screen.getByText('第一页回答')).toBeTruthy();
  expect(screen.getByText('4-6 缓慢呼吸')).toBeTruthy();
  expect(ChatAPI.getPersonalFavorites).toHaveBeenNthCalledWith(1, 24);
  expect(ChatAPI.getPersonalFavorites).toHaveBeenNthCalledWith(
    2,
    24,
    'cursor-page-2'
  );
  expect(screen.getByText('已加载全部 3 条收藏')).toBeTruthy();
});

test('app lock gate reacts when lock is enabled from settings', async () => {
  jest
    .mocked(ChatAPI.getAppLockStatus)
    .mockResolvedValueOnce({
      enabled: false,
      biometric_enabled: false,
      auto_lock_minutes: 5,
    })
    .mockResolvedValueOnce({
      enabled: true,
      biometric_enabled: false,
      auto_lock_minutes: 5,
    });

  renderWithFeedback(
    <AppLockGate user={{ user_id: 'alice', username: 'alice' }}>
      <div>私人内容</div>
    </AppLockGate>
  );

  expect(await screen.findByText('私人内容')).toBeTruthy();
  window.dispatchEvent(new Event('xinyu-app-lock-updated'));

  expect(await screen.findByText('心屿已锁定')).toBeTruthy();
});

test('growth plan opened from today dashboard can return to today', async () => {
  const onBack = jest.fn();
  const pending = () => new Promise(() => {});
  [
    ChatAPI.getEmotionCalendar,
    ChatAPI.getGrowthPlans,
    ChatAPI.getMoodJournal,
    ChatAPI.getWeeklyGrowthReport,
    ChatAPI.getGrowthReviews,
    ChatAPI.getGrowthRecommendations,
    ChatAPI.getGrowthLongTermTrends,
    ChatAPI.getGrowthBlockerPatterns,
    ChatAPI.getGrowthReminders,
    ChatAPI.getDueGrowthReminders,
    ChatAPI.getGrowthReminderStats,
  ].forEach((method) =>
    (method as jest.Mock).mockReturnValue(pending())
  );

  renderWithFeedback(
    <GrowthJourneyPanel
      isOpen
      onClose={jest.fn()}
      onBack={onBack}
      userId="alice"
      initialTab="plans"
    />
  );

  await waitFor(() =>
    expect(ChatAPI.getGrowthReminderStats).toHaveBeenCalled()
  );
  fireEvent.click(await screen.findByRole('button', { name: '返回今日首页' }));
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('emotion calendar shows the mood saved with a growth check-in', async () => {
  const days: any[] = Array.from({ length: 30 }, (_, index) => ({
    date: `2026-11-${String(index + 1).padStart(2, '0')}`,
    analysis_count: 0,
    checkins: 0,
    journal_entries: 0,
  }));
  days[20] = {
    ...days[20],
    checkins: 1,
    checkin_moods: { 平静: 1 },
    checkin_dominant_emotion: '平静',
  };
  jest.mocked(ChatAPI.getEmotionCalendar).mockResolvedValue({
    // The calendar schema evolves faster than the legacy mock fixture type.
    year: 2026,
    month: 11,
    active_days: 1,
    dominant_emotion: '平静',
    days,
  } as any);

  renderWithFeedback(
    <GrowthJourneyPanel
      isOpen
      onClose={jest.fn()}
      onBack={jest.fn()}
      userId="alice"
      initialTab="calendar"
    />
  );

  expect(await screen.findByText('打卡心情：平静')).toBeTruthy();
  expect(screen.getByText('1 次打卡')).toBeTruthy();
});

test('self-help review shows user-reported practice effectiveness', async () => {
  jest.mocked(ChatAPI.getSelfHelpLibrary).mockResolvedValue({
    categories: ['breathing'],
    items: [
      {
        content_id: 'breathing_4_6',
        title: '4-6 缓慢呼吸',
        category: 'breathing',
        description: '帮助降低紧张感。',
        duration_seconds: 180,
        media_type: 'timer',
        instructions: ['缓慢呼吸'],
        favorite: false,
        history: { count: 2 },
      },
    ],
    recent_records: [],
  });
  jest.mocked(ChatAPI.getPracticeEffects).mockResolvedValue({
    effects: [
      {
        content_id: 'breathing_4_6',
        practice_count: 2,
        average_rating: 4.5,
        helpful_rate: 1,
      },
    ],
  });

  renderWithFeedback(<SelfHelpLibraryPanel userId="alice" />);

  expect(await screen.findByText('练习效果回顾')).toBeTruthy();
  expect(await screen.findByText('4.5/5 分')).toBeTruthy();
  expect(screen.getByText(/100% 有帮助/)).toBeTruthy();
});
