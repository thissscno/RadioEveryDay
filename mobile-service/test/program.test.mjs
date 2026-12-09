import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {makeProgram} from '../program.mjs'
import {makeServer} from '../index.mjs'
import {mediaURL} from '../providers.mjs'
const templates=Object.fromEntries(['daily','commute','quiet','chat'].map(k=>[k,JSON.parse(readFileSync(new URL('../../mobile/assets/program/'+k+'.json',import.meta.url)))]))
const j=(data)=>Response.json(data)
const noFetch=()=>{throw Error('unexpected network request')}
const base=()=>mkdtempSync(join(tmpdir(),'radio-service-test-'))
function config(t,extra={}){
 const tmp=base();t.after(()=>rmSync(tmp,{recursive:true,force:true}));return {ENABLE_PROVIDERS:'1',DAILY_PROVIDER_CALL_LIMIT:'100',BUDGET_FILE:join(tmp,'budget.json'),MOBILE_ACCESS_TOKEN:'local-test-access-token-'.repeat(2),LLM_BASE_URL:'https://llm.example/v1',LLM_MODEL:'test',LLM_API_KEY:'unusable-model-test-token',FISH_AUDIO_KEY:'unusable-fish-test-token',FISH_VOICE_ID:'test-voice',PUBLIC_BASE_URL:'https://radio.example',ENABLE_AIHOT:'1',...extra}
}
const stamp=Date.parse('2026-10-22T10:00:00+08:00')
function mock(log=[],opts={}){
 return async (url,o)=>{
  const u=new URL(url);log.push({u,o});assert.equal(o.redirect,'error')
  if(u.hostname==='aihot.news')return j({report:{date:'2026-10-21',lead:{title:'测试标题'},sections:[{items:[{title:'有出处的标题',summary:'来源提供的摘要',links:{original:'https://paper.example/item'}}]}],links:{aihot:'https://aihot.news/daily/2026-10-21'}}})
  if(u.hostname==='llm.example'){
   const body=JSON.parse(o.body),plan={title:'夜班车',opening:'欢迎来到测试节目。',tracks:[{title:opts.external?'测试单曲':'慢月',artist:opts.external?'项目音乐人':'Radio EveryDay · 原创器乐',intro:'听听这段轻盈的旋律。'}]}
   return j({choices:[{message:{content:opts.invalid?'bad json':body.max_tokens>180?JSON.stringify(plan):'我在听。'}}]})
  }
  if(u.hostname==='api.fish.audio'){
   assert.equal(u.pathname,'/v1/tts');assert.equal(o.method,'POST')
   const headers=new Headers(o.headers),body=JSON.parse(o.body)
   assert.equal(headers.get('authorization'),'Bearer unusable-fish-test-token')
   assert.equal(headers.get('content-type'),'application/json')
   assert.equal(headers.get('model'),'s3-pro-free')
   assert.equal(body.latency,'normal');assert.equal(body.format,'mp3');assert.ok(!('model' in body))
   if(opts.defaultVoice)assert.ok(!('reference_id' in body));else assert.equal(body.reference_id,'test-voice')
   if(opts.fishStatus)return new Response(null,{status:opts.fishStatus})
   return opts.badMp3?new Response('Error from provider'):new Response(Buffer.concat([Buffer.from('ID3'),Buffer.alloc(512)]))
  }
  if(u.hostname==='api.chksz.com'){
   if(u.pathname==='/api/163_search')return j({code:200,data:[{id:42,name:'测试单曲',artists:'项目音乐人'}]})
   assert.equal(u.searchParams.get('id'),'42');return j({code:200,data:{name:'测试单曲',artist:'项目音乐人',url:'https://m801.music.126.net/a.mp3'}})
  }throw Error('unknown mock')
 }
}
test('assets: every fixture points to packaged audio with duration and complete truthful transcript',()=>{
 for(const ep of Object.values(templates)){
  assert.ok(ep.isDemo);assert.equal(ep.segments[0].kind,'host');assert.equal(ep.segments.at(-1).kind,'host');assert.equal(ep.segments.filter(s=>s.kind==='song').length,3)
  for(const s of ep.segments){
   assert.match(s.audio,/^asset:assets\/audio\/[a-z-]+\.mp3$/);assert.ok(s.durationMs>2000)
   assert.ok(existsSync(new URL('../../mobile/'+s.audio.slice(6),import.meta.url)))
   if(s.kind==='host')assert.ok(s.text.length>=8)
  }
 }
})
test('no provider calls when disabled even if credentials exist; chat scene selection, no fabricated weather',async()=>{
 let calls=0;const api=makeProgram({CHKSZ_API_KEY:'test'},()=>{calls++;return noFetch()})
 assert.equal((await api.episode({mode:'daily'})).isDemo,true)
 assert.equal((await api.episode({mode:'scene',scene:'深夜独处'})).title,'深夜独处')
 assert.equal((await api.episode({mode:'chat',prompt:'想听安静一点'})).segments[1].title,'慢月')
 assert.match((await api.chat({message:'明天会下雨吗？'})).reply,/没有接入实时天气/)
 assert.equal(calls,0)
})
test('current prefix immutable, forged client segments ignored, exclusions persist, only changes future',async()=>{
 const api=makeProgram({},noFetch);const a=await api.episode({mode:'scene',scene:'下班路上'}),id=a.segments[1].id
 const b=await api.adjust({episode:{...a,segments:[{audio:'http://127.0.0.1:233'}]},currentSegmentId:id,prompt:'不要慢月，放点安静的'})
 assert.deepEqual(b.segments.slice(0,2),a.segments.slice(0,2));assert.ok(b.segments.slice(2).every(s=>s.title!=='慢月'));assert.equal(b.segments.at(-1).kind,'host')
 const c=await api.adjust({episode:b,currentSegmentId:id,prompt:'再慢一点'});assert.ok(c.segments.slice(2).every(s=>s.title!=='慢月'))
 await assert.rejects(api.adjust({episode:{id:'forged'},currentSegmentId:id,prompt:'x'}),e=>e.status===409)
})
test('only controlled HTTPS transport and explicit private billing configuration',()=>{
 assert.throws(()=>makeProgram({ENABLE_PROVIDERS:'1'}))
 assert.throws(()=>makeProgram({ENABLE_PROVIDERS:'1',MOBILE_ACCESS_TOKEN:'a'.repeat(32)}))
 for(const s of ['http://m.music.126.net/file','https://music.126.net.evil.example/a','https://john@music.126.net/a','https://127.0.0.1/a','https://music.126.net/a?apikey=X'])assert.equal(mediaURL(s),null)
 assert.ok(mediaURL('https://m801.music.126.net/song'))
})
test('daily uses checked publication date and source, caches shared provider work, models never supply media URLs',async t=>{
 const calls=[],env=config(t),api=makeProgram(env,mock(calls),{now:()=>stamp})
 const [a,b]=await Promise.all([api.episode({mode:'daily'}),api.episode({mode:'daily'})])
 assert.equal(calls.filter(c=>c.u.hostname==='llm.example').length,1);assert.equal(calls.filter(c=>c.u.hostname==='aihot.news').length,1)
 assert.equal(a.isDemo,false);assert.equal(a.title,'AI 日报 · 2026-10-21');assert.match(a.notice,/不是今天/)
 assert.equal(a.sources[0].url,'https://paper.example/item');assert.notEqual(a.id,b.id)
 const id=a.segments[0].audio.match(/([\w-]+)\.mp3$/)[1];assert.equal(api.getClip(id).subarray(0,3).toString(),'ID3')
 assert.ok(!JSON.stringify(a).includes(env.FISH_AUDIO_KEY))
})
test('authorized catalog response and Fish adapter end-to-end with provider fixtures',async t=>{
 const calls=[],env=config(t,{CHKSZ_API_KEY:'unusable-music-test-token'}),api=makeProgram(env,mock(calls,{external:true}))
 const a=await api.episode({mode:'scene',scene:'通勤'});assert.equal(a.isDemo,false)
 assert.equal(a.segments.find(s=>s.kind==='song').audio,'https://m801.music.126.net/a.mp3')
 assert.equal(calls.filter(c=>c.u.hostname==='api.chksz.com').length,2)
 assert.ok(!JSON.stringify(a).includes(env.CHKSZ_API_KEY))
})
test('bad model output and unreadable Fish response degrade honestly; no blanket retry',async t=>{
 for(const opts of [{invalid:true},{badMp3:true}]){
  const calls=[],api=makeProgram(config(t),mock(calls,opts))
  const a=await api.episode({mode:'chat',prompt:'晚安'});assert.ok(a.isDemo);assert.match(a.notice,/离线/)
  assert.ok(calls.filter(x=>x.u.hostname==='llm.example').length<=1)
 }
})
test('reserved upstream budget persists across restarts and never triggers requests above cap',async t=>{
 const calls=[],env=config(t,{DAILY_PROVIDER_CALL_LIMIT:'1'})
 assert.equal((await makeProgram(env,mock(calls)).chat({message:'你好'})).isDemo,false)
 assert.equal((await makeProgram(env,mock(calls)).chat({message:'你好'})).isDemo,true)
 assert.equal(calls.length,1)
})
test('server entrypoint: auth, bad JSON, allowlist, health, media byte ranges and bounded input',async t=>{
 const env=config(t),s=makeServer(env,mock());await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r))})
 const origin='http://127.0.0.1:'+s.address().port,headers={'content-type':'application/json',authorization:'Bearer '+env.MOBILE_ACCESS_TOKEN}
 const post=(path,body,h=headers)=>fetch(origin+path,{method:'POST',headers:h,body:JSON.stringify(body)})
 assert.equal((await (await fetch(origin+'/v1/health')).json()).mode,'configured')
 assert.equal((await post('/v1/episodes',{mode:'scene'},{})).status,401)
 assert.equal((await post('/v1/arbitrary',{})).status,404)
 assert.equal((await post('/v1/episodes',{mode:'unknown'})).status,400)
 assert.equal((await post('/v1/chat',{message:'a'.repeat(50000)})).status,413)
 const ep=await (await post('/v1/episodes',{mode:'scene',scene:'夜晚'})).json(),p=new URL(ep.segments[0].audio).pathname
 const res=await fetch(origin+p,{headers:{Range:'bytes=0-2'}});assert.equal(res.status,206);assert.equal(await res.text(),'ID3')
 assert.equal((await fetch(origin+p,{method:'HEAD'})).status,200)
 assert.equal((await fetch(origin+p,{headers:{Range:'bytes=9999-10000'}})).status,416)
})
test('hard exclusions parse negative clause separately from positive follow-up',async()=>{
 const api=makeProgram({},noFetch),e=await api.episode({mode:'chat',prompt:'想听电台'})
 const next=await api.adjust({episode:{id:e.id},currentSegmentId:e.segments[0].id,prompt:'不要慢月，想听沿途'})
 const future=next.segments.filter(s=>s.kind==='song').map(s=>s.title)
 assert.ok(!future.includes('慢月'));assert.ok(future.includes('沿途'))
})
test('QQ and Kugou use ID from search results, not user/external URL, with requested native quality',async t=>{
 for(const provider of ['qq','kugou']){
  const log=[],env=config(t,{MUSIC_PROVIDER:provider,CHKSZ_API_KEY:'unusable-music-test-token'}),other=mock(log,{external:true})
  const routes=[]
  const fetchImpl=async(url,opt)=>{const u=new URL(url);if(u.hostname!=='api.chksz.com')return other(url,opt)
   assert.equal(u.pathname,'/api/'+provider+'_music');routes.push(u)
   if(u.searchParams.has('msg'))return j({code:200,list:[{mid:'QQ123',id:'KG123',name:'测试单曲',singer:'项目音乐人'}]})
   assert.equal(u.searchParams.get(provider==='qq'?'mid':'id'),provider==='qq'?'QQ123':'KG123')
   assert.equal(u.searchParams.get('size'),'320k')
   return j({code:200,name:'测试单曲',singer:'项目音乐人',url:provider==='qq'?'https://ws.stream.qqmusic.qq.com/song.mp3':'https://music.kugou.com/song.mp3',interval:'2:50'})
  }
  const ep=await makeProgram(env,fetchImpl).episode({mode:'scene',scene:'通勤'})
  assert.equal(routes.length,2);assert.equal(ep.segments.find(x=>x.kind==='song').durationMs,170000)
 }
})

