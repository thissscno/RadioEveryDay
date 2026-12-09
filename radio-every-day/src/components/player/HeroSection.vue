<template>
  <div class="hero-section" :class="{ 'hero-section--collapsed': isCollapsed, 'hero-section--preview': previewMode, 'hero-section--browse': browsing }"
    :style="{ '--mini-player-height': MINI_HEIGHT + 'px' }">
    <div class="hero">
      <div v-if="coverUrl" class="cover-bg">
        <img :src="coverUrl" alt="" class="cover-bg-img" />
      </div>
      <div class="topbar">
        <div>
          <div class="brand">
            <div class="avatar"></div>
            <div class="brand-name">Radio</div>
          </div>
          <div class="status" role="status" :class="{ playing: isPlaying }">
            <span class="status-dot" :class="{ active: isPlaying, buffering: isBuffering }"></span>
            <span>{{ statusText }}</span>
          </div>
        </div>
        <div class="topbar-right">
          <div v-if="isCollapsed && (!programPhase || ['song', 'host'].includes(programPhase))" class="time">{{ currentTimeFormatted }}</div>
          <span v-if="previewMode" class="preview-badge" title="模拟播放动效与进度，不输出声音">静音演示</span>
        </div>
      </div>

      <div class="wave-bg" :class="{ paused: !isPlaying }" aria-hidden="true">
        <span
          v-for="i in 29"
          :key="i"
          :style="{ '--i': i, '--beat': (0.85 + (i * 7 % 11) * 0.055) + 's', height: waveHeights[i - 1] + 'px' }"
        ></span>
      </div>

      <div class="center-player" :class="{ 'with-queue': nextTracks.length }" :inert="!isCollapsed" :aria-hidden="!isCollapsed">
        <div class="now-playing">
          <div v-if="stationCategory" class="center-category">{{ stationCategory }}</div>
          <h1 class="center-title">{{ stationName }}</h1>
          <p v-if="stationStyle" class="center-subtitle">{{ stationStyle }}</p>
          <div class="play-btn-wrapper">
            <span v-if="isPlaying && isCollapsed" class="ripple" aria-hidden="true"></span>
            <button class="center-play-btn" :disabled="programPhase === 'preparing'" type="button" @click="$emit('toggle-play')"
              :title="previewMode ? '模拟播放，不输出声音' : undefined" :aria-label="programPhase === 'idle' ? '开播今日电台' : programPhase === 'ended' ? '重播本期' : isPlaying ? '暂停' : '播放'">
              <svg v-if="!isPlaying" width="20" height="24" viewBox="0 0 14 16" fill="currentColor">
                <path d="M2 2.1L12 8L2 13.9V2.1Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
              </svg>
              <span v-else class="pause-icon"></span>
            </button>
          </div>
          <button v-if="programPhase === 'host'" type="button" class="hero-skip" @click="$emit('skip-intro')">{{ isOutro ? '结束本期' : '跳过串词' }} ›</button>
        </div>
        <section v-if="nextTracks.length" class="up-next" aria-label="接下来">
          <h2>接下来</h2>
          <ol role="list">
            <li v-for="(track, index) in nextTracks" :key="track.id ?? index">
              <span class="next-index" aria-hidden="true">0{{ index + 1 }}</span>
              <span class="next-title">{{ track.name }}</span>
              <span v-if="track.artist || track.album" class="next-artist">{{ track.artist || track.album }}</span>
            </li>
          </ol>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { MINI_HEIGHT } from '../../utils/sheetGesture.js'

const props = defineProps({
  isPlaying: Boolean,
  isBuffering: Boolean,
  currentTimeFormatted: { type: String, default: '0:00' },
  isCollapsed: { type: Boolean, default: false },
  stationName: { type: String, default: '' },
  stationCategory: { type: String, default: '' },
  stationStyle: { type: String, default: '' },
  coverUrl: { type: String, default: '' },
  upNext: { type: Array, default: () => [] },
  previewMode: Boolean,
  browsing: Boolean,
  programPhase: String,
  isOutro: Boolean,
})

