<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'

const props = defineProps({ options: { type: Object, required: true } })
const selected = defineModel({ type: String, required: true })
const id = 'music-source-' + useId()
const root = ref(null), trigger = ref(null), open = ref(false)
const keys = computed(() => Object.keys(props.options))
const railStyle = computed(() => ({
  '--slots': Math.max(1, keys.value.length),
  '--position': Math.max(0, keys.value.indexOf(selected.value)),
}))
function close(restore = false) {
  if (!open.value) return
  open.value = false
  if (restore) trigger.value?.focus({ preventScroll: true })
}
async function show() {
  open.value = true
  await nextTick()
  root.value?.querySelector('input:checked')?.focus({ preventScroll: true })
}
function select(key) {
  selected.value = key
  close(true)
}
function move(event) {
  const all = keys.value
  if (!all.length) return
  const at = all.indexOf(selected.value)
  const deltas = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
  if (!Object.hasOwn(deltas, event.key)) return
  event.preventDefault()
  selected.value = all[(at + deltas[event.key] + all.length) % all.length]
  nextTick(() => root.value?.querySelector('input:checked')?.focus({ preventScroll: true }))
}
function outside(event) {
  if (!root.value?.contains(event.target)) close()
}
function blur(event) {
  if (!root.value?.contains(event.relatedTarget)) close()
}
onMounted(() => document.addEventListener('pointerdown', outside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside))
</script>

<template>
  <div ref="root" class="source-picker" @focusout="blur" @keydown.esc.stop.prevent="close(true)">
    <button ref="trigger" class="source-trigger" type="button" :aria-label="'音乐来源：' + options[selected]"
      :aria-expanded="open" :aria-controls="id" @click="open ? close() : show()"
      @keydown.down.prevent="show">
      {{ options[selected] }}
      <svg aria-hidden="true" viewBox="0 0 16 16" :class="{ up: open }">
        <path d="m4.5 6.5 3.5 3.5 3.5-3.5" />
      </svg>
    </button>
    <fieldset v-if="open" :id="id" class="source-menu">
      <legend class="sr-only">音乐来源</legend>
      <div class="menu-label" aria-hidden="true">选择音源</div>
      <div class="source-rail" :style="railStyle" dir="ltr">
        <span class="source-thumb" aria-hidden="true"></span>
        <label v-for="(label, key) in options" :key="key" class="source-slot">
          <input v-model="selected" type="radio" :name="id" :value="key"
            @click="select(key)" @keydown="move" @keydown.enter.prevent="select(key)">
          <span class="source-caption">{{ label }}</span>
        </label>
      </div>
    </fieldset>
  </div>
</template>

<style scoped>
.source-picker { position: relative; flex: none; }
.source-trigger, .source-slot { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.source-trigger {
  display: inline-flex; align-items: center; justify-content: center; gap: 3px; min-height: 46px;
  padding: 0 10px 0 13px; font: inherit; font-size: 13px; font-weight: 650; line-height: 1;
  white-space: nowrap; border: 0; background: none; color: #232323; border-radius: 12px;
  cursor: pointer;
}
.source-trigger svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; }
.source-trigger svg.up { transform: rotate(180deg); }
.source-trigger:focus-visible { outline: 2px solid #303030; outline-offset: -4px; }
.source-menu {
  position: absolute; z-index: 4; inset: calc(100% + 5px) auto auto 0; margin: 0;
  width: min(242px, calc(100vw - 64px)); min-inline-size: 0; padding: 9px;
  border: 1px solid #dedede; border-radius: 14px; background: #fff;
  box-shadow: 0 8px 24px #00000015, 0 1px 3px #0000000b;
}
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.menu-label { margin: 0 3px 7px; color: #686868; font-size: 11px; line-height: 1.4; }
.source-rail {
  position: relative; display: grid; grid-template-columns: repeat(var(--slots), minmax(0, 1fr));
  isolation: isolate; padding: 0; border: 3px solid #ededed; border-radius: 10px; background: #ededed;
}
.source-thumb {
  position: absolute; inset: 2px auto 2px 0; width: calc(100% / var(--slots));
  background: #fff; border-radius: 7px; box-shadow: 0 1px 4px #0002;
  transform: translateX(calc(100% * var(--position))); transition: transform 200ms cubic-bezier(.22, 1, .36, 1);
  pointer-events: none;
}
.source-slot { position: relative; display: grid; min-inline-size: 0; cursor: pointer; }
.source-slot input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: inherit; }
.source-caption {
  display: grid; place-items: center; min-block-size: 44px; padding: 2px;
  color: #5a5a5a; font-size: 12px; line-height: 1.2; white-space: nowrap; border-radius: 7px; pointer-events: none;
}
.source-slot input:checked + .source-caption { color: #111; font-weight: 700; }
.source-slot input:focus-visible + .source-caption { outline: 2px solid #303030; outline-offset: -2px; }
@media (prefers-reduced-motion: reduce) { .source-thumb { transition: none; } }
@media (forced-colors: active) { .source-slot input:checked + .source-caption { outline: 1px solid Highlight; } }
</style>
