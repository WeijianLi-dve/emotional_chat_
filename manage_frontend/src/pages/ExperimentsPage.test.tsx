import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExperimentsPage } from './ExperimentsPage';
import { api } from '../api/client';

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../auth/AuthContext', () => ({
  Can: ({ children }: { children: React.ReactNode }) => children,
}));

describe('ExperimentsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({
      data: [
        {
          experiment_id: 'exp-1',
          name: '共情实验',
          groups: ['A', 'B'],
          weights: [0.5, 0.5],
          enabled: true,
          start_date: '2026-11-24T00:00:00',
          metadata: { prompt_variants: { A: '简洁', B: '共情' } },
        },
      ],
    });
  });

  it('loads experiment rows and exposes management actions', async () => {
    render(<ExperimentsPage />);

    expect(await screen.findByText('共情实验')).toBeInTheDocument();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/ab-testing/experiments'));
    expect(screen.getByRole('button', { name: /统计/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /复制/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /归档/ })).toBeInTheDocument();
  });
});
