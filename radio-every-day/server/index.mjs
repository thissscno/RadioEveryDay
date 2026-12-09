import { loadEnvFile } from 'node:process'
import { fileURLToPath } from 'node:url'
import { createMusicServer } from './server.mjs'

try {
  loadEnvFile(fileURLToPath(new URL('../.env.music.local', import.meta.url)))
} catch (error) {
  if (error.code !== 'ENOENT') { console.error('无法读取服务端配置文件'); process.exit(1) }
}
const server = createMusicServer({ apiKey: process.env.CHKSZ_API_KEY?.trim() })
server.on('error', () => { console.error('音乐代理启动失败，请检查 8787 端口'); process.exitCode = 1 })
server.listen(8787, '127.0.0.1', () => console.log('音乐代理已监听 http://127.0.0.1:8787'))
