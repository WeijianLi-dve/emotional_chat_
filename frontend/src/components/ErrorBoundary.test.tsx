import React from 'react';
import { render, screen } from '@testing-library/react';
import ErrorBoundary from './ErrorBoundary';

const Broken = () => {
  throw new Error('broken');
};

test('renders a recoverable fallback when a child throws', () => {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>
  );

  expect(screen.getByRole('alert').textContent).toContain('页面遇到了问题');
  expect(screen.getByText('重新加载')).not.toBeNull();
  spy.mockRestore();
});
