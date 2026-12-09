<template>
  <div class="player-view" :class="{ collapsed: isCollapsed }">
    <HeroSection
      :is-playing="isPlaying" :is-buffering="busy" :current-time-formatted="currentTimeFormatted"
      :is-collapsed="isCollapsed" :station-name="displayName" :station-category="station.category"
      :station-style="displayStyle" :cover-url="cover" :up-next="upNext" :preview-mode="isDemo"
      @toggle-play="togglePlay"
    />
    <PlayerCard
      :station-name="displayName" :station-category="station.category" :station-style="displayStyle"
      :station-scene="isDemo ? '预览 · 不播放音频' : currentTrack ? station.name : station.scene" :preview-mode="isDemo"
      :is-playing="isPlaying" :is-buffering="busy" :is-live-stream="!currentTrack"
      :progress="progress" :current-time="currentTime" :current-time-formatted="currentTimeFormatted"
      :duration-formatted="durationFormatted" :is-collapsed="isCollapsed"
      :current-index="stationIndex" :total-stations="allStations.length" :stations="allStations"
      :is-loading="onlineStations?.isLoading.value" :notice="onlineStations?.notice.value" :section="section" :playback-error="error || playbackError"
      @toggle-play="togglePlay" @seek="seekPlayback" @prev="step(-1)" @next="step(1)" @expand="isCollapsed = false"
      @collapse="isCollapsed = true" @select-station="chooseStation" @refresh="refreshStations"
    >
      <template #tabs>
        <nav class="browse-nav" aria-label="音乐浏览">
          <button v-for="([id, name]) in sections" :key="id" type="button"
            :aria-pressed="section === id" @click="section = id">{{ name }}</button>
        </nav>
      </template>
      <section v-if="section === 'queue'" aria-label="播放队列">
        <p v-if="!currentTrack" class="queue-note">当前是直播电台。选择一个歌单或搜索歌曲即可查看播放队列。</p>
        <template v-else>
          <p class="queue-note">{{ isDemo ? station.name + ' · 队列预览' : station.name }} · 第 {{ trackIndex + 1 }} / {{ station.tracks.length }} 首</p>
          <button v-for="(track, i) in station.tracks.slice(0, visibleCount)" :key="track.id + ':' + i"
            class="queue-item" :aria-current="trackIndex === i ? 'true' : undefined" @click="chooseTrack(i)">
            <span>{{ i + 1 }}. {{ track.name }}</span><small>{{ isDemo ? [track.artist, track.album].join(' · ') : track.artist }}</small>
          </button>
          <button v-if="visibleCount < station.tracks.length" class="more" @click="visibleCount += 50">显示更多歌曲</button>
        </template>
      </section>
      <MusicBrowser v-show="section === 'search'" :demo-tracks="isDemo ? demoStation.tracks : null" @choose="chooseResult" />
      <LyricPanel v-if="!isDemo && section === 'lyrics'" :track="currentTrack" :time="currentTime" :lines="lines"
        :loading="lyricsLoading || (currentTrack?.provider !== 'netease' && resolving)"
        :error="lyricsError" @retry="loadLyrics" />
    </PlayerCard>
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
import { useNeteaseStations } from '../composables/useNeteaseStations.js'
import { defaultStations } from '../data/stations.js'
import { demoStation, nextTrackPreviews } from '../data/demoTracks.js'
import { fetchLyrics, providerNames, resolveTrack } from '../services/musicApi.js'
import { lyricLines } from '../utils/musicLyrics.js'

const route = useRoute()
const isDemo = import.meta.env.MODE === 'pages-preview' || route.query.demo === '1'
const sections = isDemo ? [['queue', '队列'], ['search', '搜歌']]
  : [['stations', '电台'], ['queue', '队列'], ['search', '搜歌'], ['lyrics', '歌词']]
const section = ref(isDemo ? 'queue' : 'stations'), isCollapsed = ref(isDemo), visibleCount = ref(50)
const onlineStations = isDemo ? null : useNeteaseStations()
const radio = defaultStations.map((s, i) => ({ ...s, key: 'radio:' + i }))
const allStations = computed(() => isDemo ? [demoStation] : [...onlineStations.stations.value, ...radio])
const station = shallowRef(allStations.value[0]), trackIndex = ref(0)
const stationIndex = computed(() => allStations.value.findIndex(s => s.key === station.value.key))
const currentTrack = computed(() => station.value.tracks?.[trackIndex.value] || null)
const upNext = computed(() => nextTrackPreviews(station.value.tracks, trackIndex.value))

