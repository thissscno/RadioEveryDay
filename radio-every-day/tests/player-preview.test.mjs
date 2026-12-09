import test from 'node:test'
import assert from 'node:assert/strict'
import { demoStation, nextTrackPreviews } from '../src/data/demoTracks.js'

test('preview fixture contains only complete display metadata and changes in a deterministic order', () => {
  const { tracks } = demoStation
  assert.deepEqual(tracks.map(track => Object.keys(track).sort()), Array(4).fill(['album', 'artist', 'id', 'name', 'sampleDuration']))
  assert.deepEqual(tracks[0], { id: 'demo-1', name: '晴天', artist: '周杰伦', album: '叶惠美', sampleDuration: 269 })
  assert.ok(tracks.every(t => Number.isFinite(t.sampleDuration) && t.sampleDuration > 0))
  assert.deepEqual(nextTrackPreviews(tracks, 0).map(x => x.name), ['七里香', '十年'])
  assert.deepEqual(nextTrackPreviews(tracks, 3).map(x => x.name), ['晴天', '七里香'])
})

test('up-next has at most two unique songs other than the current song; live has none', () => {
  assert.deepEqual(nextTrackPreviews(null, 0), [])
  assert.deepEqual(nextTrackPreviews([{ id: 18, name: 'Only song' }], 0), [])
  const a = { id: 12, name: 'A', provider: 'netease' }
  const b = { id: 18, name: 'B', provider: 'netease' }
  const c = { id: 25, name: 'C', provider: 'netease' }
  assert.deepEqual(nextTrackPreviews([a, a, b, b, c], 0).map(x => x.name), ['B', 'C'])
  assert.deepEqual(nextTrackPreviews([a, a, b, b, c], 2).map(x => x.name), ['C', 'A'])
  assert.deepEqual(nextTrackPreviews([a, a, b, b, c], -1), [])
})
