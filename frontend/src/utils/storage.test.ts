import { storage, NAMESPACE, VERSION } from './storage';

beforeEach(() => {
  window.localStorage.clear();
});

test('versioned storage isolates users and recovers invalid JSON', () => {
  storage.set('draft', 'alice draft', { userId: 'alice' });
  storage.set('draft', 'bob draft', { userId: 'bob' });

  expect(storage.get('draft', '', { userId: 'alice' })).toBe('alice draft');
  expect(storage.get('draft', '', { userId: 'bob' })).toBe('bob draft');

  window.localStorage.setItem(
    `${NAMESPACE}:v${VERSION}:draft:alice`,
    '{broken'
  );
  expect(storage.get('draft', 'fallback', { userId: 'alice' })).toBe(
    'fallback'
  );
});

test('legacy draft keys are migrated once', () => {
  window.localStorage.setItem('emotional_chat_draft:alice', 'legacy text');

  expect(storage.get('draft', '', { userId: 'alice' })).toBe('legacy text');
  expect(
    window.localStorage.getItem(
      `${NAMESPACE}:v${VERSION}:draft:alice`
    )
  ).toBe('"legacy text"');
});
