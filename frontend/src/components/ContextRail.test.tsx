import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ContextRail from './ContextRail';
import { AppFeedbackProvider } from '../contexts/AppFeedbackContext';
import ChatAPI from '../services/ChatAPI';

jest.mock('../services/ChatAPI', () => ({
  searchUserMemories: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(ChatAPI.searchUserMemories).mockResolvedValue({
    memories: [
      {
        id: 'memory-1',
        summary: '用户最近睡眠有所改善',
      },
    ],
  });
});

test('keeps related memories collapsed until the user expands them', async () => {
  render(
    <AppFeedbackProvider>
      <ContextRail
        currentUserId="user-1"
        sessionId="session-1"
        messages={[
          {
            id: 'message-1',
            role: 'user',
            content: '最近睡眠不太好',
          },
        ]}
        suggestions={[]}
        attachments={[]}
        onSuggestionClick={jest.fn()}
        onOpenEmotionTools={jest.fn()}
        onAddAttachment={jest.fn()}
      />
    </AppFeedbackProvider>
  );

  await waitFor(() =>
    expect(ChatAPI.searchUserMemories).toHaveBeenCalledWith(
      'user-1',
      '最近睡眠不太好',
      3
    )
  );
  expect(screen.queryByText('用户最近睡眠有所改善')).toBeNull();
  expect(screen.getByRole('button', { name: '展开' }).getAttribute('aria-expanded')).toBe('false');

  fireEvent.click(screen.getByRole('button', { name: '展开' }));

  expect(await screen.findByText('用户最近睡眠有所改善')).toBeTruthy();
  expect(screen.getByText(/检索依据：最新一条用户消息/)).toBeTruthy();
  expect(screen.getByText(/最近睡眠不太好/)).toBeTruthy();
  expect(screen.getByRole('button', { name: '收起' }).getAttribute('aria-expanded')).toBe('true');
});

test('uses the current topic instead of stale refs from an earlier answer', async () => {
  jest.mocked(ChatAPI.searchUserMemories).mockResolvedValueOnce({
    memories: [
      {
        id: 'memory-book',
        summary: '用户喜欢讨论路遥作品',
      },
    ],
  });
  render(
    <AppFeedbackProvider>
      <ContextRail
        currentUserId="user-1"
        sessionId="session-1"
        messages={[
          {
            id: 'message-1',
            role: 'user',
            content: '继续聊聊路遥的《人生》',
          },
          {
            id: 'message-2',
            role: 'assistant',
            content: '高加林的选择让人惋惜。',
            activity: {
              memoryRefs: [
                {
                  id: 'memory-book',
                  summary: '用户喜欢讨论路遥作品',
                },
              ],
            },
          },
        ]}
        suggestions={[]}
        attachments={[]}
        onSuggestionClick={jest.fn()}
        onOpenEmotionTools={jest.fn()}
        onAddAttachment={jest.fn()}
      />
    </AppFeedbackProvider>
  );

  fireEvent.click(screen.getByRole('button', { name: '展开' }));
  expect(await screen.findByText('用户喜欢讨论路遥作品')).toBeTruthy();
  expect(screen.getByText('当前话题匹配 1 条记忆')).toBeTruthy();
  expect(ChatAPI.searchUserMemories).toHaveBeenCalledWith(
    'user-1',
    '继续聊聊路遥的《人生》',
    3
  );
});

test('uses the explicitly selected message as the retrieval basis', async () => {
  jest.mocked(ChatAPI.searchUserMemories).mockResolvedValueOnce({ memories: [] });
  render(
    <AppFeedbackProvider>
      <ContextRail
        currentUserId="user-1"
        sessionId="session-1"
        messages={[
          {
            id: 'message-weather',
            role: 'user',
            content: '今天天气如何？',
          },
          {
            id: 'message-overtime',
            role: 'user',
            content: '还知道周六加班是什么时候吗？',
          },
        ]}
        selectedMessage={{
          id: 'message-weather',
          role: 'user',
          content: '今天天气如何？',
        }}
        suggestions={[]}
        attachments={[]}
        onSuggestionClick={jest.fn()}
        onOpenEmotionTools={jest.fn()}
        onAddAttachment={jest.fn()}
        onClearSelectedMessage={jest.fn()}
      />
    </AppFeedbackProvider>
  );

  await waitFor(() =>
    expect(ChatAPI.searchUserMemories).toHaveBeenCalledWith(
      'user-1',
      '今天天气如何？',
      3
    )
  );
  fireEvent.click(screen.getByRole('button', { name: '展开' }));
  expect(screen.getByText('检索依据：已选消息')).toBeTruthy();
  expect(screen.getByText(/今天天气如何/)).toBeTruthy();
  expect(screen.queryByText(/周六加班/)).toBeNull();
});

test('a selected persisted message can start a new conversation branch', async () => {
  const selectedMessage = {
    id: 'message-weather',
    dbId: 42,
    role: 'user',
    content: '今天天气如何？',
  };
  const onBranchSelectedMessage = jest.fn();
  render(
    <AppFeedbackProvider>
      <ContextRail
        currentUserId="user-1"
        sessionId="session-1"
        messages={[selectedMessage]}
        selectedMessage={selectedMessage}
        suggestions={[]}
        attachments={[]}
        onSuggestionClick={jest.fn()}
        onOpenEmotionTools={jest.fn()}
        onAddAttachment={jest.fn()}
        onClearSelectedMessage={jest.fn()}
        onBranchSelectedMessage={onBranchSelectedMessage}
      />
    </AppFeedbackProvider>
  );

  fireEvent.click(screen.getByRole('button', { name: '展开' }));
  fireEvent.click(screen.getByRole('button', { name: '从此消息分支' }));
  expect(onBranchSelectedMessage).toHaveBeenCalledWith(selectedMessage);
});

test('memory basis request expands and highlights related memories', async () => {
  const selectedMessage = {
    id: 'message-weather',
    role: 'user',
    content: '今天天气如何？',
  };
  render(
    <AppFeedbackProvider>
      <ContextRail
        currentUserId="user-1"
        sessionId="session-1"
        messages={[selectedMessage]}
        selectedMessage={selectedMessage}
        suggestions={[]}
        attachments={[]}
        onSuggestionClick={jest.fn()}
        onOpenEmotionTools={jest.fn()}
        onAddAttachment={jest.fn()}
        onClearSelectedMessage={jest.fn()}
        memoryFocusRequest={1}
      />
    </AppFeedbackProvider>
  );

  expect(await screen.findByText('检索依据：已选消息')).toBeTruthy();
  expect(
    screen
      .getByRole('button', { name: '收起' })
      .getAttribute('aria-expanded')
  ).toBe('true');
  expect(
    screen.getByLabelText('当前会话相关记忆').getAttribute('tabindex')
  ).toBe('-1');
});
