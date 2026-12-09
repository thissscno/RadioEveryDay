<template>
  <section class="music-browser" aria-label="音乐搜索">
    <form class="search-form" role="search" aria-label="搜歌" @submit.prevent="submit">
      <div class="query">
        <SourceSelector v-model="provider" :options="providerNames" />
        <label class="query-field">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65">
            <circle cx="10.5" cy="10.5" r="6.1"/><path d="m15.3 15.3 4.5 4.5" stroke-linecap="round"/>
          </svg>
          <input ref="input" :value="keyword" type="search" enterkeyhint="search" placeholder="搜索歌曲或歌手"
            aria-label="搜索关键词" maxlength="100" autocomplete="off" @focus="$emit('search-focus')"
            @compositionstart="startComposition" @compositionend="endComposition"
            @input="onInput" @keydown.enter="onEnter" />
        </label>
        <span v-if="searching" class="search-spinner" role="presentation"></span>
        <button v-if="keyword" class="search-clear" type="button" aria-label="清空搜索" @click="clearQuery">
          <svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7.8"/><path d="m7.7 7.7 4.6 4.6m0-4.6-4.6 4.6"/></svg>
        </button>
      </div>
    </form>

    <div class="result-heading">
      <h3>{{ title }}</h3>
      <span v-if="visibleRows.length" class="list-context">{{ !term && demoTracks ? '静音样曲 · ' : '' }}{{ visibleRows.length }} 首</span>
    </div>
    <p class="search-status" :class="{ 'sr-only': visibleRows.length > 0 }"
      role="status" aria-atomic="true">{{ status }}</p>
    <ol v-if="visibleRows.length" class="search-results" :aria-label="title">
      <li v-for="(item, i) in visibleRows" :key="item.id + ':' + i">
        <button type="button" class="track-result" @click="$emit('choose', visibleRows, i)">
          <span class="result-number" aria-hidden="true">{{ String(i + 1).padStart(2, '0') }}</span>
          <span class="result-copy">
            <strong>{{ item.name }}</strong>
            <small>{{ [item.artist, item.album].filter(Boolean).join(' · ') || providerNames[provider] }}</small>
          </span>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4">
            <path d="m6.5 4 4 4-4 4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </li>
    </ol>
  </section>
</template>

<script setup>
import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue'
import { providerNames, searchMusic } from '../../services/musicApi.js'
import SourceSelector from './SourceSelector.vue'

