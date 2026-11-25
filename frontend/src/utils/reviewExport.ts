const STAT_LABELS = {
  helpful_feedback_count: '有帮助的反馈',
  checkins: '完成打卡',
  completed_plans: '完成计划',
  positive_recommendations: '推荐有帮助',
};

export const buildWeeklyReviewMarkdown = (
  review,
  sections = { stats: true, practices: true, privacy: true }
) => {
  const data = review || {};
  const lines = [
    '# 我的心屿周回顾',
    '',
    `统计范围：${data.week_start || '最近 7 天'} 至 ${data.week_end || '今天'}`,
    '',
    '> 这是一份由个人使用记录聚合的回顾，不包含聊天原文、联系人信息或诊断结论。',
    '',
  ];
  if (sections.stats) {
    lines.push('## 本周数据');
    Object.entries(STAT_LABELS).forEach(([key, label]) => {
      lines.push(`- ${label}：${Number(data[key] || 0)}`);
    });
    lines.push('');
  }
  if (sections.practices) {
    lines.push('## 练习效果');
    if (Array.isArray(data.practices) && data.practices.length) {
      data.practices.forEach((item) => {
        const rating = item.average_rating
          ? `；平均评分 ${item.average_rating}/5`
          : '';
        lines.push(
          `- ${item.content_id}：练习 ${Number(item.practice_count || 0)} 次${rating}；有帮助 ${Math.round(
            Number(item.helpful_rate || 0) * 100
          )}%`
        );
      });
    } else {
      lines.push('- 本周还没有带评分的练习记录。');
    }
    lines.push('');
  }
  if (sections.privacy && data.privacy_note) {
    lines.push('## 隐私说明', '', data.privacy_note, '');
  }
  lines.push('由心屿生成。你可以随时删除或停止保存相关记录。');
  return lines.join('\n');
};

export const weeklyReviewFilename = (review) =>
  `心屿周回顾_${String(review?.week_start || '最近7天').replace(
    /[^0-9A-Za-z_-]/g,
    '-'
  )}.md`;
