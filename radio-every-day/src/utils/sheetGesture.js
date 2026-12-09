// Positions in CSS pixels; timestamps are PointerEvent.timeStamp in milliseconds.
// Keep this math separate from pointer capture, rendering and the spring.
export const MINI_HEIGHT = 96
const SLOP = 8
const FLICK_TRAVEL = 14
const SAMPLE_AGE = 90
const PROJECTION_SECONDS = 0.17
const MAX_VELOCITY = 2300

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
export function sheetAnchors(height) {
  const collapsed = Math.max(0, height - MINI_HEIGHT)
  return { expanded: Math.min(collapsed, 265, Math.round(Math.max(0, height) * 0.31)), collapsed }
}

export function startSheetGesture({ x, y, time }, position) {
  return { x, y, position, initialPosition: position, delta: 0, axis: null, samples: [{ y, time }] }
}

export function moveSheetGesture(gesture, { x, y, time }, anchors) {
  const dy = y - gesture.y, dx = x - gesture.x
  if (!gesture.axis && Math.max(Math.abs(dy), Math.abs(dx)) >= SLOP) {
    gesture.axis = Math.abs(dy) >= Math.abs(dx) ? 'vertical' : 'horizontal'
  }
  if (gesture.axis === 'vertical') {
    gesture.delta = dy
    gesture.position = clamp(gesture.initialPosition + dy, anchors.expanded, anchors.collapsed)
    while (gesture.samples.length && gesture.samples[0].time < time - SAMPLE_AGE) gesture.samples.shift()
    // Cap the work with high-refresh or synthesised input.
    if (gesture.samples.length >= 16) gesture.samples.shift()
    const previous = gesture.samples.at(-1)
    if (previous?.time === time) previous.y = y
    else gesture.samples.push({ y, time })
  }
  return gesture.position
}

export function releaseSheetGesture(gesture, wasCollapsed, anchors) {
  if (gesture.axis !== 'vertical') return { collapsed: wasCollapsed, velocity: 0, moved: !!gesture.axis }
  const range = anchors.collapsed - anchors.expanded
  const direction = wasCollapsed ? -1 : 1
  const directedDistance = direction * gesture.delta
  const first = gesture.samples[0], last = gesture.samples.at(-1)
  const dt = last.time - first.time
  let velocity = dt >= 8 ? clamp(1000 * (last.y - first.y) / dt, -MAX_VELOCITY, MAX_VELOCITY) : 0
  // A flick clipped at a bound should not push the spring away from that bound.
  if ((gesture.position === anchors.expanded && velocity < 0) ||
      (gesture.position === anchors.collapsed && velocity > 0)) velocity = 0
  const threshold = Math.min(range / 2, clamp(range * .22, 60, 112))
  const projected = directedDistance + PROJECTION_SECONDS * direction * velocity
  // A brisk reversal can undo a crossing just like a brisk forward flick
  // can complete a short drag. Slow or stationary lifts rely on distance.
  const effectiveDistance = Math.abs(velocity) >= 350 ? projected : directedDistance
  const swap = range > 0 && directedDistance >= FLICK_TRAVEL && effectiveDistance >= threshold
  return { collapsed: swap ? !wasCollapsed : wasCollapsed, velocity, moved: true }
}
