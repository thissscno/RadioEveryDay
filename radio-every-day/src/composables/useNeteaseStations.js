import { shallowRef, ref, onUnmounted } from 'vue'
import { fetchPlaylist } from '../services/musicApi.js'
import { neteaseSources } from '../data/neteaseSources.js'

// Separate schema: legacy cache entries include expiring audio URLs.
const CACHE = 'radio_playlist_metadata_v2'
const TTL = 24 * 60 * 60 * 1000
function cached() {
  try {
    const value = JSON.parse(localStorage.getItem(CACHE))
    if (!value || Date.now() - value.at > TTL || !Array.isArray(value.lists)) return []
    return neteaseSources.flatMap(source => {
      const tracks = value.lists.find(s => s.id === source.id)?.tracks
      return Array.isArray(tracks) && tracks.length && tracks.every(t => t?.provider === 'netease' && t.id && t.name)
        ? [station(source, tracks)] : []
    })
  } catch { return [] }
}
function station(source, tracks) {
  return { ...source, key: 'playlist:' + source.id, tracks, coverUrl: tracks[0].coverUrl }
}

export function useNeteaseStations() {
  const stations = shallowRef(cached())
  const isLoading = ref(false)
  const notice = ref('')
  let controller
  async function loadStations(force = false) {
    if (isLoading.value || (!force && stations.value.length)) return
    controller = new AbortController()
    isLoading.value = true
    notice.value = ''
    try {
      // Fail one playlist independently of the rest; do not resolve ANY audio URLs here.
      const lists = await Promise.all(neteaseSources.map(async source => {
        try {
          const tracks = await fetchPlaylist(source.id, controller.signal)
          return tracks.length ? station(source, tracks) : null
        } catch { return null }
      }))
      if (controller.signal.aborted) return
      const available = lists.filter(Boolean)
      if (available.length) {
        stations.value = available
        if (available.length < lists.length) notice.value = '部分歌单暂不可用，仍可选择其他歌单或内置电台。'
        // Don't hide missing playlists behind a full-day cache after a partial outage.
        try {
          if (available.length === lists.length) {
            localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), lists: available.map(({ id, tracks }) => ({ id, tracks })) }))
          } else localStorage.removeItem(CACHE)
        } catch { /* Storage is optional. */ }
      } else {
        notice.value = stations.value.length ? '歌单刷新失败，保留原列表。' : '在线歌单暂不可用，可收听下方内置电台。'
      }
    } finally { isLoading.value = false }
  }
  onUnmounted(() => controller?.abort())
  return { stations, isLoading, notice, loadStations }
}
