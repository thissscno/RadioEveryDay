import { computed, onScopeDispose, ref } from 'vue'

function label(seconds) {
  const whole = Math.floor(seconds)
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0')
}

// No media element, audio context, URL or network dependency. A zero duration
// denotes a live radio: its elapsed clock runs but its position cannot be set.
export function useDemoTransport(initialDuration, onEnded, {
  now = () => performance.now(),
  tickEvery = callback => setInterval(callback, 200),
  stopTicks = id => clearInterval(id),
} = {}) {
  const isPlaying = ref(false), currentTime = ref(0), duration = ref(initialDuration)
  let timer = null, anchorTime = 0, anchorPosition = 0

  function position() {
    const value = anchorPosition + Math.max(0, now() - anchorTime) / 1000
    return duration.value ? Math.min(value, duration.value) : value
  }
  function stop() {
    if (timer !== null) stopTicks(timer)
    timer = null
    isPlaying.value = false
  }
  function tick() {
    if (!isPlaying.value) return
    // Measure elapsed time, not callbacks, so a throttled frame/timer doesn't
    // slow down the demonstration or lose the fraction of a second on pause.
    currentTime.value = position()
    if (duration.value && currentTime.value >= duration.value) {
      stop()
      onEnded?.()
    }
  }
  function play() {
    if (isPlaying.value) return
    if (duration.value && currentTime.value >= duration.value) currentTime.value = 0
    anchorPosition = currentTime.value
    anchorTime = now()
    isPlaying.value = true
    timer = tickEvery(tick)
  }
  function pause() {
    if (isPlaying.value) currentTime.value = position()
    stop()
  }
  function select(seconds, playing = false) {
    stop()
    duration.value = seconds
    currentTime.value = 0
    if (playing) play()
  }
  function seek(ratio) {
    if (!duration.value || !Number.isFinite(ratio)) return
    anchorPosition = currentTime.value = duration.value * Math.min(1, Math.max(0, ratio))
    anchorTime = now()
  }
  onScopeDispose(stop)
  return {
    isPlaying, currentTime, play, pause, select, seek,
    currentTimeFormatted: computed(() => label(currentTime.value)),
    durationFormatted: computed(() => duration.value ? label(duration.value) : 'Live'),
    progress: computed(() => duration.value ? currentTime.value / duration.value : 0),
  }
}