defineEmits(['toggle-play', 'skip-intro'])

const statusText = computed(() => {
  if (props.programPhase) {
    if (props.programPhase === 'idle') return '等待开播'
    if (props.programPhase === 'preparing') return '正在准备'
    if (props.programPhase === 'ended') return '本期已结束'
    return props.isPlaying ? (props.programPhase === 'host' ? '主播播报中' : '歌曲播放中') : '已暂停'
  }
  if (props.isBuffering) return 'Buffering...'
  return props.isPlaying ? 'Playing' : 'Paused'
})
const nextTracks = computed(() => props.upNext.slice(0, 2))

const waveHeights = [
  54, 68, 46, 82, 60, 38, 48, 74, 128, 102,
  136, 152, 126, 98, 84, 58, 44, 72, 114, 130,
  102, 94, 118, 72, 42, 64, 82, 48, 36,
]
</script>

<style scoped>
.hero-section {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.hero {
  position: relative;
  width: 100%;
  /* Keep the artwork fixed behind both sheet anchors, including mid-drag. */
  height: 100%;
  overflow: hidden;
  color: white;
  padding: 28px 28px 0;
  background:
    linear-gradient(180deg, rgba(6, 7, 10, 0.86), rgba(6, 7, 10, 0.98)),
    radial-gradient(circle at 30% 20%, rgba(117, 226, 189, 0.12), transparent 36%);
}

.cover-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
}

.cover-bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: grayscale(1) blur(40px) brightness(0.4);
  transform: scale(1.3);
  opacity: 0.7;
}

.hero::before {
  content: "";
  position: absolute;
  inset: 0;
  opacity: 0.28;
  background-image: radial-gradient(rgba(255, 255, 255, 0.45) 1px, transparent 1px);
  background-size: 18px 18px;
  mask-image: linear-gradient(to bottom, black 60%, transparent 100%);
  pointer-events: none;
}

.topbar {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}

.topbar-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 7px;
}

.preview-badge {
  padding: 4px 8px;
  border-radius: 999px;
  border: 1px solid rgba(117, 226, 189, 0.25);
  background: rgba(117, 226, 189, 0.1);
  color: var(--soft-green);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.avatar {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.8), rgba(255, 255, 255, 0.12)),
    url("https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=80&q=80");
  background-size: cover;
  border: 1px solid rgba(255, 255, 255, 0.25);
}

.hero-section--preview .avatar {
  background:
    radial-gradient(circle, #b5e7d5 0 12%, transparent 13%),
    repeating-radial-gradient(circle, #263e37 0 3px, #32554a 4px 5px);
}

.brand-name {
  font-size: 30px;
  letter-spacing: 5px;
  line-height: 1;
  font-weight: 300;
  color: rgba(255, 255, 255, 0.9);
}

.status {
  margin-top: 8px;
  font-size: 15px;
  color: var(--green);
  display: flex;
  align-items: center;
  gap: 8px;
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--green);
}

.hero-section--preview .status:not(.playing) { color: #b1b1b1; }
.hero-section--preview .status:not(.playing) .status-dot { background: currentColor; }

.status-dot.active {
  box-shadow: 0 0 16px rgba(117, 226, 189, 0.95);
}

.status-dot.buffering {
  background: #f0ad4e;
  box-shadow: 0 0 16px rgba(240, 173, 78, 0.95);
  animation: pulse 1s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}

.time {
  font-size: 22px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.9);
}

.wave-bg {
  position: absolute;
  left: 0;
  right: 0;
  top: 147px;
  height: 150px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: clamp(3px, 1.6vw, 8px);
  padding: 0 clamp(14px, 5vw, 28px);
  opacity: 0.92;
  z-index: 1;
  pointer-events: none;
  transform-origin: center bottom;
  transform: translate3d(0, 0, 0) scale(0.9);
  transition:
    transform var(--motion-main, 560ms) var(--ease-main, cubic-bezier(0.22, 1, 0.36, 1)),
    opacity 260ms ease;
}

.hero-section--collapsed .wave-bg {
  transform: translate3d(0, clamp(-97px, calc(72dvh - 573px), 310px), 0)
    scale(1.05, var(--collapsed-wave-scale, 1.05));
  opacity: 0.96;
}

.wave-bg span {
  flex: 1;
  max-width: 6px;
  min-width: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.82);
  animation: wavePulse 1.6s ease-in-out infinite;
  animation-delay: calc(var(--i) * -0.06s);
  transform-origin: bottom;
}

