import { ref, computed, onUnmounted } from 'vue'

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '0:00'
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

export function useAudioPlayer(onEnded) {
  let audio, request = 0, wantsPlay = false
  const isPlaying = ref(false), isBuffering = ref(false), error = ref('')
  const ready = ref(false), currentTime = ref(0), duration = ref(0)

  function ensureAudio() {
    if (audio) return audio
    // Keep a single media element across songs for mobile playback permissions.
    // No crossOrigin: simple playback doesn't require CORS-enabled media servers.
    const a = audio = new Audio()
    a.preload = 'none'
    a.onplaying = () => {
      if (wantsPlay && !a.paused) {
        isPlaying.value = true
        isBuffering.value = false
        error.value = ''
      }
    }
    a.onwaiting = () => { if (wantsPlay && !a.paused) isBuffering.value = true }
    a.onpause = () => { if (a.paused) isPlaying.value = false }
    a.ontimeupdate = () => { currentTime.value = a.currentTime || 0 }
    a.ondurationchange = a.onloadedmetadata = () => { duration.value = a.duration || 0 }
    a.onended = () => {
      if (!a.ended || !wantsPlay) return
      wantsPlay = false
      isPlaying.value = isBuffering.value = false
      onEnded?.()
    }
    a.onerror = () => {
      if (!ready.value || !a.error) return
      wantsPlay = false
      ready.value = isPlaying.value = isBuffering.value = false
      error.value = '无法播放此音源，请重试或切换下一首。'
    }
    return a
  }

  function pause() {
    request++
    wantsPlay = false
    audio?.pause()
    isPlaying.value = isBuffering.value = false
  }
  function clear() {
    pause()
    ready.value = false
    error.value = ''
    currentTime.value = duration.value = 0
    if (audio?.hasAttribute('src')) {
      audio.removeAttribute('src')
      audio.load()
    }
  }
  function setSource(src) {
    clear()
    ensureAudio().src = src
    ready.value = true
  }
  async function play() {
    if (!audio || !ready.value) return
    const ticket = ++request
    wantsPlay = true
    error.value = ''
    isBuffering.value = true
    try {
      await audio.play()
      if (ticket === request && !audio.paused) {
        isPlaying.value = true
        isBuffering.value = false
      }
    } catch (err) {
      if (ticket !== request) return
      wantsPlay = false
      isPlaying.value = isBuffering.value = false
      if (err.name === 'NotAllowedError') {
        // Preserve the loaded URL: next tap calls play() synchronously.
        error.value = '浏览器需要你再点一次播放。'
      } else {
        ready.value = false
        error.value = '播放失败，请重试或切换下一首。'
      }
    }
  }
  function seek(ratio) {
    if (audio && Number.isFinite(duration.value) && duration.value > 0) {
      audio.currentTime = Math.max(0, Math.min(1, ratio)) * duration.value
    }
  }
  onUnmounted(() => { clear(); audio = null })
  return {
    isPlaying, isBuffering, error, ready, currentTime, duration, clear, setSource, play, pause, seek,
    progress: computed(() => duration.value > 0 && Number.isFinite(duration.value) ? currentTime.value / duration.value : 0),
    currentTimeFormatted: computed(() => formatTime(currentTime.value)),
    durationFormatted: computed(() => formatTime(duration.value)),
  }
}
