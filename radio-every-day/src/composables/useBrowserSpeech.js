import { getCurrentScope, onScopeDispose, ref } from 'vue'

const errors = {
  'not-allowed': '没有麦克风权限，可以在浏览器中允许，也可以切换键盘输入。',
  'service-not-allowed': '浏览器未允许使用语音识别，请切换键盘输入。',
  'audio-capture': '没有可用的麦克风，请检查麦克风或切换键盘输入。',
  'no-speech': '没听清，可以再说一次。',
  'no-final': '只收到临时识别文字，尚未发送。可以编辑草稿或重说。',
  network: '语音识别服务暂时连不上，可以重试或切换键盘输入。',
  'language-not-supported': '当前浏览器不支持中文识别，请切换键盘输入。',
  unsupported: '当前浏览器不支持语音识别，请切换键盘输入。',
  timeout: '语音识别等待超时，请重试或切换键盘输入。',
  aborted: '语音输入已中断，请重试。',
  error: '语音识别暂时不可用，请重试或切换键盘输入。',
}

const chineseVoice = ({ lang = '', localService }) => localService === true && /^(zh|cmn|yue)(?:[-_]|$)/i.test(lang)
const mandarinVoice = ({ lang = '' }) => /^(?:zh[-_](?:CN|Hans)(?:[-_]|$)|cmn(?:[-_]|$))/i.test(lang)

/** One recognizer per user-initiated segment. No permission request or network call upon creation. */
export function useBrowserSpeech({ env = globalThis, clock = globalThis } = {}) {
  const Recognizer = env.isSecureContext === false ? undefined : env.SpeechRecognition || env.webkitSpeechRecognition
  const supported = ref(typeof Recognizer === 'function')
  const status = ref('idle')
  const transcript = ref('')
  const error = ref('')
  const errorCode = ref('')
  let active = null
  let utterance = null
  let disposed = false

  function setError(code = '') {
    errorCode.value = code
    error.value = code ? errors[code] || errors.error : ''
  }
  function unlink(session) {
    active = null
    clock.clearTimeout(session.limit)
    clock.clearTimeout(session.flush)
    const r = session.recognizer
    r.onresult = r.onerror = r.onstart = r.onend = null
    status.value = 'idle'
  }
  function abort(session) {
    try { session.recognizer.abort() } catch { /* already stopped */ }
  }
  function finish(session, issue = '', forceClose = false) {
    if (active !== session) return
    const text = issue ? '' : session.finalText.trim()
    const draft = !issue && !text ? transcript.value.trim() : ''
    const reason = issue || (text ? 'complete' : draft ? 'no-final' : 'no-speech')
    unlink(session)
    if (forceClose) abort(session)
    transcript.value = text || draft
    setError(reason === 'complete' ? '' : reason)
    session.onEnd?.(draft ? { text, reason, draft } : { text, reason })
  }
  function cancel() {
    const session = active
    if (session) {
      unlink(session) // invalidate even synchronously emitted/queued abort events
      abort(session)
    }
    transcript.value = ''
    setError()
  }
  function stop() {
    const session = active
    if (!session || session.stopRequested) return false
    session.stopRequested = true
    status.value = 'stopping'
    // Some implementations never deliver end after release during a permission prompt.
    session.flush = clock.setTimeout(() => finish(session, '', true), 1800)
    try { session.recognizer.stop() } catch { /* retry onstart if start is still pending */ }
    return true
  }
  function start({ singleTurn = false, onEnd } = {}) {
    if (disposed || active) return false
    if (!supported.value) { setError('unsupported'); return false }
    cancelSpeech()
    setError()
    transcript.value = ''
    let recognizer
    try { recognizer = new Recognizer() } catch { setError('unsupported'); return false }
    const session = { recognizer, onEnd, stopRequested: false, finalText: '', limit: null, flush: null }
    active = session
    status.value = 'starting'
    // Keep capture for a single press/toggle; conversation segments instead end at a pause.
    recognizer.lang = 'zh-CN'
    recognizer.interimResults = true
    recognizer.continuous = !singleTurn
    recognizer.onstart = () => {
      if (session !== active) return
      if (session.stopRequested) {
        try { recognizer.stop() } catch { /* flush watchdog will end the session */ }
      } else { status.value = 'listening' }
    }
    recognizer.onresult = (event) => {
      if (session !== active || !event?.results) return
      // Results is the complete current list (including unchanged finals). Rebuild rather
      // than appending each event: interim alternatives are replaced, not extra words.
      let text = '', finalText = ''
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i]
        const part = result?.[0]?.transcript || ''
        text += part
        if (result?.isFinal) finalText += part
      }
      session.finalText = finalText
      transcript.value = text.trim()
    }
    recognizer.onerror = (event) => finish(session, event?.error || 'error', true)
    recognizer.onend = () => finish(session)
    session.limit = clock.setTimeout(() => {
      if (active !== session) return
      if (status.value === 'starting') finish(session, 'timeout', true)
      else stop()
    }, 60000)
    try { recognizer.start() } catch (err) {
      finish(session, err?.name === 'NotAllowedError' || err?.name === 'SecurityError' ? 'not-allowed' : 'error', true)
      return false
    }
    return true
  }

  function cancelSpeech() {
    if (utterance) utterance.finish(false, true)
  }
  /** Call only for explicitly enabled spoken conversation; never use remote/system-default voices. */
  function speak(value) {
    cancelSpeech()
    const text = String(value ?? '').trim()
    if (disposed || active || !text) return Promise.resolve(false)
    let synth, utter, voice
    try {
      synth = env.speechSynthesis
      const voices = synth?.getVoices?.().filter(chineseVoice) || []
      voice = voices.find(mandarinVoice) || voices[0]
      if (!voice || !env.SpeechSynthesisUtterance) return Promise.resolve(false)
      utter = new env.SpeechSynthesisUtterance(text)
      utter.voice = voice
      utter.lang = voice.lang
    } catch { return Promise.resolve(false) }
    return new Promise((resolve) => {
      const task = { utter, timer: null, finish(ok, halt = false) {
        if (utterance !== task) return
        utterance = null
        clock.clearTimeout(task.timer)
        utter.onend = utter.onerror = null
        if (halt) { try { synth.cancel() } catch { /* best effort */ } }
        resolve(ok)
      } }
      utterance = task // retain the utterance until end/error/cancel
      utter.onend = () => task.finish(true)
      utter.onerror = () => task.finish(false, true)
      task.timer = clock.setTimeout(() => task.finish(false, true), Math.min(45000, Math.max(6000, text.length * 450)))
      try { synth.speak(utter) } catch { task.finish(false, true) }
    })
  }
  function dispose() {
    disposed = true
    cancel()
    cancelSpeech()
  }
  if (getCurrentScope()) onScopeDispose(dispose)
  return { supported, status, transcript, error, errorCode, start, stop, cancel, speak, cancelSpeech, dispose }
}
