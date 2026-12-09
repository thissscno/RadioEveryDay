<template>
  <section class="music-browser" aria-label="音乐搜索">
    <form class="search-form" role="search" aria-label="搜歌" @submit.prevent="submit">
      <SourceSelector v-model="provider" :options="providerNames" />
      <div class="query">
        <label class="query-field">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" stroke-linecap="round" />
          </svg>
          <input v-model="keyword" type="search" enterkeyhint="search" placeholder="搜索歌曲或歌手"
            aria-label="搜索关键词" maxlength="100" @keydown.enter="guardComposition" />
        </label>
        <button class="search-action" type="submit" :disabled="!keyword.trim() || searching">
          {{ searching ? '搜索中' : '搜索' }}
        </button>
      </div>
    </form>
    <p class="search-status" role="status" aria-atomic="true">{{ hint || demoNote }}</p>
    <ol v-if="results.length" class="search-results" aria-label="搜索结果">
      <li v-for="(item, i) in results" :key="item.id + ':' + i">
        <button type="button" class="track-result" @click="$emit('choose', results, i)">
          <span class="result-number" aria-hidden="true">{{ String(i + 1).padStart(2, '0') }}</span>
          <span class="result-copy">
            <strong>{{ item.name }}</strong>
            <small>{{ [item.artist, item.album].filter(Boolean).join(' · ') || providerNames[provider] }}</small>
          </span>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="m6.5 4 4 4-4 4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </li>
    </ol>
  </section>
</template>

<script setup>
import { computed, ref, shallowRef, watch, onUnmounted } from 'vue'
import { providerNames, searchMusic } from '../../services/musicApi.js'
import SourceSelector from './SourceSelector.vue'

const props = defineProps({ demoTracks: { type: Array, default: null } })
defineEmits(['choose'])
const provider = ref('netease'), keyword = ref(''), results = shallowRef([])
const searching = ref(false), hint = ref('')
const demoNote = computed(() => props.demoTracks
  ? `三个音源共用 ${props.demoTracks.length} 首静音样曲，可试搜「周杰伦」。`
  : '')
let job, imeTimer, choosingCandidate = false
function guardComposition(event) {
  if (!event.isComposing && event.keyCode !== 229) return
  // Let the IME commit its candidate. Ignore only a form submit from that keystroke.
  choosingCandidate = true
  clearTimeout(imeTimer)
  imeTimer = setTimeout(() => { choosingCandidate = false }, 0)
}
function reset() {
  job?.abort()
  results.value = []
  hint.value = ''
  searching.value = false
}
watch([provider, keyword], reset, { flush: 'sync' })
async function submit() {
  if (choosingCandidate) return
  reset()
  const query = keyword.value.trim()
  if (!query) return
  if (props.demoTracks) {
    const needle = query.toLowerCase()
    results.value = props.demoTracks.filter(track =>
      [track.name, track.artist, track.album].some(text => text?.toLowerCase().includes(needle)))
    hint.value = results.value.length ? `找到 ${results.value.length} 首样曲` : '没有匹配的样曲，试试「周杰伦」。'
    return
  }
  const controller = job = new AbortController()
  searching.value = true
  hint.value = '搜索中…'
  try {
    const rows = await searchMusic(provider.value, query, controller.signal)
    if (controller.signal.aborted) return
    results.value = rows
    hint.value = rows.length ? `找到 ${rows.length} 首歌曲` : '没有找到歌曲，试试其他关键词或音源。'
  } catch (e) {
    if (!controller.signal.aborted) hint.value = e.message || '搜索失败，请重试。'
  } finally {
    if (job === controller) searching.value = false
  }
}
onUnmounted(() => { job?.abort(); clearTimeout(imeTimer) })
</script>

<style scoped>
.music-browser {
  --search-ink: #17201e;
  --search-muted: #5d6864;
  --search-surface: #f2f4f2;
  --search-focus: #17664f;
  min-width: 0;
  color: var(--search-ink);
}
.search-form { display: grid; gap: 12px; padding: 12px 0 0; }
.query { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: stretch; gap: 8px; }
.query-field {
  display: flex; align-items: center; gap: 8px; min-width: 0; padding: 0 12px;
  background: var(--search-surface); border: 1px solid transparent; border-radius: 12px;
  color: var(--search-muted); cursor: text;
}
.query-field:focus-within { border-color: var(--search-focus); background: #fafcfb; }
.query-field svg { width: 17px; height: 17px; flex: none; pointer-events: none; }
.query-field input {
  width: 100%; min-width: 0; min-height: 44px; border: 0; outline: 0; padding: 0;
  font: inherit; font-size: 16px; background: transparent; color: var(--search-ink);
  appearance: none; -webkit-appearance: none; border-radius: 0;
}
.query-field input::placeholder { color: var(--search-muted); opacity: 1; }
.query-field input::-webkit-search-cancel-button {
  appearance: none; -webkit-appearance: none; width: 16px; height: 16px; cursor: pointer;
  background: center / contain no-repeat url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Ccircle cx='8' cy='8' r='7.5' fill='%23e0e6e2'/%3E%3Cpath d='m5.5 5.5 5 5m0-5-5 5' stroke='%233f514a' stroke-linecap='round'/%3E%3C/svg%3E");
}
.search-action, .track-result {
  appearance: none; -webkit-appearance: none; font: inherit;
  border: 0; cursor: pointer; -webkit-tap-highlight-color: transparent;
}
.search-action {
  min-width: 62px; padding: 0 13px; border-radius: 12px; background: var(--search-ink);
  color: white; font-size: 14px; font-weight: 600;
}
.search-action:disabled { background: #e9edea; color: #64716a; cursor: default; }
.search-action:focus-visible, .track-result:focus-visible {
  outline: 2px solid var(--search-focus); outline-offset: -3px;
}
.search-action:focus-visible { outline-color: #b7ffe5; }
.search-status { margin: 10px 0 7px; font-size: 12px; line-height: 1.5; color: var(--search-muted); }
.search-status:empty { margin: 0; }
.search-results { list-style: none; margin: 0; padding: 0; }
.search-results li + li { border-top: 1px solid #ecefec; }
.track-result {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px;
  width: 100%; min-height: 51px; padding: 7px 8px; text-align: left;
  border-radius: 10px; background: transparent; color: var(--search-ink);
}
.result-number {
  display: grid; place-items: center; width: 30px; height: 30px;
  background: var(--search-surface); color: var(--search-muted); border-radius: 9px;
  font-size: 11px; font-weight: 650; font-variant-numeric: tabular-nums;
}
.result-copy { display: grid; gap: 3px; min-width: 0; }
.result-copy strong, .result-copy small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.result-copy strong { font-size: 14px; line-height: 1.4; font-weight: 650; }
.result-copy small { font-size: 12px; line-height: 1.4; color: var(--search-muted); }
.track-result svg { width: 14px; height: 14px; color: var(--search-muted); }
@media (hover: hover) {
  .search-action:enabled:hover { background: #2e4039; }
  .track-result:hover { background: #f5f7f5; }
}
.search-action:enabled:active { background: #0c1512; }
.track-result:active { background: #e9eeea; }
@media (forced-colors: active) {
  .query-field { border-color: ButtonText; }
  .search-action { border: 1px solid ButtonText; }
  .search-action:disabled { border-color: GrayText; }
}
</style>
