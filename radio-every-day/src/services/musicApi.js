// The browser only knows our same-origin proxy. Credentials never belong here.
export const providerNames = Object.freeze({ netease: '网易云', qq: 'QQ 音乐', kugou: '酷狗' })

function artists(value) {
  return Array.isArray(value) ? value.map(a => typeof a === 'string' ? a : a?.name).filter(Boolean).join(' / ')
    : (typeof value === 'string' ? value : '')
}

function mediaUrl(value) {
  if (typeof value !== 'string') return ''
  try {
    const u = new URL(value)
    return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : ''
  } catch { return '' }
}

async function request(provider, operation, params, signal) {
  if (!Object.hasOwn(providerNames, provider)) throw new Error('未知音乐来源')
  const res = await fetch(`/api/music/${provider}/${operation}?${new URLSearchParams(params)}`, { signal })
  if (res.status === 503) throw new Error('音乐服务暂不可用，可先收听内置电台。')
  if (!res.ok) throw new Error('音源请求失败，请稍后重试。')
  const data = await res.json()
  if (!data || (data.code != null && Number(data.code) !== 200)) throw new Error('音源暂未返回可用结果。')
  return data
}

function track(provider, item) {
  const id = provider === 'qq' ? item?.mid : item?.id
  if (id == null || !String(id).trim() || !item.name) return null
  return {
    provider, id: String(id), name: item.name,
    artist: artists(item.ar ?? item.artists ?? item.singer),
    album: item.al?.name || (typeof item.album === 'string' ? item.album : item.album?.name) || '',
    coverUrl: mediaUrl(item.al?.picUrl || item.picUrl || item.cover),
  }
}

export async function fetchPlaylist(id, signal) {
  const { data } = await request('netease', 'playlist', { id }, signal)
  if (!Array.isArray(data?.tracks)) throw new Error('歌单不可用')
  return data.tracks.map(t => track('netease', t)).filter(Boolean)
}

export async function searchMusic(provider, keyword, signal) {
  const params = { keyword: keyword.trim(), limit: '20' }
  if (!params.keyword) return []
  if (provider === 'netease') params.offset = '0'
  const result = await request(provider, 'search', params, signal)
  const list = provider === 'netease' ? result.data : result.list
  if (!Array.isArray(list)) throw new Error('未能读取搜索结果，请重试。')
  return list.map(t => track(provider, t)).filter(Boolean)
}

export async function resolveTrack(track, signal) {
  const params = track.provider === 'qq' ? { mid: track.id } : { id: track.id }
  const result = await request(track.provider, 'track', params, signal)
  const info = track.provider === 'netease' ? result.data : result
  const url = mediaUrl(info?.url)
  if (!url) throw new Error('这首歌暂无可播放地址，请重试或切换下一首。')
  return {
    url, name: info.name || track.name, artist: artists(info.artist ?? info.singer) || track.artist,
    album: (typeof info.album === 'string' ? info.album : info.album?.name) || track.album,
    coverUrl: mediaUrl(info.picUrl || info.cover) || track.coverUrl,
    lrc: typeof info.lrc === 'string' ? info.lrc : '',
  }
}

export async function fetchLyrics(id, signal) {
  const result = await request('netease', 'lyric', { id }, signal)
  return result.data || {}
}
