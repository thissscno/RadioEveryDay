<template>
  <div ref="cardRef" class="player-card" :class="{ collapsed: isCollapsed, 'browse-focus': raisedSheet, 'program-card': Boolean(programPhase), 'program-keyboard': keyboardRaised }" :data-dragging="dragging || undefined">
    <div ref="sheetRef" class="sheet-content"
      :style="{ '--sheet-expanded-y': anchors.expanded + 'px', '--sheet-mini-height': MINI_HEIGHT + 'px' }">
      <button type="button" class="sheet-grab" :class="isCollapsed ? 'mini-handle' : 'sheet-handle'"
        :data-sheet-handle="isCollapsed ? 'expand' : 'collapse'" :aria-label="isCollapsed ? '展开播放器' : '收起播放器'"
        :aria-expanded="!isCollapsed" @pointerdown="beginDrag" @pointermove="moveDrag" @pointerup="endDrag"
        @pointercancel="cancelDrag" @lostpointercapture="cancelDrag" @dragstart.prevent @click.stop="clickHandle"></button>
      <div class="sheet-inner">
        <div ref="miniRef" class="collapsed-mini-player" :inert="!isCollapsed" :aria-hidden="!isCollapsed">
          <button class="mini-content" type="button" @click="$emit('expand')">{{ programPhase ? '上滑查看电台与节目' : '上滑找歌与切台' }}
            <svg aria-hidden="true" viewBox="0 0 12 12"><path d="m2 8 4-4 4 4"/></svg>
          </button>
        </div>
        <div ref="expandedRef" class="expanded-content" :inert="isCollapsed" :aria-hidden="isCollapsed">
          <header v-if="programPhase !== 'idle'" class="sheet-header" :class="{compact,'program-scrubbable': compact && programPhase && canStep}">
            <div class="track-copy">
              <span v-if="!compact" class="station-badge">{{ isLiveStream ? 'LIVE · ' : '' }}{{ stationCategory }}</span>
              <h2 class="station-name">{{ stationName }}</h2>
              <p class="station-meta">{{ stationStyle }}</p>
            </div>
            <div v-if="!isLiveStream && !programPhase" class="track-tools">
              <button type="button" @click="$emit('open-queue')" aria-label="播放队列" title="播放队列">
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h14M4 12h10M4 17h7m5-3 4 3-4 3z"/></svg>
              </button>
              <button v-if="!previewMode" type="button" @click="$emit('open-lyrics')" aria-label="同步歌词" title="同步歌词">
                <svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="4"/><path d="M7 10h10M7 14h6"/></svg>
              </button>
            </div>
            <button v-if="programPhase === 'host'" class="skip-host" type="button" @click="$emit('skip-intro')">{{ isOutro ? '结束本期' : '跳过串词' }} ›</button>
            <div class="main-controls">
              <button v-if="(!compact || programPhase) && canStep" type="button" class="round-btn small" @click.stop="$emit('prev')" :aria-label="isLiveStream ? '上一个电台' : '上一首'">
                <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M12 3 5 8l7 5zM4 3v10"/></svg>
              </button>
              <button type="button" :disabled="programPhase === 'preparing'" class="round-btn primary" :class="{ 'demo-playing': previewMode && isPlaying }" @click.stop="$emit('toggle-play')"
                :title="previewMode ? '模拟播放，不输出声音' : undefined" :aria-label="programPhase === 'ended' ? '重播本期' : isPlaying ? '暂停' : '播放'">
                <span v-if="isBuffering" class="spinner"></span>
                <svg v-else-if="!isPlaying" aria-hidden="true" viewBox="0 0 16 16"><path d="M4 2.5 13 8l-9 5.5z"/></svg>
                <span v-else class="pause-icon"></span>
              </button>
              <button v-if="canStep" type="button" :disabled="Boolean(programPhase && isOutro)" class="round-btn small" @click.stop="$emit('next')" :aria-label="isLiveStream ? '下一个电台' : '下一首'">
                <svg aria-hidden="true" viewBox="0 0 16 16"><path d="m4 3 7 5-7 5zM12 3v10"/></svg>
              </button>
            </div>
            <div class="progress-section" v-if="!compact && !isLiveStream && canStep">
              <label class="progress-label">
                <span class="sr-only">播放进度</span>
                <input type="range" min="0" max="1000" :aria-valuetext="currentTimeFormatted + ' / ' + durationFormatted" :value="Math.round(progress * 1000)" :style="{'--progress': (progress * 100) + '%'}" @input="$emit('seek', Number($event.target.value) / 1000)" />
              </label>
              <div class="time-row"><span>{{ currentTimeFormatted }}</span><span>{{ durationFormatted }}</span></div>
            </div>
            <label v-if="compact && programPhase && canStep" class="progress-label program-scrub">
              <small>{{ currentTimeFormatted }}</small>
              <input type="range" min="0" max="1000" aria-label="播放进度" :aria-valuetext="currentTimeFormatted + ' / ' + durationFormatted"
                :value="Math.round(progress * 1000)" :style="{'--progress': (progress * 100) + '%'}" @input="$emit('seek', Number($event.target.value) / 1000)" />
              <small>{{ durationFormatted }}</small>
            </label>
            <div v-else-if="compact && !isLiveStream && canStep" class="compact-progress" aria-hidden="true"><i :style="{ transform: 'scaleX(' + progress + ')' }"></i></div>
          </header>
          <p v-if="playbackError" class="playback-error" role="status">{{ playbackError }}</p>
          <slot name="tabs"/>
          <div ref="scrollRef" class="station-list-section" @scroll.passive="onListScroll"
            @wheel.passive="onListWheel" @touchstart.passive="noteTouch" @touchmove.passive="onListTouch">
            <template v-if="!programPhase && section === 'stations'">
              <section v-if="liveStations.length" aria-label="直播电台">
                <header class="list-header"><h3>直播电台</h3><span>{{ liveStations.length }} 个频道</span></header>
                <div class="live-list">
                  <button v-for="{station, index} in liveStations" :key="station.key" type="button" class="station-item live-tile"
                    :aria-current="index === currentIndex ? 'true' : undefined" @click="$emit('select-station',index)">
                    <span class="on-air"><i aria-hidden="true"></i>LIVE</span>
                    <strong>{{ station.name }}</strong><small>{{ station.style }}</small>
                  </button>
                </div>
              </section>
              <section aria-label="精选歌单">
                <header class="list-header">
                  <h3>精选歌单</h3>
                  <span v-if="previewMode">静音预览</span>
                  <button v-else type="button" class="refresh-btn" @click="$emit('refresh')" :disabled="isLoading"
                    aria-label="刷新在线歌单">{{ isLoading ? '更新中…' : '刷新' }}<span aria-hidden="true"> ↻</span></button>
                </header>
                <p v-if="!previewMode && (notice || isLoading)" class="list-notice" role="status">{{ isLoading ? '正在更新在线歌单…' : notice?.replace('下方内置电台', '直播电台') }}</p>
                <div class="station-list">
                  <button v-for="{station, index} in playlists" :key="station.key" type="button"
                    class="station-item playlist-item" :aria-current="index === currentIndex ? 'true' : undefined"
                    @click="$emit('select-station',index)">
                    <img v-if="station.coverUrl && !previewMode" :src="station.coverUrl" alt="" loading="lazy"/>
                    <span v-else class="disc-art" aria-hidden="true"></span>
                    <span class="station-item-info"><strong>{{ station.name }}</strong><small>{{ station.category }} · {{ station.tracks.length }} 首</small></span>
                    <span class="chevron" aria-hidden="true">›</span>
                  </button>
                </div>
              </section>
            </template>
            <slot/>
          </div>
          <slot name="composer"/>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue'
