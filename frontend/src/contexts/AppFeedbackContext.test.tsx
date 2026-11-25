import React, { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AppFeedbackProvider, useAppFeedback } from './AppFeedbackContext';

const FeedbackHarness = () => {
  const { message, confirm } = useAppFeedback();
  const [result, setResult] = useState('');

  return (
    <div>
      <button
        type="button"
        onClick={() => message.success('资料已保存。', { duration: 0 })}
      >
        显示消息
      </button>
      <button
        type="button"
        onClick={async () => {
          const confirmed = await confirm({
            title: '删除这个对话？',
            content: '删除后无法恢复。',
            okText: '确认删除',
            danger: true,
          });
          setResult(String(confirmed));
        }}
      >
        请求确认
      </button>
      <output>{result}</output>
    </div>
  );
};

test('shows a global message and resolves a confirmation dialog', async () => {
  render(
    <AppFeedbackProvider>
      <FeedbackHarness />
    </AppFeedbackProvider>
  );

  fireEvent.click(screen.getByRole('button', { name: '显示消息' }));
  expect(screen.getByText('资料已保存。')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '请求确认' }));
  expect(screen.getByRole('alertdialog')).toBeTruthy();
  expect(screen.getByText('删除这个对话？')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

  expect(await screen.findByText('true')).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
});
