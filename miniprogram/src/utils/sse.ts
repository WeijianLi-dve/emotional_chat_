export type ParsedSseEvent = Record<string, unknown> | '[DONE]'

export class SseLineParser {
  private buffer = ''

  push(chunk: string): ParsedSseEvent[] {
    this.buffer += chunk
    const lines = this.buffer.split('\n')
    this.buffer = lines.pop() || ''
    const events: ParsedSseEvent[] = []
    for (const line of lines) {
      const event = this.parseLine(line)
      if (event) {
        events.push(event)
      }
    }
    return events
  }

  flush(): ParsedSseEvent[] {
    if (!this.buffer) {
      return []
    }
    const event = this.parseLine(this.buffer)
    this.buffer = ''
    return event ? [event] : []
  }

  private parseLine(rawLine: string): ParsedSseEvent | null {
    const line = rawLine.replace(/\r$/, '')
    if (!line.startsWith('data:')) {
      return null
    }
    const payload = line.slice(5).trim()
    if (!payload) {
      return null
    }
    if (payload === '[DONE]') {
      return '[DONE]'
    }
    try {
      const parsed = JSON.parse(payload)
      return parsed && typeof parsed === 'object'
        ? (parsed as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }
}
