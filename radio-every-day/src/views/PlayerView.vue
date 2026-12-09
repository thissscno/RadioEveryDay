<template>
  <div class="player-view" :class="{ collapsed: isCollapsed }" :style="viewportStyle">
    <HeroSection
      :is-playing="isPlaying" :is-buffering="busy" :current-time-formatted="currentTimeFormatted"
      :is-collapsed="isCollapsed" :browsing="compact && !isCollapsed" :station-name="displayName" :station-category="station.category"
      :station-style="displayStyle" :cover-url="cover" :up-next="upNext" :preview-mode="isDemo"
      @toggle-play="togglePlay"
    />
    <PlayerCard
      :station-name="displayName" :station-category="station.category" :station-style="displayStyle"
      :compact="compact" :preview-mode="isDemo"
      :is-playing="isPlaying" :is-buffering="busy" :is-live-stream="!currentTrack"
      :progress="progress" :current-time-formatted="currentTimeFormatted"
      :duration-formatted="durationFormatted" :is-collapsed="isCollapsed"
      :current-index="stationIndex" :stations="allStations"
      :is-loading="onlineStations?.isLoading.value" :notice="onlineStations?.notice.value" :section="section" :playback-error="error || playbackError"
      @toggle-play="togglePlay" @seek="seekPlayback" @prev="step(-1)" @next="step(1)" @expand="isCollapsed = false"
      @collapse="collapseSheet" @browse-intent="stationCompact = true" @open-queue="openDetail('queue')" @open-lyrics="openDetail('lyrics')" @select-station="chooseStation" @refresh="refreshStations"
    >
      <template #tabs>
        <nav class="browse-nav" aria-label="音乐浏览">
          <button v-for="([id, name]) in sections" :key="id" type="button"
            :aria-pressed="section === id" @click="switchSection(id)">{{ name }}</button>
        </nav>
      </template>
      <MusicBrowser v-show="section === 'search'" :demo-tracks="isDemo ? demoStation.tracks : null" @choose="chooseResult" />
    </PlayerCard>
    <dialog ref="detailDialog" class="detail-dialog" :aria-label="detail === 'lyrics' ? '同步歌词' : '播放队列'"
      @close="detail = null" @click.self="dismissBackdrop">
      <div class="detail-content">
        <header class="detail-heading">
          <div><small>正在听 · {{ station.name }}</small><h2>{{ detail === 'lyrics' ? '同步歌词' : '播放队列' }}</h2></div>
          <button type="button" autofocus class="detail-close" @click="detailDialog.close()" aria-label="关闭">×</button>
        </header>
        <div class="detail-list">
          <template v-if="detail === 'queue' && currentTrack">
            <p class="queue-note">第 {{ trackIndex + 1 }} / {{ station.tracks.length }} 首</p>
            <button v-for="(track, i) in station.tracks.slice(0, visibleCount)" :key="track.id + ':' + i"
              class="queue-item" :aria-current="trackIndex === i ? 'true' : undefined" @click="chooseTrack(i)">
              <span class="queue-no">{{ String(i + 1).padStart(2, '0') }}</span>
              <span class="queue-copy"><strong>{{ track.name }}</strong><small>{{ [track.artist, track.album].filter(Boolean).join(' · ') }}</small></span>
              <span v-if="trackIndex === i" class="queue-tag">当前</span>
            </button>
            <button v-if="visibleCount < station.tracks.length" class="more" @click="visibleCount += 50">显示更多歌曲</button>
          </template>
          <LyricPanel v-if="detail === 'lyrics' && currentTrack && !isDemo" :track="currentTrack" :time="currentTime" :lines="lines"
            :loading="lyricsLoading || (currentTrack.provider !== 'netease' && resolving)" :error="lyricsError" @retry="loadLyrics" />
        </div>
      </div>
    </dialog>
  </div>
</template>

