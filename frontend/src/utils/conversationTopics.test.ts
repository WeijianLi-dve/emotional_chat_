import {
  buildTopicGroups,
  shouldOfferTopicFolding,
} from './conversationTopics';

const messages = Array.from({ length: 22 }, (_, index) => ({
  id: `message-${index}`,
  role: index % 2 === 0 ? 'user' : 'assistant',
  content:
    index % 4 === 0
      ? '今天工作里的项目会议让人有点有压力'
      : index % 4 === 2
        ? '继续聊《人生》和书里的角色'
        : '我在这里继续听你说',
  emotion: index % 4 === 0 ? 'anxious' : null,
  timestamp: new Date(`2026-11-23T0${Math.min(index % 9, 9)}:00:00Z`),
}));

test('long conversations can be folded into topic groups without deleting messages', () => {
  const groups = buildTopicGroups(messages);

  expect(groups.map((group) => group.label)).toEqual(
    expect.arrayContaining(['工作与学习', '阅读与作品'])
  );
  expect(groups.reduce((sum, group) => sum + group.messages.length, 0)).toBe(
    messages.length
  );
  expect(shouldOfferTopicFolding(messages)).toBe(true);
});
