import { storage } from './storage';

const MAX_DRAFTS = 20;
const MAX_TEXT_LENGTH = 10000;

const normalizeDraft = (value) => {
  if (!value || typeof value !== 'object') return null;
  const text = String(value.text || '').trim().slice(0, MAX_TEXT_LENGTH);
  if (!text) return null;
  return {
    id:
      String(value.id || '').trim() ||
      `offline_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    text,
    sessionId: value.sessionId ? String(value.sessionId) : null,
    createdAt: value.createdAt || new Date().toISOString(),
    lastAttemptAt: value.lastAttemptAt || null,
    options: {
      modelStrategy: ['fast', 'balanced', 'deep'].includes(
        value.options?.modelStrategy
      )
        ? value.options.modelStrategy
        : 'balanced',
      conversationMode: ['listen', 'organize', 'action', 'quiet'].includes(
        value.options?.conversationMode
      )
        ? value.options.conversationMode
        : 'listen',
      useLongTermMemory: value.options?.useLongTermMemory !== false,
      excludedMemoryIds: Array.isArray(value.options?.excludedMemoryIds)
        ? value.options.excludedMemoryIds.map(String).slice(0, 100)
        : [],
      deepThinkActive: Boolean(value.options?.deepThinkActive),
    },
    hadAttachments: Boolean(value.hadAttachments),
  };
};

export const loadOfflineDrafts = (userId) => {
  if (typeof window === 'undefined') return [];
  const parsed = storage.recover(
    'offlineDrafts',
    [],
    Array.isArray,
    { userId }
  );
  return parsed.map(normalizeDraft).filter(Boolean).slice(0, MAX_DRAFTS);
};

export const saveOfflineDrafts = (userId, drafts) => {
  if (typeof window === 'undefined') return [];
  const normalized = (Array.isArray(drafts) ? drafts : [])
    .map(normalizeDraft)
    .filter(Boolean)
    .slice(0, MAX_DRAFTS);
  storage.set('offlineDrafts', normalized, { userId });
  return normalized;
};

export const enqueueOfflineDraft = (userId, draft) => {
  const current = loadOfflineDrafts(userId);
  const normalized = normalizeDraft(draft);
  if (!normalized) return { drafts: current, draft: null, duplicate: false };
  const duplicate = current.find(
    (item) =>
      item.text === normalized.text &&
      String(item.sessionId || '') === String(normalized.sessionId || '')
  );
  if (duplicate) {
    return { drafts: current, draft: duplicate, duplicate: true };
  }
  const drafts = saveOfflineDrafts(userId, [normalized, ...current]);
  return { drafts, draft: normalized, duplicate: false };
};

export const removeOfflineDraft = (userId, draftId) => {
  const drafts = loadOfflineDrafts(userId).filter(
    (item) => item.id !== draftId
  );
  return saveOfflineDrafts(userId, drafts);
};

export const clearOfflineDrafts = (userId) =>
  saveOfflineDrafts(userId, []);

export { MAX_DRAFTS, MAX_TEXT_LENGTH, normalizeDraft as normalizeOfflineDraft };