import { animate, motionValue } from 'motion-v'
import { MINI_HEIGHT, sheetAnchors, startSheetGesture, moveSheetGesture, releaseSheetGesture } from '../../utils/sheetGesture.js'

const props = defineProps({
  section: { type: String, default: 'stations' },
  notice: String,
  playbackError: String,
  previewMode: Boolean,
  programPhase: String,
  isOutro: Boolean,
  keyboardRaised: Boolean,
  stationName: { type: String, default: '' },
  stationCategory: { type: String, default: '' },
  stationStyle: { type: String, default: '' },
  compact: Boolean,
  isPlaying: Boolean,
  isBuffering: Boolean,
  isLiveStream: Boolean,
  progress: { type: Number, default: 0 },
  currentTimeFormatted: { type: String, default: '0:00' },
  durationFormatted: { type: String, default: 'Live' },
  isCollapsed: { type: Boolean, default: false },
  currentIndex: { type: Number, default: 0 },
  stations: { type: Array, default: () => [] },
  isLoading: { type: Boolean, default: false },
})

const emit = defineEmits(['toggle-play', 'seek', 'prev', 'next', 'expand', 'collapse', 'select-station', 'refresh', 'open-queue', 'open-lyrics', 'browse-intent', 'skip-intro'])

const canStep = computed(() => !props.programPhase || ['host','song'].includes(props.programPhase))
const liveStations = computed(() => props.stations.map((station, index) => ({ station, index })).filter(({station}) => !station.tracks))
const playlists = computed(() => props.stations.map((station, index) => ({ station, index })).filter(({station}) => station.tracks))
const scrollRef = ref(null)
let touchStart
function focusList() {
  // Programme panels scroll inside a fixed-height sheet. The legacy music
  // browser still supports compacting its header in response to list scrolling.
  if (props.programPhase) return
  if ((props.section === 'stations' || props.section === 'episode') && !props.compact && !props.isCollapsed) emit('browse-intent')
}
function onListScroll() { if (scrollRef.value?.scrollTop > 16) focusList() }
function onListWheel(event) { if (event.deltaY > 18 && event.deltaY > Math.abs(event.deltaX)) focusList() }
function noteTouch(event) { const p = event.touches[0]; touchStart = [p.clientX, p.clientY] }
function onListTouch(event) {
  if (!touchStart || event.touches.length !== 1) return
  const p = event.touches[0], dy = touchStart[1] - p.clientY
  if (dy > 30 && dy > Math.abs(p.clientX - touchStart[0])) { focusList(); touchStart = null }
}
watch(() => props.section, () => { if (scrollRef.value) scrollRef.value.scrollTop = 0 })
const cardRef = ref(null), sheetRef = ref(null), miniRef = ref(null), expandedRef = ref(null)
const height = ref(window.innerHeight)
const raisedSheet = computed(() => props.programPhase
  ? props.keyboardRaised || props.section === 'search'
  : props.compact)
