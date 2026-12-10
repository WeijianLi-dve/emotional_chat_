function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function inlineMarkdown(value: string): string {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, '<code style="background:#e8f0ec;padding:2px 6px;border-radius:6px;">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
}

export function markdownToRichText(source: string): string {
  const lines = String(source || '').replace(/\r\n/g, '\n').split('\n')
  const result: string[] = []
  let paragraph: string[] = []
  let inCode = false
  let codeLines: string[] = []

  const flushParagraph = () => {
    if (!paragraph.length) {
      return
    }
    result.push(
      `<p style="margin:0 0 10px;line-height:1.72;">${paragraph
        .map(inlineMarkdown)
        .join('<br/>')}</p>`
    )
    paragraph = []
  }

  const flushCode = () => {
    if (!codeLines.length) {
      return
    }
    result.push(
      `<pre style="white-space:pre-wrap;background:#edf3f0;padding:12px;border-radius:12px;margin:8px 0 12px;font-size:24rpx;line-height:1.55;">${escapeHtml(
        codeLines.join('\n')
      )}</pre>`
    )
    codeLines = []
  }

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (inCode) {
        flushCode()
      } else {
        flushParagraph()
      }
      inCode = !inCode
      continue
    }

    if (inCode) {
      codeLines.push(line)
      continue
    }

    if (!line.trim()) {
      flushParagraph()
      continue
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/)
    if (heading) {
      flushParagraph()
      const level = heading[1].length
      const size = level === 1 ? '34rpx' : level === 2 ? '30rpx' : '28rpx'
      result.push(
        `<p style="font-size:${size};font-weight:600;line-height:1.45;margin:6px 0 10px;">${inlineMarkdown(
          heading[2]
        )}</p>`
      )
      continue
    }

    const quote = line.match(/^>\s?(.*)$/)
    if (quote) {
      flushParagraph()
      result.push(
        `<blockquote style="margin:4px 0 10px;padding-left:14px;border-left:4px solid #9dc7b8;color:#49655e;">${inlineMarkdown(
          quote[1]
        )}</blockquote>`
      )
      continue
    }

    const bullet = line.match(/^\s*[-*]\s+(.+)$/)
    if (bullet) {
      flushParagraph()
      result.push(
        `<p style="margin:0 0 6px;padding-left:18px;text-indent:-18px;line-height:1.65;">• ${inlineMarkdown(
          bullet[1]
        )}</p>`
      )
      continue
    }

    const ordered = line.match(/^\s*(\d+)[.)]\s+(.+)$/)
    if (ordered) {
      flushParagraph()
      result.push(
        `<p style="margin:0 0 6px;padding-left:24px;text-indent:-24px;line-height:1.65;">${ordered[1]}. ${inlineMarkdown(
          ordered[2]
        )}</p>`
      )
      continue
    }

    paragraph.push(line)
  }

  if (inCode) {
    flushCode()
  }
  flushParagraph()
  return result.join('')
}
