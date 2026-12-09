<template>
  <main class="radio-program-view" :class="{collapsed}" :style="viewportStyle" :data-phase="phase" :data-segment="currentNode?.id">
    <HeroSection preview-mode :is-playing="isPlaying" :is-buffering="preparing" :current-time-formatted="currentTimeFormatted"
      :is-collapsed="collapsed" :browsing="compact && !collapsed" :station-name="title" :station-category="category"
      :station-style="subtitle" :up-next="upNext" :program-phase="phase" :is-outro="outro"
      @toggle-play="togglePlayback" @skip-intro="skipIntro" />
    <PlayerCard preview-mode :program-phase="phase" :is-outro="outro" :is-playing="isPlaying" :is-buffering="preparing"
      :is-collapsed="collapsed" :station-name="title" :station-category="category" :station-style="subtitle"
      :compact="compact" :keyboard-raised="keyboardRaised" :progress="progress" :current-time-formatted="currentTimeFormatted" :duration-formatted="durationFormatted"
      :section="panel" @toggle-play="togglePlayback" @prev="previous" @next="next" @skip-intro="skipIntro" @seek="seek"
      @expand="collapsed = false" @collapse="collapse" @browse-intent="browseCompact = true">
      <template #tabs>
        <nav v-show="!keyboardRaised || panel === 'search'" class="program-nav" aria-label="音乐浏览">
          <div class="program-switch">
            <button type="button" :aria-pressed="panel === 'stations'" @click="changePanel('stations')">电台</button>
            <button type="button" :aria-pressed="panel === 'episode'" @click="changePanel('episode')">节目</button>
          </div>
          <button type="button" class="search-entry" :aria-pressed="panel === 'search'" @click="changePanel('search')">
            <svg aria-hidden="true" viewBox="0 0 16 16"><circle cx="6.8" cy="6.8" r="4.4"/><path d="m10.2 10.2 3.3 3.3"/></svg>搜歌
          </button>
        </nav>
      </template>
      <RadioDiscoveryPanel v-if="panel === 'stations'" :episode="episode" :phase="phase"
        @start="startShow" @view-episode="changePanel('episode')" />
      <EpisodePanel v-if="panel === 'episode'" :episode="episode" :phase="phase" :current-node="currentNode"
        :adjustment="adjustment" :is-playing="isPlaying" @replay="replay" @select-discovery="changePanel('stations')" />
      <div v-show="panel === 'search'" class="program-search">
        <p class="insertion-note">{{ activeShow ? '手动点歌只调整下一首，不打断当前节目。' : '选一首喜欢的歌，让它成为这一期的起点。' }}</p>
        <MusicBrowser :demo-tracks="demoStation.tracks" @choose="pickTrack" />
      </div>
      <template #composer>
        <ChatComposerBar v-if="panel !== 'search'" :phase="phase" :episode-id="episode?.id" :adjustment="adjustment" :disabled="preparing"
          @send="sendChat" @focus-change="chatFocused = $event" />
      </template>
    </PlayerCard>
  </main>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import HeroSection from '../components/player/HeroSection.vue'
import PlayerCard from '../components/player/PlayerCard.vue'
import MusicBrowser from '../components/player/MusicBrowser.vue'
import RadioDiscoveryPanel from '../components/player/RadioDiscoveryPanel.vue'
import EpisodePanel from '../components/player/EpisodePanel.vue'
import ChatComposerBar from '../components/player/ChatComposerBar.vue'
import { demoStation } from '../data/demoTracks.js'
import { useRadioProgram } from '../composables/useRadioProgram.js'

const { episode,currentNode,nextNodes,phase,isPlaying,currentTimeFormatted,durationFormatted,progress,adjustment,
  start,chat,toggle,previous,next,seek,skipIntro,replay,selectTrack } = useRadioProgram()
