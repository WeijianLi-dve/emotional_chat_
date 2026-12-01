import axios from 'axios';
import {
  getAppLockToken,
  getStoredToken,
  storeTokens,
} from './tokenStorage';

// Use local server for development, external server for production
const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';
axios.defaults.withCredentials = true;

const refreshAccessToken = async () => {
  const refreshed = await axios.post(
    `${API_BASE_URL}/auth/refresh`,
    {},
    { withCredentials: true, skipAuthRefresh: true },
  );
  storeTokens(refreshed.data.access_token);
  window.dispatchEvent(
    new CustomEvent('xinyu-auth-refreshed', { detail: refreshed.data.user })
  );
  return refreshed.data.access_token;
};

axios.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers = config.headers || ({} as any);
    (config.headers as any).Authorization = `Bearer ${token}`;
  }
  const appLockToken = getAppLockToken();
  if (appLockToken) {
    config.headers = config.headers || ({} as any);
    (config.headers as any)['X-App-Lock-Token'] = appLockToken;
  }
  return config;
});

axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config || {};
    if (error.response?.status === 423) {
      window.dispatchEvent(new Event('xinyu-app-lock-requested'));
    }
    if (
      error.response?.status === 401 &&
      !original._retry &&
      !original.skipAuthRefresh
    ) {
      original._retry = true;
      try {
        const accessToken = await refreshAccessToken();
        original.headers = original.headers || {};
        (original.headers as any).Authorization = `Bearer ${accessToken}`;
        return axios(original);
      } catch {
        window.dispatchEvent(new Event('xinyu-auth-expired'));
      }
    } else if (error.response?.status === 401) {
      window.dispatchEvent(new Event('xinyu-auth-expired'));
    }
    return Promise.reject(error);
  }
);

class ChatAPI {
  static async getNews(
    category = 'general',
    limit = 8,
    refresh = false
  ) {
    const response = await axios.get(`${API_BASE_URL}/news`, {
      params: { category, limit, refresh },
    });
    return response.data;
  }

