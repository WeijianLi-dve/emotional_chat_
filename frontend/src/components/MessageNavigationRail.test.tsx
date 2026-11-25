import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import MessageNavigationRail from './MessageNavigationRail';

const buildMessages = (count) =>
  Array.from({ length: count }, (_, index) => ({
    id: `user-${index + 1}`,
    role: index % 2 === 0 ? 'user' : 'assistant',
    content: index % 2 === 0 ? `用户消息 ${index + 1}` : `回答 ${index + 1}`,
  }));

test('renders one anchor per user message and exposes previews', () => {
  render(
    <MessageNavigationRail
      messages={buildMessages(41)}
      scrollContainerRef={{ current: null }}
    />
  );

  expect(screen.getByRole('navigation', { name: '用户消息导航' })).toBeTruthy();
  expect(window.getComputedStyle(
    screen.getByRole('navigation', { name: '用户消息导航' })
  ).flexDirection).toBe('column');
  const anchors = screen.getAllByRole('button', { name: /跳转到第 \d+ 条用户消息/ });
  expect(anchors).toHaveLength(21);

  fireEvent.pointerEnter(anchors[0]);
  expect(screen.getByText('第 1 条用户消息')).toBeTruthy();
  expect(screen.getByText('用户消息 1')).toBeTruthy();
});

test('scrolls the chat container when an anchor is clicked', () => {
  const container = document.createElement('div');
  const anchor = document.createElement('div');
  anchor.id = 'message-user-1';
  container.appendChild(anchor);
  container.scrollTo = jest.fn();
  Object.defineProperty(container, 'clientWidth', {
    configurable: true,
    value: 1200,
  });
  document.body.appendChild(container);

  render(
    <MessageNavigationRail
      messages={[{ id: 'user-1', role: 'user', content: '需要定位的消息' }]}
      scrollContainerRef={{ current: container }}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /跳转到第 1 条用户消息/ }));

  expect(container.scrollTo).toHaveBeenCalledWith(
    expect.objectContaining({ top: 0, behavior: expect.any(String) })
  );
  container.remove();
});

test('uses the internal rail scroll when many anchors overflow', () => {
  render(
    <MessageNavigationRail
      messages={buildMessages(81)}
      scrollContainerRef={{ current: null }}
    />
  );

  const scrollArea = document.querySelector('[data-message-navigation-scroll]');
  Object.defineProperty(scrollArea, 'clientHeight', {
    configurable: true,
    value: 200,
  });
  Object.defineProperty(scrollArea, 'scrollHeight', {
    configurable: true,
    value: 1000,
  });

  fireEvent.wheel(scrollArea, { deltaY: 180 });

  expect(scrollArea.scrollTop).toBe(180);
});

test('binds internal rail scrolling after history loads asynchronously', () => {
  const { rerender } = render(
    <MessageNavigationRail
      messages={[]}
      scrollContainerRef={{ current: null }}
    />
  );

  rerender(
    <MessageNavigationRail
      messages={buildMessages(81)}
      scrollContainerRef={{ current: null }}
    />
  );

  const scrollArea = document.querySelector('[data-message-navigation-scroll]');
  Object.defineProperty(scrollArea, 'clientHeight', {
    configurable: true,
    value: 200,
  });
  Object.defineProperty(scrollArea, 'scrollHeight', {
    configurable: true,
    value: 1000,
  });

  fireEvent.wheel(scrollArea, { deltaY: 240 });

  expect(scrollArea.scrollTop).toBe(240);
});

test('hides the rail when the chat column is narrow', async () => {
  const container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', {
    configurable: true,
    value: 760,
  });
  document.body.appendChild(container);

  render(
    <MessageNavigationRail
      messages={buildMessages(9)}
      scrollContainerRef={{ current: container }}
    />
  );

  await waitFor(() =>
    expect(
      screen.queryByRole('navigation', { name: '用户消息导航' })
    ).toBeNull()
  );
  container.remove();
});
