export type CarePracticeStatus = 'ready' | 'running' | 'paused'

export interface CarePracticeSession {
  contentId: string
  totalSeconds: number
  remainingSeconds: number
  elapsedSeconds: number
  status: CarePracticeStatus
  deadlineAt?: number
  updatedAt: number
}

function clampSeconds(value: number, maximum: number): number {
  return Math.max(0, Math.min(Math.round(value), Math.max(0, maximum)))
}

export function createCarePracticeSession(
  contentId: string,
  totalSeconds: number,
  now = Date.now()
): CarePracticeSession {
  const duration = Math.max(0, Math.round(totalSeconds))
  return {
    contentId,
    totalSeconds: duration,
    remainingSeconds: duration,
    elapsedSeconds: 0,
    status: duration > 0 ? 'ready' : 'paused',
    updatedAt: now
  }
}

export function resumeCarePractice(
  session: CarePracticeSession,
  now = Date.now()
): CarePracticeSession {
  const remaining = clampSeconds(session.remainingSeconds, session.totalSeconds)
  if (remaining <= 0) {
    return {
      ...session,
      remainingSeconds: 0,
      elapsedSeconds: session.totalSeconds,
      status: 'paused',
      deadlineAt: undefined,
      updatedAt: now
    }
  }
  return {
    ...session,
    remainingSeconds: remaining,
    elapsedSeconds: Math.max(0, session.totalSeconds - remaining),
    status: 'running',
    deadlineAt: now + remaining * 1000,
    updatedAt: now
  }
}

export function tickCarePractice(
  session: CarePracticeSession,
  now = Date.now()
): CarePracticeSession {
  if (session.status !== 'running' || !session.deadlineAt) {
    return session
  }
  const remaining = Math.max(
    0,
    Math.ceil((session.deadlineAt - now) / 1000)
  )
  const finished = remaining <= 0
  return {
    ...session,
    remainingSeconds: remaining,
    elapsedSeconds: finished
      ? session.totalSeconds
      : Math.max(0, session.totalSeconds - remaining),
    status: finished ? 'paused' : 'running',
    deadlineAt: finished ? undefined : session.deadlineAt,
    updatedAt: now
  }
}

export function pauseCarePractice(
  session: CarePracticeSession,
  now = Date.now()
): CarePracticeSession {
  const current = tickCarePractice(session, now)
  return {
    ...current,
    status: 'paused',
    deadlineAt: undefined,
    updatedAt: now
  }
}

export function restoreCarePractice(
  session: CarePracticeSession,
  now = Date.now()
): CarePracticeSession {
  const current =
    session.status === 'running' ? tickCarePractice(session, now) : session
  return {
    ...current,
    status: current.status === 'ready' ? 'ready' : 'paused',
    deadlineAt: undefined,
    updatedAt: now
  }
}

export function carePracticeProgress(session: CarePracticeSession): number {
  if (session.totalSeconds <= 0) {
    return 0
  }
  return Math.max(
    0,
    Math.min(100, (session.elapsedSeconds / session.totalSeconds) * 100)
  )
}

export function isCarePracticeSession(
  value: unknown
): value is CarePracticeSession {
  if (!value || typeof value !== 'object') {
    return false
  }
  const session = value as Partial<CarePracticeSession>
  return (
    typeof session.contentId === 'string' &&
    session.contentId.length > 0 &&
    typeof session.totalSeconds === 'number' &&
    session.totalSeconds >= 0 &&
    typeof session.remainingSeconds === 'number' &&
    session.remainingSeconds >= 0 &&
    typeof session.elapsedSeconds === 'number' &&
    session.elapsedSeconds >= 0 &&
    ['ready', 'running', 'paused'].includes(String(session.status)) &&
    typeof session.updatedAt === 'number'
  )
}
