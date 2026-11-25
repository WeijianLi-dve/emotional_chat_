import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CommandPalette from './CommandPalette';

test('filters actions and runs the selected command', async () => {
  const onClose = jest.fn();
  const run = jest.fn();
  render(
    <CommandPalette
      open
      onClose={onClose}
      actions={[
        {
          id: 'growth',
          label: '情绪与成长',
          description: '查看趋势',
          keywords: ['growth'],
          run,
        },
        {
          id: 'privacy',
          label: '隐私与数据',
          description: '隐私设置',
          keywords: ['privacy'],
          run: jest.fn(),
        },
      ]}
    />
  );

  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'growth' },
  });
  fireEvent.click(screen.getByText('情绪与成长'));

  await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
  expect(onClose).toHaveBeenCalledTimes(1);
});
