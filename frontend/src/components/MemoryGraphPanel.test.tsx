import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import MemoryGraphPanel from './MemoryGraphPanel';
import { AppFeedbackProvider } from '../contexts/AppFeedbackContext';
import ChatAPI from '../services/ChatAPI';

jest.mock('../services/ChatAPI', () => ({
  getMemoryKnowledgeGraph: jest.fn(),
  getMemorySummaries: jest.fn(),
  getPersonalFavorites: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(ChatAPI.getMemoryKnowledgeGraph).mockResolvedValue({
    scope_label: '与当前话题相关',
    nodes: [],
    edges: [],
    summary: { nodes: 0, edges: 0, conflicts: 0 },
  });
  jest.mocked(ChatAPI.getMemorySummaries).mockResolvedValue({ summaries: [] });
  jest.mocked(ChatAPI.getPersonalFavorites).mockResolvedValue({ favorites: [] });
});

test('defaults the memory graph to the current topic and can switch scope', async () => {
  render(
    <AppFeedbackProvider>
      <MemoryGraphPanel
        isOpen
        onClose={jest.fn()}
        userId="alice"
        messages={[
          {
            id: 'message-1',
            role: 'user',
            content: '聊聊路遥的《人生》',
          },
        ]}
      />
    </AppFeedbackProvider>
  );

  await waitFor(() =>
    expect(ChatAPI.getMemoryKnowledgeGraph).toHaveBeenCalledWith('alice', {
      scope: 'related',
      query: '聊聊路遥的《人生》',
    })
  );
  expect(
    await screen.findByText(
      '当前话题没有匹配的长期记忆。聊天记录仍会保存在当前会话中。'
    )
  ).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '最近 7 天' }));
  await waitFor(() =>
    expect(ChatAPI.getMemoryKnowledgeGraph).toHaveBeenCalledWith('alice', {
      scope: 'recent_7d',
      query: '聊聊路遥的《人生》',
    })
  );
});
