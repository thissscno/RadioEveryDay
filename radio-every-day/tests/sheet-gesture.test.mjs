import test from 'node:test'
import assert from 'node:assert/strict'
import { sheetAnchors, startSheetGesture, moveSheetGesture, releaseSheetGesture } from '../src/utils/sheetGesture.js'

const phone = sheetAnchors(844)
function demo(wasCollapsed, steps, initial) {
  const origin = wasCollapsed ? phone.collapsed : phone.expanded
  const motion = startSheetGesture({ x: 200, y: origin, time: 0 }, initial ?? origin)
  for (const [dy, time, dx = 0] of steps) moveSheetGesture(motion, { x: 200 + dx, y: origin + dy, time }, phone)
  return { motion, result: releaseSheetGesture(motion, wasCollapsed, phone) }
}

test('viewport anchors maintain a usable mini height and cannot cross in a very short viewport', () => {
  assert.deepEqual(phone, { expanded: 262, collapsed: 748 })
  assert.deepEqual(sheetAnchors(420), { expanded: 130, collapsed: 324 })
  assert.deepEqual(sheetAnchors(1024), { expanded: 265, collapsed: 928 })
  assert.deepEqual(sheetAnchors(100), { expanded: 4, collapsed: 4 })
})

test('vertical drag tracks the initial render position exactly and is clamped to either anchor', () => {
  assert.equal(demo(false, [[50, 20]], 420).motion.position, 470)
  assert.equal(demo(true, [[-50, 20]], 420).motion.position, 370)
  assert.equal(demo(false, [[2000, 20]]).motion.position, phone.collapsed)
  assert.equal(demo(true, [[-2000, 20]]).motion.position, phone.expanded)
})

test('tap jitter and horizontal movement do not toggle the sheet by drag', () => {
  assert.deepEqual(demo(false, [[5, 10], [7, 20]]).result, { collapsed: false, velocity: 0, moved: false })
  const { motion, result } = demo(true, [[-4, 15, 35], [-220, 50, 60]])
  assert.equal(motion.position, phone.collapsed)
  assert.deepEqual(result, { collapsed: true, velocity: 0, moved: true })
})

test('short held drags return; slow long drags commit in either direction', () => {
  assert.deepEqual(demo(false, [[40, 40], [40, 230]]).result, { collapsed: false, velocity: 0, moved: true })
  assert.equal(demo(true, [[-120, 120], [-120, 240]]).result.collapsed, false)
  assert.equal(demo(false, [[120, 120], [120, 240]]).result.collapsed, true)
})

test('recent directional velocity can commit a shorter flick but movement away or held does not', () => {
  const down = demo(false, [[13, 20], [25, 40], [34, 49]]).result
  assert.equal(down.collapsed, true)
  assert.ok(down.velocity > 500)
  const up = demo(true, [[-13, 20], [-25, 40], [-34, 49]]).result
  assert.equal(up.collapsed, false)
  assert.ok(up.velocity < -500)
  assert.equal(demo(false, [[-13, 20], [-25, 38]]).result.collapsed, false)
  assert.equal(demo(true, [[-20, 20], [-34, 32], [-34, 140]]).result.collapsed, true)
  assert.equal(demo(false, [[12, 9]]).result.collapsed, false)
  const reverse = demo(false, [[230, 150], [145, 180]]).result
  assert.equal(reverse.collapsed, false)
  assert.ok(reverse.velocity < -500)
})

test('keep launch velocity bounded and do not continue beyond an active clamp', () => {
  assert.equal(demo(false, [[70, 8]]).result.velocity, 2300)
  assert.equal(demo(true, [[-70, 8]]).result.velocity, -2300)
  assert.equal(demo(false, [[700, 25]]).result.velocity, 0)
  assert.equal(demo(true, [[-700, 25]]).result.velocity, 0)
})
