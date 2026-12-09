<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({
  phase: { type: String, default: 'idle' },
  adjustment: { type: Object, default: null },
  disabled: { type: Boolean, default: false },
  episodeId: { type: String, default: '' },
})
const emit = defineEmits(['send', 'focus-change'])
const input = ref(null), draft = ref(''), focused = ref(false), lastSent = ref('')
let composing = false, composedAt = -Infinity
const newShow = computed(() => props.phase === 'idle' || props.phase === 'ended')
const label = computed(() => newShow.value ? '聊着开播' : '播中发消息')
const canSend = computed(() => !props.disabled && draft.value.trim().length > 0)
const statusMessage = computed(() => props.adjustment?.status !== 'idle' ? props.adjustment?.message || '' : '')
watch(() => props.episodeId, (next, previous) => { if (previous && next !== previous) lastSent.value = '' })
function setFocus(yes) { focused.value = yes; emit('focus-change', yes) }
function endComposition() { composing = false; composedAt = performance.now() }
function send() {
  if (!canSend.value || composing) return
  const msg = draft.value.trim()
  draft.value = ''
  lastSent.value = msg
  emit('send', msg)
  input.value?.blur()
}
function key(event) {
  if (event.key !== 'Enter' || composing || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  // Some keyboards commit their candidate before dispatching Enter. That key is
  // for the IME, not for sending the text; a later Enter or button tap submits.
  if (performance.now() - composedAt < 60) return
  send()
}
function submit(event) {
  event.preventDefault()
  if (performance.now() - composedAt < 60) return
  send()
}
</script>
<template>
  <aside class="chat-composer" aria-label="主播互动">
    <div class="chat-status" role="status" aria-live="polite" aria-atomic="true">
      <span v-if="statusMessage" :class="['feedback', adjustment.status]">
        <i v-if="adjustment.status !== 'deferred'" aria-hidden="true"></i><span>{{ statusMessage }}</span>
      </span>
    </div>
    <p v-if="focused && !statusMessage" class="chat-hint">
      {{ lastSent ? '你刚才说：' + lastSent : newShow ? '一句话就能开播，例如「今天想听点轻松的」。' : '这首会继续播放，下一首先按你的想法调整。' }}
    </p>
    <form class="chat-field" @submit="submit">
      <svg class="chat-glyph" aria-hidden="true" viewBox="0 0 20 20"><path d="M3 8v4m3-7v10m4-12v14m4-12v10m3-7v4"/></svg>
      <input ref="input" v-model="draft" name="radio-message" type="text" :aria-label="label" :disabled="disabled" maxlength="180"
        :placeholder="newShow ? '聊着开播，说说此刻的心情…' : '跟主播聊聊，调整下一首…'"
        autocomplete="off" enterkeyhint="send" @keydown="key" @compositionstart="composing = true"
        @compositionend="endComposition" @focus="setFocus(true)" @blur="setFocus(false)" />
      <button type="submit" class="chat-send" aria-label="发送给主播" :disabled="!canSend">
        <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 15.5v-11m-4.5 4.7L10 4.5l4.5 4.7"/></svg>
      </button>
    </form>
  </aside>
</template>
<style scoped>
.chat-composer { flex: none; min-width: 0; background: #fff; color: #181818; border-top: 1px solid #ededed;
 padding: 7px var(--page-inset,20px) max(8px,env(safe-area-inset-bottom)); }
.chat-status:empty { display: none; }
.feedback, .chat-hint { display: flex; align-items: baseline; gap: 7px; margin: 0 2px 5px; color: #565656; font-size: 11px; line-height: 1.45; }
.feedback span,.chat-hint { overflow-wrap: anywhere; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.feedback i { align-self: center; flex: none; width: 5px; height: 5px; border-radius: 50%; background: #146c54; }
.feedback.pending i { animation: breathe 1.25s ease-in-out infinite alternate; }
@keyframes breathe { to { opacity: .4; } }
.chat-field { display: flex; align-items: center; width: 100%; min-width: 0; padding: 0 1px 0 12px;
 background: #f5f5f5; border: 1px solid #dedede; border-radius: 99px; }
.chat-field:focus-within { background: white; border-color: #414141; }
.chat-glyph { flex: none; width: 17px; height: 17px; margin-right: 8px; fill: none; stroke: #646464; stroke-width: 1.6; stroke-linecap: round; }
.chat-field input { flex: 1 1 0; min-width: 0; min-height: 44px; margin: 0; padding: 0; border: 0; outline: none; border-radius: 0; background: transparent; color: #151515; font: inherit; font-size: 16px; line-height: 1.4; }
.chat-field input::placeholder { color: #676767; }
.chat-send { display: grid; place-items: center; flex: none; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 50%;
 color: white; background: transparent; touch-action: manipulation; cursor: pointer; }
.chat-send svg { display: block; width: 32px; height: 32px; padding: 7px; background: #181818; border-radius: 50%; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.chat-send:disabled { cursor: default; color: #666; }
.chat-send:disabled svg { background: #e5e5e5; }
.chat-send:focus-visible { outline: 2px solid #353535; outline-offset: -2px; }
@media(max-height:500px) { .chat-composer { padding-top: 4px; padding-bottom: max(3px,env(safe-area-inset-bottom)); } }
@media(prefers-reduced-motion:reduce) { .feedback.pending i { animation: none; } }
</style>