// Use the production HTTP handler over loopback, mocking only outbound provider transport.
async function requestEpisode(t,env,fetchImpl){
 const server=makeServer(env,fetchImpl);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve))})
 const response=await fetch('http://127.0.0.1:'+server.address().port+'/v1/episodes',{
  method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+env.MOBILE_ACCESS_TOKEN},
  body:JSON.stringify({mode:'scene',scene:'通勤',model:'s3-pro',latency:'low',reference_id:'client-voice'})
 })
 assert.equal(response.status,200);return response.json()
}
test('HTTP: omitted or exact free model always sends free header, normal latency and server-only voice selection',async t=>{
 for(const extra of [{},{FISH_MODEL:'s3-pro-free',FISH_VOICE_ID:''}]){
  const calls=[],env=config(t,extra)
  const ep=await requestEpisode(t,env,mock(calls,{defaultVoice:!env.FISH_VOICE_ID}))
  assert.equal(ep.isDemo,false);assert.equal(calls.filter(x=>x.u.hostname==='api.fish.audio').length,2)
 }
})
test('HTTP: explicit paid, unknown, whitespace and empty model values stop the episode before any upstream call',async t=>{
 for(const FISH_MODEL of ['s3-pro','typo','s3-pro-free ','']){
  const calls=[],env=config(t,{FISH_MODEL}),ep=await requestEpisode(t,env,mock(calls))
  assert.equal(calls.length,0);assert.equal(existsSync(env.BUDGET_FILE),false)
  assert.equal(ep.isDemo,true);assert.match(ep.notice,/仅允许 s3-pro-free/);assert.ok(ep.segments.every(s=>s.audio.startsWith('asset:')))
 }
})
test('HTTP: rejected free synthesis returns offline fixture without retry or paid fallback',async t=>{
 const calls=[],env=config(t),ep=await requestEpisode(t,env,mock(calls,{fishStatus:429}))
 assert.equal(ep.isDemo,true);assert.match(ep.notice,/离线/);assert.ok(ep.segments.every(s=>s.audio.startsWith('asset:')))
 const synths=calls.filter(x=>x.u.hostname==='api.fish.audio')
 assert.equal(synths.length,2) // one opening and one introduction, different texts
 assert.equal(new Set(synths.map(x=>JSON.parse(x.o.body).text)).size,2)
 assert.ok(synths.every(x=>new Headers(x.o.headers).get('model')==='s3-pro-free'))
})
