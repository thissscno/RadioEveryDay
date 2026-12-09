<template>
  <section aria-label="歌曲歌词">
    <p v-if="!track">直播电台不提供同步歌词。</p>
    <p v-else-if="loading" role="status">正在加载歌词…</p>
    <p v-else-if="error" role="status">{{ error }} <button @click="$emit('retry')">重试</button></p>
    <p v-else-if="!lines.length">暂无同步歌词</p>
    <template v-else>
      <small>同步歌词 · {{ index + 1 }} / {{ lines.length }}</small>
      <p v-if="index < 0" class="current">前奏…</p>
      <div v-else class="current">
        <span v-if="!line.words">{{ line.text }}</span>
        <template v-else><span v-for="(word, w) in line.words" :key="w"
          :class="word.start <= ms ? 'sung' : 'unsung'">{{ word.text }}</span></template>
        <p v-if="line.translation" class="translation">{{ line.translation }}</p>
      </div>
      <p v-if="nextLine" class="next">{{ nextLine.text }}</p>
    </template>
  </section>
</template>
<script setup>
import { computed } from 'vue'
import { activeLine } from '../../utils/musicLyrics.js'
const props = defineProps({ track: Object, time: Number, lines: Array, loading: Boolean, error: String })
defineEmits(['retry'])
const ms = computed(() => Math.floor((props.time || 0) * 1000))
const index = computed(() => activeLine(props.lines || [], ms.value))
const line = computed(() => props.lines?.[index.value])
const nextLine = computed(() => props.lines?.[index.value + 1])
</script>
<style scoped>
section { padding: 18px 0 28px; color: #666; font-size: 14px; }
small { color: #666; }
.current { margin-top: 12px; font-weight: 650; color: #222; font-size: 21px; white-space: pre-wrap; overflow-wrap: anywhere; }
.unsung, .next { color: #767676; }
.sung { color: #17664f; }
.translation, .next { margin-top: 8px; font-size: 14px; font-weight: 400; }
button { border: 0; background: #eee; border-radius: 8px; padding: 4px 8px; cursor: pointer; }
</style>
