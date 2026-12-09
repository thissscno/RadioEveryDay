import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { createMusicServer } from './server.mjs'

const apiKey = 'not-a-real-key +/test'
const fixtures = {
  '163_playlist': { data: { id: 42, name: '歌单', tracks: [{ id: 7, name: '曲', ar: [{name:'歌手'}], al: {name:'专辑', picUrl:'https://example.test/cover'} }] } },
  '163_music': { code: 200, data: { id: 7, name: '曲', artist: '歌手', album: '专辑', br: 128000, level: 'standard', url: 'https://example.test/track', picUrl: 'https://example.test/cover' } },
  '163_search': { code: 200, data: [{ id: 7, name: '曲', artists: ['歌手'], album: '专辑', picUrl: 'https://example.test/cover' }] },
  '163_lyric': { code: 200, data: { lrc: {version:1, lyric:'[00:01]你好'}, tlyric:'翻译', romalrc:'罗马音', klyric:'k', yrc:'y', ytlrc:'yt', yromalrc:'yr' } },
  qqSearch: { code: 200, count: 1, list: [{ mid:'a12', name:'曲', singer:'歌手', album:'专辑', pay:0 }] },
  kugouSearch: { code: 200, total: 1, list: [{ id:'a12', name:'曲', singer:'歌手', album:'专辑', duration:180 }] },
  qqTrack: { code: 200, name:'曲', singer:'歌手', album:'专辑', url:'https://example.test/audio', cover:'https://example.test/cover', lrc:'[00:01]你好', interval:180, mid:'a12', bitrate:128000, format:'mp3' },
  kugouTrack: { code: 200, name:'曲', singer:'歌手', album:'专辑', url:'https://example.test/audio', cover:'https://example.test/cover', lrc:'[00:01]你好', interval:180, id:'a12', bitrate:128000, format:'mp3' },
}
const cases = [
  ['netease/playlist?id=42', '163_playlist', { id:'42' }, '163_playlist'],
  ['netease/track?id=7', '163_music', { id:'7', level:'standard', type:'json' }, '163_music'],
  ['netease/track?id=7&level=exhigh', '163_music', { id:'7', level:'exhigh', type:'json' }, '163_music'],
  ['netease/search?keyword=%E9%9B%BE%20%26%20%E9%9B%A8&limit=3&offset=8', '163_search', { keyword:'雾 & 雨', limit:'3', offset:'8' }, '163_search'],
  ['netease/lyric?id=7', '163_lyric', { id:'7' }, '163_lyric'],
  ['qq/search?keyword=test&limit=3', 'qq_music', { msg:'test', num:'3', type:'json' }, 'qqSearch'],
  ['qq/track?mid=a12', 'qq_music', { mid:'a12', size:'128k', type:'json' }, 'qqTrack'],
  ['kugou/search?keyword=test&limit=3', 'kugou_music', { msg:'test', type:'json' }, 'kugouSearch'],
  ['kugou/track?id=a12&size=flac', 'kugou_music', { id:'a12', size:'flac', type:'json' }, 'kugouTrack'],
]
async function serve(t, options = {}) {
  const server = createMusicServer({
    apiKey, fetchImpl: () => { throw new Error('mock not configured') }, ...options,
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections() }))
  const base = 'http://127.0.0.1:' + server.address().port + '/api/music/'
  return (path, init) => fetch(base + path, init)
}

