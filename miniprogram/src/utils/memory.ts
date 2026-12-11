import type { MemoryItem } from '../types/api'

export function memorySummaryText(memory: MemoryItem): string {
  return String(memory.summary || '').trim()
}

export function memoryFullText(memory: MemoryItem): string {
  return String(memory.content || '').trim()
}

export function memoryDisplayText(
  memory: MemoryItem,
  expanded: boolean
): string {
  const summary = memorySummaryText(memory)
  const content = memoryFullText(memory)
  return expanded ? content || summary : summary || content
}

export function memorySearchText(memory: MemoryItem): string {
  return [
    memorySummaryText(memory),
    memoryFullText(memory),
    memory.emotion || ''
  ]
    .filter(Boolean)
    .join(' ')
}