const panel = ref('stations'), collapsed = ref(false), browseCompact = ref(false), chatFocused = ref(false)
const viewportStyle = ref(null), keyboardRaised = ref(false), shortScreen = ref(false)
const preparing = computed(() => phase.value === 'preparing')
const activeShow = computed(() => phase.value === 'host' || phase.value === 'song')
const compact = computed(() => panel.value === 'search' || panel.value === 'episode' || chatFocused.value || browseCompact.value || shortScreen.value)
const outro = computed(() => currentNode.value?.role === 'outro')
const title = computed(() => {
  if (phase.value === 'ended') return '本期已结束'
  if (phase.value === 'preparing') return episode.value?.title || '正在准备节目'
  return currentNode.value?.title || '今日电台'
})
const subtitle = computed(() => {
  if (phase.value === 'idle') return '新闻、场景，或是此刻的心情'
  if (phase.value === 'preparing') return '正在准备开场与第一首歌…'
  if (phase.value === 'ended') return episode.value?.title || ''
  return currentNode.value?.subtitle || episode.value?.title || ''
})
const category = computed(() => phase.value === 'host' ? (outro.value ? '收尾播报' : '主播播报') : phase.value === 'song' ? '正在听' : 'Radio EveryDay')
const upNext = computed(() => (nextNodes.value || []).slice(0,2).map(n => ({
  id:n.id, name:n.title, artist:adjustment.value?.status === 'pending' && adjustment.value?.targetUnitId === n.unitId
    ? '调整中…' : n.subtitle,
})))
function changePanel(value) { browseCompact.value = false; panel.value = value }
function collapse() {
  if (document.activeElement?.matches('input,textarea')) document.activeElement.blur()
  collapsed.value = true; browseCompact.value = false
}
function startShow(kind, payload) {
  start(kind,payload); changePanel('episode'); collapsed.value = false
}
function sendChat(raw) {
  if (!raw?.trim()) return
  chat(raw); changePanel('episode'); collapsed.value = false
}
function pickTrack(tracks,index) {
  if (!tracks[index]) return
  selectTrack(tracks[index]); changePanel('episode')
}
function togglePlayback() {
  if (phase.value === 'idle') return startShow('daily')
  if (phase.value === 'ended') return replay()
  if (!preparing.value) toggle()
}
function syncViewport() {
  const vv = window.visualViewport
  shortScreen.value = window.innerHeight <= 600
  const shrunk = Boolean(vv && Math.abs(vv.scale - 1) < .01 && vv.height < window.innerHeight - 70)
  keyboardRaised.value = shrunk && Boolean(document.activeElement?.matches('input:not([type=range]),textarea'))
  viewportStyle.value = shrunk ? { height: Math.round(vv.height) + 'px', top: Math.round(vv.offsetTop) + 'px' } : null
}
onMounted(() => {
  syncViewport()
  window.addEventListener('resize', syncViewport)
  window.visualViewport?.addEventListener('resize', syncViewport)
  window.visualViewport?.addEventListener('scroll', syncViewport)
})
onUnmounted(() => {
  window.removeEventListener('resize', syncViewport)
  window.visualViewport?.removeEventListener('resize', syncViewport)
  window.visualViewport?.removeEventListener('scroll', syncViewport)
})
</script>

<style scoped>
.radio-program-view { --page-inset: clamp(18px,6vw,28px); --motion-main: 560ms; --ease-main: cubic-bezier(.22,1,.36,1);
 height: 100vh; height: 100dvh; max-width: 430px; margin: 0 auto; position: relative; overflow: hidden; background: #090a0e; color: #fff; }
.program-nav { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 7px var(--page-inset) 8px; }
.program-switch { display: flex; background: #f2f2f2; padding: 3px; border-radius: 12px; }
.program-nav button { border: 0; background: transparent; color: #616161; font: inherit; font-size: 14px; font-weight: 550; min-height: 44px; border-radius: 9px; cursor: pointer; }
.program-switch button { min-width: 63px; padding: 4px 14px; }
.program-switch button[aria-pressed=true] { background: #fff; color: #111; font-weight: 720; box-shadow: 0 1px 4px #0002; }
.program-nav .search-entry { display: flex; align-items: center; gap: 6px; padding: 0 9px; font-size: 13px; }
.search-entry svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
.search-entry[aria-pressed=true] { background: #efefef; color: #111; }
.program-nav button:focus-visible { outline: 2px solid #161616; outline-offset: -2px; }
.insertion-note { color: #636363; font-size: 12px; padding: 5px 0; }
@media(max-height:600px){.program-nav { margin-block: 4px; }}
</style>