<script setup>
import { computed, ref, shallowRef, watch, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import HeroSection from '../components/player/HeroSection.vue'
import PlayerCard from '../components/player/PlayerCard.vue'
import MusicBrowser from '../components/player/MusicBrowser.vue'
import LyricPanel from '../components/player/LyricPanel.vue'
import { useAudioPlayer } from '../composables/useAudioPlayer.js'
import { useDemoTransport } from '../composables/useDemoTransport.js'
import { useNeteaseStations } from '../composables/useNeteaseStations.js'
import { defaultStations } from '../data/stations.js'
import { demoStation, nextTrackPreviews } from '../data/demoTracks.js'
import { fetchLyrics, providerNames, resolveTrack } from '../services/musicApi.js'
import { lyricLines } from '../utils/musicLyrics.js'

const route = useRoute()
const isDemo = import.meta.env.MODE === 'pages-preview' || route.query.demo === '1'
const sections = [['stations', '电台'], ['search', '搜歌']]
const section = ref('stations'), isCollapsed = ref(false), visibleCount = ref(50)
const stationCompact = ref(false), compact = computed(() => section.value === 'search' || stationCompact.value)
const detail = ref(null), detailDialog = ref(null), viewportStyle = ref(null)
function switchSection(id) {
  if (id === 'stations') stationCompact.value = false
  section.value = id
}
function collapseSheet() {
  if (section.value === 'search' && document.activeElement?.matches('input')) document.activeElement.blur()
  isCollapsed.value = true
  stationCompact.value = false
}
function openDetail(type) {
  if (!currentTrack.value || (type === 'lyrics' && isDemo)) return
  detail.value = type
  detailDialog.value?.showModal()
}
function dismissBackdrop(event) {
  // Dialog occupies only the white panel: backdrop clicks target the dialog itself.
  const r = event.currentTarget.getBoundingClientRect()
  if (event.clientY < r.top || event.clientY > r.bottom || event.clientX < r.left || event.clientX > r.right) detailDialog.value.close()
}
function syncViewport() {
  const view = window.visualViewport
  // Keyboard resizes only the visual viewport in Safari and Chromium's default
  // mobile configuration. Leave ordinary zoom/pinch in the browser's hands.
  if (!view || view.scale !== 1 || view.height >= window.innerHeight - 80) { viewportStyle.value = null; return }
  viewportStyle.value = { height: Math.round(view.height) + 'px', top: Math.round(view.offsetTop) + 'px' }
}
const onlineStations = isDemo ? null : useNeteaseStations()
const radio = defaultStations.map((s, i) => ({ ...s, key: 'radio:' + i }))
const allStations = computed(() => isDemo ? [demoStation, ...radio] : [...onlineStations.stations.value, ...radio])
const station = shallowRef(allStations.value[0]), trackIndex = ref(0)
const stationIndex = computed(() => allStations.value.findIndex(s => s.key === station.value.key))
const currentTrack = computed(() => station.value.tracks?.[trackIndex.value] || null)
const upNext = computed(() => nextTrackPreviews(station.value.tracks, trackIndex.value))

// Only one transport exists. The public Pages build never creates a real player.
const audio = isDemo ? null : useAudioPlayer(() => { if (currentTrack.value) step(1) })
const demo = isDemo ? useDemoTransport(currentTrack.value?.sampleDuration ?? 0, () => step(1, true)) : null
const { play, pause, seek, isPlaying, currentTimeFormatted, durationFormatted, currentTime, progress } = demo ?? audio
const resolved = shallowRef(null), resolving = ref(false), playbackError = ref('')
const busy = computed(() => resolving.value || Boolean(audio?.isBuffering.value))
const error = computed(() => audio?.error.value || '')
const displayName = computed(() => resolved.value?.name || currentTrack.value?.name || station.value.name)
const displayStyle = computed(() => currentTrack.value ? [resolved.value?.artist || currentTrack.value.artist,
  resolved.value?.album || currentTrack.value.album].filter(Boolean).join(' · ') : station.value.style)
const cover = computed(() => resolved.value?.coverUrl || currentTrack.value?.coverUrl || station.value.coverUrl || '')
let mediaJob, touched = false
function resetMedia() {
  mediaJob?.abort()
  mediaJob = null
  resolving.value = false
  playbackError.value = ''
  resolved.value = null
  audio.clear()
}
async function start() {
  if (isDemo) return
  touched = true
  if (audio.ready.value) return play()
  resetMedia()
  const track = currentTrack.value
  if (!track) { audio.setSource(station.value.url); return play() }
  const controller = mediaJob = new AbortController()
  resolving.value = true
  try {
    const info = await resolveTrack(track, controller.signal)
    if (controller.signal.aborted) return
    resolved.value = info
    audio.setSource(info.url)
    resolving.value = false
    await play()
  } catch (e) {
    if (!controller.signal.aborted) playbackError.value = e.message || '歌曲暂不可播放。'
  } finally {
    if (mediaJob === controller) resolving.value = false
  }
}
function togglePlay() {
  touched = true
  if (demo) return isPlaying.value ? pause() : play()
  if (resolving.value) resetMedia()
  else if (isPlaying.value || audio.isBuffering.value) pause()
  else start()
}
function select(group, index = 0, playDemo = true) {
  touched = true
  if (!isDemo) resetMedia()
  station.value = group
  trackIndex.value = index
  visibleCount.value = Math.max(50, index + 1)
  if (demo) demo.select(currentTrack.value?.sampleDuration ?? 0, playDemo)
  else start()
}
function chooseStation(index) {
  const next = allStations.value[index]
  if (!next) return
  select(next)
  if (isDemo && next.tracks?.length) openDetail('queue')
}
function chooseTrack(index) {
  if (station.value.tracks?.[index]) select(station.value, index)
}
function chooseResult(tracks, i) {
  if (isDemo) {
    const index = demoStation.tracks.findIndex(track => track.id === tracks[i]?.id)
    if (index !== -1) select(demoStation, index)
    return
  }
  const provider = tracks[i]?.provider
  if (!provider) return
  select({ key: 'search:' + provider, name: providerNames[provider] + ' · 搜索结果',
    category: providerNames[provider], tracks }, i)
}
function step(delta, playDemo = isPlaying.value) {
  if (currentTrack.value) {
    const n = station.value.tracks.length
    select(station.value, (trackIndex.value + delta + n) % n, playDemo)
  } else {
    const n = radio.length
    const i = radio.findIndex(s => s.key === station.value.key)
    select(radio[(i + delta + n) % n], 0, playDemo)
  }
}

const lines = shallowRef([]), lyricsLoading = ref(false), lyricsError = ref('')
let lyricJob, lyricTrack
async function loadLyrics() {
  if (isDemo) return
  lyricJob?.abort()
  lyricJob = null
  lines.value = []
  lyricsError.value = ''
  lyricsLoading.value = false
  lyricTrack = null
  const track = currentTrack.value
  if (!track || detail.value !== 'lyrics') return
  if (track.provider !== 'netease') {
    lines.value = lyricLines({ lrc: resolved.value?.lrc })
    return
  }
  lyricTrack = track
  const controller = lyricJob = new AbortController()
  lyricsLoading.value = true
  try {
    const data = await fetchLyrics(track.id, controller.signal)
    if (!controller.signal.aborted) lines.value = lyricLines(data)
  } catch {
    if (!controller.signal.aborted) lyricsError.value = '歌词加载失败。'
  } finally {
    if (lyricJob === controller) lyricsLoading.value = false
  }
}
watch([detail, currentTrack, resolved], () => {
  // Getting the NetEase playback URL doesn't invalidate its independent lyric request.
  if (detail.value === 'lyrics' && lyricTrack && lyricTrack === currentTrack.value) return
  loadLyrics()
})
function refreshStations() {
  onlineStations?.loadStations(true)
}
function seekPlayback(ratio) {
  seek(ratio)
}
onMounted(async () => {
  syncViewport()
  window.visualViewport?.addEventListener('resize', syncViewport)
  window.visualViewport?.addEventListener('scroll', syncViewport)
  if (!onlineStations) return
  await onlineStations.loadStations()
  if (!touched) station.value = allStations.value[0]
})
onUnmounted(() => {
  window.visualViewport?.removeEventListener('resize', syncViewport)
  window.visualViewport?.removeEventListener('scroll', syncViewport)
  mediaJob?.abort(); lyricJob?.abort()
})
</script>

<style scoped>
.player-view { --page-inset: clamp(18px,6vw,28px); --motion-main: 560ms; --ease-main: cubic-bezier(.22,1,.36,1);
  height: 100vh; height: 100dvh; max-width: 430px; margin: 0 auto; overflow: hidden; position: relative; background: #090a0e; color: #fff; }
.browse-nav { flex: 0 0 auto; display: flex; align-self: flex-start; margin: 12px var(--page-inset) 4px; padding: 3px; border-radius: 11px;
  background: #f2f2f2; }
.browse-nav button { display: grid; place-items: center; min-width: 65px; min-height: 44px; padding: 4px 15px;
  border: 0; border-radius: 8px; background: transparent; color: #656565; font: inherit; font-size: 14px; font-weight: 520;
  cursor: pointer; -webkit-tap-highlight-color: transparent; }
.browse-nav button[aria-pressed=true] { background: #fff; color: #151515; font-weight: 720; box-shadow: 0 1px 4px #0002; }
button:focus-visible { outline: 2px solid #151515; outline-offset: -3px; }
.detail-dialog { position: fixed; inset: auto 0 0; width: min(100%,430px); max-width: 100%; max-height: min(72dvh,570px); padding: 0;
  margin: 0 auto; border: 0; border-radius: 27px 27px 0 0; background: white; color: #161616; }
.detail-dialog::backdrop { background: #0007; }
.detail-content { display: flex; flex-direction: column; max-height: min(72dvh,570px); }
.detail-heading { display: flex; flex-shrink: 0; align-items: center; justify-content: space-between; padding: 20px var(--page-inset) 12px; border-bottom: 1px solid #eee; }
.detail-heading small, .queue-note { color: #626262; font-size: 12px; }
.detail-heading h2 { margin: 4px 0 0; font-size: 23px; letter-spacing: -.04em; }
.detail-close { width: 44px; height: 44px; font-size: 23px; background: #f4f4f4; border: 0; border-radius: 50%; color: #444; cursor:pointer; }
.detail-list { padding: 12px var(--page-inset) max(18px,env(safe-area-inset-bottom)); overflow-y: auto; overscroll-behavior: contain; min-height: 100px; }
.queue-item { display: flex; align-items: center; gap: 12px; width: 100%; font: inherit; text-align: left; border: 0; border-bottom: 1px solid #eee; padding: 9px 2px; background: white; color: #222; cursor: pointer; }
.queue-no { font-size: 11px; color: #707070; font-variant-numeric: tabular-nums; }
.queue-copy { min-width: 0; }
.queue-copy strong, .queue-copy small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.queue-copy strong { font-size: 14px; }
.queue-copy small { font-size: 12px; color: #656565; margin-top: 3px; }
.queue-tag { margin-left: auto; border-radius: 6px; background: #ebf6f1; color: #12644e; font-size: 10px; padding: 3px 6px; }
.more { width: 100%; min-height: 44px; font: inherit; border: 0; background: #f3f3f3; cursor: pointer; }
</style>