const { clear, setSource, play, pause, ready, seek, isPlaying, isBuffering, error,
  currentTimeFormatted, durationFormatted, currentTime, progress } = useAudioPlayer(() => {
  if (currentTrack.value) step(1)
})
const resolved = shallowRef(null), resolving = ref(false), playbackError = ref('')
const busy = computed(() => resolving.value || isBuffering.value)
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
  clear()
}
async function start() {
  if (isDemo) return
  touched = true
  if (ready.value) return play()
  resetMedia()
  const track = currentTrack.value
  if (!track) { setSource(station.value.url); return play() }
  const controller = mediaJob = new AbortController()
  resolving.value = true
  try {
    const info = await resolveTrack(track, controller.signal)
    if (controller.signal.aborted) return
    resolved.value = info
    setSource(info.url)
    resolving.value = false
    await play()
  } catch (e) {
    if (!controller.signal.aborted) playbackError.value = e.message || '歌曲暂不可播放。'
  } finally {
    if (mediaJob === controller) resolving.value = false
  }
}
function togglePlay() {
  if (isDemo) return
  touched = true
  if (resolving.value) resetMedia()
  else if (isPlaying.value || isBuffering.value) pause()
  else start()
}
function select(group, index = 0) {
  touched = true
  if (!isDemo) resetMedia()
  station.value = group
  trackIndex.value = index
  visibleCount.value = Math.max(50, index + 1)
  if (!isDemo) start()
}
function chooseStation(index) {
  if (allStations.value[index]) select(allStations.value[index])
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
function step(delta) {
  if (currentTrack.value) {
    const n = station.value.tracks.length
    chooseTrack((trackIndex.value + delta + n) % n)
  } else {
    const n = radio.length
    const i = radio.findIndex(s => s.key === station.value.key)
    select(radio[(i + delta + n) % n])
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
  if (!track || section.value !== 'lyrics') return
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
watch([section, currentTrack, resolved], () => {
  // Getting the NetEase playback URL doesn't invalidate its independent lyric request.
  if (section.value === 'lyrics' && lyricTrack && lyricTrack === currentTrack.value) return
  loadLyrics()
})
function refreshStations() {
  onlineStations?.loadStations(true)
}
function seekPlayback(ratio) {
  if (!isDemo) seek(ratio)
}
onMounted(async () => {
  if (!onlineStations) return
  await onlineStations.loadStations()
  if (!touched) station.value = allStations.value[0]
})
onUnmounted(() => { mediaJob?.abort(); lyricJob?.abort() })
</script>

<style scoped>
.player-view { --motion-main: 560ms; --ease-main: cubic-bezier(.22,1,.36,1);
  height: 100vh; height: 100dvh; max-width: 430px; margin: 0 auto; overflow: hidden; position: relative; background: #090a0e; color: #fff; }
.browse-nav {
  position: sticky; top: 0; z-index: 1; display: flex;
  gap: clamp(6px, 3vw, 14px); background: white;
  border-bottom: 1px solid #e1e6e3;
}
.browse-nav button {
  position: relative; display: grid; place-items: center; min-width: 48px; min-height: 48px;
  padding: 3px 6px 5px; border: 0; border-radius: 0; background: transparent;
  color: #626c67; font: inherit; font-size: 15px; line-height: 1.25; font-weight: 500;
  cursor: pointer; -webkit-tap-highlight-color: transparent;
}
.browse-nav button[aria-pressed=true] { color: #193e32; font-size: 17px; font-weight: 700; }
.browse-nav button[aria-pressed=true]::after {
  content: ''; position: absolute; inset-block-end: -1px; inset-inline-start: 50%;
  width: 24px; height: 3px; transform: translateX(-50%); border-radius: 3px;
  background: currentColor;
}
.browse-nav button:focus-visible { outline: 2px solid #246b52; outline-offset: -4px; }
@media (hover: hover) { .browse-nav button:hover { color: #193e32; } }
@media (forced-colors: active) {
  .browse-nav button[aria-pressed=true]::after { background: Highlight; forced-color-adjust: none; }
}
.queue-note { color: #666; font-size: 13px; margin: 10px 0; }
.queue-item { width: 100%; display: grid; gap: 4px; font: inherit; text-align: left; border: 0; border-bottom: 1px solid #eee; padding: 10px 0; background: transparent; color: #222; cursor: pointer; }
.queue-item[aria-current=true] { color: #12644e; font-weight: 600; }
.queue-item small { color: #666; }
.more { width: 100%; margin: 8px 0; font: inherit; font-size: 14px; border: 0; cursor: pointer; padding: 7px 0; border-radius: 10px; background: #f3f3f3; color: #4b4b4b; }
</style>
