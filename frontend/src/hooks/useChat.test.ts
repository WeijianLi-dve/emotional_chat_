import { act, renderHook } from '@testing-library/react';
import ChatAPI from '../services/ChatAPI';
import { useChat } from './useChat';

jest.mock('../services/ChatAPI', () => ({
  __esModule: true,
  default: {
    sendMessageStreaming: jest.fn(() => () => {}),
  },
}));

test('uses the selected history session when sending a message', async () => {
  const { result } = renderHook(() => useChat('user-1'));
  const setInputValue = jest.fn();
  const setAttachments = jest.fn();
  const setDetectedURLs = jest.fn();

  await act(async () => {
    await result.current.sendMessage(
      '继续聊聊',
      [],
      setInputValue,
      setAttachments,
      setDetectedURLs,
      false,
      'history-session-1'
    );
  });

  const formData = jest.mocked(ChatAPI.sendMessageStreaming).mock.calls[0][0];
  expect(formData.get('session_id')).toBe('history-session-1');
});
