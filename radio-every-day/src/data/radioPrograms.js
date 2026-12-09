// Local editorial fixtures only: no AI requests, stream lookup, audio files or fabricated breaking news.
import { demoStation } from './demoTracks.js'

export const dailyProgram = {
  id: 'daily-pilot-01', date: '2026-12-09', title: '当机器开始听见',
  subtitle: '编辑样刊 · 非实时 AIHOT 日报',
  highlights: ['把声音写成文字，机器在听什么？', '从一句描述到一段音乐', '为什么有人把语音识别放回自己的设备'],
}
export const scenePrograms = [
  { id: 'commute', title: '下班路上', subtitle: '把工作的节奏留在门口' },
  { id: 'night', title: '深夜独处', subtitle: '留一盏灯，让声音轻一点' },
]
const catalog = [
  ...demoStation.tracks,
  { id: 'demo-5', name: '稻香', artist: '周杰伦', album: '魔杰座' },
  { id: 'demo-6', name: '蓝莲花', artist: '许巍', album: '时光·漫步' },
  { id: 'demo-7', name: '温柔', artist: '五月天', album: '爱情万岁' },
  { id: 'demo-8', name: '红豆', artist: '王菲', album: '唱游' },
  { id: 'demo-9', name: '倔强', artist: '五月天', album: '神的孩子都在跳舞' },
]
const song = id => catalog.find(t => t.id === id)
const songId = n => 'demo-' + n
const byMood = { calm: [4,8,7,3,2,1,5,6,9], bright: [5,1,6,2,9,7,4,8,3], drive: [9,6,5,1,2,7,4,8,3], neutral: [6,2,5,4,7,1,8,9,3] }
const dailyLinks = [
  { label: '背景资料 · OpenAI Whisper 项目', url: 'https://github.com/openai/whisper' },
  { label: '背景资料 · Meta AudioCraft 项目', url: 'https://github.com/facebookresearch/audiocraft' },
  { label: '背景资料 · whisper.cpp 项目', url: 'https://github.com/ggml-org/whisper.cpp' },
]
const dailyTexts = [
  '欢迎收听这期编辑样刊。先想想咖啡馆里的声音：我们能在嘈杂中听清一句话，语音识别也在做类似的事。先让《晴天》把声音接过去。',
  '刚才聊的是机器听音乐。反过来，如果先给一句描述，让机器试着作曲呢？AudioCraft 就是这样一组工具。把问题留一会儿，听《旅行的意义》。',
  '最后看一个小转折：有的语音识别工具可以在自己的设备上运行，录音不一定非要交给远端。说到这里，留一段《稻香》给你。',
]
const sceneCopy = {
  commute: [
    '下班了。先不急着复盘今天，看看窗外最远的那盏灯。第一首《稻香》，把步子慢慢调回自己的速度。',
    '过了这一站，肩膀可以放下来了。《蓝莲花》适合把视线从手机上抬起来，往远处看看。',
    '快到家了，今晚的最后一段不用赶时间。把《七里香》留给拐进家门前的那条路。',
  ],
  night: [
    '夜里好。不用填满每一段安静，也不用想好要聊什么。第一首是陈绮贞的《旅行的意义》。',
    '把灯调暗一点吧。这一段让王菲的《红豆》接着唱，今晚不急着把念头说完。',
    '最后留一首《温柔》。如果你正准备关灯，就让这一期陪你走到这里。',
  ],
}
export const knownTrack = input => catalog.find(t => t.id === input?.id || (t.name === input?.name && t.artist === input?.artist))
export const defaultTaste = () => ({ mood: 'neutral', avoidArtists: [], avoidIds: [], artist: '', songId: '' })

