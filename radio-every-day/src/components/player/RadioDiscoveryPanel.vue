<script setup>
import { computed } from 'vue'
import { dailyProgram, scenePrograms } from '../../data/radioPrograms.js'

const props = defineProps({
  episode: { type: Object, default: null },
  phase: { type: String, default: 'idle' },
})
const emit = defineEmits(['start', 'view-episode'])
const active = computed(() => !!props.episode && !['idle', 'ended'].includes(props.phase))
const currentDaily = computed(() => active.value && props.episode.kind === 'daily')
const dateText = computed(() => String(dailyProgram.date || '').replaceAll('-', '.'))
function currentScene(scene) {
  return active.value && props.episode.kind === 'scene' &&
    (props.episode.sceneId === scene.id || props.episode.title === scene.title)
}
function openDaily() { currentDaily.value ? emit('view-episode') : emit('start', 'daily') }
function openScene(scene) { currentScene(scene) ? emit('view-episode') : emit('start', 'scene', scene.id) }
</script>

<template>
  <div class="radio-discovery">
    <section class="daily-radio-card" :class="{ selected: currentDaily }" aria-labelledby="daily-card-title">
      <header class="daily-label"><strong>今日电台</strong><span class="date">{{ dateText }}</span><span class="sample">示例</span></header>
      <h3 id="daily-card-title">{{ dailyProgram.title }}</h3>
      <ol aria-label="三条节目看点" class="highlights">
        <li v-for="(point, i) in dailyProgram.highlights" :key="point">
          <span class="number" aria-hidden="true">0{{ i + 1 }}</span><span>{{ point }}</span>
        </li>
      </ol>
      <div class="daily-foot">
        <button type="button" class="daily-open" @click="openDaily">
          <svg v-if="!currentDaily" aria-hidden="true" viewBox="0 0 16 16"><path d="M4 2.7 13 8l-9 5.3z"/></svg>
          {{ currentDaily ? '查看节目' : '开播今日电台' }}
          <span v-if="currentDaily" aria-hidden="true">↗</span>
        </button>
        <span>AIHOT 栏目样刊</span>
      </div>
    </section>
    <section class="scenes" aria-labelledby="scene-title">
      <header class="section-head"><h3 id="scene-title">场景电台</h3><span>选一个即开播</span></header>
      <div class="scene-grid">
        <button v-for="scene in scenePrograms" :key="scene.id" class="scene" :class="{selected: currentScene(scene)}"
          type="button" :aria-label="scene.title" :aria-current="currentScene(scene) ? 'true' : undefined" @click="openScene(scene)">
          <svg v-if="scene.id === 'commute'" aria-hidden="true" viewBox="0 0 24 24"><path d="M7 17h10m-9.5 3 2-3m5 0 2 3M7 6h10M7 12h10"/><rect x="5.5" y="3" width="13" height="14" rx="3.5"/><path d="M8.5 14.5h1m5 0h1"/></svg>
          <svg v-else aria-hidden="true" viewBox="0 0 24 24"><path d="M18.8 14.3A7.8 7.8 0 0 1 9.7 4a7.8 7.8 0 1 0 9.1 10.3zM16 3v4m-2-2h4"/></svg>
          <strong>{{ scene.title }}</strong><small>{{ scene.subtitle }}</small>
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.radio-discovery { color: #171717; padding: 6px 0 8px; }
.daily-radio-card { padding: 16px; background: #f6f6f6; border: 1px solid #e9e9e9; border-radius: 20px; }
.daily-radio-card.selected { border-color: #949494; }
.daily-label, .section-head, .daily-foot { display: flex; align-items: center; }
.daily-label { gap: 7px; color: #5c5c5c; font-size: 11px; line-height: 1.3; }
.daily-label strong { color: #343434; font-size: 12px; }
.date { margin-left: auto; font-variant-numeric: tabular-nums; letter-spacing: .03em; }
.sample { border: 1px solid #d6d6d6; color: #575757; border-radius: 5px; padding: 1px 4px; font-size: 10px; }
.daily-radio-card h3 { margin: 8px 0 9px; font-size: clamp(20px,6vw,25px); letter-spacing: -.045em; line-height: 1.22; font-weight: 760; }
.highlights { display: grid; gap: 5px; margin: 0; padding: 0; list-style: none; }
.highlights li { display: flex; gap: 8px; align-items: baseline; font-size: 13px; line-height: 1.45; color: #363636; }
.number { flex: none; color: #727272; font-size: 10px; letter-spacing: .04em; font-variant-numeric: tabular-nums; }
.daily-foot { gap: 10px; margin-top: 13px; }
.daily-foot > span { color: #666; font-size: 11px; }
button { font: inherit; cursor: pointer; touch-action: manipulation; }
.daily-open { display: inline-flex; gap: 6px; align-items: center; justify-content: center; min-height: 44px; padding: 0 15px; color: white; background: #151515; border: 0; border-radius: 99px; font-size: 13px; font-weight: 680; }
.daily-open svg { width: 13px; height: 13px; fill: currentColor; }
button:focus-visible { outline: 2px solid #444; outline-offset: 2px; }
.scenes { margin-top: 13px; }
.section-head { gap: 10px; justify-content: space-between; min-height: 33px; }
.section-head h3 { margin: 0; font-size: 15px; line-height: 1.3; }
.section-head span { font-size: 11px; color: #676767; }
.scene-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; }
.scene { display: grid; grid-template-columns: 1fr; align-content: start; gap: 3px; text-align: left; padding: 11px 12px 12px; min-width: 0; min-height: 70px; background: #f6f6f6; color: #252525; border: 1px solid #e8e8e8; border-radius: 15px; }
.scene svg { height: 17px; width: 17px; margin: 0 0 2px; fill: none; stroke: currentColor; stroke-width: 1.55; stroke-linecap: round; stroke-linejoin: round; }
.scene strong { font-size: 14px; line-height: 1.25; }
.scene small { color: #646464; font-size: 11px; line-height: 1.4; }
.scene.selected { background: #272727; color: white; border-color: #272727; }
.scene.selected small { color: #d2d2d2; }
@media (hover:hover) { .scene:not(.selected):hover { border-color: #aaa; } .daily-open:hover { background: #383838; } }
@media (max-width:340px), (max-height:600px) { .daily-radio-card { padding: 12px; } .daily-foot { margin-top: 8px; } .highlights { gap: 3px; } }
</style>
