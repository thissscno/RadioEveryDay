<script setup>
import { useId } from 'vue'

defineProps({ options: { type: Object, required: true } })
const selected = defineModel({ type: String, required: true })
const groupName = 'music-source-' + useId()
</script>

<template>
  <fieldset class="source-picker">
    <legend class="visually-hidden">音乐来源</legend>
    <div class="source-track">
      <span class="source-label" aria-hidden="true">音源</span>
      <label v-for="(label, key) in options" :key="key" class="source-option">
        <input v-model="selected" type="radio" :name="groupName" :value="key">
        <span class="source-caption"><span>{{ label }}</span></span>
      </label>
    </div>
  </fieldset>
</template>

<style scoped>
.source-picker { min-inline-size: 0; margin: 0; padding: 0; border: 0; font: inherit; }
.visually-hidden {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
}
.source-track { display: flex; flex-wrap: wrap; align-items: center; gap: 0 4px; }
.source-label { color: var(--search-muted, #5d6864); font-size: .75rem; margin-inline-end: 4px; }
.source-option {
  position: relative; display: inline-flex; min-block-size: 42px; align-items: center;
  cursor: pointer; -webkit-tap-highlight-color: transparent;
}
.source-option input {
  position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%;
  margin: 0; opacity: 0; cursor: inherit;
}
.source-caption {
  position: relative; display: inline-flex; align-items: center; min-block-size: 26px;
  padding: 2px 12px; border: 1px solid transparent; border-radius: 999px;
  color: var(--search-muted, #5d6864); background: transparent;
  font-size: .75rem; font-weight: 550; line-height: 1.4; white-space: nowrap;
}
.source-option input:checked + .source-caption {
  color: #195e48; border-color: #bddacc; background: #e9f4ee;
}
.source-option input:checked + .source-caption::before {
  content: ""; position: absolute; inset-inline-start: 5px; top: 50%; width: 6px; height: 3px;
  border: solid currentColor; border-width: 0 0 1.5px 1.5px;
  transform: translateY(-70%) rotate(-45deg);
}
.source-option input:checked + .source-caption > span { transform: translateX(4px); }
.source-option input:focus-visible + .source-caption { outline: 2px solid #237058; outline-offset: 2px; }
@media (hover: hover) {
  .source-option:hover input:not(:checked) + .source-caption { color: #273d34; background: #f1f4f2; }
}
@media (pointer: coarse) { .source-option { min-block-size: 44px; } }
@media (forced-colors: active) {
  .source-option input:checked + .source-caption { border-color: Highlight; color: ButtonText; }
  .source-option input:focus-visible + .source-caption { outline-color: Highlight; }
}
</style>
