import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ref} from 'vue'
import {useStudioVoice} from '../src/composables/useStudioVoice.js'

function studio({playing = true, phase = 'song', supported = true, hasVoice = true} = {}) {
  const events = [], calls = [], spoken = [], submitted = [], planned = []
  let current = null, finish = null, visible = true
  const program = {
    episode:ref(phase === 'song' ? {id:'test', units:[{},{}]} : null),
    currentNode:ref(phase === 'song' ? {id:'a',unitIndex:0,track:{name:'晴天',artist:'周杰伦'}} : null),
    phase:ref(phase), isPlaying:ref(playing), adjustment:ref({}),
    play(){events.push('play'); program.isPlaying.value=true}, pause(){events.push('pause'); program.isPlaying.value=false},
    chat(text){planned.push(text)},
  }
  const speech = {supported:ref(supported),error:ref(''),
    start(args){ if (!supported || current) return false; events.push('listen'); current=args; calls.push(args); return true },
    stop(){ events.push('stop') }, cancel(){current=null}, cancelSpeech(){finish?.(false); finish=null},
    speak(text){ assert.equal(current,null); assert.equal(program.isPlaying.value,false)
      events.push('speak'); spoken.push(text); return hasVoice ? new Promise(resolve => {finish=resolve}) : Promise.resolve(false) }
  }
  const ui = useStudioVoice({speech,program,submit:t=>submitted.push(t),available:()=>visible})
  function result(text, reason = 'complete', draft = '') { const ended=current; current=null; ended.onEnd({text,reason,draft}) }
  return {ui,events,calls,spoken,submitted,planned,result,program,hide(){visible=false},finish(){finish?.(true)}}
}
test('mount is passive; both dictation gestures do not interrupt, submit one final and never synthesize', () => {
  for (const mode of ['hold','tap']) {
    const v=studio(); assert.deepEqual(v.events,[])
    v.ui.startDictation(mode); v.ui.stopDictation()
    assert.deepEqual(v.events,['listen','stop']); assert.equal(v.calls[0].singleTurn,false)
    v.result('后面想安静一点'); v.calls[0].onEnd({text:'晚到的结果',reason:'complete'})
    assert.deepEqual(v.submitted,['后面想安静一点']); assert.deepEqual(v.spoken,[]); assert.ok(v.program.isPlaying.value)
  }
})
test('cancelled/failed/hidden/interim-only ordinary dictation never sends late words; interim-only is editable', () => {
  const v=studio()
  v.ui.startDictation(); v.ui.cancelAll(); v.calls[0].onEnd({text:'忽略',reason:'complete'})
  v.ui.startDictation(); v.result('忽略','not-allowed')
  v.ui.startDictation(); v.result('','no-final','草稿'); assert.equal(v.ui.speechDraft.value,'草稿')
  v.ui.startDictation(); v.hide(); v.result('忽略'); assert.deepEqual(v.submitted,[])
})
test('live pauses exact transport, answers local metadata, then alternates one speaker at a time', async () => {
  const v=studio(); v.ui.startLive(); v.ui.startLive()
  assert.deepEqual(v.events,['pause','listen']); assert.equal(v.calls[0].singleTurn,true)
  v.result('这首是什么歌'); assert.equal(v.ui.realtimeStage.value,'speaking'); assert.match(v.spoken[0],/周杰伦.*晴天/); assert.deepEqual(v.planned,[])
  v.finish(); await Promise.resolve(); assert.deepEqual(v.events,['pause','listen','speak','listen'])
  v.result('下一首安静一点'); assert.deepEqual(v.planned,['下一首安静一点'])
  v.ui.endLive(); await Promise.resolve(); assert.ok(v.program.isPlaying.value); assert.equal(v.events.at(-1),'play'); assert.equal(v.calls.length,2)
})
test('idle show stays idle after live chat; paused or changed program does not restart', () => {
  const idle=studio({playing:false,phase:'idle'})
  idle.ui.startLive(); idle.result('帮我选一首歌'); assert.deepEqual(idle.planned,[]); idle.ui.endLive()
  assert.deepEqual(idle.events,['listen','speak'])
  const paused=studio({playing:false}); paused.ui.startLive(); paused.ui.endLive(); assert.deepEqual(paused.events,['listen'])
  const swapped=studio(); swapped.ui.startLive(); swapped.program.currentNode.value={id:'changed'}; swapped.ui.endLive()
  assert.deepEqual(swapped.events,['pause','listen'])
})
test('no relisten after denial, missing voice, keyboard, or late synthesis completion', async () => {
  const v=studio(); v.ui.startLive(); v.result('','not-allowed'); assert.equal(v.ui.realtimeStage.value,'waiting'); assert.equal(v.calls.length,1)
  v.ui.listen(); v.result('天气怎么样'); assert.match(v.spoken[0], /没有实时天气/)
  v.ui.liveKeyboard(); v.finish(); await Promise.resolve(); await v.ui.answer('你好',false)
  assert.equal(v.calls.length,2); assert.equal(v.spoken.length,1); assert.equal(v.ui.realtimeStage.value,'waiting')
  v.ui.listen(); v.ui.endLive(); v.calls.at(-1).onEnd({text:'迟来的回调',reason:'complete'}); assert.equal(v.spoken.length,1)
  const noVoice=studio({hasVoice:false}); noVoice.ui.startLive(); noVoice.result('嗨'); await Promise.resolve()
  assert.equal(noVoice.ui.realtimeStage.value,'waiting'); assert.equal(noVoice.calls.length,1); assert.match(noVoice.ui.realtimeMessage.value,/未能朗读/)
  const noMic=studio({supported:false}); noMic.ui.startLive(); assert.equal(noMic.calls.length,0)
  await noMic.ui.answer('天气',false); assert.match(noMic.ui.realtimeMessage.value,/没有实时天气/)
})
