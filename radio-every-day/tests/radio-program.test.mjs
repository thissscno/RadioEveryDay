import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope } from 'vue'
import { useRadioProgram } from '../src/composables/useRadioProgram.js'
import { createProgram, defaultTaste, parseTaste } from '../src/data/radioPrograms.js'

function fixture(t, storage=null) {
  let ms=0, serial=1, last, radio
  const pending=new Map(), ticks=new Map(), scope=effectScope()
  scope.run(()=>radio=useRadioProgram({storage,
    wait:fn=>{last=fn;pending.set(++serial,fn);return serial},cancel:id=>pending.delete(id),
    clock:{now:()=>ms,tickEvery:fn=>{ticks.set(++serial,fn);return serial},stopTicks:id=>ticks.delete(id)}}))
  t.after(()=>scope.stop())
  return {radio,pending,scope,ticks,stale:()=>last,
    settle(){for(const [id,fn] of [...pending]) {pending.delete(id);fn()}},
    advance(sec){ms+=sec*1000;for(const fn of [...ticks.values()])fn()}}
}

test('the same transport handles news, scenes and chats: no autoplay, full episode, no implicit next show', t=>{
  for(const [kind,arg] of [['daily',null],['scene','night'],['chat','累但不想听太丧']]) {
    const f=fixture(t), p=f.radio
    assert.equal(p.phase.value,'idle');assert.equal(p.isPlaying.value,false)
    if(kind==='chat')p.chat(arg);else p.start(kind,arg)
    assert.equal(p.phase.value,'preparing');assert.equal(p.isPlaying.value,false)
    f.settle(); assert.equal(p.episode.value.kind,kind);assert.equal(p.currentNode.value.role,'opening')
    const sequence=[]
    while(p.phase.value!=='ended' && sequence.length<8) {
      const n=p.currentNode.value;sequence.push(n.role)
      f.advance(n.duration+1)
    }
    assert.deepEqual(sequence,['opening','song','intro','song','intro','song','outro'])
    assert.equal(p.isPlaying.value,false);assert.equal(f.pending.size,0)
    p.toggle(); assert.equal(p.currentNode.value.role,'opening')
  }
})

test('skip narration and next have distinct meanings, even when paused and at ending',t=>{
  const f=fixture(t),p=f.radio;p.start('daily');f.settle()
  p.pause();p.skipIntro(); assert.equal(p.currentNode.value.track.name,'晴天');assert.equal(p.phase.value,'song')
  assert.equal(p.isPlaying.value,false)
  p.previous(); assert.equal(p.currentNode.value.role,'opening')
  p.next(); assert.equal(p.currentNode.value.role,'intro');assert.equal(p.currentNode.value.unitIndex,1)
  p.skipIntro();p.seek(.5);assert.equal(p.currentTime.value,15)
  p.previous();assert.equal(p.phase.value,'song');assert.equal(p.currentTime.value,0)
  p.next();p.next();assert.equal(p.currentNode.value.role,'outro')
  p.skipIntro();assert.equal(p.phase.value,'ended')
})

test('rapid chat merges constraints, updates only future content and cancels stale callbacks',t=>{
  const f=fixture(t),p=f.radio;p.start('daily');f.settle();p.skipIntro();f.advance(7)
  const before=p.currentNode.value
  p.chat('别放周杰伦'); const late=f.stale()
  p.chat('再安静一点');assert.equal(p.adjustment.value.status,'pending')
  late();assert.equal(p.adjustment.value.status,'pending')
  f.settle()
  assert.deepEqual(p.currentNode.value,before);assert.equal(p.currentTime.value,7);assert.equal(p.isPlaying.value,true)
  assert.equal(p.adjustment.value.status,'updated')
  assert.ok(p.episode.value.units.slice(1).every(u=>u.track.artist!=='周杰伦'))
  assert.notEqual(p.episode.value.units[1].track.id,'demo-4')
  assert.ok(p.episode.value.units[1].host.text.includes(p.episode.value.units[1].track.name))
  assert.equal(createProgram('daily').units[1].track.id,'demo-4')
  p.chat('提神一点');const oldJob=f.stale()
  p.start('scene','night');oldJob();f.settle()
  assert.equal(p.episode.value.title,'深夜独处');assert.equal(p.adjustment.value.status,'idle')
})

test('late replan cannot modify on-air unit; a final-song message never extends the show',t=>{
  const f=fixture(t),p=f.radio;p.start('scene','night');f.settle();p.skipIntro()
  p.chat('要开心的');p.next()
  const current=p.currentNode.value; f.settle();assert.deepEqual(p.currentNode.value,current)
  p.next();p.skipIntro();p.chat('安静点')
  assert.equal(p.episode.value.units.length,3);assert.equal(p.adjustment.value.status,'deferred')
  p.next();assert.equal(p.currentNode.value.role,'outro')
})

test('manual selection seeds an idle episode or replaces the next item without restarting transport',t=>{
  const f=fixture(t),p=f.radio;p.selectTrack({id:'demo-3'});f.settle()
  assert.equal(p.episode.value.kind,'chat');assert.equal(p.episode.value.units[0].track.name,'十年')
  p.skipIntro(); f.advance(4)
  p.selectTrack({id:'demo-4'}); f.settle()
  assert.equal(p.episode.value.units[1].track.name,'旅行的意义'); assert.equal(p.currentTime.value,4)
  assert.equal(p.currentNode.value.track.name,'十年')
})

test('same-device public episode restores paused; private messages and conversation episodes are not persisted', t=>{
  let data='';const storage={getItem:()=>data,setItem:(_,s)=>{data=s}}
  const f=fixture(t,storage),p=f.radio
  p.start('daily');f.settle();p.skipIntro();p.chat('我刚加完班，想听轻快的');f.settle();p.seek(.4);p.pause()
  assert.ok(!data.includes('加完班'));assert.ok(!data.includes('轻快'))
  const next=fixture(t,storage);assert.equal(next.radio.phase.value,'song')
  assert.equal(next.radio.isPlaying.value,false);assert.equal(next.radio.currentTime.value,12)
  next.radio.start('chat','这是一句私人话');next.settle()
  assert.ok(!data.includes('私人'));assert.ok(!JSON.parse(data).last)
  const fresh=fixture(t,storage);assert.equal(fresh.radio.phase.value,'idle')
})

test('hard exclusions are enforced immediately, soft mood understands negative phrasing', t=>{
  assert.equal(parseTaste(defaultTaste(),'今天有点累，但不想听太丧的',null).mood,'bright')
  const f=fixture(t),p=f.radio;p.start('daily');f.settle();p.skipIntro()
  p.chat('别再放陈绮贞');assert.ok(p.episode.value.units.slice(1).every(u=>u.track.artist!=='陈绮贞'))
  p.next();assert.notEqual(p.currentNode.value.track.artist,'陈绮贞')
})
