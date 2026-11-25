import {
  enqueueOfflineDraft,
  loadOfflineDrafts,
  removeOfflineDraft,
} from './offlineDrafts';

beforeEach(() => {
  window.localStorage.clear();
});

test('offline drafts are user isolated and duplicate text is not queued twice', () => {
  const first = enqueueOfflineDraft('alice', {
    text: '  离线时想说的一句话  ',
    sessionId: 'session-a',
    options: { modelStrategy: 'deep', conversationMode: 'listen' },
  });
  const duplicate = enqueueOfflineDraft('alice', {
    text: '离线时想说的一句话',
    sessionId: 'session-a',
  });

  expect(first.duplicate).toBe(false);
  expect(duplicate.duplicate).toBe(true);
  expect(loadOfflineDrafts('alice')).toHaveLength(1);
  expect(loadOfflineDrafts('alice')[0].text).toBe('离线时想说的一句话');
  expect(loadOfflineDrafts('alice')[0].options.modelStrategy).toBe('deep');
  expect(loadOfflineDrafts('bob')).toEqual([]);
});

test('removing one queued draft preserves the rest', () => {
  const first = enqueueOfflineDraft('alice', { text: '第一条' });
  enqueueOfflineDraft('alice', { text: '第二条' });

  const remaining = removeOfflineDraft('alice', first.draft.id);

  expect(remaining).toHaveLength(1);
  expect(remaining[0].text).toBe('第二条');
});
