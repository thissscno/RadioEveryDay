<script setup>
import { computed, useId } from 'vue'

const props = defineProps({ options: { type: Object, required: true } })
const selected = defineModel({ type: String, required: true })
const groupName = 'music-source-' + useId()
const keys = computed(() => Object.keys(props.options))
const railStyle = computed(() => ({
  '--slots': Math.max(1, keys.value.length),
  '--position': Math.max(0, keys.value.indexOf(selected.value)),
}))
</script>

<template>
  <fieldset class="source-picker">
    <legend class="visually-hidden">音乐来源</legend>
    <div class="source-track">
      <span class="source-label" aria-hidden="true">音源</span>
      <div class="source-rail" :style="railStyle" dir="ltr">
        <div class="source-slots">
          <span class="source-thumb" aria-hidden="true"></span>
          <label v-for="(label, key) in options" :key="key" class="source-option">
            <input v-model="selected" type="radio" :name="groupName" :value="key">
            <span class="source-caption">{{ label }}</span>
          </label>
        </div>
      </div>
    </div>
  </fieldset>
</template>

<style scoped>
.source-picker { min-inline-size: 0; margin: 0; padding: 0; border: 0; font: inherit; }
.visually-hidden {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
}
.source-track { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.source-label { color: #555; font-size: .75rem; font-weight: 550; }
.source-rail {
  flex: 0 1 232px;
  min-inline-size: min(100%, 194px);
  padding: 3px;
  border: 1px solid #d4d4d4;
  border-radius: 9px;
  background: #ededed;
  box-shadow: inset 0 1px 2px #0002, 0 1px #fff;
}
.source-slots {
  position: relative; isolation: isolate; background: #ededed;
  display: grid; grid-template-columns: repeat(var(--slots), minmax(0, 1fr));
}
.source-thumb {
  position: absolute; z-index: 1; inset: 0 auto 0 0;
  width: calc(100% / var(--slots)); border: 1px solid #080808; border-radius: 6px;
  background: linear-gradient(180deg, #272727, #080808);
  box-shadow: inset 0 1px #ffffff34, 0 1px 2px #0005;
  transform: translateX(calc(100% * var(--position)));
  transition: transform 250ms cubic-bezier(.22, 1, .36, 1);
  pointer-events: none;
}
.source-option {
  position: relative; display: grid; place-items: center; min-block-size: 34px;
  min-inline-size: 0; cursor: pointer; -webkit-tap-highlight-color: transparent;
}
.source-option:not(:last-child)::after {
  content: ""; position: absolute; inset-inline-end: 0; inset-block: 9px;
  width: 1px; background: #d1d1d1; pointer-events: none;
}
.source-option input {
  position: absolute; inset: -5px 0; z-index: 3;
  width: 100%; height: calc(100% + 10px); margin: 0; opacity: 0; cursor: inherit;
}
.source-caption {
  position: relative; z-index: 2; display: grid; place-items: center; width: 100%;
  min-block-size: 34px; padding: 2px 3px; border-radius: 6px;
  text-align: center; font-size: .75rem; font-weight: 600; line-height: 1.2;
  color: #fff; mix-blend-mode: difference; pointer-events: none;
}
.source-option input:focus-visible + .source-caption { outline: 2px solid #111; outline-offset: 1px; }
@media (prefers-reduced-motion: reduce) { .source-thumb { transition: none; } }
@media (forced-colors: active) {
  .source-rail { border-color: ButtonText; }
  .source-thumb { border-color: Highlight; background: Highlight; forced-color-adjust: none; }
  .source-caption { mix-blend-mode: normal; color: ButtonText; }
  .source-option input:checked + .source-caption { color: HighlightText; forced-color-adjust: none; }
  .source-option input:focus-visible + .source-caption { outline-color: Highlight; }
}
</style>
