// Adapters for known upstreams; no URLs, headers, or provider credentials from clients.
import { parseRoute, fetchMusic } from '../radio-every-day/server/provider.mjs'
export class Problem extends Error {
  constructor(status,code,message){super(message);this.status=status;this.code=code}
}
export const clean=(v,n=200)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n):''
export const https=(v)=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash ? u : null}catch{return null}}
// Fish defaults to its paid model for missing or unknown wire values. Never forward a configurable model header.
const FREE_FISH_MODEL='s3-pro-free'
const mediaHosts=['music.126.net','music.163.com','qqmusic.qq.com','gtimg.cn','kugou.com','kugou.net']
export function mediaURL(v,env={}){
 const u=https(v);if(!u||u.port||/^(localhost|\d+\.)|:/.test(u.hostname)||/[?&](?:apikey|api_key|authorization)=/i.test(v))return null
 const allowed=env.MEDIA_HOST_SUFFIXES?env.MEDIA_HOST_SUFFIXES.split(',').map(s=>s.toLowerCase().trim()).filter(s=>/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(s)):mediaHosts
 return allowed.some(h=>u.hostname===h||u.hostname.endsWith('.'+h))?u.href:null
}
export async function bytes(res,limit){
 if(!res.ok || !res.body || Number(res.headers.get('content-length'))>limit)throw Error('upstream')
 const data=[];let n=0;for await (const chunk of res.body){n+=chunk.byteLength;if(n>limit)throw Error('upstream');data.push(Buffer.from(chunk))}
 if(!n)throw Error('empty');return Buffer.concat(data)
}
export function makeProviders(env,fetchImpl,{spend,signal}){
 const call=async(url,options={},timeout=14000,max=200000)=>{
  const res=await fetchImpl(url,{...options,signal:AbortSignal.any([AbortSignal.timeout(timeout),signal]),redirect:'error'})
  return bytes(res,max)
 }
 const modelEnabled=Boolean(env.LLM_BASE_URL&&env.LLM_MODEL&&env.LLM_API_KEY)
 const fishModelAllowed=env.FISH_MODEL===undefined||env.FISH_MODEL===FREE_FISH_MODEL
 const fishEnabled=Boolean(fishModelAllowed&&env.FISH_AUDIO_KEY&&env.PUBLIC_BASE_URL)
 const musicEnabled=Boolean(env.CHKSZ_API_KEY)
 function guard(){if(signal.aborted)throw Error('deadline');spend()}
 const json=async(url,opts,timeout,max)=>JSON.parse((await call(url,opts,timeout,max)).toString('utf8'))
 async function model(messages,structured=true){
  if(!modelEnabled)throw Error('not_configured')
  guard();const base=https(env.LLM_BASE_URL)
  const url=new URL(base.href.replace(/\/$/,'')+'/chat/completions')
  const d=await json(url,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+env.LLM_API_KEY},body:JSON.stringify({model:env.LLM_MODEL,messages,max_tokens:structured?650:180,temperature:.6})},18000,100000)
  const v=d?.choices?.[0]?.message?.content;if(typeof v!=='string'||v.length>7000)throw Error('invalid_model')
  return structured?JSON.parse(v.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,'')):clean(v,420)
 }
 async function news(cache,now){
  const today=beijingDay(now); if(cache.value&&now<cache.next)return cache.value
  if(now<cache.next)return null
  if(cache.pending)return cache.pending
  cache.pending=(async()=>{try{
   const hdr={'accept':'application/json','accept-encoding':'gzip, br','user-agent':'RadioEveryDay/1.0 (private audio client)'};if(cache.etag)hdr['if-none-match']=cache.etag
   const r=await fetchImpl('https://aihot.news/api/v1/dailies/latest',{headers:hdr,redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(7000),signal])})
   if(r.status===304&&cache.value){cache.next=nextDailyCheck(now);return cache.value}
   const j=JSON.parse((await bytes(r,300000)).toString());const report=j?.report;const date=report?.date
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today)throw Error('news')
   const stories=(report.sections||[]).flatMap(s=>Array.isArray(s?.items)?s.items:[]).concat(report.flashes||[]).filter(x=>x&&clean(x.title))
   const lead=clean(report.lead?.title,90)
   const links=stories.map(s=>({title:clean(s.title,90),url:https(s.links?.original)?.href??https(s.links?.aihot)?.href})).filter(s=>s.url).slice(0,3)
   if(https(report.links?.aihot))links.push({title:'AIHOT 日报 · '+date,url:https(report.links.aihot).href})
   if(!links.length||(!lead&&!stories.length))throw Error('news')
   cache.value={date,lead:lead||clean(stories[0]?.title,90),stories:stories.slice(0,3).map(s=>({title:clean(s.title,85),summary:clean(s.summary,160)})),links}
   cache.etag=r.headers.get('etag');cache.next=nextDailyCheck(now);return cache.value
  }catch{cache.next=now+15*60000;return cache.value||null}finally{cache.pending=null}})()
  return cache.pending
 }
 async function fish(text){
  if(!fishEnabled)throw Error('not_configured');guard()
  const buf=await call('https://api.fish.audio/v1/tts',{method:'POST',headers:{authorization:'Bearer '+env.FISH_AUDIO_KEY,'content-type':'application/json',model:FREE_FISH_MODEL},body:JSON.stringify({text:clean(text,360),reference_id:env.FISH_VOICE_ID?.trim()||undefined,format:'mp3',mp3_bitrate:128,latency:'normal'})},23000,2_000_000)
  if(buf.length<32||!(buf.toString('ascii',0,3)==='ID3'||(buf[0]===255&&(buf[1]&224)===224)))throw Error('not_mp3')
  return buf
 }
 async function song(keyword){
  if(!musicEnabled)throw Error('not_configured')
  const provider=env.MUSIC_PROVIDER||'netease'
  if(!['netease','qq','kugou'].includes(provider))throw Error('bad_provider')
  const run=async(route,params)=>{guard();return JSON.parse(await fetchMusic(parseRoute('/api/music/'+provider+'/'+route+'?'+new URLSearchParams(params)),{apiKey:env.CHKSZ_API_KEY,fetchImpl,signal:AbortSignal.any([AbortSignal.timeout(7500),signal]),maxBytes:250000}))}
  const list=await run('search',{keyword,limit:1});const item=(list.data||list.list)?.[0];if(!item)throw Error('no_match')
  const id=provider==='qq'?{mid:item.mid}:{id:item.id}
  const d=await run('track',{...id,...(provider==='netease'?{level:'exhigh'}:{size:'320k'})})
  const track=provider==='netease'?d.data:d,audio=mediaURL(track.url,env)
  if(!audio||!clean(track.name))throw Error('invalid_media')
  const artist=track.artist||track.singer||item.artists||item.singer
  let durationMs=0
  const interval=/^(\d{1,3}):(\d{2})$/.exec(track.interval??'')
  if(interval)durationMs=1000*(+interval[1]*60 + +interval[2])
  return {kind:'song',title:clean(track.name,90),artist:clean(artist,90)||'音乐人',audio,text:'',durationMs}
 }
 return {model,fish,news,song,modelEnabled,fishEnabled,fishModelAllowed,musicEnabled}
}
export function beijingDay(time){return new Date(time+8*3600000).toISOString().slice(0,10)}
function nextDailyCheck(now){const rollover=Date.parse(beijingDay(now)+'T08:05:00+08:00');return now<rollover?rollover:rollover+86400000}
