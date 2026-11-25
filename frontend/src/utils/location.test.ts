import { requiresCurrentLocation } from './location';

test.each([
  ['今天天气如何', true],
  ['我这里今天的天气如何', true],
  ['我在哪', true],
  ['上海今天天气怎么样', false],
  ['成都的天气', false],
  ['今天心情不错', false],
])('detects current-location needs for %s', (message, expected) => {
  expect(requiresCurrentLocation(message)).toBe(expected);
});