const props = defineProps({ demoTracks: { type: Array, default: null } })
defineEmits(['choose', 'search-focus'])
const provider = ref('netease'), keyword = ref(''), input = ref(null), results = shallowRef([])
const term = computed(() => keyword.value.trim())
const phase = ref('idle'), searching = computed(() => phase.value === 'loading'), failure = ref('')
const visibleRows = computed(() => !term.value && props.demoTracks ? props.demoTracks : results.value)
const title = computed(() => !term.value && props.demoTracks ? '推荐曲目' : '搜索结果')
const status = computed(() => {
  if (!term.value) return props.demoTracks ? `推荐 ${props.demoTracks.length} 首静音样曲` : '输入歌曲或歌手，自动搜索当前音源。'
  if (phase.value === 'error') return failure.value
  if (searching.value) return '正在搜索…'
  if (phase.value !== 'done') return ''
  if (results.value.length) return `找到 ${results.value.length} 首${props.demoTracks ? '样曲' : '歌曲'}`
  return props.demoTracks ? '没有匹配的样曲，试试「周杰伦」。' : '没有找到歌曲，试试其他关键词或音源。'
})
let timer, compositionTimer, controller, version = 0, completed = '', composing = false, imeEnter = false
function cancel() {
  ++version
  clearTimeout(timer)
  controller?.abort()
  controller = null
  completed = ''
  failure.value = ''
  results.value = []
  phase.value = 'idle'
}
function schedule() {
  cancel()
  if (!term.value || composing) return
  phase.value = 'pending'
  timer = setTimeout(search, 400)
}
watch([provider, term], schedule, { flush: 'sync' })
function startComposition() {
  composing = true
  cancel()
}
function endComposition(event) {
  keyword.value = event.target.value
  composing = false
  // Some mobile IMEs emit compositionend before Enter. Let that key commit its
  // candidate without treating it as an explicit search or hiding the keyboard.
  imeEnter = true
  clearTimeout(compositionTimer)
  compositionTimer = setTimeout(() => { imeEnter = false }, 0)
  schedule()
}
function onInput(event) {
  keyword.value = event.target.value
}
function onEnter(event) {
  if (composing || imeEnter || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  submit()
}
function submit() {
  if (composing || imeEnter || !term.value) return
  search()
  input.value?.blur() // Explicit submission makes room for results on a handset.
}
function clearQuery() {
  composing = false
  keyword.value = ''
  cancel()
  input.value?.focus({ preventScroll: true })
}
async function search() {
  clearTimeout(timer)
  const q = term.value, source = provider.value, key = JSON.stringify([source, q])
  if (!q || composing || completed === key || searching.value) return
  const token = version
  phase.value = 'loading'
  const aborter = controller = new AbortController()
  try {
    const needle = q.toLowerCase()
    const rows = props.demoTracks
      ? props.demoTracks.filter(track => [track.name, track.artist, track.album].some(text => text?.toLowerCase().includes(needle)))
      : await searchMusic(source, q, aborter.signal)
    if (token !== version || aborter.signal.aborted) return
    results.value = rows
    completed = key
    phase.value = 'done'
  } catch (error) {
    if (token !== version || aborter.signal.aborted) return
    failure.value = error?.message || '搜索失败，按回车重试。'
    phase.value = 'error'
  } finally {
    if (controller === aborter) controller = null
  }
}
onBeforeUnmount(() => { cancel(); clearTimeout(compositionTimer) })
</script>

<style scoped>
.music-browser { min-width: 0; color: #181818; }
.search-form { padding: 13px 0 0; }
.query {
  position: relative; display: flex; align-items: center; min-height: 48px;
  border: 1px solid #e1e1e1; border-radius: 13px; background: #f5f5f5;
}
.query:focus-within { border-color: #858585; }
.query-field { display: flex; align-items: center; gap: 7px; min-width: 0; flex: 1; padding: 0 8px 0 10px; position: relative; cursor: text; }
.query-field::before { content: ''; position: absolute; top: 13px; bottom: 13px; left: 0; width: 1px; background: #d3d3d3; }
.query-field svg { width: 16px; height: 16px; flex: none; color: #686868; pointer-events: none; }
.query-field input {
  width: 100%; min-width: 0; min-height: 46px; border: 0; outline: 0; padding: 0;
  font: inherit; font-size: 16px; background: transparent; color: #161616;
  appearance: none; -webkit-appearance: none; border-radius: 0;
}
.query-field input::placeholder { color: #646464; opacity: 1; font-size: 14px; }
.query-field input::-webkit-search-cancel-button { appearance: none; display: none; }
.search-clear, .track-result {
  appearance: none; -webkit-appearance: none; font: inherit;
  border: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; background: transparent;
}
.search-clear { display: grid; place-items: center; width: 44px; min-height: 44px; flex: none; padding: 0; border-radius: 10px; }
.search-clear svg { width: 19px; height: 19px; fill: #dedede; stroke-width: 1.3; }
.search-clear path { fill: none; stroke: #555; stroke-linecap: round; }
.search-spinner { width: 12px; height: 12px; flex: none; border: 1.5px solid #c8c8c8; border-top-color: #292929; border-radius: 50%; animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(1turn); } }
.search-clear:focus-visible, .track-result:focus-visible { outline: 2px solid #222; outline-offset: -3px; }
.result-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 20px 0 4px; }
.result-heading h3 { margin: 0; font-size: 13px; font-weight: 650; letter-spacing: .04em; }
.list-context, .search-status { color: #646464; font-size: 12px; }
.search-status { margin: 10px 0 8px; line-height: 1.5; }
.search-status:empty { margin: 0; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.search-results { list-style: none; margin: 0; padding: 0; }
.search-results li + li { border-top: 1px solid #ececec; }
.track-result {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 12px;
  width: 100%; min-height: 56px; padding: 8px 4px; text-align: left; border-radius: 6px; color: #151515;
}
.result-number { color: #717171; width: 2ch; font-size: 12px; font-variant-numeric: tabular-nums; }
.result-copy { display: grid; gap: 2px; min-width: 0; }
.result-copy strong, .result-copy small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.result-copy strong { font-size: 15px; line-height: 1.4; font-weight: 600; }
.result-copy small { font-size: 12px; line-height: 1.4; color: #636363; }
.track-result svg { width: 14px; height: 14px; color: #777; }
@media (hover: hover) { .search-clear:hover { background: #ebebeb; } .track-result:hover { background: #f5f5f5; } }
.track-result:active { background: #eee; }
@media (prefers-reduced-motion: reduce) { .search-spinner { animation: none; } }
@media (forced-colors: active) { .query { border-color: ButtonText; } .search-clear path { stroke: ButtonText; } }
</style>