const anchors = computed(() => {
  const base = sheetAnchors(height.value)
  if (props.programPhase && props.keyboardRaised) return { ...base, expanded: Math.min(10, base.collapsed) }
  if (!raisedSheet.value) return base
  // Use a short masthead while typing, especially when the visual viewport shrinks.
  const top = Math.round(Math.min(116, height.value * (height.value < 520 ? .095 : .135)))
  return { ...base, expanded: Math.min(base.collapsed, top) }
})
const dragging = ref(false)
const sheetY = motionValue(anchor(props.isCollapsed))
let pointer, suppressPointerClick = false, pendingRelease, reducedMotion, unpaint, observer
const point = event => ({ x: event.clientX, y: event.clientY, time: event.timeStamp })
const clampUnit = value => Math.max(0, Math.min(1, value))

function anchor(collapsed) {
  return collapsed ? anchors.value.collapsed : anchors.value.expanded
}

function paint(y) {
  if (!sheetRef.value) return
  // Only compositor-friendly properties change during movement; no Vue renders,
  // geometry reads, filtering or scroll container resizing on pointermove.
  sheetRef.value.style.transform = `translate3d(0, ${y}px, 0)`
  const { expanded, collapsed } = anchors.value
  const p = collapsed > expanded ? clampUnit((y - expanded) / (collapsed - expanded)) : Number(props.isCollapsed)
  expandedRef.value.style.opacity = 1 - clampUnit((p - .28) / .42)
  miniRef.value.style.opacity = clampUnit((p - .55) / .4)
}

function settle(collapsed, velocity = 0, immediate = false) {
  const target = anchor(collapsed)
  if (immediate || reducedMotion?.matches || (Math.abs(sheetY.get() - target) < .5 && !velocity)) {
    sheetY.jump(target)
    paint(target)
  } else {
    animate(sheetY, target, { type: 'spring', stiffness: 350, damping: 36,
      velocity, restDelta: 0.4, restSpeed: 8 })
  }
}

function beginDrag(event) {
  if (pointer || !event.isPrimary || event.button !== 0) return
  suppressPointerClick = false
  const handle = event.currentTarget
  // A press during a spring takes over at its *visible* position.
  sheetY.stop()
  pointer = { id: event.pointerId, handle, gesture: startSheetGesture(point(event), sheetY.get()) }
  handle.setPointerCapture(event.pointerId)
}

