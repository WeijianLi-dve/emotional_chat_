const NAIVE_DATETIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/;

// 后端历史数据使用无时区的 UTC 时间；显式补上 UTC 后再交给浏览器转换。
export const parseDateTime = (value: string | number | Date | null | undefined) => {
  if (value instanceof Date) return value;
  if (typeof value !== 'string') return new Date(value);

  const trimmed = value.trim();
  if (NAIVE_DATETIME_PATTERN.test(trimmed)) {
    return new Date(`${trimmed.replace(' ', 'T')}Z`);
  }
  return new Date(trimmed);
};

// 格式化时间戳（用于消息）
export const formatTimestamp = (date?: string | number | Date | null) => {
  if (!date) return '';
  const now = new Date();
  const messageDate = parseDateTime(date);
  if (Number.isNaN(messageDate.getTime())) return '';
  const diffMs = Math.max(0, now.getTime() - messageDate.getTime());
  const diffMins = Math.floor(diffMs / 60000);
  
  if (diffMins < 1) return '刚刚';
  if (diffMins < 60) return `${diffMins}分钟前`;
  
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}小时前`;
  
  return messageDate.toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

// 格式化相对时间（用于会话列表）
export const formatRelativeTime = (date?: string | number | Date | null) => {
  if (!date) return '';
  const now = new Date();
  const targetDate = parseDateTime(date);
  if (Number.isNaN(targetDate.getTime())) return '';
  const diffMs = Math.max(0, now.getTime() - targetDate.getTime());
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  
  if (diffMins < 1) return '刚刚';
  if (diffMins < 60) return `${diffMins}分钟前`;
  if (diffHours < 24) return `${diffHours}小时前`;
  if (diffDays === 1) return '昨天';
  if (diffDays < 7) return `${diffDays}天前`;
  if (diffDays < 30) {
    const weeks = Math.floor(diffDays / 7);
    return `${weeks}周前`;
  }
  if (diffDays < 365) {
    const months = Math.floor(diffDays / 30);
    return `${months}个月前`;
  }
  
  // 超过一年，显示具体日期
  return targetDate.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
};

// 管理对话记录：3 天内使用相对时间，超过 3 天显示具体年月日。
export const formatHistorySessionTime = (
  date?: string | number | Date | null,
) => {
  if (!date) return '';
  const targetDate = parseDateTime(date);
  if (Number.isNaN(targetDate.getTime())) return '';

  const now = new Date();
  const diffMs = Math.max(0, now.getTime() - targetDate.getTime());
  if (diffMs <= 3 * 24 * 60 * 60 * 1000) {
    return formatRelativeTime(date);
  }

  return `${targetDate.getFullYear()}年${
    targetDate.getMonth() + 1
  }月${targetDate.getDate()}日`;
};

// 格式化文件大小
export const formatFileSize = (bytes: number) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

// URL检测函数
export const detectURLs = (text: string) => {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  return text.match(urlRegex) || [];
};

