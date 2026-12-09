import test from 'node:test'
import assert from 'node:assert/strict'
import { createRenderer, h } from 'vue'
import { fetchPlaylist, searchMusic, resolveTrack, fetchLyrics } from '../src/services/musicApi.js'
import { activeLine, lyricLines } from '../src/utils/musicLyrics.js'
import { useAudioPlayer } from '../src/composables/useAudioPlayer.js'

test('playlist metadata does not fetch media and search maps each provider’s ID/artist shape', async t => {
  const payloads = [
    { data: { tracks: [{ id: 42, name: '甲', ar: [{ name: 'A' }], al: { name: 'X', picUrl: 'https://example.com/cover' } }] } },
    { code: 200, data: [{ id: 42, name: '甲', artists: 'A' }] },
    { code: 200, list: [{ mid: 'midA', name: '乙', singer: [{ name: 'B' }] }] },
    { code: 200, list: [{ id: 'hashC', name: '丙', singer: 'C' }] },
  ]
  const seen = []
  t.mock.method(globalThis, 'fetch', async url => {
    seen.push(new URL(url, 'http://localhost'))
    return Response.json(payloads.shift())
  })
  const [track] = await fetchPlaylist(123)
  assert.equal(seen.length, 1)
  assert.equal(track.album, 'X')
  assert.ok(!('url' in track))
  assert.equal(track.id, '42')
  for (const [provider, id, artist] of [['netease', '42', 'A'], ['qq', 'midA', 'B'], ['kugou', 'hashC', 'C']]) {
    const [row] = await searchMusic(provider, '  旅途 &?  ')
    assert.equal(row.id, id)
    assert.equal(row.artist, artist)
    assert.equal(seen.at(-1).pathname, '/api/music/' + provider + '/search')
    assert.equal(seen.at(-1).searchParams.get('keyword'), '旅途 &?')
  }
})

test('media URLs are acquired on demand for each selection; absent/unsafe URLs are rejected', async t => {
  const urls = [], replies = [
    { code: 200, data: { name: '甲', url: 'https://media.example/a' } },
    { code: 200, url: 'https://media.example/b', lrc: '[00:00.00]乙' },
    { code: 200, url: '' },
    { code: 200, url: 'javascript:alert(1)' },
    { code: 200, data: { lrc: '[00:00.00]丙' } },
  ]
  t.mock.method(globalThis, 'fetch', async url => { urls.push(url); return Response.json(replies.shift()) })
  assert.equal((await resolveTrack({ provider: 'netease', id: '1' })).url, 'https://media.example/a')
  assert.match(urls.at(-1), /netease\/track\?id=1/)
  assert.equal((await resolveTrack({ provider: 'qq', id: 'aB' })).lrc, '[00:00.00]乙')
  assert.match(urls.at(-1), /qq\/track\?mid=aB/)
  for (let i = 0; i < 2; i++) await assert.rejects(resolveTrack({ provider: 'kugou', id: '900' }), /暂无可播放地址/)
  assert.match(urls.at(-1), /kugou\/track\?id=900/)
  assert.ok((await fetchLyrics('1974443814')).lrc)
  assert.match(urls.at(-1), /netease\/lyric\?id=1974443814/)
})

test('valid YRC uses absolute word timing and ytlrc; empty YRC falls back to ordinary LRC, never klyric', () => {
  const fixture = { // synthetic fixture; not actual provider lyrics
    yrc: { lyric: '[1500,1000](1500,400,0)Stay (1900,600,0)here\n[3500,1100](3500,1100,0)Together' },
    ytlrc: '[00:01.500]在这里', tlyric: '[00:01.50]留下', lrc: '[00:01.50][00:03.500]Stay',
    klyric: '[0,600](0,600,0)Not YRC',
  }
  const lines = lyricLines(fixture)
  assert.equal(lines[0].words[1].start, 1900)
  assert.equal(lines[0].text, 'Stay here')
  assert.equal(lines[0].translation, '在这里')
  assert.deepEqual([0, 1499, 1500, 3499, 3500].map(ms => activeLine(lines, ms)), [-1, -1, 0, 0, 1])
  for (const yrc of [null, '', '[1500,1000]untimed words', '[1500,1000](1500,300,0)   ']) {
    const fallback = lyricLines({ ...fixture, yrc })
    assert.deepEqual(fallback.map(l => [l.start, l.text]), [[1500, 'Stay'], [3500, 'Stay']])
    assert.equal(fallback[0].translation, '留下')
    assert.equal(fallback[0].words, undefined)
  }
})

test('audio stays paused on rejection and a delayed play cannot override a later pause', async t => {
  let el, rejectPlay = true, done
  class FakeAudio {
    constructor() { el = this; this.paused = true }
    hasAttribute() { return !!this.src }
    removeAttribute() { delete this.src }
    pause() { this.paused = true }
    load() {}
    play() {
      if (rejectPlay) return Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' }))
      this.paused = false
      return new Promise(resolve => { done = resolve })
    }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Audio')
  Object.defineProperty(globalThis, 'Audio', { configurable: true, value: FakeAudio })
  t.after(() => original ? Object.defineProperty(globalThis, 'Audio', original) : delete globalThis.Audio)
  const render = createRenderer({ createElement: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
  let player, ended = 0
  const app = render.createApp({ setup() { player = useAudioPlayer(() => ended++); return () => h('div') } })
  app.mount({})
  t.after(() => app.unmount())
  player.setSource('https://media.example/play')
  await player.play()
  assert.equal(player.isPlaying.value, false)
  assert.equal(player.ready.value, true)
  assert.match(player.error.value, /再点一次/)
  rejectPlay = false
  const pending = player.play()
  assert.equal(player.isPlaying.value, false)
  player.pause(); done(); await pending
  assert.equal(player.isPlaying.value, false)
  const confirmed = player.play()
  done(); await confirmed
  assert.equal(player.isPlaying.value, true)
  el.ended = true; el.onended()
  assert.equal(ended, 1)
  el.onerror?.()
  assert.equal(player.isPlaying.value, false)
})