test('forwards only documented fields and returns the native shape for all eight contracts', async (t) => {
  let target, init, body
  const request = await serve(t, { fetchImpl: async (u, i) => { target = u; init = i; return Response.json({...body, debug: u.toString()}) } })
  for (const [route, provider, params, key] of cases) {
    body = fixtures[key]
    const r = await request(route, { headers: { cookie:'secret-session', authorization:'Bearer client-test' } })
    assert.equal(r.status, 200, route)
    assert.deepEqual(await r.json(), body)
    assert.equal(target.origin, 'https://api.chksz.com')
    assert.equal(target.pathname, '/api/' + provider)
    assert.deepEqual(Object.fromEntries(target.searchParams), {...params, apikey:apiKey})
    assert.deepEqual(init.headers, {accept:'application/json'})
    assert.equal(init.redirect, 'error')
    assert.equal(r.headers.get('cache-control'), 'no-store')
    assert.equal(r.headers.has('access-control-allow-origin'), false)
  }
})
test('missing key returns 503 and never calls the provider', async (t) => {
  let calls = 0
  const request = await serve(t, { apiKey:'', fetchImpl: () => { calls++ } })
  const r = await request('netease/playlist?id=42')
  assert.equal(r.status, 503); assert.equal((await r.json()).code, 503); assert.equal(calls, 0)
})
test('rejects unknown route/parameter, duplicate, invalid range or ID, non-GET, cross-origin browser and unexpected Host before upstream', async (t) => {
  let calls = 0
  const request = await serve(t, { fetchImpl: () => { calls++ } })
  for (const route of ['netease/search', 'netease/search?keyword=%00', 'netease/search?keyword=a&limit=51', 'netease/search?keyword=a&offset=-1', 'netease/playlist?id=x', 'netease/playlist?id=1&id=2', 'qq/search?keyword=x&apikey=z', 'qq/track?mid=abc&size=200', 'qq/track?mid=http://example.test','kugou/search?keyword=a&n=1', 'netease/track?id=1&url=http://example.test']) {
    assert.equal((await request(route)).status, 400, route)
  }
  assert.equal((await request('unknown')).status, 404)
  assert.equal((await request('qq/search?keyword=x', {method:'POST'})).status, 405)
  assert.equal((await request('qq/search?keyword=x', {headers:{'sec-fetch-site':'cross-site'}})).status, 403)
  // The Node fetch implementation may override Host. Use native http for that case.
  const { request: httpRequest } = await import('node:http')
  const known = await request('unknown')
  const status = await new Promise((resolve, reject) => {
    httpRequest(known.url.replace(/unknown$/, 'qq/search?keyword=x'), { headers: { Host: 'external.example' } },
      (res) => { res.resume(); resolve(res.statusCode) }).on('error', reject).end()
  })
  assert.equal(status, 403); assert.equal(calls, 0)
})
test('caps Kugou results locally without adding undocumented parameters', async (t) => {
  const song = fixtures.kugouSearch.list[0]
  const request = await serve(t, { fetchImpl: () => Response.json({code:200,total:100,list:[song,song,song]}) })
  const r = await request('kugou/search?keyword=x&limit=1')
  const out = await r.json(); assert.equal(out.total, 100); assert.equal(out.list.length, 1)
})
test('returns sanitized JSON for HTTP/provider/parser errors and does not echo the key in documented fields', async (t) => {
  const leak = 'https://api.chksz.com/api/163_music?' + new URLSearchParams({apikey: apiKey})
  const mocks = [
    [() => { throw new Error(leak) }, 502],
    [() => new Response(leak, {status:403}), 502],
    [() => new Response(leak, {status:429}), 429],
    [() => Response.redirect('https://other.test/', 302), 502],
    [() => Response.json({code:403, message:leak}), 502],
    [() => new Response('invalid JSON '+leak), 502],
    [() => Response.json({code:200, data: {url:leak}}), 502],
    [() => Response.json({code:200, data: {name:apiKey}}), 502],
    [() => Response.json({code:200, data: 'not track metadata'}), 502],
  ]
  let mock
  const request = await serve(t, { fetchImpl: (...args) => mock(...args) })
  for (const [f, status] of mocks) {
    mock = f; const r = await request('netease/track?id=7')
    const error = await r.json()
    assert.equal(r.status, status); assert.equal(error.code, status)
    assert.ok(!JSON.stringify(error).includes('api.chksz.com'))
    assert.ok(!JSON.stringify(error).includes(apiKey))
  }
})
test('limits upstream body bytes, rate and timeout', async (t) => {
  const request = await serve(t, { maxBytes:256, maxRequests:1, fetchImpl: () => Response.json({unused: 'x'.repeat(1024)}) })
  assert.equal((await request('qq/search?keyword=a')).status, 502)
  const next = await request('qq/search?keyword=b')
  assert.equal(next.status, 429); assert.ok(Number(next.headers.get('retry-after')) > 0)
  const slow = await serve(t, { timeoutMs:20, fetchImpl: (_, {signal}) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), {once:true})) })
  assert.equal((await slow('qq/search?keyword=a')).status, 504)
})
