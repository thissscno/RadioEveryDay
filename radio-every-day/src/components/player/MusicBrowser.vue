<template>
  <section aria-label="音乐搜索">
    <form class="search-form" @submit.prevent="submit">
      <label for="music-source">音乐来源</label>
      <select id="music-source" v-model="provider">
        <option v-for="(name, id) in providerNames" :key="id" :value="id">{{ name }}</option>
      </select>
      <div class="query">
        <input v-model="keyword" type="search" placeholder="歌曲或歌手" aria-label="搜索关键词" maxlength="100" />
        <button type="submit" :disabled="!keyword.trim() || searching">搜索</button>
      </div>
    </form>
    <p role="status">{{ hint }}</p>
    <button v-for="(item, i) in results" :key="item.id + ':' + i" class="track-result"
      type="button" @click="$emit('choose', results, i)">
      <strong>{{ item.name }}</strong>
      <small>{{ [item.artist, item.album].filter(Boolean).join(' · ') || providerNames[provider] }}</small>
    </button>
  </section>
</template>

<script setup>
import { ref, shallowRef, watch, onUnmounted } from 'vue'
import { providerNames, searchMusic } from '../../services/musicApi.js'
defineEmits(['choose'])
const provider = ref('netease'), keyword = ref(''), results = shallowRef([])
const searching = ref(false), hint = ref('')
let job
function reset() {
  job?.abort()
  results.value = []
  hint.value = ''
  searching.value = false
}
watch([provider, keyword], reset, { flush: 'sync' })
async function submit() {
  reset()
  if (!keyword.value.trim()) return
  const controller = job = new AbortController()
  searching.value = true
  hint.value = '搜索中…'
  try {
    const rows = await searchMusic(provider.value, keyword.value, controller.signal)
    if (controller.signal.aborted) return
    results.value = rows
    hint.value = rows.length ? `找到 ${rows.length} 首歌曲` : '没有找到歌曲，试试其他关键词或音源。'
  } catch (e) {
    if (!controller.signal.aborted) hint.value = e.message || '搜索失败，请重试。'
  } finally {
    if (job === controller) searching.value = false
  }
}
onUnmounted(() => job?.abort())
</script>

<style scoped>
.search-form { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 10px; padding: 14px 0 2px; }
label { color: #555; font-size: 13px; }
select, input, .query button { font: inherit; font-size: 16px; padding: 8px 10px; border: 1px solid #d7d7d7; border-radius: 8px; background: #fff; color: #181818; }
.query { display: flex; grid-column: 1 / -1; gap: 8px; }
.query input { flex: 1; min-width: 0; }
.query button { background: #202122; color: white; cursor: pointer; }
.query button:disabled { opacity: .5; }
p { color: #666; font-size: 13px; margin: 8px 0; }
.track-result { display: grid; width: 100%; text-align: left; background: transparent; border: 0; border-bottom: 1px solid #eee; padding: 12px 0; gap: 4px; font: inherit; color: #222; cursor: pointer; }
small { color: #676767; }
</style>
