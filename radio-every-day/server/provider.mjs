// Only this server-side module knows the upstream host and credential parameter.
const BASE = 'https://api.chksz.com/api/'
const LEVELS = ['standard', 'exhigh', 'lossless', 'hires', 'jymaster', 'sky', 'jyeffect']
const SIZES = ['128k', '320k', 'flac', 'hires', 'master']
const bad = () => { throw new ApiError(400, '请求参数无效') }
export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
const upstreamError = () => new ApiError(502, '音乐服务返回了无效响应')
const required = (pattern) => (v) => {
  if (v == null || !pattern.test(v)) bad()
  return v
}
const number = (min, max, fallback) => (v) => {
  if (v == null) return String(fallback)
  if (!/^\d{1,6}$/.test(v) || Number(v) < min || Number(v) > max) bad()
  return String(Number(v))
}
const choice = (choices) => (v) => {
  if (v == null) return choices[0]
  if (!choices.includes(v)) bad()
  return v
}
const id = required(/^[1-9]\d{0,19}$/)
const mediaId = required(/^[A-Za-z0-9_-]{1,80}$/)
const keyword = (v) => {
  if (!v?.trim() || v.length > 120 || /[\u0000-\u001f\u007f]/u.test(v)) bad()
  return v.trim()
}
const limit = number(1, 50, 20)
const offset = number(0, 10000, 0)
const level = choice(LEVELS)
const size = choice(SIZES)
const catalog = {
  'netease/playlist': { path: '163_playlist', fields: { id } },
  'netease/track': { path: '163_music', fields: { id, level }, json: true },
  'netease/search': { path: '163_search', fields: { keyword, limit, offset } },
  'netease/lyric': { path: '163_lyric', fields: { id } },
  'qq/search': { path: 'qq_music', fields: { keyword, limit }, names: { keyword: 'msg', limit: 'num' }, json: true },
  'qq/track': { path: 'qq_music', fields: { mid: mediaId, size }, json: true },
  'kugou/search': { path: 'kugou_music', fields: { keyword, limit }, names: { keyword: 'msg', limit: null }, json: true },
  'kugou/track': { path: 'kugou_music', fields: { id: mediaId, size }, json: true },
}
export function parseRoute(requestTarget) {
  if (typeof requestTarget !== 'string' || requestTarget.length > 2048) bad()
  const [path, query = ''] = requestTarget.split(/\?(.*)/s)
  const route = path.startsWith('/api/music/') && path.slice('/api/music/'.length)
  if (!Object.hasOwn(catalog, route)) throw new ApiError(404, '接口不存在')
  const { path: endpoint, fields, names = {}, json } = catalog[route]
  const search = new URLSearchParams(query)
  const url = new URL(endpoint, BASE)
  if (json) url.searchParams.set('type', 'json')
  for (const k of search.keys()) {
    if (!Object.hasOwn(fields, k) || search.getAll(k).length > 1) bad()
  }
  const params = {}
  for (const [key, validate] of Object.entries(fields)) {
    params[key] = validate(search.get(key))
    const out = Object.hasOwn(names, key) ? names[key] : key
    if (out !== null) url.searchParams.set(out, params[key])
  }
  return { route, url, params }
}

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const scalar = (value) => value === null || ['string', 'number', 'boolean'].includes(typeof value)
function pick(obj, keys) {
  if (!record(obj)) throw upstreamError()
  return Object.fromEntries(keys.filter((k) => Object.hasOwn(obj, k) && scalar(obj[k])).map((k) => [k, obj[k]]))
}
const metadata = ['id', 'name', 'picUrl']
function namedItems(value) {
  if (Array.isArray(value)) return value.map((item) => record(item) ? pick(item, metadata) : item).filter((item) => scalar(item) || record(item))
  return record(value) ? pick(value, metadata) : scalar(value) ? value : null
}
function trackFields(raw, keys) {
  const out = pick(raw, keys)
  for (const k of ['ar', 'al', 'artists', 'artist', 'album', 'singer']) {
    if (Object.hasOwn(raw, k)) out[k] = namedItems(raw[k])
  }
  return out
}
// Never pass provider diagnostics, debug URLs, headers, credentials, or unknown fields
// through to the browser. Preserve documented nesting, including the optional playlist code.
function project({ route, params }, payload) {
  if (!record(payload) || ('code' in payload ? Number(payload.code) !== 200 : route !== 'netease/playlist')) throw upstreamError()
  const out = pick(payload, ['code'])
  const data = payload.data
  switch (route) {
    case 'netease/playlist':
      if (!Array.isArray(data?.tracks)) throw upstreamError()
      out.data = { ...pick(data, ['id', 'name', 'coverImgUrl', 'trackCount']), tracks: data.tracks.map((t) => trackFields(t, ['id', 'name', 'dt', 'duration'])) }
      break
    case 'netease/search':
      if (!Array.isArray(data)) throw upstreamError()
      out.data = data.slice(0, Number(params.limit)).map((t) => trackFields(t, ['id', 'name', 'picUrl', 'duration']))
      break
    case 'netease/track':
      out.data = trackFields(data, ['id', 'url', 'br', 'level', 'name', 'picUrl', 'duration', 'time'])
      break
    case 'netease/lyric':
      out.data = pick(data, [])
      for (const k of ['lrc', 'tlyric', 'romalrc', 'klyric', 'yrc', 'ytlrc', 'yromalrc']) {
        if (Object.hasOwn(data, k)) out.data[k] = record(data[k]) ? pick(data[k], ['version', 'lyric']) : scalar(data[k]) ? data[k] : null
      }
      break
    case 'qq/search':
    case 'kugou/search':
      if (!Array.isArray(payload.list)) throw upstreamError()
      Object.assign(out, pick(payload, ['count', 'total']))
      out.list = payload.list.slice(0, Number(params.limit)).map((t) => trackFields(t, ['id', 'mid', 'name', 'pay', 'duration', 'cover', 'interval']))
      break
    default:
      Object.assign(out, trackFields(payload, ['mid', 'id', 'name', 'url', 'cover', 'lrc', 'interval', 'duration', 'bitrate', 'format', 'size']))
  }
  return out
}
async function readBoundedJson(response, maxBytes) {
  if (!response.body || Number(response.headers.get('content-length')) > maxBytes) throw upstreamError()
  const chunks = []
  let length = 0
  for await (const chunk of response.body) {
    length += chunk.byteLength
    if (length > maxBytes) throw upstreamError()
    chunks.push(Buffer.from(chunk))
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export async function fetchMusic(prepared, { apiKey, fetchImpl, signal, maxBytes }) {
  prepared.url.searchParams.set('apikey', apiKey)
  // Do not forward client cookies/headers. A redirect must never carry the key to another host.
  const response = await fetchImpl(prepared.url, { headers: { accept: 'application/json' }, redirect: 'error', signal })
  if (!response.ok) {
    if (response.status === 429) throw new ApiError(429, '音乐服务请求过于频繁，请稍后再试')
    throw upstreamError()
  }
  const result = project(prepared, await readBoundedJson(response, maxBytes))
  const json = JSON.stringify(result)
  const formEncoded = new URLSearchParams({ k: apiKey }).toString().slice(2)
  if ([apiKey, encodeURIComponent(apiKey), formEncoded, JSON.stringify(apiKey).slice(1, -1)].some((v) => json.includes(v)) ||
      /[?&]apikey=/i.test(json)) throw upstreamError()
  return json
}
