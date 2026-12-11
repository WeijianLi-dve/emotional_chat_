export interface LinkTextSegment {
  text: string
  url?: string
}

const LINK_PATTERN =
  /\[([^\]\n]{1,160})\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<>"']+)/gi
const TRAILING_PUNCTUATION = /[.,!?;:，。！？；：、）】》}]+$/

export function normalizeExternalUrl(value: string): string | null {
  const candidate = String(value || '').trim()
  if (!candidate) {
    return null
  }
  const match = candidate.match(/^(https?):\/\/([^/\s?#]+)([^\s]*)$/i)
  if (!match || !match[2].includes('.')) {
    return null
  }
  return `${match[1].toLowerCase()}://${match[2]}${match[3] || ''}`
}

export function splitLinkText(source: string): LinkTextSegment[] {
  const text = String(source || '')
  const segments: LinkTextSegment[] = []
  let cursor = 0

  const pushText = (value: string) => {
    if (value) {
      segments.push({ text: value })
    }
  }

  for (const match of text.matchAll(LINK_PATTERN)) {
    const start = match.index ?? 0
    const rawLabel = match[1]
    const rawUrl = match[2] || match[3] || ''
    const trailing = rawUrl.match(TRAILING_PUNCTUATION)?.[0] || ''
    const candidateUrl = trailing
      ? rawUrl.slice(0, rawUrl.length - trailing.length)
      : rawUrl
    const normalizedUrl = normalizeExternalUrl(candidateUrl)
    if (!normalizedUrl) {
      continue
    }
    pushText(text.slice(cursor, start))
    segments.push({
      text: rawLabel || candidateUrl,
      url: normalizedUrl
    })
    pushText(trailing)
    cursor = start + match[0].length
  }

  pushText(text.slice(cursor))
  return segments.length ? segments : [{ text }]
}

export function containsExternalLink(source: string): boolean {
  return splitLinkText(source).some((segment) => Boolean(segment.url))
}
