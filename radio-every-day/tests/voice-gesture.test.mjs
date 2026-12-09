import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createVoiceGesture, CANCEL_PX, HOLD_MS } from '../src/utils/voiceGesture.js'

function setup() {
  let clock = 0, timer
  const events = [], frames = []
  const gesture = createVoiceGesture({ now: () => clock, after: cb => (timer = cb, 1), clear: () => timer = null,
    paint: frame => frames.push(frame), ...Object.fromEntries(['start','stop','cancel','prompt'].map(
      event => [event, () => events.push(event)])) })
  return { gesture, events, frames, tick: ms => { clock += ms; if (ms >= HOLD_MS) timer?.() } }
}
test('tap starts immediately, survives release and the next tap stops once', () => {
  const {gesture:g, events:e, tick} = setup()
  g.down(1,130,'start'); assert.deepEqual(e,['start'])
  tick(90); g.up(1,130)
  assert.deepEqual(e,['start'])
  g.down(2,130,'stop'); g.up(2,130); g.interrupt(2)
  assert.deepEqual(e,['start','stop'])
})
test('held press releases to submit and lost capture cannot fire a second action', () => {
  const {gesture:g,events:e,frames,tick} = setup()
  g.down(1,100,'start'); tick(HOLD_MS); assert.equal(frames.at(-1).held,true)
  g.up(1,99); g.interrupt(1)
  assert.deepEqual(e,['start','stop'])
})
test('slide-up cancel can be disarmed by moving back; pointercancel never submits', () => {
  const {gesture:g,events:e,frames,tick} = setup()
  g.down(7,100,'start'); tick(HOLD_MS + 10); g.move(7,100 - CANCEL_PX)
  assert.equal(frames.at(-1).cancelArmed,true)
  g.up(7,100-CANCEL_PX); assert.deepEqual(e,['start','cancel'])
  g.down(8,100,'start'); tick(HOLD_MS); g.move(8,10); g.move(8,95)
  assert.equal(frames.at(-1).cancelArmed,false)
  g.up(8,100); assert.deepEqual(e,['start','cancel','start','stop'])
  g.down(8,100,'start'); g.interrupt(8); g.up(8,100)
  assert.equal(e.at(-1),'cancel')
})
test('unconsented gestures only open the notice on release; extra fingers cannot submit', () => {
  const {gesture:g,events:e,tick} = setup()
  g.down(1,100,'prompt'); tick(HOLD_MS*2)
  assert.equal(g.down(2,100,'start'),false); g.up(2,100); g.interrupt(2)
  assert.deepEqual(e,[]); g.up(1,100); assert.deepEqual(e,['prompt'])
  g.down(3,100,'prompt'); g.up(3,30)
  assert.deepEqual(e,['prompt'])
})
