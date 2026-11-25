const TOPIC_RULES = [
  {
    id: 'work-study',
    label: '工作与学习',
    keywords: ['工作', '加班', '老板', '同事', '项目', '会议', '考试', '学习', '论文', '学业'],
  },
  {
    id: 'relationships',
    label: '关系与陪伴',
    keywords: ['家人', '父母', '朋友', '伴侣', '男朋友', '女朋友', '前任', '分手', '关系', '陪伴', '孤独'],
  },
  {
    id: 'reading-media',
    label: '阅读与作品',
    keywords: ['书', '小说', '作者', '文学', '阅读', '路遥', '人生', '许三观', '电影', '电视剧', '角色'],
  },
  {
    id: 'body-emotion',
    label: '情绪与身体',
    keywords: ['睡', '失眠', '身体', '头疼', '累', '疲惫', '焦虑', '难过', '愤怒', '心情', '压力'],
  },
  {
    id: 'growth-actions',
    label: '成长与行动',
    keywords: ['计划', '打卡', '习惯', '目标', '运动', '跑步', '冥想', '练习', '复盘'],
  },
  {
    id: 'daily-life',
    label: '日常与记录',
    keywords: ['天气', '吃饭', '早餐', '午餐', '晚餐', '今天', '周末', '记录'],
  },
];

const EMOTION_TOPICS = {
  anxious: '焦虑与压力',
  sad: '低落与难过',
  lonely: '孤独与陪伴',
  angry: '生气与边界',
  frustrated: '挫折与压力',
  happy: '开心与进展',
  excited: '兴奋与期待',
  grateful: '感谢与连接',
  confused: '困惑与梳理',
};

const FALLBACK_TOPIC = {
  id: 'other',
  label: '其他心情',
};

export const classifyMessageTopic = (message, previousTopic = FALLBACK_TOPIC) => {
  if (message?.role !== 'user') return previousTopic;
  const text = String(message?.content || '').toLowerCase();
  let best = null;
  let bestScore = 0;
  TOPIC_RULES.forEach((rule) => {
    const score = rule.keywords.reduce(
      (total, keyword) => total + (text.includes(keyword) ? 1 : 0),
      0
    );
    if (score > bestScore) {
      best = rule;
      bestScore = score;
    }
  });
  if (best) return best;
  if (EMOTION_TOPICS[message?.emotion]) {
    return {
      id: `emotion-${message.emotion}`,
      label: EMOTION_TOPICS[message.emotion],
    };
  }
  return previousTopic?.id === 'other' ? previousTopic : FALLBACK_TOPIC;
};

export const buildTopicGroups = (messages = []) => {
  const groups = [];
  let currentTopic = FALLBACK_TOPIC;
  messages.forEach((message) => {
    currentTopic = classifyMessageTopic(message, currentTopic);
    let group = groups.find((item) => item.id === currentTopic.id);
    if (!group) {
      group = {
        id: currentTopic.id,
        label: currentTopic.label,
        messages: [],
        emotions: [],
      };
      groups.push(group);
    }
    group.messages.push(message);
    if (message.role === 'user' && message.emotion) {
      group.emotions.push(message.emotion);
    }
  });
  return groups.map((group) => {
    const firstUser = group.messages.find(
      (item) => item.role === 'user' && item.content
    );
    return {
      ...group,
      emotions: Array.from(new Set(group.emotions)),
      preview: String(firstUser?.content || group.messages[0]?.content || '').slice(
        0,
        120
      ),
      startAt: group.messages[0]?.timestamp || null,
      endAt: group.messages[group.messages.length - 1]?.timestamp || null,
    };
  });
};

export const shouldOfferTopicFolding = (messages = []) =>
  messages.length >= 20 &&
  new Set(
    messages
      .filter((item) => item.role === 'user')
      .map((item) => classifyMessageTopic(item).id)
  ).size >= 2;

export { TOPIC_RULES, FALLBACK_TOPIC };