function moveDrag(event) {
  if (pointer?.id !== event.pointerId) return
  const gesture = pointer.gesture
  const y = moveSheetGesture(gesture, point(event), anchors.value)
  if (gesture.axis === 'vertical') {
    if (!dragging.value) dragging.value = true
    sheetY.set(y)
  }
}

function clearPointer(releaseCapture = false) {
  const old = pointer
  pointer = null
  dragging.value = false
  if (releaseCapture && old?.handle.hasPointerCapture(old.id)) old.handle.releasePointerCapture(old.id)
}

function endDrag(event) {
  if (pointer?.id !== event.pointerId) return
  // Account for the last pointer coordinates, or a pause before releasing.
  moveDrag(event)
  const result = releaseSheetGesture(pointer.gesture, props.isCollapsed, anchors.value)
  // Let the browser release pointer capture after pointerup, so its click goes
  // to this same handle rather than whichever control the drag ended over.
  clearPointer()
  suppressPointerClick = result.moved
  if (!result.moved) {
    // A normal click will toggle state; this also resumes the interrupted
    // spring if the user pressed without producing a click.
    settle(props.isCollapsed)
  } else if (result.collapsed === props.isCollapsed) {
    settle(props.isCollapsed, result.velocity)
  } else {
    const release = pendingRelease = result
    emit(result.collapsed ? 'collapse' : 'expand')
    // Respect the controlled prop even if a caller chooses not to accept the change.
    nextTick(() => {
      if (pendingRelease !== release) return
      pendingRelease = null
      settle(props.isCollapsed)
    })
  }
}

function cancelDrag(event) {
  if (pointer?.id !== event.pointerId) return
  suppressPointerClick = true
  clearPointer(true)
  settle(props.isCollapsed)
}

function clickHandle(event) {
  // Keyboard and assistive click events have detail 0 and must remain usable.
  if (event.detail > 0 && suppressPointerClick) {
    suppressPointerClick = false
    event.preventDefault()
    return
  }
  emit(props.isCollapsed ? 'expand' : 'collapse')
}

watch(() => props.isCollapsed, collapsed => {
  if (pointer) { suppressPointerClick = true; clearPointer(true) }
  const velocity = pendingRelease?.collapsed === collapsed ? pendingRelease.velocity : 0
  pendingRelease = null
  settle(collapsed, velocity)
})

watch(() => anchors.value.expanded, () => { if (!pointer) settle(props.isCollapsed) })

function snapToSize() {
  if (pointer) { suppressPointerClick = true; clearPointer(true) }
  pendingRelease = null
  settle(props.isCollapsed, 0, true)
}

function measure() {
  const nextHeight = cardRef.value?.clientHeight
  if (nextHeight && nextHeight !== height.value) {
    height.value = nextHeight
    snapToSize()
  }
}

onMounted(() => {
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.addEventListener('change', snapToSize)
  unpaint = sheetY.on('change', paint)
  measure()
  paint(sheetY.get())
  observer = new ResizeObserver(measure)
  observer.observe(cardRef.value)
})

onUnmounted(() => {
  clearPointer(true)
  sheetY.stop()
  unpaint?.()
  observer?.disconnect()
  reducedMotion?.removeEventListener('change', snapToSize)
})

</script>
<style scoped>
.player-card { position: absolute; inset: 0; z-index: 10; pointer-events: none; }
.sheet-content { position: absolute; inset: 0 0 auto; height: 100%; background: #fff; color: #121212;
  border-radius: 44px 44px 0 0; box-shadow: 0 -18px 58px #0003; overflow: hidden; pointer-events: auto;
  will-change: transform; --grab-height: 44px; }
.browse-focus:not(.collapsed) .sheet-content { border-radius: 32px 32px 0 0; --grab-height: 28px; }
.sheet-inner { height: 100%; padding-top: var(--grab-height); display: flex; flex-direction: column; }
.sheet-grab { position: absolute; top: 0; left: calc(50% - 56px); width: 112px; height: var(--grab-height);
  z-index: 3; background: transparent; border: 0; border-radius: 18px; cursor: grab; touch-action: none;
  user-select: none; -webkit-user-select: none; }
