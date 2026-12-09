// Sample timelines in seconds for the silent preview, never a source of media URLs.
const tracks = [
  { id: 'demo-1', name: '晴天', artist: '周杰伦', album: '叶惠美', sampleDuration: 269 },
  { id: 'demo-2', name: '七里香', artist: '周杰伦', album: '七里香', sampleDuration: 299 },
  { id: 'demo-3', name: '十年', artist: '陈奕迅', album: '黑.白.灰', sampleDuration: 206 },
  { id: 'demo-4', name: '旅行的意义', artist: '陈绮贞', album: '华丽的冒险', sampleDuration: 245 },
]

export const demoStation = {
  key: 'demo-preview',
  name: '华语金曲',
  category: '华语流行',
  tracks,
}

/** Follow the same wrap order as Next, excluding the current song and repeated IDs. */
export function nextTrackPreviews(queue, index) {
  if (!queue?.[index]) return []
  const identity = track => track.id == null
    ? JSON.stringify([track.name, track.artist, track.album])
    : `${track.provider || ''}:${track.id}`
  const seen = new Set([identity(queue[index])])
  const rows = []
  for (let i = 1; i < queue.length && rows.length < 2; i++) {
    const track = queue[(index + i) % queue.length]
    if (!track?.name) continue
    const key = identity(track)
    if (seen.has(key)) continue
    seen.add(key)
    rows.push({ id: track.id ?? key, name: track.name, artist: track.artist, album: track.album })
  }
  return rows
}
