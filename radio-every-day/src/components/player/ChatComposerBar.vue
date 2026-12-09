<script>
// Consent lasts for this page visit only. Never persist audio or transcripts.
let dictationConsent = false
</script>
<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { createVoiceGesture } from '../../utils/voiceGesture.js'

const props = defineProps({
  phase: { type: String, default: 'idle' }, adjustment: Object, disabled: Boolean, episodeId: String,
  recording: Boolean, speechStatus: { type: String, default: 'idle' }, transcript: String,
  speechError: String, speechDraft: String, speechSupported: Boolean, realtimeMessage: String,
  realtimeStage: { type: String, default: 'off' }, voiceResetKey: Number,
})
const emit = defineEmits(['send', 'focus-change', 'voice-start', 'voice-stop', 'voice-cancel',
  'live-start', 'live-stop', 'live-retry', 'live-keyboard'])
const input = ref(null), mic = ref(null), liveEntry = ref(null), noticeTitle = ref(null)
const entry = ref('voice'), draft = ref(''), notice = ref(''), held = ref(false), cancelArmed = ref(false)
const newShow = computed(() => ['idle','ended'].includes(props.phase))
const live = computed(() => props.realtimeStage !== 'off')
const active = computed(() => props.recording || ['starting','listening','stopping'].includes(props.speechStatus))
const stopPending = computed(() => props.speechStatus === 'stopping')
const label = computed(() => live.value ? '给示例主播发消息' : newShow.value ? '聊着开播' : '播中发消息')
const adjustmentMessage = computed(() => props.adjustment?.status !== 'idle' ? props.adjustment?.message || '' : '')
const canSend = computed(() => !props.disabled && draft.value.trim().length > 0)
const liveStageText = computed(() => ({listening:'正在听你说', responding:'主播正在组织回答',
  speaking:'主播正在说话', waiting:'等待你的下一句'})[props.realtimeStage] || '实时对话')
const capturingAudio = computed(() => entry.value === 'voice' && props.speechStatus === 'listening')
const seconds = ref(0)
const elapsed = computed(() => Math.floor(seconds.value / 60) + ':' + String(seconds.value % 60).padStart(2,'0'))
watch(capturingAudio, (listening, _, cleanup) => {
  seconds.value = 0
  if (!listening) return
  const started = performance.now()
  const id = setInterval(() => { seconds.value = Math.floor((performance.now() - started) / 1000) }, 250)
  cleanup(() => clearInterval(id))
})
const line = computed(() => {
  if (live.value) return '实时对话 · ' + liveStageText.value
  if (entry.value === 'voice' && cancelArmed.value) return '松开丢弃 · 移回继续'
  if (entry.value === 'voice' && active.value) return stopPending.value ? '正在完成转写…' : props.speechStatus === 'starting' ? '正在打开麦克风…'
    : held.value ? '松开发送 · 上滑取消' : '正在收音 · 再点一下发送'
  if (adjustmentMessage.value) return adjustmentMessage.value
  if (entry.value === 'text') return newShow.value ? '告诉主播，此刻想听什么' : '节目继续 · 下一首起调整'
  return '语音留言 · 也可轻点开始'
})
const voiceLabel = computed(() => stopPending.value ? '正在完成转写' : active.value
  ? '停止并发送语音' : '语音输入：按住说话，或轻点开始')
const voiceText = computed(() => cancelArmed.value ? '松开取消' : held.value ? '松开发送'
  : stopPending.value ? '正在转写' : active.value ? '点一下发送' : '按住说话')
