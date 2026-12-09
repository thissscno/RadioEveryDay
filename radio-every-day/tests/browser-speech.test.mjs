import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope } from 'vue'
import { useBrowserSpeech } from '../src/composables/useBrowserSpeech.js'

function fixture({ webkit = false, voices = [], startError = null, instantEnd = false } = {}) {
  const recognizers = [], timeouts = new Map(), spoken = []
  let next = 0, synthStops = 0
  const clock = {
    setTimeout(fn, ms) { const id = ++next; timeouts.set(id, { fn, ms }); return id },
    clearTimeout(id) { timeouts.delete(id) },
    advance(ms) {
      for (const [id, entry] of [...timeouts]) {
        if (entry.ms <= ms && timeouts.delete(id)) entry.fn()
      }
    },
  }
  class Recognition {
    constructor() { recognizers.push(this); this.stops = 0; this.aborts = 0 }
    start() { if (startError) throw startError }
    stop() { this.stops++; if (instantEnd) this.onend?.() }
    abort() { this.aborts++; this.onerror?.({ error: 'aborted' }); this.onend?.() }
    final(...strings) {
      this.onresult?.({ results: strings.map((text) => Object.assign([{ transcript: text }], { isFinal: true })) })
    }
    result(...strings) {
      this.onresult?.({ results: strings.map((text, i) => Object.assign([{ transcript: text }], { isFinal: i !== strings.length - 1 })) })
    }
  }
  const env = {
    [webkit ? 'webkitSpeechRecognition' : 'SpeechRecognition']: Recognition,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text } },
    speechSynthesis: { getVoices() { return voices }, speak(utt) { spoken.push(utt) }, cancel() { synthStops++ } },
  }
  return { speech: useBrowserSpeech({ env, clock }), recognizers, timeouts, clock, env, spoken, get synthStops() { return synthStops } }
}

test('recognition is entirely opt-in and uses standard or prefixed recognition', () => {
  for (const webkit of [true, false]) {
    const { speech, recognizers, spoken, timeouts } = fixture({ webkit })
    assert.equal(speech.supported.value, true)
    assert.deepEqual([speech.status.value, recognizers.length, spoken.length, timeouts.size], ['idle', 0, 0, 0])
    assert.equal(speech.start(), true)
    assert.equal(speech.status.value, 'starting')
    const [r] = recognizers
    assert.deepEqual([r.lang, r.interimResults, r.continuous], ['zh-CN', true, true])
    r.onstart(); assert.equal(speech.status.value, 'listening')
    assert.equal(speech.start(), false)
    assert.equal(recognizers.length, 1)
    speech.dispose()
    assert.deepEqual([r.aborts, timeouts.size, speech.start()], [1, 0, false])
  }
})

test('stop flushes late revised results and emits exactly one complete segment', () => {
  const { speech, recognizers, timeouts } = fixture(), sent = []
  speech.start({ onEnd: (v) => sent.push(v) })
  const [r] = recognizers, end = r.onend
  r.onstart(); r.result('请放一首', '夜区')
  assert.equal(speech.transcript.value, '请放一首夜区')
  assert.equal(speech.stop(), true)
  assert.equal(speech.stop(), false)
  assert.equal(speech.status.value, 'stopping')
  r.final('请放一首', '夜曲'); assert.equal(sent.length, 0)
  end(); end()
  assert.deepEqual(sent, [{ text: '请放一首夜曲', reason: 'complete' }])
  assert.deepEqual([speech.status.value, speech.error.value, timeouts.size, r.stops], ['idle', '', 0, 1])
})

test('release while the browser permission UI is still open never latches the mic on', () => {
  const { speech, recognizers, clock } = fixture(), sent = []
  speech.start({ onEnd: (v) => sent.push(v) })
  const [r] = recognizers, lateStart = r.onstart
  speech.stop(); r.onstart()
  assert.equal(speech.status.value, 'stopping'); assert.equal(r.stops, 2)
  clock.advance(2000); lateStart()
  assert.deepEqual(sent, [{ text: '', reason: 'no-speech' }])
  assert.equal(r.aborts, 1); assert.equal(speech.status.value, 'idle')
})

test('cancel drops partial text, all stale callbacks and scheduled timers even after a new segment', () => {
  const { speech, recognizers, clock } = fixture(), sent = []
  speech.start({ onEnd: (v) => sent.push(v) })
  const [first] = recognizers, stale = [first.onend, first.onstart, first.onresult, first.onerror]
  first.result('不用发送'); speech.stop(); speech.cancel()
  assert.equal(speech.transcript.value, ''); assert.equal(first.aborts, 1)
  speech.start({ singleTurn: true, onEnd: (v) => sent.push(v) })
  const second = recognizers[1]; assert.equal(second.continuous, false)
  stale[0](); stale[1](); stale[2]({ results: [[{ transcript: '过期' }]] }); stale[3]({ error: 'network' }); clock.advance(2000)
  assert.equal(speech.status.value, 'starting'); assert.equal(speech.transcript.value, ''); assert.deepEqual(sent, [])
  second.onstart(); second.final('新的'); second.onend()
  assert.deepEqual(sent, [{ text: '新的', reason: 'complete' }]); assert.equal(recognizers.length, 2)
})

