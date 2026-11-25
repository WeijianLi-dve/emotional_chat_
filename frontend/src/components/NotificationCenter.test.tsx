import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import NotificationCenter from './NotificationCenter';
import { AppFeedbackProvider } from '../contexts/AppFeedbackContext';
import ChatAPI from '../services/ChatAPI';
import { getPushState } from '../utils/webPush';

jest.mock('../services/ChatAPI', () => ({
  getCareNotifications: jest.fn(),
  getDueGrowthReminders: jest.fn(),
  getActiveAnnouncements: jest.fn(),
  trackNotificationClick: jest.fn(),
  snoozeGrowthReminder: jest.fn(),
}));

jest.mock('../utils/webPush', () => ({
  getPushState: jest.fn(),
  enableWebPush: jest.fn(),
  disableWebPush: jest.fn(),
}));

test('renders the notification drawer in a top-level portal', async () => {
  jest.mocked(ChatAPI.getCareNotifications).mockResolvedValue({ notifications: [] });
  jest.mocked(ChatAPI.getDueGrowthReminders).mockResolvedValue({ reminders: [] });
  jest.mocked(ChatAPI.getActiveAnnouncements).mockResolvedValue({ announcements: [] });
  jest.mocked(ChatAPI.trackNotificationClick).mockResolvedValue({});
  jest.mocked(ChatAPI.getActiveAnnouncements).mockResolvedValue({ announcements: [] });
  jest.mocked(getPushState).mockResolvedValue({
    enabled: true,
    supported: true,
    subscribed: false,
    permission: 'default',
  });

  const { container } = render(
    <AppFeedbackProvider>
      <NotificationCenter userId="admin" />
    </AppFeedbackProvider>
  );

  await waitFor(() =>
    expect(ChatAPI.getCareNotifications).toHaveBeenCalled()
  );
  fireEvent.click(screen.getByRole('button', { name: /通知中心/ }));
  const dialog = await screen.findByRole('dialog', { name: '通知中心' });

  expect(document.body.contains(dialog)).toBe(true);
  expect(container.contains(dialog)).toBe(false);
  await waitFor(() =>
    expect(screen.getByText('浏览器系统通知')).toBeTruthy()
  );
});

test('care notifications navigate to their source conversation', async () => {
  jest.mocked(ChatAPI.getCareNotifications).mockResolvedValue({
    notifications: [
      {
        task_id: 'care-1',
        task_type: 'emotional_follow_up',
        session_id: 'session-source',
        title: '回来看看',
        message: '想轻轻问候一下你。',
      },
    ],
  });
  jest.mocked(ChatAPI.getDueGrowthReminders).mockResolvedValue({ reminders: [] });
  jest.mocked(ChatAPI.getActiveAnnouncements).mockResolvedValue({ announcements: [] });
  jest.mocked(ChatAPI.trackNotificationClick).mockResolvedValue({});
  jest.mocked(getPushState).mockResolvedValue({
    enabled: true,
    supported: true,
    subscribed: false,
    permission: 'default',
  });
  const onNavigate = jest.fn();

  render(
    <AppFeedbackProvider>
      <NotificationCenter userId="alice" onNavigate={onNavigate} />
    </AppFeedbackProvider>
  );

  await waitFor(() => expect(ChatAPI.getCareNotifications).toHaveBeenCalled());
  fireEvent.click(await screen.findByRole('button', { name: /通知中心/ }));
  fireEvent.click(await screen.findByRole('button', { name: '打开对话' }));

  expect(onNavigate).toHaveBeenCalledWith({
    kind: 'session',
    sessionId: 'session-source',
  });
});
