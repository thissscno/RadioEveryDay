import { createServer } from 'node:http'
import { ApiError, parseRoute, fetchMusic } from './provider.mjs'

const write = (res, status, json) => {
  if (res.destroyed) return
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  res.end(json)
}

// Limits are global, not based on spoofable X-Forwarded-For. Scope this service to a
// private audience; limits in one process are not a replacement for edge authentication.
export function createMusicServer({
  apiKey = '', fetchImpl = fetch, timeoutMs = 12_000, maxBytes = 4 * 1024 * 1024,
  maxRequests = 60, windowMs = 60_000, maxConcurrent = 12,
} = {}) {
  let windowStart = Date.now(), count = 0, active = 0
  return createServer(async (req, res) => {
    try {
      if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); throw new ApiError(405, '仅支持 GET') }
      if ((req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) ||
          !/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(req.headers.host || '')) {
        throw new ApiError(403, '只接受同源代理请求')
      }
      const prepared = parseRoute(req.url)
      if (!apiKey) throw new ApiError(503, '尚未配置音乐服务')
      if (Date.now() - windowStart >= windowMs) { windowStart = Date.now(); count = 0 }
      if (count >= maxRequests || active >= maxConcurrent) {
        res.setHeader('Retry-After', String(Math.max(1, Math.ceil((windowMs - (Date.now() - windowStart)) / 1000))))
        throw new ApiError(429, '请求过于频繁，请稍后再试')
      }
      active++; count++
      const abort = new AbortController()
      const close = () => abort.abort()
      res.once('close', close)
      let timedOut = false
      const timeout = setTimeout(() => { timedOut = true; abort.abort() }, timeoutMs)
      try {
        const result = await fetchMusic(prepared, { apiKey, fetchImpl, signal: abort.signal, maxBytes })
        write(res, 200, result)
      } catch (error) {
        if (timedOut) throw new ApiError(504, '音乐服务响应超时')
        throw error
      } finally {
        clearTimeout(timeout)
        abort.abort()
        res.off('close', close)
        active--
      }
    } catch (error) {
      // A fetch/JSON exception may contain the full provider URL; never log or return it.
      const { status, message } = error instanceof ApiError ? error : new ApiError(502, '音乐服务暂时不可用')
      write(res, status, JSON.stringify({ code: status, message }))
    }
  })
}
