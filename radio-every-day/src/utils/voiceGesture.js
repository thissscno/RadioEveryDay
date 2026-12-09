// Capture starts on the trusted press, not at the long-press threshold: a
// quick tap latches the mic; a held press sends on release. No audio lives here.
export const HOLD_MS = 320
export const CANCEL_PX = 48

export function createVoiceGesture({ start, stop, cancel, prompt, paint, now = () => performance.now(),
  after = setTimeout, clear = clearTimeout }) {
  let press = null
  const visual = () => paint({ held: Boolean(press?.held), cancelArmed: Boolean(press?.cancelArmed) })
  function reset() {
    if (press) clear(press.timer)
    press = null
    visual()
  }
  function down(id, y, intent) {
    if (press) return false
    press = { id, y, intent, at: now(), held: false, cancelArmed: false }
    if (intent === 'start') {
      press.timer = after(() => {
        if (press?.id !== id) return
        press.held = true
        visual()
      }, HOLD_MS)
      start()
    }
    return true
  }
  function move(id, y) {
    if (press?.id !== id) return
    const armed = press.y - y >= CANCEL_PX
    if (armed !== press.cancelArmed) {
      press.cancelArmed = armed
      visual()
    }
  }
  function up(id, y) {
    if (press?.id !== id) return false
    move(id, y)
    const { intent, cancelArmed, at } = press
    reset()
    if (intent === 'prompt') { if (!cancelArmed) prompt() }
    else if (cancelArmed) cancel()
    else if (intent === 'stop' || now() - at >= HOLD_MS) stop()
    return true
  }
  function interrupt(id) {
    if (!press || (id != null && press.id !== id)) return false
    const { intent } = press
    reset()
    if (intent !== 'prompt') cancel()
    return true
  }
  return { down, move, up, interrupt, reset }
}
