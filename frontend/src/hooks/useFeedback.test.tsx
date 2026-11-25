import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { AppFeedbackProvider } from '../contexts/AppFeedbackContext';
import ChatAPI from '../services/ChatAPI';
import { useFeedback } from './useFeedback';

jest.mock('../services/ChatAPI', () => ({
  submitFeedback: jest.fn(),
}));

const wrapper = ({ children }) => (
  <AppFeedbackProvider>{children}</AppFeedbackProvider>
);

test('quick feedback submits a one-click response preference', async () => {
  jest.mocked(ChatAPI.submitFeedback).mockResolvedValue({});
  const { result } = renderHook(
    () =>
      useFeedback(
        'session-1',
        'user-1',
        [
          { id: 1, role: 'user', content: '我今天压力很大' },
          {
            id: 2,
            dbId: 99,
            role: 'assistant',
            content: '收到，我在这里陪你。',
          },
        ]
      ),
    { wrapper }
  );

  let submitted = false;
  await act(async () => {
    submitted = await result.current.submitQuickFeedback(
      {
        id: 2,
        dbId: 99,
        role: 'assistant',
        content: '收到，我在这里陪你。',
      },
      'too_long'
    );
  });

  expect(submitted).toBe(true);
  expect(ChatAPI.submitFeedback).toHaveBeenCalledWith(
    expect.objectContaining({
      session_id: 'session-1',
      user_id: 'user-1',
      message_id: 99,
      feedback_type: 'too_long',
      rating: 3,
      user_message: '我今天压力很大',
    })
  );
});
