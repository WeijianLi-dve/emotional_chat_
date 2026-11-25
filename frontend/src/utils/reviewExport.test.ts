import {
  buildWeeklyReviewMarkdown,
  weeklyReviewFilename,
} from './reviewExport';

test('weekly review export contains aggregates but never chat transcripts', () => {
  const markdown = buildWeeklyReviewMarkdown({
    week_start: '2026-11-17',
    week_end: '2026-11-23',
    helpful_feedback_count: 4,
    checkins: 3,
    completed_plans: 1,
    positive_recommendations: 2,
    practices: [
      {
        content_id: 'breathing_4_6',
        practice_count: 2,
        average_rating: 4.5,
        helpful_rate: 1,
      },
    ],
    privacy_note: '仅返回聚合结果。',
    messages: [{ content: '不应被导出的聊天原文' }],
  });

  expect(markdown).toContain('有帮助的反馈：4');
  expect(markdown).toContain('breathing_4_6');
  expect(markdown).toContain('不包含聊天原文');
  expect(markdown).not.toContain('不应被导出的聊天原文');
  expect(weeklyReviewFilename({ week_start: '2026-11-17' })).toBe(
    '心屿周回顾_2026-11-17.md'
  );
});

test('unchecked review sections are omitted', () => {
  const markdown = buildWeeklyReviewMarkdown(
    {
      helpful_feedback_count: 4,
      privacy_note: '隐私说明',
      practices: [],
    },
    { stats: false, practices: false, privacy: true }
  );

  expect(markdown).not.toContain('## 本周数据');
  expect(markdown).not.toContain('## 练习效果');
  expect(markdown).toContain('隐私说明');
});