test('natural silence / browser errors are terminal and do not submit partial text', () => {
  for (const reason of ['no-speech', 'not-allowed', 'service-not-allowed', 'network', 'audio-capture', 'aborted']) {
    const { speech, recognizers, timeouts } = fixture(), sent = []
    speech.start({ onEnd: (v) => sent.push(v) }); const [r] = recognizers, lateEnd = r.onend
    if (reason === 'no-speech') r.onend()
    else { r.result('还没说完'); r.onerror({ error: reason }) }
    lateEnd()
    assert.deepEqual(sent, [{ text: '', reason }]); assert.equal(speech.errorCode.value, reason)
    assert.notEqual(speech.error.value, ''); assert.equal(timeouts.size, 0)
  }
})

test('insecure or unsupported sessions never request mic, sync errors release ownership', () => {
  const { env } = fixture()
  for (const browser of [{}, { ...env, isSecureContext: false }]) {
    const speech = useBrowserSpeech({ env: browser })
    assert.deepEqual([speech.supported.value, speech.start(), speech.errorCode.value], [false, false, 'unsupported'])
  }
  const { speech, timeouts } = fixture({ startError: { name: 'NotAllowedError' } }), sent = []
  assert.equal(speech.start({ onEnd: (v) => sent.push(v) }), false)
  assert.deepEqual(sent, [{ text: '', reason: 'not-allowed' }]); assert.equal(timeouts.size, 0)
})

test('a recognizer that never acknowledges start/stop is bounded in time', () => {
  const { speech, clock, recognizers, timeouts } = fixture(), sent = []
  speech.start({ onEnd: (v) => sent.push(v) }); clock.advance(60000)
  assert.deepEqual(sent, [{ text: '', reason: 'timeout' }])
  speech.start({ onEnd: (v) => sent.push(v) }); const r = recognizers[1]
  r.onstart(); r.final('已识别'); clock.advance(60000); clock.advance(2000)
  assert.deepEqual(sent[1], { text: '已识别', reason: 'complete' }); assert.equal(timeouts.size, 0)
  speech.dispose()
})

test('speak never selects remote/default voices, avoids mic overlap, settles on speech end', async () => {
  const local = { lang: 'zh-CN', localService: true }
  const { speech, spoken, timeouts } = fixture({ voices: [{ lang: 'en-US', localService: true }, { lang: 'zh-Hans', localService: false }, local] })
  speech.start(); assert.equal(await speech.speak('监听中'), false); speech.cancel()
  const response = speech.speak('这是示例回复。')
  assert.equal(spoken.length, 1); assert.equal(spoken[0].voice, local); assert.equal(spoken[0].lang, 'zh-CN')
  spoken[0].onend(); assert.equal(await response, true); assert.equal(timeouts.size, 0)
  const offline = fixture({ voices: [{ lang: 'zh-CN', localService: false }, { lang: 'en-US', localService: true }] })
  assert.equal(await offline.speech.speak('文本回退'), false); assert.equal(offline.spoken.length, 0)
})

test('voice cancellation, interruption and timeout always settle without reviving old sessions', async () => {
  const f = fixture({ voices: [{ lang: 'cmn-Hans', localService: true }] })
  const first = f.speech.speak('甲'), staleEnd = f.spoken[0].onend
  const second = f.speech.speak('乙'); staleEnd()
  assert.equal(await first, false); assert.equal(f.synthStops, 1)
  f.clock.advance(45000); assert.equal(await second, false); assert.equal(f.synthStops, 2)
  const third = f.speech.speak('丙'); f.speech.start(); assert.equal(await third, false)
  assert.equal(f.synthStops, 3); f.speech.dispose(); assert.equal(f.timeouts.size, 0)
})

test('Vue scope disposal invalidates a listening recognizer and does not submit', () => {
  const { env, clock, recognizers, timeouts } = fixture(), scope = effectScope()
  const speech = scope.run(() => useBrowserSpeech({ env, clock })); let sent = false
  speech.start({ onEnd: () => { sent = true } }); const [r] = recognizers, late = r.onend
  r.result('不要发送'); scope.stop(); late()
  assert.equal(sent, false); assert.equal(r.aborts, 1); assert.equal(timeouts.size, 0)
})


test('interim-only text is a draft on natural end or stop timeout; errors never auto-send it', () => {
  for (const how of ['natural', 'timeout', 'error']) {
    const { speech, recognizers, clock } = fixture(), sent = []
    speech.start({ onEnd: (v) => sent.push(v) }); const [r] = recognizers
    r.onstart(); r.result('尚未定稿')
    if (how === 'natural') r.onend()
    else if (how === 'error') r.onerror({ error: 'network' })
    else { speech.stop(); clock.advance(2000) }
    assert.deepEqual(sent, [how === 'error' ? { text: '', reason: 'network' } : { text: '', reason: 'no-final', draft: '尚未定稿' }])
    assert.equal(speech.transcript.value, how === 'error' ? '' : '尚未定稿')
  }
})

test('an unstable trailing alternative never gets included in a finalized segment', () => {
  const { speech, recognizers } = fixture(), sent = []
  speech.start({ onEnd: (v) => sent.push(v) }); const [r] = recognizers
  r.onstart(); r.result('轻一点。', '未确认'); r.onend()
  assert.deepEqual(sent, [{ text: '轻一点。', reason: 'complete' }])
})
