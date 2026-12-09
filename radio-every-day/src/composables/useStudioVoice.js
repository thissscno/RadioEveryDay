import { ref } from 'vue'

// All replies here are openly labelled local programme examples, not an AI or a news feed.
function sampleTurn(text, { phase, currentNode, episode, chat, adjustment }) {
  const onAir = ['host', 'song'].includes(phase.value)
  const track = currentNode.value?.track
  if (/现在.*(歌|播什么)|这首.*(什么|谁)|什么歌|谁唱|歌名/.test(text))
    return track && onAir ? `这一段的选曲是${track.artist}的《${track.name}》。` : '还没有正在播放的曲目。退出对话后可以选一期电台。'
  if (/天气|下雨|气温|预报/.test(text))
    return '我这里没有实时天气。你那边是晴天还是雨天？如果是雨天，我们可以给下一段挑一首安静的歌。'
  if (/歌|想听|下一首|安静|放松|开心|难过|有劲|摇滚|跑步|累|慢一点|提神|轻快|通勤|心情/.test(text)) {
    if (!onAir) return '听到了。现在还没开播，退出实时对话后可以选一个场景，或用语音留言按心情开播。'
    if (!track || currentNode.value.unitIndex + 1 >= episode.value.units.length) return '已经到了本期最后一段，没有未播曲目可以调整。'
    chat(text)
    return adjustment.value?.status === 'deferred' ? adjustment.value.message
      : /累|慢|安静|放松/.test(text) ? '那就让接下来慢一点。我只调整下一首，回来时你还在刚才那一段。'
        : '收到你的选曲偏好。我只调整下一首，现在这段留在原处。'
  }
  return '我在听。这是示例主播，你可以问「这首歌是谁唱的」，也可以告诉我下一首想听什么。'
}

// Recognition/synthesis live in a separate, injectable adapter. No fetch, media recorder,
// persistence or background listening; cancellation invalidates all pending speech callbacks.
export function useStudioVoice({ speech, program, submit, available = () => true }) {
  const speechDraft = ref(''), realtimeStage = ref('off'), realtimeMessage = ref(''), voiceResetKey = ref(0)
  let token = 0, bookmark = null, kind = null

  function cancelDictation() {
    if (kind !== 'dictation') return
    ++token; kind = null; speech.cancel()
  }
  function startDictation() {
    if (!available() || kind || program.phase.value === 'preparing') return
    speechDraft.value = ''
    const turn = ++token; kind = 'dictation'
    const started = speech.start({singleTurn: false, onEnd: ({text, reason, draft}) => {
      if (turn !== token || kind !== 'dictation') return
      kind = null
      if (reason === 'no-final' && available()) speechDraft.value = draft || ''
      if (available() && reason === 'complete' && text.trim()) submit(text)
    }})
    if (!started && token === turn && kind === 'dictation') kind = null
  }
  function stopDictation() { if (kind === 'dictation') speech.stop() }

  function startLive() {
    if (realtimeStage.value !== 'off' || !available() || program.phase.value === 'preparing') return
    cancelDictation(); speechDraft.value = ''
    const { episode, currentNode, isPlaying, pause } = program
    bookmark = { episode: episode.value?.id, node: currentNode.value?.id, playing: isPlaying.value }
    if (bookmark.playing) pause()
    realtimeStage.value = 'waiting'; realtimeMessage.value = ''
    listen()
  }
  function listen() {
    if (realtimeStage.value !== 'waiting' || !available()) return
    if (!speech.supported.value) {
      realtimeMessage.value = '此浏览器不支持语音识别，你可以切换键盘继续对话。'; return
    }
    speechDraft.value = ''
    const turn = ++token; kind = 'live'
    realtimeStage.value = 'listening'
    const started = speech.start({singleTurn: true, onEnd: ({text, reason, draft}) => {
      if (turn !== token || kind !== 'live') return
      kind = null
      if (!available()) { endLive(); return }
      if (reason === 'complete' && text.trim()) { answer(text, true); return }
      if (reason === 'no-final') speechDraft.value = draft || ''
      // No self-retrying permission prompts or silence loops.
      realtimeStage.value = 'waiting'
      realtimeMessage.value = speech.error.value || '这轮没有听清。可以再开麦，也可以用键盘继续。'
    }})
    if (!started && token === turn && kind === 'live') {
      kind = null; realtimeStage.value = 'waiting'
      realtimeMessage.value = speech.error.value || '麦克风暂时不可用，可以切换键盘继续对话。'
    }
  }
  async function answer(input, aloud) {
    const text = String(input || '').trim().slice(0,240)
    if (!text || realtimeStage.value === 'off' || !available()) return
    const turn = ++token; speechDraft.value = ''
    kind = null; speech.cancel(); speech.cancelSpeech()
    realtimeStage.value = 'responding'
    const reply = sampleTurn(text,program)
    realtimeMessage.value = reply
    if (!aloud) { realtimeStage.value = 'waiting'; return }
    realtimeStage.value = 'speaking'
    let played = false
    try { played = await speech.speak(reply) } catch { /* visible text is always available */ }
    if (token !== turn || realtimeStage.value !== 'speaking') return
    realtimeStage.value = 'waiting'
    if (played && available()) listen()
    else realtimeMessage.value = reply + '（本轮未能朗读，可用文字继续或再开麦。）'
  }
  function liveKeyboard() {
    if (realtimeStage.value === 'off') return
    ++token; kind = null; speech.cancel(); speech.cancelSpeech(); realtimeStage.value = 'waiting'
  }
  function endLive({resume = true} = {}) {
    if (realtimeStage.value === 'off') return
    const snapshot = bookmark; bookmark = null; speechDraft.value = ''
    ++token; kind = null; speech.cancel(); speech.cancelSpeech()
    realtimeStage.value = 'off'; realtimeMessage.value = ''; voiceResetKey.value++
    if (resume && snapshot?.playing && !program.isPlaying.value
      && program.episode.value?.id === snapshot.episode && program.currentNode.value?.id === snapshot.node) program.play()
  }
  function cancelAll(options) {
    speechDraft.value = ''
    if (realtimeStage.value !== 'off') endLive(options)
    else { cancelDictation(); speech.cancel(); voiceResetKey.value++ }
  }
  return {realtimeStage,realtimeMessage,speechDraft,voiceResetKey,startDictation,stopDictation,cancelDictation,
    startLive,listen,answer,liveKeyboard,endLive,cancelAll}
}