.sheet-grab::after { content: ''; position: absolute; top: 12px; left: 50%; width: 45px; height: 4px; border-radius: 999px;
  background: #a9a9a9; transform: translateX(-50%); }
[data-dragging] .sheet-grab { cursor: grabbing; }
button { font: inherit; color: inherit; cursor: pointer; }
button:focus-visible, input:focus-visible { outline: 2px solid #353535; outline-offset: -3px; }
.collapsed-mini-player { position: absolute; inset: var(--grab-height) 0 auto; height: calc(var(--sheet-mini-height) - var(--grab-height));
  display: grid; place-items: start center; opacity: 0; pointer-events: none; }
.collapsed .collapsed-mini-player { pointer-events: auto; }
.mini-content { display: inline-flex; align-items: center; gap: 10px; border: 0; background: transparent; font-size: 14px; font-weight: 540;
  color: #595959; min-height: 44px; padding: 0 12px; margin-top: -8px; }
.mini-content svg { width: 13px; fill: none; stroke: currentColor; stroke-width: 1.5; }
.expanded-content { height: calc(100% - var(--sheet-expanded-y)); flex: 0 1 auto; min-height: 0; display: flex;
 flex-direction: column; position: relative; }
.collapsed .expanded-content { pointer-events: none; }
.sheet-header { position: relative; flex: none; margin: 0 var(--page-inset); border-bottom: 1px solid #eaeaea; }
.track-copy { min-width: 0; }
.station-badge { display: inline-flex; padding: 4px 10px; border-radius: 99px; background: #f2f2f2; font-size: 11px;
  line-height: 1.4; font-weight: 650; color: #575757; margin-bottom: 8px; }
.station-name { font-size: clamp(27px,7vw,36px); letter-spacing: -.055em; font-weight: 800; line-height: 1.14;
  overflow: hidden; white-space: nowrap; text-overflow: ellipsis; margin: 0 0 5px; }
.station-meta { color: #6a6a6a; font-size: 14px; line-height: 1.4; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.main-controls, .track-tools { display: flex; align-items: center; }
.main-controls { justify-content: center; gap: 13px; margin: 16px 0 17px; }
.track-tools { position: absolute; right: 0; top: -4px; }
.track-tools button, .round-btn { border: 0; display: grid; place-items: center; padding: 0; }
.track-tools button { background: transparent; width: 44px; height: 44px; border-radius: 11px; color: #555; }
.track-tools svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
.round-btn { width: 54px; height: 54px; border-radius: 50%; background: #111; color: white; }
.round-btn svg { width: 17px; height: 17px; fill: currentColor; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; }
.round-btn.small { width: 44px; height: 44px; background: #f3f3f3; color: #333; }
.main-controls .primary { position: relative; }
.sheet-header:not(.compact) .demo-playing::after { content: ""; position: absolute; inset: -2px; border: 1px solid #171717; border-radius: 50%; pointer-events: none; animation: play-ring 1.7s ease-out infinite; }
@keyframes play-ring { from { transform: scale(.98); opacity: .38; } to { transform: scale(1.26); opacity: 0; } }
.round-btn:active:not(:disabled) { transform: scale(.94); }
.pause-icon { height: 14px; width: 11px; border-left: 4px solid; border-right: 4px solid; }
.spinner { width: 17px; height: 17px; border: 2px solid #ffffff60; border-top-color: white; border-radius: 50%; animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg) } }
.compact.sheet-header { min-height: 52px; display: flex; gap: 3px; align-items: center; }
.compact .track-copy { margin-right: auto; min-width: 0; }
.compact .station-name { font-size: 17px; line-height: 1.1; margin: 0 0 3px; letter-spacing: -.02em; }
.compact .station-meta { font-size: 11px; line-height: 1.25; }
.compact .main-controls { gap: 0; margin: 0; }
.compact .track-tools { position: static; }
.compact .track-tools button { width: 44px; }
.compact .round-btn { width: 44px; height: 44px; background: transparent; color: #171717; }
.compact .round-btn.primary { background: radial-gradient(circle, #141414 0 60%, transparent 62%); color: white; }
.compact-progress { position: absolute; inset: auto 0 -1px; height: 2px; overflow: hidden; pointer-events:none; }
.compact-progress i { display: block; height: 100%; background: #383838; transform-origin: left; }
.compact .round-btn.small svg { width: 15px; }
.progress-section { margin-bottom: 8px; }
.progress-label { display: flex; align-items: center; height: 20px; }
.progress-label input { display: block; width: 100%; height: 20px; appearance: none; -webkit-appearance: none; background: transparent; cursor: pointer; }
.progress-label input::-webkit-slider-runnable-track { height: 3px; border-radius: 99px; background: linear-gradient(to right, #151515 var(--progress), #e4e4e4 var(--progress)); }
.progress-label input::-webkit-slider-thumb { appearance: none; -webkit-appearance: none; width: 10px; height: 10px; margin-top: -3.5px; border-radius: 50%; background: #151515; }
.progress-label input::-moz-range-track { height: 3px; border-radius: 99px; background: #e4e4e4; }
.progress-label input::-moz-range-progress { height: 3px; background: #151515; }
.progress-label input::-moz-range-thumb { border: 0; width: 10px; height: 10px; background: #151515; border-radius: 50%; }
.time-row { display: flex; justify-content: space-between; font-size: 11px; color: #737373; }
.playback-error, .list-notice { font-size: 12px; color: #575757; line-height: 1.5; }
.playback-error { padding: 4px var(--page-inset); }
.station-list-section { min-height: 0; flex: 1 1 auto; overflow-y: auto; overscroll-behavior-y: contain;
 padding: 0 var(--page-inset) max(20px,env(safe-area-inset-bottom)); -webkit-overflow-scrolling: touch; }
.list-header { min-height: 44px; display: flex; align-items: center; justify-content: space-between; }
.list-header h3 { font-size: 14px; font-weight: 700; margin: 0; }
.list-header > span, .list-header button { font-size: 11px; color: #656565; }
.refresh-btn { background: none; border: 0; padding: 0 4px; min-height: 44px; }
.live-list { display: flex; overflow-x: auto; gap: 8px; scroll-snap-type: x proximity; scrollbar-width: none; }
.live-list::-webkit-scrollbar { display: none; }
.station-item { text-align: left; }
.live-tile { flex: 0 0 42%; scroll-snap-align: start; border: 1px solid #e4e4e4; border-radius: 14px; padding: 11px 12px;
 display: grid; gap: 2px; min-width: 112px; background: #f6f6f6; }
.live-tile[aria-current=true] { border-color: #777; }
.on-air { display: inline-flex; align-items: center; gap: 4px; margin-bottom: 4px; font-size: 9px; line-height: 1;
 font-weight: 660; letter-spacing: .1em; color: #717171; }
.on-air i { width: 4px; height: 4px; display: block; background: #666; border-radius: 50%; }
.live-tile[aria-current=true] .on-air i { background: #12644e; }
.station-item strong, .station-item small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.station-item strong { font-size: 14px; line-height: 1.45; }
.station-item small { font-size: 11px; color: #666; line-height: 1.45; }
.playlist-item { width: 100%; display: flex; align-items: center; gap: 11px; border: 0; padding: 6px 2px 10px;
 border-bottom: 1px solid #ededed; background: white; }
.playlist-item img, .disc-art { width: 39px; height: 39px; border-radius: 9px; object-fit: cover; flex: none; }
.disc-art { background: radial-gradient(circle, #fff 0 6%, #181818 7% 17%, transparent 18%),
 repeating-radial-gradient(circle, #252525 0 2px, #535353 3px, #202020 4px); }
.station-item-info { min-width: 0; }
.chevron { margin-left: auto; color: #777; font-size: 19px; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
@media(prefers-reduced-motion: reduce) { .spinner { animation: none; } .sheet-header .demo-playing::after { display: none; } }

.skip-host { display: block; margin: 7px 0 0; border: 0; border-radius: 9px; padding: 0 10px; min-height: 44px; color: #494949; background: #f5f5f5; font-size: 12px; font-weight: 570; }
.compact .skip-host { margin: 0 4px; background: transparent; white-space: nowrap; flex-shrink: 0; }
.main-controls button:disabled { opacity: .45; cursor: default; }
.program-card .station-list-section { padding-bottom: 8px; }
.program-keyboard .sheet-content { --grab-height: 20px; }
.sheet-header.program-scrubbable { padding-bottom: 26px; min-height: 70px; }
.program-scrub { position: absolute; inset: auto 0 0; height: 26px; gap: 8px; }
.program-scrub small { font-size: 10px; font-variant-numeric: tabular-nums; color: #666; }
.program-scrub input { height: 26px; min-width: 0; }
.program-scrubbable:has(.skip-host) { padding-bottom: 40px; min-height: 84px; }
.program-scrubbable .skip-host { position: absolute; right: 0; bottom: 0; margin: 0; min-height: 40px; padding-inline: 4px; }
.program-scrubbable:has(.skip-host) .program-scrub { right: 76px; bottom: 7px; }
</style>
