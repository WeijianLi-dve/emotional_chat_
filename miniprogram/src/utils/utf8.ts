/**
 * Incremental UTF-8 decoder for WeChat request chunks.
 * A multi-byte character may be split across two onChunkReceived callbacks.
 */
export class Utf8StreamDecoder {
  private pending: number[] = []

  decode(input: ArrayBuffer | Uint8Array): string {
    const chunk =
      input instanceof Uint8Array ? input : new Uint8Array(input)
    const bytes = this.pending.concat(Array.from(chunk))
    this.pending = []
    let output = ''
    let index = 0

    while (index < bytes.length) {
      const first = bytes[index]
      if (first <= 0x7f) {
        output += String.fromCharCode(first)
        index += 1
        continue
      }

      let length = 0
      let codePoint = 0
      if (first >= 0xc2 && first <= 0xdf) {
        length = 2
        codePoint = first & 0x1f
      } else if (first >= 0xe0 && first <= 0xef) {
        length = 3
        codePoint = first & 0x0f
      } else if (first >= 0xf0 && first <= 0xf4) {
        length = 4
        codePoint = first & 0x07
      } else {
        output += '\ufffd'
        index += 1
        continue
      }

      if (index + length > bytes.length) {
        this.pending = bytes.slice(index)
        break
      }

      let valid = true
      for (let offset = 1; offset < length; offset += 1) {
        const next = bytes[index + offset]
        if ((next & 0xc0) !== 0x80) {
          valid = false
          break
        }
        codePoint = (codePoint << 6) | (next & 0x3f)
      }

      if (!valid) {
        output += '\ufffd'
        index += 1
        continue
      }

      output += String.fromCodePoint(codePoint)
      index += length
    }

    return output
  }

  finish(): string {
    if (!this.pending.length) {
      return ''
    }
    this.pending = []
    return '\ufffd'
  }
}
