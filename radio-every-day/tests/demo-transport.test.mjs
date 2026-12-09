import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope } from 'vue'
import { useDemoTransport } from '../src/composables/useDemoTransport.js'

function fixture(t, seconds, onEnd) {
  let ms = 0, nextId = 1, player
  const jobs = new Map(), scope = effectScope()
  scope.run(() => {
    player = useDemoTransport(seconds, () => onEnd?.(player), {
      now: () => ms,
      tickEvery: job => { jobs.set(nextId, job); return nextId++ },
      stopTicks: id => jobs.delete(id),
    })
  })
  t.after(() => scope.stop())
  return { player, jobs, scope, advance(s, tick = true) {
    ms += s * 1000
    if (tick) for (const job of [...jobs.values()]) job()
  }}
}

test('paused by default, demo play and resume measure elapsed time with one timer', t => {
  const {player, jobs, advance, scope} = fixture(t, 269)
  assert.equal(player.durationFormatted.value, '4:29')
  assert.equal(player.currentTimeFormatted.value, '0:00')
  assert.equal(player.isPlaying.value, false)
  assert.equal(jobs.size, 0)
  player.play(); player.play()
  assert.equal(jobs.size, 1)
  advance(3.25, false)
  player.pause() // no tick between play and pause
  assert.equal(player.currentTime.value, 3.25)
  assert.equal(jobs.size, 0)
  advance(20)
  assert.equal(player.currentTime.value, 3.25)
  player.play()
  advance(2.75)
  assert.equal(player.currentTimeFormatted.value, '0:06')
  scope.stop()
  assert.equal(jobs.size, 0)
})

test('seeking, skipping and natural completion in the demo have a single consistent position', t => {
  let ended = 0
  const {player, jobs, advance} = fixture(t, 100, p => { ended++; p.select(185, true) })
  player.seek(.75)
  assert.equal(player.currentTimeFormatted.value, '1:15')
  assert.equal(player.isPlaying.value, false)
  player.play()
  advance(1)
  player.seek(.99)
  advance(1.2)
  assert.equal(ended, 1)
  assert.equal(player.progress.value, 0)
  assert.equal(player.durationFormatted.value, '3:05')
  assert.equal(player.isPlaying.value, true)
  assert.equal(jobs.size, 1)
  advance(2)
  assert.equal(player.currentTime.value, 2)
  player.seek(-1)
  assert.equal(player.currentTime.value, 0)
  player.pause()
  player.select(55)
  assert.equal(jobs.size, 0)
  player.seek(2)
  assert.equal(player.progress.value, 1)
  player.play()
  assert.equal(player.currentTime.value, 0)
})

test('demo live radio has elapsed time but does not seek or finish', t => {
  const {player, advance} = fixture(t, 0, () => assert.fail('Live radio ended'))
  player.play()
  advance(301)
  player.seek(.5)
  assert.equal(player.currentTimeFormatted.value, '5:01')
  assert.equal(player.progress.value, 0)
  assert.equal(player.durationFormatted.value, 'Live')
  player.select(269, true)
  assert.equal(player.currentTimeFormatted.value, '0:00')
  assert.equal(player.isPlaying.value, true)
})