// A deliberately small local command grammar, not an LLM. Preserve prior hard
// exclusions and combine separate requests; never persist the words of a conversation.
export function parseTaste(previous, input, currentTrack) {
  const value = String(input || '').trim().slice(0, 240)
  const taste = { ...previous, avoidArtists: [...previous.avoidArtists], avoidIds: [...previous.avoidIds] }
  for (const clause of value.split(/[，。；、,;！!？?\n]/).filter(Boolean)) {
    if (/不(?:想|要)?(?:听)?(?:太|那么)?(?:丧|伤感|安静|慢)/.test(clause)) taste.mood = 'bright'
    else if (/安静|夜|舒缓|累|慢|轻柔|平静|放松|治愈|温柔点|轻一点/.test(clause)) taste.mood = 'calm'
    else if (/跑步|运动|燃|带劲|有劲|振奋|摇滚|提神/.test(clause)) taste.mood = 'drive'
    else if (/轻快|欢快|开心|阳光|快乐|不想太丧|明快|活泼/.test(clause)) taste.mood = 'bright'

    // Confine a negation to its requested artist/track phrase instead of
    // treating “别太丧，想听周杰伦” as a request to remove 周杰伦.
    for (const artist of [...new Set(catalog.map(t => t.artist))]) if (clause.includes(artist)) {
      const preceding = clause.slice(0, clause.indexOf(artist))
      if (/(?:别|不要|不想|不喜欢|不)(?:再|要)?(?:听|放|播)?\s*$/.test(preceding)) taste.avoidArtists.push(artist)
      else taste.artist = artist
    }
    for (const track of catalog) if (clause.includes(track.name)) {
      const preceding = clause.slice(0, clause.indexOf(track.name))
      if (/(?:别|不要|不想|不喜欢|不)(?:再|要)?(?:听|放|播)?[《\s]*$/.test(preceding)) taste.avoidIds.push(track.id)
      else if (clause.includes('《' + track.name + '》') || /听|放|点播|来首/.test(preceding)) taste.songId = track.id
    }
    if (currentTrack && /(?:别|不想|不要)(?:再)?(?:听|放|播)?(?:这[个位名]?歌手|[他她]的歌)/.test(clause)) taste.avoidArtists.push(currentTrack.artist)
    if (currentTrack && /(?:别|不想|不要)(?:再)?(?:听|放|播)?这首/.test(clause)) taste.avoidIds.push(currentTrack.id)
  }
  taste.avoidArtists = [...new Set(taste.avoidArtists)]
  taste.avoidIds = [...new Set(taste.avoidIds)]
  return taste
}
export const permitted = (track, taste) => !!track && !taste.avoidArtists.includes(track.artist) && !taste.avoidIds.includes(track.id)
export function chooseSong(taste, used = [], oldId = '') {
  const candidates = byMood[taste.mood].map(n => song(songId(n))).filter(t => permitted(t, taste))
  const explicit = candidates.find(t => t.id === taste.songId)
  if (explicit) return explicit
  const fresh = candidates.filter(t => !used.includes(t.id) && t.id !== oldId)
  return fresh.find(t => t.artist === taste.artist) || fresh[0] ||
    candidates.find(t => t.id !== oldId && t.artist === taste.artist) || candidates.find(t => t.id !== oldId) || candidates[0]
}
function newUnit(i, track, title, text, sources = []) {
  return { id: 'unit-' + (i + 1), track, host: { title, text, sources } }
}
function hostCopy(track, mood, opening = false) {
  const lines = { calm: '这一段把音量放轻，把话也说慢一点。', bright: '这一段换一束亮一点的声音，不让心情一直往下沉。', drive: '跟着节拍把步子放开，我们往前走。', neutral: '收到你的点播，我们把接下来的位置留出来。' }
  return (opening ? '这里是你的对话电台。' : '') + lines[mood] + '接下来是' + track.artist + '的《' + track.name + '》。'
}
export function replaceTrack(unit, track, mood, preserveSource = false) {
  // Retain referenced news only if we also retain its source-backed segment text.
  // A generic replan must not attach an unrelated article to an invented claim.
  const title = '下一段 · ' + track.name
  if (preserveSource && unit.host.sources.length) {
    const lead = unit.host.sourceLead ?? unit.host.text.slice(0, unit.host.text.replace(/[。？！]$/, '').lastIndexOf('。')+1)
    return { ...unit, track, host: { ...unit.host, sourceLead:lead, text: lead + hostCopy(track, mood) } }
  }
  return { ...unit, track, host: { title, text: hostCopy(track, mood), sources: [] } }
}
export function createProgram(kind, payload, taste = defaultTaste()) {
  if (kind === 'daily') return { id: 'daily:' + dailyProgram.date, kind, title: dailyProgram.title, subtitle: dailyProgram.subtitle,
    units: [1,4,5].map((n,i) => newUnit(i, song(songId(n)), dailyProgram.highlights[i], dailyTexts[i], [dailyLinks[i]])) }
  if (kind === 'scene') {
    const scene = scenePrograms.find(s => s.id === payload) || scenePrograms[0]
    return { id: 'scene:' + scene.id, sceneId: scene.id, kind, ...{title:scene.title,subtitle:scene.subtitle},
      units: (scene.id === 'night' ? [4,8,7] : [5,6,2]).map((n,i) => newUnit(i, song(songId(n)), [scene.title + ' · 开场','把下一段留给你','今晚的最后一首'][i], sceneCopy[scene.id][i])) }
  }
  let chosen = []; const seed = knownTrack(payload)
  for (let i=0;i<3;i++) {
    const pick = i===0 && seed ? seed : chooseSong({...taste, songId:i===0?taste.songId:''}, chosen.map(t=>t.id))
    if (pick) chosen.push(pick)
  }
  return { id:'chat:session', kind:'chat', title:seed ? '从《' + seed.name + '》开始' : ({calm:'今天，慢半拍',bright:'给心情一点亮色',drive:'往前走的节拍',neutral:'此刻，为你点播'}[taste.mood]), subtitle:'你的对话电台 · 选曲样例',
    units: chosen.map((track,i)=>newUnit(i,track,i===0?'收到，开始这期节目':'下一段 · '+track.name,hostCopy(track,taste.mood,i===0))) }
}
export function programNodes(episode) {
  if (!episode) return []
  return [...episode.units.flatMap((u, i) => {
    const base = { unitId:u.id, unitIndex:i, track:u.track, sources:[] }
    return [
      { ...base, id:u.id+':host', type:'host', role:i===0?'opening':'intro', duration: i===0?12:10, subtitle:'主播串场', ...u.host },
      { ...base, id:u.id+':song', type:'song', role:'song', title:u.track.name, subtitle:u.track.artist+' · '+u.track.album, duration:30, text:'' },
    ]
  }), { id:'outro', type:'host', role:'outro', unitId:null, unitIndex:episode.units.length,
    title:'收尾 · 下次再见', subtitle:episode.title, text:'今天的最后一个音符停在这里。谢谢你留了一段时间给这期电台，下次再听。', track:null, sources:[], duration:8 }]
}
