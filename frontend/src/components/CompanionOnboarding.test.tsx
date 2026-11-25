import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CompanionHubPanel from './CompanionHubPanel';
import OnboardingWizard from './OnboardingWizard';
import { AppFeedbackProvider } from '../contexts/AppFeedbackContext';
import ChatAPI from '../services/ChatAPI';

jest.mock('../services/ChatAPI', () => ({
  getUserMemories: jest.fn(),
  getCareSettings: jest.fn(),
  getWeeklyHelpfulReview: jest.fn(),
  updateCareSettings: jest.fn(),
  pauseCare: jest.fn(),
  getPersonalizationConfig: jest.fn(),
  updatePersonalizationConfig: jest.fn(),
  recordPrivacyConsent: jest.fn(),
}));

const renderWithFeedback = (component) =>
  render(<AppFeedbackProvider>{component}</AppFeedbackProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(ChatAPI.getUserMemories).mockResolvedValue({
    memories: [
      {
        id: 'memory_1',
        summary: '最近在准备考试',
      },
    ],
  });
  jest.mocked(ChatAPI.getCareSettings).mockResolvedValue({
    enabled: true,
    quiet_start: '22:00',
    quiet_end: '08:00',
    daily_limit: 2,
    growth_reminders_enabled: true,
    weekly_review_enabled: true,
    paused_until: null,
  });
  jest.mocked(ChatAPI.getWeeklyHelpfulReview).mockResolvedValue({
    helpful_feedback_count: 2,
    checkins: 3,
    completed_plans: 1,
    positive_recommendations: 2,
    practices: [],
    privacy_note: '相关不代表因果，也不是诊断。',
  });
  jest.mocked(ChatAPI.updateCareSettings).mockImplementation(async (updates) => ({
    enabled: true,
    quiet_start: '22:00',
    quiet_end: '08:00',
    daily_limit: 2,
    growth_reminders_enabled: true,
    weekly_review_enabled: true,
    ...updates,
  }));
  jest.mocked(ChatAPI.pauseCare).mockResolvedValue({
    paused_until: '2026-11-23T10:00:00Z',
    minutes: 60,
  });
});

test('companion hub switches modes, excludes a memory, and controls care', async () => {
  const onModeChange = jest.fn();
  const onExcludedChange = jest.fn();

  renderWithFeedback(
    <CompanionHubPanel
      open
      onClose={jest.fn()}
      userId="alice"
      conversationMode="listen"
      onConversationModeChange={onModeChange}
      useLongTermMemory
      onUseLongTermMemoryChange={jest.fn()}
      excludedMemoryIds={[]}
      onExcludedMemoryIdsChange={onExcludedChange}
      onOpenExercise={jest.fn()}
      onOpenSafety={jest.fn()}
      onOpenWellness={jest.fn()}
    />
  );

  expect(await screen.findByText('最近在准备考试')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /帮我梳理/ }));
  expect(onModeChange).toHaveBeenCalledWith('organize');

  fireEvent.click(screen.getByRole('checkbox', { name: /最近在准备考试/ }));
  expect(onExcludedChange).toHaveBeenCalledWith(['memory_1']);

  fireEvent.click(screen.getByRole('tab', { name: '通知与关怀' }));
  const growthSwitch = await screen.findByRole('switch', {
    name: /成长计划提醒/,
  });
  fireEvent.click(growthSwitch);
  await waitFor(() =>
    expect(ChatAPI.updateCareSettings).toHaveBeenCalledWith({
      growth_reminders_enabled: false,
    })
  );
  expect(await screen.findByText('通知设置已更新。')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '暂停 1 小时' }));
  await waitFor(() => expect(ChatAPI.pauseCare).toHaveBeenCalledWith(60));
  expect(await screen.findByText('主动关怀已暂停。')).toBeTruthy();
});

test('onboarding collects the five settings in one flow', async () => {
  jest.mocked(ChatAPI.getPersonalizationConfig).mockResolvedValue({
    config: {
      tone: '温和',
      response_length: 'medium',
      communication_preferences: {},
    },
  });
  jest.mocked(ChatAPI.updatePersonalizationConfig).mockResolvedValue({});
  jest.mocked(ChatAPI.recordPrivacyConsent).mockResolvedValue({});
  jest.mocked(ChatAPI.updateCareSettings).mockResolvedValue({});
  const onComplete = jest.fn();

  renderWithFeedback(
    <OnboardingWizard
      open
      userId="alice"
      onClose={jest.fn()}
      onComplete={onComplete}
    />
  );

  fireEvent.change(
    await screen.findByPlaceholderText(/例如：小林、阿南/),
    { target: { value: '小林' } }
  );
  fireEvent.click(screen.getByRole('button', { name: '尽量简短' }));
  fireEvent.click(screen.getByRole('button', { name: /下一步/ }));
  fireEvent.change(
    screen.getByPlaceholderText(/不要连续追问/),
    { target: { value: '少用口号，不要连续追问。' } }
  );
  fireEvent.click(screen.getByRole('button', { name: /下一步/ }));
  fireEvent.change(
    screen.getByRole('switch', { name: '开启主动关怀' }),
    { target: { checked: true } }
  );
  await waitFor(() =>
    expect(
      screen.getByRole('switch', { name: '开启主动关怀' }).getAttribute('aria-checked')
    ).toBe('true')
  );
  fireEvent.click(screen.getByRole('button', { name: /完成/ }));

  await waitFor(() =>
    expect(ChatAPI.updatePersonalizationConfig).toHaveBeenCalledWith(
      'alice',
      expect.objectContaining({
        response_length: 'short',
        communication_preferences: expect.objectContaining({
          user_nickname: '小林',
          boundary_notes: '少用口号，不要连续追问。',
          long_term_memory_policy: 'enabled',
          onboarding_completed: true,
        }),
      })
    )
  );
  await waitFor(() =>
    expect(ChatAPI.recordPrivacyConsent).toHaveBeenCalledWith(
      expect.objectContaining({
        consent_type: 'long_term_memory',
        granted: true,
      })
    )
  );
  await waitFor(() =>
    expect(ChatAPI.updateCareSettings).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true })
    )
  );
  await waitFor(() =>
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({ userNickname: '小林', memoryEnabled: true })
    )
  );
});