.hero-section--preview .wave-bg span {
  animation-name: demoBeat;
  animation-duration: var(--beat);
  animation-delay: calc(var(--i) * -0.13s);
}

@keyframes demoBeat {
  0%, 100% { transform: scaleY(.76); }
  26% { transform: scaleY(1.04); }
  59% { transform: scaleY(.43); }
  79% { transform: scaleY(.88); }
}

.wave-bg.paused span {
  animation-play-state: paused;
}

@keyframes wavePulse {
  0%, 100% {
    transform: scaleY(0.72);
    opacity: 0.62;
  }
  50% {
    transform: scaleY(1);
    opacity: 1;
  }
}

.center-player {
  position: absolute;
  /* Reserve the same footprint in either state; the sheet moves over it. */
  inset: clamp(136px, calc(47dvh - 69px), 410px) clamp(16px, 6vw, 28px)
    calc(var(--mini-player-height) + max(14px, env(safe-area-inset-bottom, 0px)));
  display: flex;
  flex-direction: column;
  gap: clamp(13px, 2.6dvh, 24px);
  z-index: 2;
  opacity: 0;
  transform: translate3d(0, 12px, 0);
  pointer-events: none;
  transition:
    opacity 240ms ease,
    transform var(--motion-main, 560ms) var(--ease-main, cubic-bezier(0.22, 1, 0.36, 1));
}

.hero-section--collapsed .center-player {
  opacity: 1;
  transform: translate3d(0, 0, 0);
  pointer-events: auto;
  transition-delay: 120ms;
}

.now-playing {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  min-width: 0;
  text-align: center;
}

.with-queue .now-playing {
  justify-content: flex-end;
}

.center-category {
  display: inline-block;
  padding: 4px 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 1px;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.6);
  margin-bottom: clamp(7px, 1.5dvh, 15px);
}

.center-title {
  margin: 0;
  max-width: 100%;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
  font-size: clamp(27px, 4.1dvh, 35px);
  line-height: 1.08;
  letter-spacing: -1.7px;
  font-weight: 850;
  color: #fff;
}

.center-subtitle {
  margin: clamp(5px, 1.1dvh, 11px) 0 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: clamp(13px, 1.9dvh, 16px);
  line-height: 1.2;
  font-weight: 450;
  color: rgba(255, 255, 255, 0.65);
}

.center-play-btn {
  width: clamp(60px, 10.8dvh, 92px);
  height: clamp(60px, 10.8dvh, 92px);
  border: none;
  border-radius: 50%;
  background: #fff;
  color: #050609;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.28);
  opacity: 0;
  transform: scale(0.82);
  transition:
    opacity 220ms ease,
    transform var(--motion-main, 560ms) var(--ease-main, cubic-bezier(0.22, 1, 0.36, 1));
}

.hero-section--collapsed .center-play-btn {
  opacity: 1;
  transform: scale(1);
  transition-delay: 220ms;
}

.center-play-btn:active {
  transform: scale(0.94);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.24);
}

.play-btn-wrapper {
  position: relative;
  display: flex;
  flex-shrink: 0;
  margin-top: clamp(12px, 3.4dvh, 34px);
}

.up-next {
  position: relative;
  flex-shrink: 0;
  min-width: 0;
  padding: 10px 12px 5px;
  background: rgba(255, 255, 255, 0.065);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
}

