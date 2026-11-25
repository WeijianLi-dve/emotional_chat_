import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import HistoryManagementModal from './HistoryManagementModal';
import { AppFeedbackProvider } from '../contexts/AppFeedbackContext';
import ChatAPI from '../services/ChatAPI';

jest.mock('../services/ChatAPI', () => ({
  getUserSessions: jest.fn(),
  searchUserSessions: jest.fn(),
  deleteSession: jest.fn(),
  deleteSessionsBatch: jest.fn(),
}));

test('renders a stable history table and selects visible sessions', async () => {
  jest.mocked(ChatAPI.getUserSessions).mockResolvedValue({
    sessions: [
      {
        session_id: 'session-1',
        title: '今天天气如何？',
        preview: '今天有雾，出门记得穿暖一点。',
        updated_at: '2026-11-23T09:00:00Z',
      },
    ],
  });

  render(
    <AppFeedbackProvider>
      <HistoryManagementModal
        show
        onClose={jest.fn()}
        userId="admin"
        onSessionSelect={jest.fn()}
        onSessionsDeleted={jest.fn()}
      />
    </AppFeedbackProvider>
  );

  expect(await screen.findByText('今天天气如何？')).toBeTruthy();
  expect(screen.getByText('对话名称')).toBeTruthy();
  expect(screen.getByText('最近一次对话时间')).toBeTruthy();
  expect(screen.getByText('操作')).toBeTruthy();

  fireEvent.click(screen.getByLabelText('全选'));

  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: '删除所选 (1)' })
    ).toBeTruthy()
  );
});
