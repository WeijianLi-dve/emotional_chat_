import assert from 'node:assert/strict'
import { markdownToRichText } from '../src/utils/markdown'
import { SseLineParser } from '../src/utils/sse'
import { Utf8StreamDecoder } from '../src/utils/utf8'
import { requiresCurrentLocation } from '../src/utils/locationIntent'

function encode(value: string): Uint8Array {
  return new TextEncoder().encode(value)
}

function splitBytes(value: string, points: number[]): Uint8Array[] {
  const bytes = encode(value)
  const chunks: Uint8Array[] = []
  let offset = 0
  for (const point of points) {
    chunks.push(bytes.slice(offset, point))
    offset = point
  }
  chunks.push(bytes.slice(offset))
  return chunks
}

const decoder = new Utf8StreamDecoder()
const decoded = splitBytes('我在，慢慢说。', [1, 4, 8])
  .map((chunk) => decoder.decode(chunk))
  .join('') + decoder.finish()
assert.equal(decoded, '我在，慢慢说。')

const emojiDecoder = new Utf8StreamDecoder()
const emojiBytes = encode('🌿')
const emojiStream = [
  emojiDecoder.decode(emojiBytes.slice(0, 1)),
  emojiDecoder.decode(emojiBytes.slice(1, 3)),
  emojiDecoder.decode(emojiBytes.slice(3))
].join('') + emojiDecoder.finish()
assert.equal(emojiStream, '🌿')

const parser = new SseLineParser()
const events = [
  ...parser.push('data: {"type":"token","content":"你'),
  ...parser.push('好"}\n\ndata: {"type":"done","session_id":"s1"}\r\n'),
  ...parser.push('data: [DO'),
  ...parser.push('NE]\n'),
  ...parser.flush()
]
assert.deepEqual(events[0], { type: 'token', content: '你好' })
assert.deepEqual(events[1], { type: 'done', session_id: 's1' })
assert.equal(events[2], '[DONE]')

const safeMarkdown = markdownToRichText('<script>alert(1)</script>\n\n**稳住**')
assert.ok(safeMarkdown.includes('&lt;script&gt;'))
assert.ok(!safeMarkdown.includes('<script>'))
assert.ok(safeMarkdown.includes('<strong>稳住</strong>'))
assert.ok(markdownToRichText('慢慢来 🌿').includes('🌿'))

assert.equal(
  requiresCurrentLocation('今天雾蒙蒙的天气就像我的心情一样'),
  true
)
assert.equal(requiresCurrentLocation('我这里今天天气怎么样'), true)
assert.equal(requiresCurrentLocation('成都今天天气怎么样'), false)
assert.equal(requiresCurrentLocation('宜宾市天气怎么样'), false)

console.log('parser tests passed')