const captions = computed(() => {
  if (notice.value) return []
  if (live.value) return [
    ...(props.realtimeMessage ? [{who:'示例主播', text:props.realtimeMessage}] : []),
    ...(entry.value === 'voice' && props.transcript ? [{who:'你', text:props.transcript}] : []),
  ]
  if (entry.value !== 'voice') return []
  if (props.speechError) return [{who:'语音提示', text:props.speechError}]
  if (active.value && props.transcript) return [{who:'你', text:props.transcript}]
  return []
})
let composing = false, composedAt = -Infinity, hadPointer = false, returnFocus = null
function focusAt(el) { el?.focus?.({preventScroll:true}) }
function showNotice(kind, trigger) {
  notice.value = kind; returnFocus = trigger
  nextTick(() => focusAt(noticeTitle.value))
}
function closeNotice(restore = true) {
  notice.value = ''
  if (restore) { const target = returnFocus; nextTick(() => focusAt(target)) }
  returnFocus = null
}
function acceptNotice() {
  const kind = notice.value
  if (!['mic','live'].includes(kind) || props.disabled) return
  dictationConsent = true
  closeNotice()
  if (kind === 'live') {
    entry.value = 'voice'
    emit('live-start')
  }
}
function askMic() { showNotice(props.speechSupported ? 'mic' : 'unsupported', mic.value) }
function toggleLive() {
  if (live.value) { emit('live-stop'); return }
  if (props.disabled || active.value) return
  showNotice('live', liveEntry.value)
}
function switchEntry(text, {focus = true} = {}) {
  closeNotice(false)
  gesture.reset()
  if (text) {
    if (live.value) emit('live-keyboard')
    else if (active.value) emit('voice-cancel')
    if (props.speechDraft && !draft.value) draft.value = props.speechDraft.slice(0,180)
    entry.value = 'text'
    if (focus) nextTick(() => focusAt(input.value))
  } else {
    input.value?.blur()
    entry.value = 'voice'
    if (live.value) emit('live-retry')
    else nextTick(() => focusAt(mic.value))
  }
}
function intent() {
  if (entry.value !== 'voice' || live.value || props.disabled || stopPending.value || notice.value) return
  if (!props.speechSupported || !dictationConsent) return 'prompt'
  return active.value ? 'stop' : 'start'
}
const gesture = createVoiceGesture({
  start: () => emit('voice-start','tap'), stop: () => emit('voice-stop'), cancel: () => emit('voice-cancel'),
  prompt: askMic, paint: state => { held.value = state.held; cancelArmed.value = state.cancelArmed },
})
function pointerDown(e) {
  const action = intent()
  if (!action || e.button !== 0 || e.isPrimary === false || !gesture.down(e.pointerId,e.clientY,action)) return
  hadPointer = true
  e.currentTarget.setPointerCapture?.(e.pointerId)
}
function proxyClick(e) {
  // Native keyboard/screen-reader activation has no matching pointer sequence.
  if (hadPointer && (e.detail > 0 || e.pointerType)) { hadPointer = false; return }
  const action = intent()
  if (action === 'prompt') askMic()
  if (action === 'stop') emit('voice-stop')
  if (action === 'start') emit('voice-start','tap')
}
function cancelInput() {
  if (notice.value) { closeNotice(); return }
  if (live.value) { emit('live-stop'); return }
  if (!gesture.interrupt() && active.value) emit('voice-cancel')
}
function key(event) {
  if (event.key !== 'Enter' || composing || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  send()
}
function endComposition() { composing = false; composedAt = performance.now() }
function send() {
  if (!canSend.value || composing || performance.now() - composedAt < 60) return
  const message = draft.value.trim()
  draft.value = ''
  emit('send', message)
  if (!live.value) input.value?.blur()
}
watch(() => props.voiceResetKey, () => {
  gesture.reset(); closeNotice(false)
})
watch(() => props.speechDraft, val => {
  if (entry.value === 'text' && val && !draft.value) draft.value = val.slice(0,180)
})
onBeforeUnmount(() => gesture.reset())
</script>

<template>
  <aside class="chat-composer" aria-label="主播互动" @keydown.esc.stop="cancelInput">
    <div class="chat-meta">
      <div class="chat-status" role="status" aria-live="polite" aria-atomic="true">
        <span :class="['feedback', !active && !live && adjustmentMessage ? adjustment?.status : '']">{{ line }}</span>
      </div>
      <span v-if="capturingAudio" class="capture-clock" role="timer" aria-label="本轮收音时长" aria-live="off">{{ elapsed }}</span>
      <button ref="liveEntry" class="live-entry" type="button" :disabled="!live && (disabled || active)"
        :aria-label="live ? '退出实时对话' : '实时对话'" @click="toggleLive">
        <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M3 11V9m3.5 5V6m3.5 11V3m3.5 11V6m3.5 5V9"/></svg>
        {{ live ? '退出实时对话' : '实时对话' }}
      </button>
    </div>

    <section v-if="notice" id="voice-notice" class="notice popover" role="dialog"
      aria-labelledby="voice-notice-title" aria-describedby="voice-disclosure">
      <h3 id="voice-notice-title" ref="noticeTitle" tabindex="-1">{{ notice === 'live' ? '与主播实时对话？' : notice === 'mic' ? '使用麦克风留言？' : '这个浏览器暂不能语音转写' }}</h3>
      <p id="voice-disclosure" v-if="notice === 'unsupported'">可以切换键盘，照常开播或调整下一首。当前节目不会中断。</p>
      <p id="voice-disclosure" v-else-if="notice === 'live'">进入后会暂停正在播放的节目，退出时回到原处。示例主播可用设备语音回答；你的语音可能交由浏览器的语音服务转写，本页不保存录音。</p>
      <p id="voice-disclosure" v-else>你的语音可能交由浏览器的语音服务在线转写，本页不保存录音。确认后按住说话，松开发送；也可轻点开始，再点发送。不打断当前节目。</p>
      <div class="notice-actions">
        <button type="button" @click="closeNotice()">返回</button>
        <button v-if="notice === 'unsupported'" type="button" class="accept" @click="switchEntry(true)">使用键盘输入</button>
        <button v-else type="button" class="accept" :disabled="disabled" @click="acceptNotice">{{ notice === 'live' ? '开启实时对话' : '同意并继续' }}</button>
      </div>
    </section>
    <div v-else-if="captions.length" class="captions popover" role="region" aria-label="对话字幕" tabindex="0">
      <p v-for="item in captions" :key="item.who"><strong>{{ item.who }}</strong><span>{{ item.text }}</span></p>
    </div>

    <div class="composer-lane">
      <template v-if="entry === 'voice'">
        <button v-if="!live" ref="mic" type="button" class="talk-key" :class="{capturing:active,cancelling:cancelArmed}"
          :aria-label="voiceLabel" :aria-pressed="active" :disabled="disabled || stopPending"
          @pointerdown="pointerDown" @pointermove="gesture.move($event.pointerId,$event.clientY)" @pointerup="gesture.up($event.pointerId,$event.clientY)"
          @pointercancel="gesture.interrupt($event.pointerId)" @lostpointercapture="gesture.interrupt($event.pointerId)"
          @contextmenu.prevent @dragstart.prevent @click="proxyClick">
          <span class="voice-wave" aria-hidden="true"><i/><i/><i/><i/><i/></span>
          {{ voiceText }}
        </button>
        <button v-else-if="realtimeStage === 'waiting'" type="button" class="talk-key" @click="speechSupported ? $emit('live-retry') : switchEntry(true)">
          {{ speechSupported ? '重新开麦' : '用键盘继续' }}
        </button>
        <div v-else class="talk-key live-status" aria-hidden="true"><span class="voice-wave" :class="{motion: realtimeStage === 'listening' || realtimeStage === 'speaking'}"><i/><i/><i/><i/><i/></span>{{ liveStageText }}</div>
      </template>
      <form v-else class="chat-field" @submit.prevent="send">
        <input ref="input" v-model="draft" name="radio-message" type="text" :aria-label="label" :disabled="disabled" maxlength="180"
          :placeholder="live ? '给主播发消息…' : newShow ? '聊着开播，说说此刻的心情…' : '跟主播聊聊，调整下一首…'"
          autocomplete="off" enterkeyhint="send" @keydown="key" @compositionstart="composing = true"
          @compositionend="endComposition" @focus="$emit('focus-change',true)" @blur="$emit('focus-change',false)" />
        <button type="submit" class="chat-send" aria-label="发送给主播" :disabled="!canSend">
          <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 15.5v-11m-4.5 4.7L10 4.5l4.5 4.7"/></svg>
        </button>
      </form>
      <button type="button" class="input-switch" :aria-label="entry === 'voice' ? '切换到键盘输入' : '切换到语音输入'"
        :title="entry === 'voice' ? '切换到键盘输入' : '切换到语音输入'" @click="switchEntry(entry === 'voice')">
        <svg v-if="entry === 'voice'" aria-hidden="true" viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M6 9h.5m3 0h.5m3 0h.5m3 0h.5M6 12h.5m3 0h.5m3 0h.5m3 0h.5M8.5 15h7"/></svg>
        <svg v-else aria-hidden="true" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21m-3 0h6"/></svg>
      </button>
    </div>
  </aside>
</template>
<style scoped>
.chat-composer {
  position: relative; z-index: 2; flex: none; min-width: 0; padding: 0 var(--page-inset,20px) max(8px,env(safe-area-inset-bottom));
  border-top: 1px solid #e7e7e7; background: #fff; color: #161616;
}
.chat-composer button { appearance: none; -webkit-appearance: none; border: 0; color: inherit; font: inherit; cursor: pointer; }
.chat-composer button:focus-visible, .captions:focus-visible { outline: 2px solid #545454; outline-offset: 2px; }
.chat-composer button:disabled { cursor: default; opacity: .5; }
.chat-composer svg { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.chat-meta { display: flex; align-items: center; gap: 6px; justify-content: space-between; min-width: 0; height: 32px; }
.chat-status { flex: 1; min-width: 0; color: #616161; font-size: 11px; line-height: 1.4; font-weight: 500; }
.capture-clock { flex: none; color: #505050; font-variant-numeric: tabular-nums; font-size: 11px; }
.feedback { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.feedback.pending::before, .feedback.updated::before { content: ''; display: inline-block; width: 5px; height: 5px; border-radius: 50%; margin: 0 6px 1px 0; background: #146c54; }
.chat-meta .live-entry { display: inline-flex; align-items: center; justify-content: flex-end; gap: 5px; flex: none;
  min-height: 32px; padding: 0 2px 0 6px; border-radius: 6px; background: none; color: #404040; font-size: 12px; font-weight: 630; }
.live-entry svg { width: 14px; height: 14px; }
.composer-lane { position: relative; height: 46px; display: grid; grid-template-columns: 44px minmax(0,1fr) 44px; gap: 6px; align-items: center; }
.composer-lane .talk-key {
  grid-column: 2; justify-self: center; display: inline-flex; align-items: center; justify-content: center; gap: 10px;
  height: 44px; width: min(100%,190px); border: 1px solid #171717; padding: 0 8px; border-radius: 999px;
  background: #181818; color: #fff; font: inherit; font-size: 15px; font-weight: 650; letter-spacing: .04em;
  -webkit-user-select: none; user-select: none; touch-action: none; -webkit-touch-callout: none;
}
.composer-lane .talk-key:active { transform: scale(.985); }
.composer-lane .cancelling { background: #fff; color: #171717; border-style: dashed; }
.voice-wave { display: inline-flex; align-items: center; gap: 2px; height: 19px; color: inherit; }
.voice-wave i { width: 2px; height: 7px; border-radius: 4px; background: currentColor; }
.voice-wave i:nth-child(2) { height: 13px; }.voice-wave i:nth-child(3) { height: 18px; }.voice-wave i:nth-child(4) { height: 11px; }
.capturing .voice-wave i, .voice-wave.motion i { animation: microphone-level .65s ease-in-out infinite alternate; }
.voice-wave i:nth-child(even) { animation-delay: -.4s; }.voice-wave i:nth-child(3) { animation-delay: -.2s; }
@keyframes microphone-level { to { transform: scaleY(.42); } }
.composer-lane .input-switch {
  grid-column: 3; grid-row: 1; width: 44px; height: 44px; display: grid; place-items: center;
  padding: 0; border-radius: 50%; background: #f3f3f3; touch-action: manipulation;
}
.input-switch svg { width: 22px; height: 22px; }
.chat-field { grid-area: 1 / 1 / 2 / 3; display: flex; align-items: center; min-width: 0; height: 44px; padding: 0 1px 0 12px;
  background: #f5f5f5; border: 1px solid #ddd; border-radius: 99px; }
.chat-field:focus-within { background: white; border-color: #414141; }
.chat-field input { flex: 1 1 0; min-width: 0; height: 42px; padding: 0; border: 0; outline: none; border-radius: 0;
  background: transparent; color: #151515; font: inherit; font-size: 16px; line-height: 1.4; }
.chat-field input::placeholder { color: #646464; }
.chat-field .chat-send { display: grid; place-items: center; flex: none; width: 44px; height: 42px; padding: 0; border-radius: 50%; background: none; }
.chat-send svg { width: 32px; height: 32px; padding: 7px; border-radius: 50%; color: #fff; background: #181818; stroke-width: 1.8; }
.chat-field .chat-send:disabled { opacity: 1; }.chat-send:disabled svg { color: #646464; background: #e5e5e5; }
.popover { position: absolute; bottom: calc(100% + 3px); left: var(--page-inset,20px); right: var(--page-inset,20px);
  max-height: min(34dvh,215px); overflow: auto; overscroll-behavior: contain; border: 1px solid #dedede;
  border-radius: 16px; box-shadow: 0 6px 24px #0002; background: #fff; }
.notice { padding: 13px 15px 8px; }
.notice h3 { color: #171717; font-size: 15px; line-height: 1.5; outline: none; }
.notice p,.captions p { margin: 4px 0; color: #474747; font-size: 13px; line-height: 1.55; overflow-wrap: anywhere; }
.notice-actions { display: flex; justify-content: flex-end; align-items: center; gap: 5px; margin-top: 4px; }
.notice-actions button { min-height: 40px; background: none; border-radius: 10px; padding: 0 11px; font-size: 13px; }
.notice-actions .accept { font-weight: 650; background: #eee; }
.captions { max-height: min(23dvh,145px); padding: 8px 12px; }
.captions strong { margin-right: 7px; color: #161616; font-size: 11px; font-weight: 700; }
@media(max-height:500px) { .chat-composer { padding-bottom: max(3px,env(safe-area-inset-bottom)); } .chat-meta,.chat-meta .live-entry { height: 27px; min-height: 27px; } }
@media(prefers-reduced-motion:reduce) { .voice-wave i { animation: none !important; }.composer-lane .talk-key:active { transform: none; } }
</style>
