import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { VantResolver } from '@vant/auto-import-resolver'

const musicProxy = {
  '/api/music/': { target: 'http://127.0.0.1:8787', changeOrigin: true },
}
export default defineConfig(({ mode }) => ({
  base: mode === 'pages-preview' ? '/' : '/RadioEveryDay/',
  plugins: [
    vue(),
    Components({
      resolvers: [VantResolver()],
    }),
    ...(mode === 'pages-preview' ? [{
      name: 'pages-preview-noindex',
      transformIndexHtml() {
        return [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' }, injectTo: 'head' }]
      },
    }] : []),
  ],
  server: { proxy: musicProxy },
  preview: { proxy: musicProxy },
}))