  static async sendMessage(data) {
    try {
      const response = await axios.post(`${API_BASE_URL}/chat`, data, {
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (error) {
      console.error('发送消息失败:', error);
      throw error;
    }
  }

  static async sendMessageWithAttachments(formData) {
    try {
      const response = await axios.post(`${API_BASE_URL}/chat/with-attachments`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      return response.data;
    } catch (error) {
      console.error('发送带附件的消息失败:', error);
      throw error;
    }
  }

  /**
   * 流式发送消息（SSE），支持附件。
   * @param {FormData} formData 包含 message, user_id, session_id, files 等
   * @param {function} onToken  每收到一个 token 时回调 (tokenString)
   * @param {function} onDone   完成时回调 ({session_id, emotion, suggestions})
   * @param {function} onError  出错时回调 (errorString)
   * @returns {function} abort  调用可取消请求
   */
  static sendMessageStreaming(formData, { onToken, onDone, onError }) {
    const controller = new AbortController();

    (async () => {
      try {
        let token = getStoredToken();
        const requestStream = () => fetch(`${API_BASE_URL}/chat/stream`, {
          method: 'POST',
          body: formData,
          signal: controller.signal,
          credentials: 'include',
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(getAppLockToken()
              ? { 'X-App-Lock-Token': getAppLockToken() as string }
              : {}),
          },
        });
        let response = await requestStream();

        if (response.status === 401) {
          try {
            token = await refreshAccessToken();
            response = await requestStream();
          } catch {
            window.dispatchEvent(new Event('xinyu-auth-expired'));
          }
        }

        if (!response.ok) {
          if (response.status === 423) {
            window.dispatchEvent(new Event('xinyu-app-lock-requested'));
          }
          if (response.status === 401) {
            window.dispatchEvent(new Event('xinyu-auth-expired'));
          }
          let detail = '';
          try {
            const body = await response.json();
            detail = String(body?.detail || '');
          } catch {
            // Do not expose transport or upstream response bodies to the UI.
          }
          onError && onError(
            detail
              ? `请求失败 (${response.status})：${detail}`
              : `服务器错误 (${response.status})`
          );
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let terminal = false;

        const handleLine = (line: string) => {
          if (!line.startsWith('data: ')) return;
          const payload = line.slice(6).trim();
          if (payload === '[DONE]' || !payload) return;
          try {
            const data = JSON.parse(payload);
            if (data.type === 'token' && data.content) {
              onToken && onToken(data.content);
            } else if (data.type === 'done') {
              terminal = true;
              onDone && onDone(data);
            } else if (data.type === 'error') {
              terminal = true;
              onError && onError(data.content || '未知错误');
            }
          } catch {
            // Ignore malformed fragments; EOF handling reports hard failures.
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop(); // keep incomplete line

          for (const line of lines) handleLine(line);
        }
        buffer += decoder.decode();
        for (const line of buffer.split('\n')) handleLine(line);
        if (!terminal) {
          onError && onError('连接意外中断，请重试');
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          onError && onError(err.message || '网络错误');
        }
      }
    })();

    return () => controller.abort();
  }

  static async submitFeedback(feedbackData) {
    try {
      const response = await axios.post(`${API_BASE_URL}/feedback`, feedbackData, {
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (error) {
      console.error('提交反馈失败:', error);
      throw error;
    }
  }

  static async getFeedbackStatistics() {
    try {
      const response = await axios.get(`${API_BASE_URL}/feedback/statistics`);
      return response.data;
    } catch (error) {
      console.error('获取反馈统计失败:', error);
      throw error;
    }
  }

  static async parseURL(data) {
    try {
      const response = await axios.post(`${API_BASE_URL}/chat/parse-url`, data, {
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (error) {
      console.error('URL解析失败:', error);
      throw error;
    }
  }

  static async getSessionHistory(sessionId, limit = 20) {
    try {
      const response = await axios.get(`${API_BASE_URL}/chat/sessions/${sessionId}/history`, {
        params: { limit }
      });
      return response.data;
    } catch (error) {
      console.error('获取会话历史失败:', error);
      throw error;
    }
  }

  static async getSessionSummary(sessionId) {
    try {
      const response = await axios.get(`${API_BASE_URL}/chat/sessions/${sessionId}/summary`);
      return response.data;
    } catch (error) {
      console.error('获取会话摘要失败:', error);
      throw error;
    }
  }

  static async addKnowledge(text, category = 'general') {
    try {
      const response = await axios.post(`${API_BASE_URL}/knowledge`, {
        text,
        category
      });
      return response.data;
    } catch (error) {
      console.error('添加知识失败:', error);
      throw error;
    }
  }

  static async addEmotionExample(text, emotion, intensity) {
    try {
      const response = await axios.post(`${API_BASE_URL}/emotion-examples`, {
        text,
        emotion,
        intensity
      });
      return response.data;
    } catch (error) {
      console.error('添加情感示例失败:', error);
      throw error;
    }
  }

  static async getUserSessions(userId, limit = 50) {
    try {
      const response = await axios.get(`${API_BASE_URL}/chat/users/${userId}/sessions`, {
        params: { limit }
      });
      return response.data;
    } catch (error) {
      console.error('获取用户会话列表失败:', error);
      throw error;
    }
  }

  static async getUserMemories(userId, limit = 3) {
    const response = await axios.get(`${API_BASE_URL}/memory/users/${userId}/memories`, {
      params: { limit }
    });
    return response.data;
  }

  static async searchUserMemories(userId, query, limit = 5) {
    const response = await axios.get(`${API_BASE_URL}/memory/users/${userId}/memories/search`, {
      params: { query, n_results: limit, days_limit: 3650 }
    });
    return response.data;
  }

  static async deleteSession(sessionId) {
    try {
      const response = await axios.delete(`${API_BASE_URL}/chat/sessions/${sessionId}`);
      return response.data;
    } catch (error) {
      console.error('删除会话失败:', error);
      throw error;
    }
  }

  static async renameSession(sessionId, userId, title) {
    try {
      const response = await axios.patch(`${API_BASE_URL}/chat/sessions/${sessionId}`, {
        user_id: userId,
        title,
      });
      return response.data;
    } catch (error) {
      console.error('重命名会话失败:', error);
      throw error;
    }
  }

  static async updateSessionMetadata(sessionId, updates) {
    const response = await axios.patch(
      `${API_BASE_URL}/chat/sessions/${encodeURIComponent(sessionId)}/metadata`,
      updates
    );
    return response.data;
  }

  static async branchSession(sessionId, messageId, title = null) {
    const response = await axios.post(
      `${API_BASE_URL}/chat/sessions/${encodeURIComponent(sessionId)}/branch`,
      { message_id: messageId, title }
    );
    return response.data;
  }

  static async updateMessageEmotion(sessionId, messageId, emotion, intensity = null) {
    const response = await axios.patch(
      `${API_BASE_URL}/chat/sessions/${encodeURIComponent(
        sessionId
      )}/messages/${encodeURIComponent(messageId)}/emotion`,
      { emotion, intensity }
    );
    return response.data;
  }

  static async exportSession(sessionId, format = 'markdown') {
    const response = await axios.get(
      `${API_BASE_URL}/chat/sessions/${encodeURIComponent(sessionId)}/export`,
      {
        params: { format },
        responseType: format === 'json' ? 'json' : 'text',
      }
    );
    return response.data;
  }

  static async getAvailableChatModels() {
    const response = await axios.get(`${API_BASE_URL}/chat/models`);
    return response.data;
  }

  static async searchUserSessions(userId, keyword = '', limit = 50) {
    try {
      const response = await axios.get(`${API_BASE_URL}/chat/users/${userId}/sessions/search`, {
        params: { keyword, limit }
      });
      return response.data;
    } catch (error) {
      console.error('搜索用户会话失败:', error);
      throw error;
    }
  }

  static async deleteSessionsBatch(sessionIds) {
    try {
      const response = await axios.post(`${API_BASE_URL}/chat/sessions/batch-delete`, sessionIds, {
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (error) {
      console.error('批量删除会话失败:', error);
      throw error;
    }
  }

  static async healthCheck() {
    try {
      const response = await axios.get(`${API_BASE_URL}/health`);
      return response.data;
    } catch (error) {
      console.error('健康检查失败:', error);
      throw error;
    }
  }

  static async requestCrisisHandoff(eventId) {
    const response = await axios.post(
      `${API_BASE_URL}/safety/crisis/events/${eventId}/handoff`
    );
    return response.data;
  }

  static async acknowledgeCrisisSafety(eventId, reasonCode = null) {
    const response = await axios.post(
      `${API_BASE_URL}/safety/crisis/events/${eventId}/acknowledge`,
      reasonCode ? { reason_code: reasonCode } : undefined
    );
    return response.data;
  }

  static async getCrisisResources() {
    const response = await axios.get(`${API_BASE_URL}/safety/resources`);
    return response.data;
  }

  static async exportUserData() {
    const response = await axios.get(`${API_BASE_URL}/privacy/export`, {
      responseType: 'blob',
    });
    return response;
  }

  static async getPrivacyConsents() {
    const response = await axios.get(`${API_BASE_URL}/privacy/consents`);
    return response.data;
  }

  static async recordPrivacyConsent(consent) {
    const response = await axios.post(`${API_BASE_URL}/privacy/consents`, consent);
    return response.data;
  }

  static async deleteAccount(password, confirmUsername) {
    const response = await axios.delete(`${API_BASE_URL}/privacy/account`, {
      data: { password, confirm_username: confirmUsername },
    });
    return response.data;
  }

  static async updateMemory(userId, memoryId, content, summary) {
    const response = await axios.patch(
      `${API_BASE_URL}/memory/users/${userId}/memories/${memoryId}`,
      { content, summary }
    );
    return response.data;
  }

  static async deleteMemory(userId, memoryId) {
    const response = await axios.delete(
      `${API_BASE_URL}/memory/users/${userId}/memories/${memoryId}`
    );
    return response.data;
  }

  static async deleteAllMemories(userId) {
    const response = await axios.delete(
      `${API_BASE_URL}/memory/users/${userId}/memories`
    );
    return response.data;
  }

  static async getMemoryTimeline(userId, limit = 100, includeExpired = true) {
    const response = await axios.get(`${API_BASE_URL}/memory/users/${userId}/timeline`, {
      params: { limit, include_expired: includeExpired },
    });
    return response.data;
  }

  static async confirmMemory(userId, memoryId, confirmed) {
    const response = await axios.patch(
      `${API_BASE_URL}/memory/users/${userId}/memories/${memoryId}/confirmation`,
      { confirmed }
    );
    return response.data;
  }

  static async updateMemoryRetention(userId, memoryId, sensitivity, expiresAt) {
    const response = await axios.patch(
      `${API_BASE_URL}/memory/users/${userId}/memories/${memoryId}/retention`,
      { sensitivity, expires_at: expiresAt }
    );
    return response.data;
  }

  static async getMemoryConflicts(userId) {
    const response = await axios.get(
      `${API_BASE_URL}/memory/users/${userId}/memories/conflicts`
    );
    return response.data;
  }

  static async detectSemanticMemoryConflicts(userId) {
    const response = await axios.post(
      `${API_BASE_URL}/memory/users/${userId}/memories/semantic-conflicts/detect`
    );
    return response.data;
  }

  static async resolveSemanticMemoryConflict(userId, conflictId, resolution) {
    const response = await axios.post(
      `${API_BASE_URL}/memory/users/${userId}/memories/semantic-conflicts/${conflictId}/resolve`,
      { resolution }
    );
    return response.data;
  }

  static async getMemoryPolicy(userId) {
    const response = await axios.get(
      `${API_BASE_URL}/memory/users/${userId}/memory-policy`
    );
    return response.data;
  }

  static async updateMemoryPolicy(userId, policy) {
    const response = await axios.put(
      `${API_BASE_URL}/memory/users/${userId}/memory-policy`,
      policy
    );
    return response.data;
  }

  static async getSemanticConflictEvaluation() {
    const response = await axios.get(
      `${API_BASE_URL}/memory/evaluation/semantic-conflicts`
    );
    return response.data;
  }

  static async runSemanticConflictEvaluation(useLlm = false) {
    const response = await axios.post(
      `${API_BASE_URL}/memory/evaluation/semantic-conflicts/run`,
      { use_llm: useLlm },
      { timeout: 120000 }
    );
    return response.data;
  }

  static async getMemoryKnowledgeGraph(userId: string, options: any = {}) {
    const response = await axios.get(
      `${API_BASE_URL}/memory/users/${encodeURIComponent(userId)}/graph`,
      {
        params: {
          scope: options.scope || 'all',
          query: options.query || '',
          memory_ids: (options.memoryIds || []).join(','),
        },
      }
    );
    return response.data;
  }

  static async batchReviewMemories(userId, review) {
    const response = await axios.post(
      `${API_BASE_URL}/memory/users/${userId}/memories/batch-review`,
      review
    );
    return response.data;
  }

  static async getCareSettings() {
    const response = await axios.get(`${API_BASE_URL}/care/settings`);
    return response.data;
  }

  static async updateCareSettings(settings) {
    const response = await axios.post(`${API_BASE_URL}/care/settings`, settings);
    return response.data;
  }

  static async pauseCare(minutes = 0) {
    const response = await axios.post(`${API_BASE_URL}/care/pause`, {
      minutes,
    });
    return response.data;
  }

  static async getPersonalizationConfig(userId) {
    const response = await axios.get(
      `${API_BASE_URL}/api/personalization/config/${encodeURIComponent(userId)}`
    );
    return response.data;
  }

  static async updatePersonalizationConfig(userId, config) {
    const response = await axios.post(
      `${API_BASE_URL}/api/personalization/config/${encodeURIComponent(userId)}`,
      config
    );
    return response.data;
  }

  static async getPersonalizationTemplates() {
    const response = await axios.get(
      `${API_BASE_URL}/api/personalization/templates`
    );
    return response.data;
  }

  static async applyPersonalizationTemplate(userId, templateId) {
    const response = await axios.post(
      `${API_BASE_URL}/api/personalization/config/${encodeURIComponent(
        userId
      )}/apply-template`,
      null,
      { params: { template_id: templateId } }
    );
    return response.data;
  }

  static async getCareNotifications() {
    const response = await axios.get(`${API_BASE_URL}/care/notifications`);
    return response.data;
  }

  static async trackNotificationClick(notificationId) {
    if (!notificationId) return null;
    const response = await axios.post(
      `${API_BASE_URL}/care/notifications/${encodeURIComponent(notificationId)}/click`
    );
    return response.data;
  }

  static async getActiveAnnouncements() {
    const response = await axios.get(`${API_BASE_URL}/care/announcements`);
    return response.data;
  }

  static async getCareTasks(limit = 30) {
    const response = await axios.get(`${API_BASE_URL}/care/tasks`, {
      params: { limit },
    });
    return response.data;
  }

  static async cancelCareTask(taskId) {
    const response = await axios.delete(`${API_BASE_URL}/care/tasks/${taskId}`);
    return response.data;
  }

  static async getMfaStatus() {
    const response = await axios.get(`${API_BASE_URL}/auth/mfa/status`);
    return response.data;
  }

  static async setupMfa() {
    const response = await axios.post(`${API_BASE_URL}/auth/mfa/setup`);
    return response.data;
  }

  static async enableMfa(code) {
    const response = await axios.post(`${API_BASE_URL}/auth/mfa/enable`, { code });
    return response.data;
  }

  static async disableMfa(password, code) {
    const response = await axios.post(`${API_BASE_URL}/auth/mfa/disable`, {
      password,
      code,
    });
    return response.data;
  }

  static async getEmotionCalendar(year, month) {
    const response = await axios.get(`${API_BASE_URL}/growth/calendar`, {
      params: { year, month },
    });
    return response.data;
  }

  static async getGrowthPlans() {
    const response = await axios.get(`${API_BASE_URL}/growth/plans`);
    return response.data;
  }

  static async createGrowthPlan(plan) {
    const response = await axios.post(`${API_BASE_URL}/growth/plans`, plan);
    return response.data;
  }

  static async updateGrowthPlan(planId, updates) {
    const response = await axios.patch(
      `${API_BASE_URL}/growth/plans/${encodeURIComponent(planId)}`,
      updates
    );
    return response.data;
  }

  static async addGrowthCheckin(planId, checkin) {
    const response = await axios.post(
      `${API_BASE_URL}/growth/plans/${encodeURIComponent(planId)}/checkins`,
      checkin
    );
    return response.data;
  }

  static async getMoodJournal(limit = 100) {
    const response = await axios.get(`${API_BASE_URL}/growth/journal`, {
      params: { limit },
    });
    return response.data;
  }

  static async createMoodJournal(entry) {
    const response = await axios.post(`${API_BASE_URL}/growth/journal`, entry);
    return response.data;
  }

  static async getWeeklyGrowthReport(weekStart: string | null = null) {
    const response = await axios.get(`${API_BASE_URL}/growth/weekly-report`, {
      params: weekStart ? { week_start: weekStart } : {},
    });
    return response.data;
  }

  static async getGrowthReviews() {
    const response = await axios.get(`${API_BASE_URL}/growth/reviews`);
    return response.data;
  }

  static async createGrowthReview(review) {
    const response = await axios.post(`${API_BASE_URL}/growth/reviews`, review);
    return response.data;
  }

  static async generateWeeklyInsight(weekStart, useLlm = true) {
    const response = await axios.post(`${API_BASE_URL}/growth/weekly-insight`, {
      week_start: weekStart || null,
      use_llm: useLlm,
    });
    return response.data;
  }

  static async getGrowthRecommendations(days = 30) {
    const response = await axios.get(`${API_BASE_URL}/growth/recommendations`, {
      params: { days },
    });
    return response.data;
  }

  static async submitGrowthRecommendationFeedback(category, signal) {
    const response = await axios.post(
      `${API_BASE_URL}/growth/recommendations/${encodeURIComponent(category)}/feedback`,
      { signal }
    );
    return response.data;
  }

  static async getGrowthLongTermTrends(granularity = 'month', periods = 6) {
    const response = await axios.get(`${API_BASE_URL}/growth/trends`, {
      params: { granularity, periods },
    });
    return response.data;
  }

  static async getGrowthArchive(granularity = 'month', periods = 6) {
    const response = await axios.get(`${API_BASE_URL}/growth/archive`, {
      params: { granularity, periods },
    });
    return response.data;
  }

  static async getGrowthTimeline(limit = 100) {
    const response = await axios.get(`${API_BASE_URL}/growth/timeline`, {
      params: { limit },
    });
    return response.data;
  }

  static async createGrowthTimelineEvent(event) {
    const response = await axios.post(`${API_BASE_URL}/growth/timeline`, event);
    return response.data;
  }

  static async updateGrowthTimelineEvent(eventId, updates) {
    const response = await axios.patch(
      `${API_BASE_URL}/growth/timeline/${encodeURIComponent(eventId)}`,
      updates
    );
    return response.data;
  }

  static async deleteGrowthTimelineEvent(eventId) {
    const response = await axios.delete(
      `${API_BASE_URL}/growth/timeline/${encodeURIComponent(eventId)}`
    );
    return response.data;
  }

  static async getGrowthCoachState() {
    const response = await axios.get(`${API_BASE_URL}/growth/coach/state`);
    return response.data;
  }

  static async updateGrowthCoachState(state) {
    const response = await axios.put(`${API_BASE_URL}/growth/coach/state`, state);
    return response.data;
  }

  static async getSelfHelpLibrary() {
    const response = await axios.get(`${API_BASE_URL}/growth/library`);
    return response.data;
  }

  static async toggleSelfHelpFavorite(contentId) {
    const response = await axios.post(
      `${API_BASE_URL}/growth/library/${encodeURIComponent(contentId)}/favorite`
    );
    return response.data;
  }

  static async recordSelfHelpPractice(contentId, record) {
    const response = await axios.post(
      `${API_BASE_URL}/growth/library/${encodeURIComponent(contentId)}/practice`,
      record
    );
    return response.data;
  }

  static async getSelfHelpPracticeHistory(limit = 100) {
    const response = await axios.get(`${API_BASE_URL}/growth/library/history`, {
      params: { limit },
    });
    return response.data;
  }

  static async getPersonalDashboard() {
    const response = await axios.get(`${API_BASE_URL}/personal/dashboard`);
    return response.data;
  }

  static async searchPersonalData(query, limit = 30) {
    const response = await axios.get(`${API_BASE_URL}/personal/search`, {
      params: { q: query, limit },
    });
    return response.data;
  }

  static async getPersonalSafetyPlan() {
    const response = await axios.get(`${API_BASE_URL}/personal/safety-plan`);
    return response.data;
  }

  static async updatePersonalSafetyPlan(plan) {
    const response = await axios.put(`${API_BASE_URL}/personal/safety-plan`, plan);
    return response.data;
  }

  static async getTrustedContacts() {
    const response = await axios.get(`${API_BASE_URL}/personal/trusted-contacts`);
    return response.data;
  }

  static async saveTrustedContact(contact, contactId = null) {
    const response = contactId
      ? await axios.patch(
          `${API_BASE_URL}/personal/trusted-contacts/${encodeURIComponent(contactId)}`,
          contact
        )
      : await axios.post(`${API_BASE_URL}/personal/trusted-contacts`, contact);
    return response.data;
  }

  static async deleteTrustedContact(contactId) {
    const response = await axios.delete(
      `${API_BASE_URL}/personal/trusted-contacts/${encodeURIComponent(contactId)}`
    );
    return response.data;
  }

  static async getMemorySummaries() {
    const response = await axios.get(`${API_BASE_URL}/personal/memory-summaries`);
    return response.data;
  }

  static async createMemorySummary(summary) {
    const response = await axios.post(
      `${API_BASE_URL}/personal/memory-summaries`,
      summary
    );
    return response.data;
  }

  static async updateMemorySummary(summaryId, summary) {
    const response = await axios.patch(
      `${API_BASE_URL}/personal/memory-summaries/${encodeURIComponent(summaryId)}`,
      summary
    );
    return response.data;
  }

  static async deleteMemorySummary(summaryId) {
    const response = await axios.delete(
      `${API_BASE_URL}/personal/memory-summaries/${encodeURIComponent(summaryId)}`
    );
    return response.data;
  }

  static async generateMemorySummaries() {
    const response = await axios.post(
      `${API_BASE_URL}/personal/memory-summaries/generate`
    );
    return response.data;
  }

  static async getContinuityPrompts() {
    const response = await axios.get(`${API_BASE_URL}/personal/continuity`);
    return response.data;
  }

  static async dismissContinuityPrompt(sourceMemoryId, options = {}) {
    const response = await axios.post(
      `${API_BASE_URL}/personal/continuity/${encodeURIComponent(sourceMemoryId)}/dismiss`,
      options
    );
    return response.data;
  }

  static async snoozeContinuityPrompt(sourceMemoryId, hours = 24) {
    const response = await axios.post(
      `${API_BASE_URL}/personal/continuity/${encodeURIComponent(sourceMemoryId)}/snooze`,
      { hours }
    );
    return response.data;
  }

  static async getPushConfig() {
    const response = await axios.get(`${API_BASE_URL}/care/push/config`);
    return response.data;
  }

  static async registerPushSubscription(subscription) {
    const response = await axios.post(
      `${API_BASE_URL}/care/push/subscriptions`,
      subscription
    );
    return response.data;
  }

  static async deletePushSubscription(subscriptionId) {
    const response = await axios.delete(
      `${API_BASE_URL}/care/push/subscriptions/${encodeURIComponent(subscriptionId)}`
    );
    return response.data;
  }

  static async getPersonalFavorites(limit = 24, cursor = null) {
    const response = await axios.get(`${API_BASE_URL}/personal/favorites`, {
      params: { limit, ...(cursor ? { cursor } : {}) },
    });
    return response.data;
  }

  static async togglePersonalFavorite(favorite) {
    const response = await axios.post(
      `${API_BASE_URL}/personal/favorites/toggle`,
      favorite
    );
    return response.data;
  }

  static async getPersonalWeeklyPlan() {
    const response = await axios.get(`${API_BASE_URL}/personal/weekly-plan`);
    return response.data;
  }

  static async getPracticeEffects() {
    const response = await axios.get(`${API_BASE_URL}/personal/practice-effects`);
    return response.data;
  }

  static async getWeeklyHelpfulReview() {
    const response = await axios.get(
      `${API_BASE_URL}/personal/weekly-helpful-review`
    );
    return response.data;
  }

  static async getAppLockStatus() {
    const response = await axios.get(`${API_BASE_URL}/personal/app-lock/status`);
    return response.data;
  }

  static async configureAppLock(config) {
    const response = await axios.put(
      `${API_BASE_URL}/personal/app-lock/config`,
      config
    );
    return response.data;
  }

  static async verifyAppLock(pin) {
    const response = await axios.post(
      `${API_BASE_URL}/personal/app-lock/verify`,
      { pin }
    );
    return response.data;
  }

  static async exportEncryptedBackup(password) {
    const response = await axios.post(
      `${API_BASE_URL}/personal/backup/export`,
      { password }
    );
    return response.data;
  }

  static async restoreEncryptedBackup(password, backup) {
    const response = await axios.post(
      `${API_BASE_URL}/personal/backup/restore`,
      { password, backup }
    );
    return response.data;
  }

  static async getGrowthBlockerPatterns(days = 90) {
    const response = await axios.get(`${API_BASE_URL}/growth/blockers`, {
      params: { days },
    });
    return response.data;
  }

  static async getGrowthReminders() {
    const response = await axios.get(`${API_BASE_URL}/growth/reminders`);
    return response.data;
  }

  static async getDueGrowthReminders() {
    const response = await axios.get(`${API_BASE_URL}/growth/reminders/due`);
    return response.data;
  }

  static async upsertGrowthReminder(planId, reminder) {
    const response = await axios.post(
      `${API_BASE_URL}/growth/plans/${encodeURIComponent(planId)}/reminder`,
      reminder
    );
    return response.data;
  }

  static async cancelGrowthReminder(reminderId) {
    const response = await axios.delete(
      `${API_BASE_URL}/growth/reminders/${encodeURIComponent(reminderId)}`
    );
    return response.data;
  }

  static async snoozeGrowthReminder(reminderId, minutes = 30) {
    const response = await axios.post(
      `${API_BASE_URL}/growth/reminders/${encodeURIComponent(reminderId)}/snooze`,
      { minutes }
    );
    return response.data;
  }

  static async getGrowthReminderStats(days = 30) {
    const response = await axios.get(`${API_BASE_URL}/growth/reminders/stats`, {
      params: { days },
    });
    return response.data;
  }

  static async getABExperiments() {
    const response = await axios.get(`${API_BASE_URL}/ab-testing/experiments`);
    return response.data;
  }

  static async createABExperiment(experiment) {
    const response = await axios.post(
      `${API_BASE_URL}/ab-testing/experiments`,
      experiment
    );
    return response.data;
  }

  static async disableABExperiment(experimentId) {
    const response = await axios.delete(
      `${API_BASE_URL}/ab-testing/experiments/${encodeURIComponent(experimentId)}`
    );
    return response.data;
  }

  static async getABExperimentStats(experimentId) {
    const response = await axios.get(
      `${API_BASE_URL}/ab-testing/experiments/${encodeURIComponent(experimentId)}/stats`
    );
    return response.data;
  }

  // Skills/Tools
  static async getSkillsCatalog() {
    const response = await axios.get(`${API_BASE_URL}/skills/catalog`);
    return response.data;
  }

  static async createSkill(skill) {
    const response = await axios.post(`${API_BASE_URL}/skills/catalog`, skill);
    return response.data;
  }

  static async installSkill(skillName) {
    const response = await axios.post(
      `${API_BASE_URL}/skills/${encodeURIComponent(skillName)}/install`
    );
    return response.data;
  }

  static async uninstallSkill(skillName) {
    const response = await axios.delete(
      `${API_BASE_URL}/skills/${encodeURIComponent(skillName)}/install`
    );
    return response.data;
  }

  static async executeSkill(skillName, parameters = {}) {
    const response = await axios.post(
      `${API_BASE_URL}/skills/${encodeURIComponent(skillName)}/execute`,
      { parameters }
    );
    return response.data;
  }

  static async getAvailableSkills() {
    try {
      const response = await axios.get(`${API_BASE_URL}/agent/tools`);
      const payload = response.data;
      return {
        tools: payload?.data?.tools || payload?.tools || []
      };
    } catch (error) {
      console.error('获取技能列表失败:', error);
      // Return default skills if API is unavailable
      return {
        tools: [
          { name: 'search_memory', category: 'memory', description: '搜索历史记忆和对话' },
          { name: 'get_emotion_log', category: 'emotion', description: '查看情绪变化趋势' },
          { name: 'recommend_meditation', category: 'resource', description: '推荐冥想和放松资源' },
          { name: 'psychological_assessment', category: 'assessment', description: '心理状态快速评估' },
          { name: 'set_reminder', category: 'scheduler', description: '设置提醒和日程' },
          { name: 'get_user_mood_trend', category: 'emotion', description: '分析近期情绪模式' },
        ]
      };
    }
  }

  // 多模态功能
  static async sendMultimodalMessage(data) {
    try {
      const response = await axios.post(`${API_BASE_URL}/multimodal/chat`, data, {
        headers: {
          'Content-Type': 'application/json',
        },
      });
      return response.data;
    } catch (error) {
      console.error('发送多模态消息失败:', error);
      throw error;
    }
  }

  static async transcribeAudio(audioBlob) {
    try {
      const formData = new FormData();
      formData.append('audio_file', audioBlob, 'audio.wav');

      const response = await axios.post(`${API_BASE_URL}/multimodal/audio/transcribe`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      return response.data;
    } catch (error) {
      console.error('语音识别失败:', error);
      throw error;
    }
  }

  static async analyzeImage(imageBlob) {
    try {
      const formData = new FormData();
      formData.append('image_file', imageBlob, 'image.jpg');

      const response = await axios.post(`${API_BASE_URL}/multimodal/image/analyze`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      return response.data;
    } catch (error) {
      console.error('图像分析失败:', error);
      throw error;
    }
  }

  static async analyzeImageEmotion(file) {
    const formData = new FormData();
    formData.append('image_file', file, file.name);
    const response = await axios.post(`${API_BASE_URL}/multimodal/image/emotion`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  }

  static async analyzeAudioEmotion(file) {
    const formData = new FormData();
    formData.append('audio_file', file, file.name);
    const response = await axios.post(`${API_BASE_URL}/multimodal/audio/emotion`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  }

  static async analyzeVideoEmotion(file) {
    const formData = new FormData();
    formData.append('video_file', file, file.name);
    const response = await axios.post(`${API_BASE_URL}/multimodal/video/analyze`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  }
}

export default ChatAPI;
