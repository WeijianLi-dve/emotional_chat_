import { buildNewsQuestion } from './newsPrompt';

describe('buildNewsQuestion', () => {
  it('compresses long news descriptions and preserves the source link', () => {
    const question = buildNewsQuestion({
      title: '<b>娱乐新闻标题</b>',
      description: `<p>${'很长的新闻摘要'.repeat(120)}</p>`,
      source: '测试娱乐源',
      url: 'https://example.com/news/1',
    });

    expect(question).toContain('标题：娱乐新闻标题');
    expect(question).toContain('来源：测试娱乐源');
    expect(question).toContain('原文：https://example.com/news/1');
    expect(question).not.toContain('<p>');
    expect(question.length).toBeLessThan(700);
  });
});
