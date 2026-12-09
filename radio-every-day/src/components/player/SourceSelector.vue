<script setup>
import { useId } from 'vue'

defineProps({ options: { type: Object, required: true } })
const selected = defineModel({ type: String, required: true })
const groupName = 'music-source-' + useId()
</script>

<template>
  <fieldset class="source-picker">
    <legend>音乐来源</legend>
    <div class="source-track">
      <label v-for="(label, key) in options" :key="key" class="source-option">
        <input v-model="selected" type="radio" :name="groupName" :value="key">
        <span class="source-caption">{{ label }}</span>
      </label>
    </div>
  </fieldset>
</template>

<style scoped>
.source-picker {
  min-inline-size: 0;
  margin: 0;
  padding: 0;
  border: 0;
  font: inherit;
}
.source-picker legend {
  padding: 0;
  margin-block-end: 7px;
  color: var(--search-muted, #59625e);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}
.source-track {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  padding: 3px;
  gap: 2px;
  border-radius: 14px;
  background: var(--search-surface, #f0f3f1);
}
.source-option {
  display: flex;
  min-inline-size: 0;
  position: relative;
  cursor: pointer;
}
.source-option input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: inherit;
}
.source-caption {
  display: grid;
  place-items: center;
  flex: 1;
  min-inline-size: 0;
  min-height: 40px;
  padding: 0 3px;
  border-radius: 11px;
  color: var(--search-muted, #59625e);
  font-size: 13px;
  font-weight: 550;
  line-height: 1.2;
  white-space: nowrap;
  transition: color 140ms ease, background-color 140ms ease;
}
@media (hover: hover) {
  .source-option:hover .source-caption { background: #e5eae7; }
}
.source-option input:checked + .source-caption {
  color: #fff;
  background: var(--search-ink, #17211e);
  font-weight: 650;
}
.source-option input:focus-visible + .source-caption {
  outline: 2px solid #237058;
  outline-offset: 1px;
}
@media (pointer: coarse) {
  .source-caption { min-height: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .source-caption { transition: none; }
}
@media (forced-colors: active) {
  .source-track { outline: 1px solid ButtonText; }
  .source-option input:checked + .source-caption { box-shadow: none; border: 2px solid Highlight; }
  .source-option input:focus-visible + .source-caption { outline-color: Highlight; }
}
</style>
