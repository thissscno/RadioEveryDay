function raw(value) { return typeof value === 'string' ? value : value?.lyric || '' }

// YRC word timestamps are absolute milliseconds, not offsets from the line.
export function parseYrc(value) {
  const rows = []
  for (const line of raw(value).split(/\r?\n/)) {
    const header = /^\s*\[(\d+),(\d+)\](.*)$/.exec(line)
    if (!header) continue
    const words = []
    for (const match of header[3].matchAll(/\((\d+),(\d+),-?\d+\)([\s\S]*?)(?=\(\d+,\d+,-?\d+\)|$)/g)) {
      words.push({ start: Number(match[1]), duration: Number(match[2]), text: match[3] })
    }
    const text = words.map(w => w.text).join('')
    if (text.trim()) rows.push({ start: Number(header[1]), duration: Number(header[2]), text, words })
  }
  return rows.sort((a, b) => a.start - b.start)
}

export function parseLrc(value) {
  const rows = []
  const input = raw(value)
  const offset = Number(/\[offset:([+-]?\d+)\]/i.exec(input)?.[1] || 0)
  for (const line of input.split(/\r?\n/)) {
    const tag = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g
    const matches = [...line.matchAll(tag)]
    const text = line.replace(tag, '').trim()
    if (!text || !matches.length) continue
    for (const m of matches) {
      const ms = (+m[1] * 60 + +m[2]) * 1000 + Number((m[3] || '').padEnd(3, '0'))
      rows.push({ start: Math.max(0, ms - offset), text })
    }
  }
  return rows.sort((a, b) => a.start - b.start)
}

export function lyricLines(data = {}) {
  const karaoke = parseYrc(data.yrc)
  const rows = karaoke.length ? karaoke : parseLrc(data.lrc)
  const translated = karaoke.length ? parseLrc(data.ytlrc) : []
  const translations = new Map((translated.length ? translated : parseLrc(data.tlyric)).map(r => [r.start, r.text]))
  return rows.map(r => ({ ...r, translation: translations.get(r.start) || '' }))
}

// Return -1 during a timed introduction rather than showing lyrics too early.
export function activeLine(lines, time) {
  let lo = 0, hi = lines.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (lines[mid].start <= time) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}
