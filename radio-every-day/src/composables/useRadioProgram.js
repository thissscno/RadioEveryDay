import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useDemoTransport } from './useDemoTransport.js'
import { createProgram, defaultTaste, parseTaste, chooseSong, replaceTrack, programNodes, permitted, knownTrack } from '../data/radioPrograms.js'

// The UI consumes the same node/episode model whether it was chosen via news,
// scene, search or conversation. Only this clock advances the preview playlist.
export function useRadioProgram({
  clock, wait = (fn, ms) => setTimeout(fn, ms), cancel = id => clearTimeout(id),
  storage, prepareMs = 360, adjustMs = 680,
} = {}) {
  const episode = shallowRef(null), phase = ref('idle'), at = ref(-1)
  const emptyAdjustment = () => ({status:'idle',message:'',targetUnitId:null})
  const adjustment = shallowRef(emptyAdjustment())
  const nodes = computed(() => programNodes(episode.value))
  const currentNode = computed(() => at.value < 0 ? null : nodes.value[at.value] || null)
  const nextNodes = computed(() => {
    if (!currentNode.value || phase.value === 'ended') return []
    const later = nodes.value.filter(n => n.unitIndex > currentNode.value.unitIndex &&
      (n.type === 'song' || n.role === 'outro'))
    return later.slice(0,2)
  })
  let prepareTimer=null, adjustTimer=null, epoch=0, revision=0, taste=defaultTaste()
  function invalidate() {
    epoch++; revision++
    if (prepareTimer !== null) cancel(prepareTimer)
    if (adjustTimer !== null) cancel(adjustTimer)
    prepareTimer=adjustTimer=null
    adjustment.value=emptyAdjustment()
  }
  const transport = useDemoTransport(0, () => advance(true), clock)
  const {isPlaying,currentTime,currentTimeFormatted,durationFormatted,progress} = transport

  const active = () => phase.value === 'host' || phase.value === 'song'
  function announce(status, message, targetUnitId=null) { adjustment.value={status,message,targetUnitId} }

  // Store only catalog IDs + a position in a public fixture, never a message,
  // inferred mood, generated prose, conversation title, or upstream media URL.
  const key='radio-every-day:sample-episode:v1'
  let saved = {}
  try { if (storage === undefined) storage=globalThis.localStorage; const value=JSON.parse(storage?.getItem(key) || '{}')
    if (value && typeof value === 'object' && !Array.isArray(value)) saved=value
  } catch { storage=null }
  const canSave = ep => ep && (ep.kind === 'daily' || ep.kind === 'scene')
  function remember() {
    const ep=episode.value
    if (!active() || !canSave(ep)) return
    const s = {trackIds:ep.units.map(u=>u.track.id), position:currentNode.value?.id,
      elapsed:Math.max(0,currentTime.value), kind:ep.kind, sceneId:ep.sceneId || ''}
    saved={ ...saved, last:ep.id,[ep.id]:s }
    try {storage?.setItem(key, JSON.stringify(saved))} catch { /* storage is best effort */ }
  }
  function forgetLast(ep) {
    if (canSave(ep)) delete saved[ep.id]
    delete saved.last
    try { storage?.setItem(key,JSON.stringify(saved)) } catch { /* unavailable */ }
  }
  function restoreEpisode(ep) {
    const s=canSave(ep) && saved[ep.id]
    if (!s || !Array.isArray(s.trackIds) || s.trackIds.length!==ep.units.length || !Number.isFinite(s.elapsed)) return null
    const tracks=s.trackIds.map(id=>knownTrack({id}))
    if (tracks.some(t=>!t)) return null
    const restored={...ep,units:ep.units.map((u,i)=>u.track.id===tracks[i].id?u:replaceTrack(u,tracks[i],'neutral',ep.kind==='daily'))}
    const index=programNodes(restored).findIndex(n=>n.id===s.position)
    return index < 0 ? null : {ep:restored,index,elapsed:s.elapsed}
  }
  function enter(index, playing) {
    const n=nodes.value[index]
    if (!n) {
      transport.select(0); at.value=-1; phase.value='ended'
      if (adjustTimer!==null) cancel(adjustTimer)
      adjustTimer=null; revision++; forgetLast(episode.value)
      return
    }
    at.value=index; phase.value=n.type; transport.select(n.duration,playing)
    if (adjustment.value.status==='updated' && adjustment.value.targetUnitId===n.unitId) adjustment.value=emptyAdjustment()
    remember()
  }
  function advance(playing) { if (active()) enter(at.value+1,playing) }
  function start(kind, payload, options={}) {
    if (!['daily','scene','chat'].includes(kind)) return
    remember(); invalidate(); transport.select(0)
    taste=kind==='chat' && typeof payload==='string'?parseTaste(defaultTaste(),payload,null):defaultTaste()
    const ep=createProgram(kind,payload,taste)
    if (!ep.units.length) { episode.value=null; at.value=-1; phase.value='idle'; announce('deferred','样曲中没有合适的选曲，换一种偏好试试。'); return }
    const restored=options.fresh ? null : restoreEpisode(ep)
    episode.value=restored?.ep || ep; at.value=-1; phase.value='preparing'
    if (!canSave(ep)) forgetLast(null)
    const id=epoch
    prepareTimer=wait(() => {
      if (id!==epoch) return
      prepareTimer=null; enter(restored?.index ?? 0,true)
      if (restored && currentNode.value) { transport.seek(restored.elapsed/currentNode.value.duration); remember() }
    },prepareMs)
  }
  function replay() {
    if (!episode.value) return
    invalidate(); enter(0,true)
  }
  function play() { if (phase.value==='ended') replay(); else if (active()) transport.play() }
  function pause() { if (active()) {transport.pause(); remember()} }
  function toggle() { if (isPlaying.value) pause(); else play() }
  function seek(ratio) { if (active()) { transport.seek(ratio); remember() } }
  function next() {
    if (!active()) return
    const n=currentNode.value
    if (n.role==='outro') { enter(nodes.value.length,false); return }
    // Skip the whole unit (including its song if currently on host narration).
    const target=nodes.value.findIndex(node=>node.type==='host' && node.unitIndex>n.unitIndex)
    enter(target>=0 ? target : nodes.value.length,isPlaying.value)
  }
  function previous() {
    if (!active()) return
    const n=currentNode.value
    if (n.type==='song' && currentTime.value>3) {seek(0);return}
    enter(Math.max(0,at.value-1),isPlaying.value)
  }
  function skipIntro() {
    if (phase.value!=='host') return
    advance(isPlaying.value)
  }
  function futureIndex() {
    const node=currentNode.value
    return node && active() && node.unitIndex+1 < episode.value.units.length ? node.unitIndex+1 : -1
  }
  function enforceExclusions() {
    const ep=episode.value, from=futureIndex()
    if (from<0 || !ep.units.slice(from).some(u=>!permitted(u.track,taste))) return
    const units=[...ep.units]
    for (let j=from;j<units.length;j++) {
      if (permitted(units[j].track,taste)) continue
      const alternative=chooseSong({...taste,songId:''},units.filter((u,k)=>k!==j).map(u=>u.track.id))
      if (!alternative) { units.splice(j);break }
      units[j]=replaceTrack(units[j],alternative,taste.mood,ep.kind==='daily')
    }
    // Hard exclusions apply now, even if the user immediately presses Next before
    // the simulated planning job has completed. This leaves the active unit alone.
    episode.value={...ep,units}
    remember()
  }
  function adjust(explicit) {
    const ep=episode.value, i=futureIndex()
    if (adjustTimer!==null) cancel(adjustTimer)
    adjustTimer=null; const rev=++revision, startEpoch=epoch
    if (i<0) {announce('deferred','已经是本期最后一段。收尾后再开一期，不打断现在。');return}
    const target=ep.units[i].id
    announce('pending','正在调整下一首与串词…',target)
    adjustTimer=wait(()=> {
      if (revision!==rev || epoch!==startEpoch) return
      adjustTimer=null
      // If playback crossed the intended boundary, never rewrite the on-air unit.
      // Apply instead at the first still-unplayed whole unit, if any.
      const updated=episode.value, index=futureIndex()
      if (!updated || index<0) { announce('deferred','本期已经进入最后一段，这次调整没有打断播放。'); return }
      const units=[...updated.units], original=units[index]
      const used=units.filter((u,j)=>j!==index).map(u=>u.track.id)
      const track=explicit && permitted(explicit,taste) ? explicit : chooseSong(taste,used,original.track.id)
      if (!track) {
        // Every available sample is excluded. Do not play a known hard exclusion.
        episode.value={...updated,units:units.slice(0,index)}
        announce('deferred','剩余样曲都不符合要求，这首之后进入收尾。')
        remember(); return
      }
      units[index]=replaceTrack(original,track,taste.mood,updated.kind==='daily')
      for(let j=index+1;j<units.length;j++) {
        if (permitted(units[j].track,taste)) continue
        const substitute=chooseSong({...taste,songId:''},units.filter((u,k)=>k!==j).map(u=>u.track.id))
        if (substitute) units[j]=replaceTrack(units[j],substitute,taste.mood,updated.kind==='daily')
      }
      episode.value={...updated,units}
      // Only the unplayed branch is replaced, the clock is intentionally untouched.
      announce('updated','下一首已更新为《'+track.name+'》',original.id)
      remember()
    },adjustMs)
  }
  function chat(input) {
    const text=String(input || '').trim().slice(0,240)
    if(!text) return
    if(phase.value==='idle' || phase.value==='ended') {start('chat',text,{fresh:true});return}
    if(phase.value==='preparing') {announce('deferred','正在准备开场，开播后就可以调整下一首。');return}
    taste=parseTaste({...taste,songId:''},text,currentNode.value?.track)
    enforceExclusions()
    adjust(null)
  }
  function selectTrack(input) {
    const track=knownTrack(input)
    if(!track) return
    if(phase.value==='idle' || phase.value==='ended' || phase.value==='preparing') {start('chat',track,{fresh:true});return}
    adjust(track)
  }
  function openUnit(unitId) {
    const index=nodes.value.findIndex(n=>n.type==='host' && n.unitId===unitId)
    if(index>=0 && active()) enter(index,isPlaying.value)
  }
  // Non-destructive mount: an interrupted public programme can reappear at the
  // last saved cue, always paused. No autoplay and no paid/network operations.
  const savedLast=saved.last && saved[saved.last]
  if(savedLast && (savedLast.kind==='daily' || savedLast.kind==='scene')) {
    const ep=createProgram(savedLast.kind,savedLast.sceneId)
    const restored=ep.id===saved.last && restoreEpisode(ep)
    if(restored) {
      episode.value=restored.ep; enter(restored.index,false)
      transport.seek(restored.elapsed/currentNode.value.duration)
      remember()
    }
  }
  watch(()=>Math.floor(currentTime.value/5),remember)
  globalThis.addEventListener?.('pagehide',remember)
  onScopeDispose(()=>{remember();invalidate();globalThis.removeEventListener?.('pagehide',remember)})
  return {episode,currentNode,nextNodes,nodes,phase,adjustment,isPlaying,currentTime,currentTimeFormatted,durationFormatted,progress,
    start,chat,selectTrack,play,pause,toggle,seek,next,previous,skipIntro,replay,openUnit}
}
