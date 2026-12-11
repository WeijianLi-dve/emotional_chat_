export interface OrderableHistoryMessage {
  id: number
  timestamp: string
}

export function sortHistoryMessages<T extends OrderableHistoryMessage>(
  messages: T[]
): T[] {
  return [...messages].sort((left, right) => {
    const leftTime = new Date(left.timestamp).getTime() || 0
    const rightTime = new Date(right.timestamp).getTime() || 0
    return leftTime - rightTime || left.id - right.id
  })
}
