const NAMESPACE = 'xinyu';
const VERSION = 2;

const scopedKey = (key) => `${NAMESPACE}:v${VERSION}:${key}`;

const safeParse = (value, fallback) => {
  if (value == null) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
};

const legacyMigrations = {
  draft: (userId) => {
    const legacy = localStorage.getItem(`emotional_chat_draft:${userId}`);
    return legacy == null ? undefined : legacy;
  },
  offlineDrafts: (userId) =>
    safeParse(localStorage.getItem(`xinyu_offline_drafts:${userId}`), undefined),
  quickReplies: (userId) =>
    safeParse(localStorage.getItem(`xinyu_quick_replies:${userId}`), undefined),
  currentSession: () =>
    localStorage.getItem('emotional_chat_current_session') ?? undefined,
};

export const storage = {
  get(key, fallback, { userId = 'anonymous' } = {}) {
    if (typeof window === 'undefined') return fallback;
    const current = localStorage.getItem(scopedKey(`${key}:${userId}`));
    if (current != null) return safeParse(current, fallback);
    const legacy =
      legacyMigrations[key]?.(userId) ??
      legacyMigrations[key]?.();
    if (legacy === undefined) return fallback;
    const migrated = typeof legacy === 'string' ? legacy : legacy;
    storage.set(key, migrated, { userId });
    return migrated;
  },

  set(key, value, { userId = 'anonymous' } = {}) {
    if (typeof window === 'undefined') return false;
    try {
      localStorage.setItem(
        scopedKey(`${key}:${userId}`),
        JSON.stringify(value)
      );
      return true;
    } catch {
      return false;
    }
  },

  remove(key, { userId = 'anonymous' } = {}) {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(scopedKey(`${key}:${userId}`));
    } catch {
      // Storage can be unavailable in restricted browser contexts.
    }
  },

  recover(key, fallback, validator, options) {
    const value = this.get(key, fallback, options);
    return validator(value) ? value : fallback;
  },
};

export { NAMESPACE, VERSION };
