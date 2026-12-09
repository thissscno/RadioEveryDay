<script setup>
import { computed } from 'vue'

const props = defineProps({
  episode: { type: Object, default: null },
  currentNode: { type: Object, default: null },
  phase: { type: String, default: 'idle' },
  adjustment: { type: Object, default: null },
  isPlaying: { type: Boolean, default: false },
})
defineEmits(['replay', 'select-discovery'])
const unit = computed(() => props.episode?.units?.find(u => u.id === props.currentNode?.unitId))
const caption = computed(() => {
  if (props.phase === 'preparing') return '准备开播'
  if (props.phase === 'ended') return '节目结束'
  if (props.phase === 'song') return '本首串词'
  return ({ opening: '开场白', outro: '本期收尾', intro: '主播串场' })[props.currentNode?.role] || '主播串场'
})
const body = computed(() => props.phase === 'song' ? unit.value?.host?.text : props.currentNode?.text)
const sources = computed(() => {
  const list = props.phase === 'song' ? unit.value?.host?.sources : props.currentNode?.sources
  return (Array.isArray(list) ? list : []).filter(s => {
    try { return !!s.label && new URL(s.url).protocol === 'https:' } catch { return false }
  })
})
function status(u) {
  if (u.id === props.currentNode?.unitId && ['song', 'host'].includes(props.phase)) {
    if (!props.isPlaying) return '已暂停'
    return props.phase === 'song' ? '播放中' : '播报中'
  }
  if (props.adjustment?.targetUnitId !== u.id) return ''
  if (props.adjustment.status === 'pending') return '调整中'
  if (props.adjustment.status === 'updated') return '已更新'
  return ''
}
</script>
<template>
  <section class="episode-panel" aria-label="节目详情">
    <div v-if="phase === 'idle' || !episode" class="empty">
      <h3>还没有正在播的节目</h3><p>从今日电台、一个场景，或一句话开始。</p>
      <button type="button" class="action" @click="$emit('select-discovery')">去选节目</button>
    </div>
    <template v-else>
      <article class="script-card" :aria-label="caption">
        <div class="script-label"><strong>{{ caption }}</strong><span>节目样例</span></div>
        <template v-if="phase === 'preparing'">
          <h3>{{ episode.title }}</h3><p>正在准备开场和第一首歌…</p>
        </template>
        <template v-else-if="phase === 'ended'">
          <h3>本期节目已结束</h3><p>{{ episode.title }} · 本期共 {{ episode.units?.length || 0 }} 首</p>
          <div class="end-actions"><button type="button" class="action filled" @click="$emit('replay')">重听本期</button>
            <button type="button" class="action" @click="$emit('select-discovery')">去选其他节目</button></div>
        </template>
        <template v-else>
          <h3>{{ phase === 'song' ? (unit?.host?.title || currentNode?.title) : currentNode?.title }}</h3>
          <p v-if="body" class="transcript">{{ body }}</p>
          <div v-if="sources.length" class="source-links"><span>相关来源</span>
            <a v-for="source in sources" :key="source.url" :href="source.url" target="_blank" rel="noopener noreferrer">{{ source.label }} ↗</a>
          </div>
          <small v-if="episode.kind === 'daily'" class="source-note">示例编排，不代表当日 AIHOT 新闻。</small>
        </template>
      </article>
      <div v-if="episode.units?.length" class="rundown">
        <header><h3>本期流程</h3><span>{{ episode.units.length }} 首 · 含主播串场</span></header>
        <ol class="unit-list">
          <li v-for="(u, i) in episode.units" :key="u.id" :aria-current="u.id === currentNode?.unitId && phase !== 'ended' ? 'step' : undefined">
            <span class="unit-no" aria-hidden="true">{{ String(i + 1).padStart(2, '0') }}</span>
            <div class="unit-track"><strong>{{ u.track?.name }}</strong><small>{{ [u.track?.artist, u.track?.album].filter(Boolean).join(' · ') }}</small></div>
            <span v-if="status(u)" class="unit-state" :class="{active: u.id === currentNode?.unitId}">{{ status(u) }}</span>
          </li>
          <li class="outro" :aria-current="currentNode?.role === 'outro' && phase !== 'ended' ? 'step' : undefined">
            <span class="unit-no" aria-hidden="true">—</span><span>主播结束语</span>
          </li>
        </ol>
      </div>
    </template>
  </section>
</template>
<style scoped>
.episode-panel { padding: 6px 0 8px; color: #181818; }
.empty, .script-card { border: 1px solid #e8e8e8; padding: 15px 16px; border-radius: 18px; background: #f7f7f7; }
.script-label,.rundown header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.script-label { color: #4f4f4f; font-size: 11px; line-height: 1.4; }
.script-label strong { font-size: 12px; }
.script-label > span { color: #656565; }
.empty h3,.script-card h3 { margin: 7px 0 5px; font-size: 18px; line-height: 1.35; letter-spacing: -.035em; }
.empty p,.script-card p { margin: 0; font-size: 14px; line-height: 1.65; color: #454545; }
.transcript { white-space: pre-line; overflow-wrap: anywhere; }
.source-note { display: block; font-size: 11px; line-height: 1.4; color: #676767; margin: 8px 0 0; }
.source-links { margin-top: 8px; display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; }
.source-links > span { color: #636363; font-size: 11px; }
.source-links a { display: inline-flex; align-items: center; min-height: 44px; color: #222; font-size: 12px; text-underline-offset: 3px; }
.action { color: #242424; background: #fff; min-height: 44px; padding: 0 12px; border: 1px solid #d7d7d7; border-radius: 99px; font: inherit; font-size: 13px; font-weight: 650; cursor: pointer; }
.action.filled { background: #161616; border-color: #161616; color: white; }
.empty .action,.end-actions { margin-top: 10px; }
.end-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.action:focus-visible,a:focus-visible { outline: 2px solid #383838; outline-offset: 2px; }
.rundown { margin-top: 11px; }
.rundown header { min-height: 35px; }
.rundown h3 { margin: 0; font-size: 15px; }
.rundown header span { font-size: 11px; color: #626262; }
.unit-list { margin: 0; padding: 0; list-style: none; }
.unit-list li { min-height: 50px; display: flex; align-items: center; gap: 11px; border-bottom: 1px solid #ededed; }
.unit-no { color: #686868; flex: 0 0 18px; font-size: 11px; text-align: center; font-variant-numeric: tabular-nums; }
.unit-track { min-width: 0; }
.unit-track strong,.unit-track small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.unit-track strong { font-size: 14px; line-height: 1.4; }
.unit-track small { margin-top: 1px; font-size: 11px; color: #626262; line-height: 1.4; }
.unit-state { flex: none; margin-left: auto; background: #efefef; color: #4b4b4b; padding: 3px 6px; border-radius: 5px; font-size: 10px; }
.unit-state.active { color: #155943; background: #e9f4ed; }
.unit-list .outro { min-height: 33px; font-size: 12px; color: #686868; border: none; }
</style>
