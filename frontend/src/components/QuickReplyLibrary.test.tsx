import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import QuickReplyLibrary from './QuickReplyLibrary';
import { storage } from '../utils/storage';

beforeEach(() => {
  window.localStorage.clear();
});

test('default expressions can be inserted and custom ones persist per user', () => {
  const onInsert = jest.fn();
  render(<QuickReplyLibrary userId="alice" onInsert={onInsert} />);

  fireEvent.click(screen.getByRole('button', { name: '我现在只是想被听见' }));
  expect(onInsert).toHaveBeenCalledWith('我现在只是想被听见');

  fireEvent.click(screen.getByRole('button', { name: '管理' }));
  const manager = screen.getByRole('dialog', { name: '管理快捷表达' });
  expect(screen.getByLabelText('我的快捷表达').contains(manager)).toBe(false);
  fireEvent.change(screen.getByLabelText('新增快捷表达'), {
    target: { value: '请慢一点，陪我待一会儿' },
  });
  fireEvent.click(screen.getByRole('button', { name: '添加快捷表达' }));

  expect(storage.get('quickReplies', [], { userId: 'alice' })).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ text: '请慢一点，陪我待一会儿' }),
    ])
  );
});
