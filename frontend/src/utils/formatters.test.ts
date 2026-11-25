import { formatHistorySessionTime } from './formatters';

describe('formatHistorySessionTime', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 10, 24, 12, 0, 0));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('keeps relative time within three days', () => {
    expect(
      formatHistorySessionTime(new Date(2026, 10, 22, 12, 0, 0)),
    ).toBe('2天前');
    expect(
      formatHistorySessionTime(new Date(2026, 10, 21, 12, 0, 0)),
    ).toBe('3天前');
  });

  test('shows a concrete date after three days', () => {
    expect(
      formatHistorySessionTime(new Date(2026, 10, 20, 11, 59, 59)),
    ).toBe('2026年11月20日');
  });
});