.up-next h2 {
  padding: 0 1px 4px;
  color: #eee;
  font-size: 12px;
  font-weight: 650;
  line-height: 1.3;
}

.up-next ol { list-style: none; }

.up-next li {
  display: grid;
  grid-template-columns: auto minmax(0, 1.5fr) minmax(0, 1fr);
  align-items: center;
  gap: 9px;
  min-width: 0;
  min-height: 35px;
}

.up-next li + li { border-top: 1px solid rgba(255, 255, 255, 0.09); }

.next-index {
  display: grid;
  place-items: center;
  width: 24px;
  height: 22px;
  color: #e5e5e5;
  background: rgba(255, 255, 255, 0.09);
  border-radius: 6px;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.next-title, .next-artist {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.next-title {
  color: #f4f6f5;
  font-size: 13px;
  font-weight: 620;
}

.next-artist {
  color: #b5c0bc;
  font-size: 11px;
  text-align: right;
}

.next-title:last-child { grid-column: 2 / -1; }

@media (max-height: 680px) {
  .hero { --collapsed-wave-scale: 0.62; }
  .center-category {
    margin-bottom: 5px;
    padding: 3px 10px;
    line-height: 1.2;
  }
  .center-title { -webkit-line-clamp: 1; }
  .center-subtitle { margin-top: 5px; }
  .play-btn-wrapper { margin-top: 12px; }
  .up-next { padding-top: 8px; }
  .up-next li { min-height: 29px; }
}

.ripple {
  position: absolute;
  inset: -20px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255,255,255,0.35) 0%, transparent 70%);
  animation: rippleAnim 1.4s ease-out infinite;
  pointer-events: none;
}

@keyframes rippleAnim {
  0% {
    transform: scale(0.8);
    opacity: 0.6;
  }
  100% {
    transform: scale(1.8);
    opacity: 0;
  }
}

.pause-icon {
  width: 13px;
  height: 15px;
  display: flex;
  gap: 4px;
}

.pause-icon::before,
.pause-icon::after {
  content: "";
  width: 4px;
  border-radius: 8px;
  background: currentColor;
}

@media (prefers-reduced-motion: reduce) {
  .wave-bg,
  .center-player,
  .hero-section--collapsed .center-player,
  .center-play-btn,
  .hero-section--collapsed .center-play-btn {
    transition: none;
  }

  .wave-bg span,
  .hero-section--preview .wave-bg span,
  .status-dot.buffering {
    animation: none;
  }

  .wave-bg span {
    transform: scaleY(0.72);
  }

  .ripple {
    display: none;
    animation: none;
  }
}
.hero-section--browse .hero { padding-block-start: clamp(8px, 2.6dvh, 22px); }
.hero-section--browse .brand-name { font-size: 23px; }
.hero-section--browse .avatar { width: 26px; height: 26px; }
.hero-section--browse .status { display: none; }
.hero-section--browse .wave-bg { top: 0; transform: translate3d(0, -54px, 0) scale(.65,.35); opacity: .55; }
.hero-section--browse .preview-badge { font-size: 10px; }
@media(max-height: 550px) { .hero-section--browse .hero { padding-top: 8px; } .hero-section--browse .wave-bg { visibility: hidden; } }

.hero-skip { min-height: 44px; margin-top: 6px; padding: 0 14px; border: 1px solid #ffffff40; border-radius: 40px; background: #ffffff0d; color: #fff; font: inherit; font-size: 13px; cursor: pointer; }
@media(max-height:600px){.up-next li:nth-child(n+2){display:none;}.hero-skip { margin-top: 0; }}
/* On short phones the sheet leaves only one line of dark chrome. Keep the
   equalizer in that line, between the station identity and the demo badge. */
@media(max-height:600px) {
  .hero-section--preview.hero-section--browse .wave-bg {
    visibility:visible; top:0; transform:translate3d(8%,-113px,0) scale(.21,.15); opacity:.66;
  }
}
</style>
