import {createServer} from 'node:http'
import {createHash,timingSafeEqual} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {makeProgram} from './program.mjs'
import {Problem} from './providers.mjs'
const hash=s=>createHash('sha256').update(s).digest()
const error=(s,c,m)=>{throw new Problem(s,c,m)}
const common={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}
async function read(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))error(415,'invalid_type','请提交 JSON。')
 const limit=48*1024
 if(Number(req.headers['content-length'])>limit)error(413,'too_large','数据过大。')
 const out=[];let n=0;for await(const c of req){n+=c.length;if(n>limit)error(413,'too_large','数据过大。');out.push(c)}
 let d;try{d=JSON.parse(Buffer.concat(out).toString('utf8'))}catch{}
 if(!d||typeof d!=='object'||Array.isArray(d))error(400,'invalid_json','JSON 无效。')
 return d
}
function serveClip(req,res,buf){
 if(!buf)error(404,'missing_clip','音频已过期，请重新生成节目。')
 let first=0,last=buf.length-1,code=200,h={...common,'content-type':'audio/mpeg','accept-ranges':'bytes'}
 if(req.headers.range){
  const r=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
  if(!r||(!r[1]&&!r[2]))return res.writeHead(416,{...h,'content-range':'bytes */'+buf.length}).end()
  first=r[1]?Number(r[1]):Math.max(0,buf.length-Number(r[2]));last=r[1]&&r[2]?Math.min(Number(r[2]),last):last
  if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||first<0||last<first||first>=buf.length)return res.writeHead(416,{...h,'content-range':'bytes */'+buf.length}).end()
  code=206;h['content-range']='bytes '+first+'-'+last+'/'+buf.length
 }
 res.writeHead(code,{...h,'content-length':last-first+1});res.end(req.method==='HEAD'?undefined:buf.subarray(first,last+1))
}
export function makeServer(env=process.env,fetchImpl=fetch){
 const api=makeProgram(env,fetchImpl),windows=new Map();let concurrent=0
 const json=(res,n,data)=>{const body=JSON.stringify(data);res.writeHead(n,{...common,'content-type':'application/json; charset=utf-8','content-length':Buffer.byteLength(body)});res.end(body)}
 const srv=createServer({requestTimeout:20000,headersTimeout:12000,maxHeaderSize:8192},async(req,res)=>{
  const cancel=new AbortController(),onClose=()=>{if(!res.writableEnded)cancel.abort()}
  res.once('close',onClose);let lease=false
  try{
   const path=req.url??''
   if(path==='/v1/health'&&req.method==='GET')return json(res,200,{ok:true,version:1,mode:api.live?'configured':'demo'})
   const clip=/^\/v1\/audio\/([A-Za-z0-9_-]{27})\.mp3$/.exec(path)
   if(clip&&['GET','HEAD'].includes(req.method))return serveClip(req,res,api.getClip(clip[1]))
   const map={'/v1/episodes':'episode','/v1/adjust':'adjust','/v1/chat':'chat'}
   if(!Object.hasOwn(map,path))error(404,'not_found','接口不存在。')
   if(req.method!=='POST'){res.setHeader('allow','POST');error(405,'method','请求方式不正确。')}
   if(env.MOBILE_ACCESS_TOKEN){
    const a=req.headers.authorization||'';if(!timingSafeEqual(hash(a),hash('Bearer '+env.MOBILE_ACCESS_TOKEN)))error(401,'unauthorized','服务认证失败。')
   }
   const now=Date.now(),ip=req.socket.remoteAddress||'local'
   for(const [k,v] of windows)if(v.until<=now)windows.delete(k)
   if(!windows.has(ip)){if(windows.size>=2048)error(429,'busy','服务繁忙。');windows.set(ip,{until:now+60000,n:0})}
   if(++windows.get(ip).n>24||concurrent>=4){res.setHeader('retry-after','60');error(429,'busy','稍后再试。')}
   concurrent++;lease=true
   const data=await read(req),signal=AbortSignal.any([cancel.signal,AbortSignal.timeout(59000)])
   const result=await api[map[path]](data,signal)
   if(!res.destroyed)json(res,200,result)
  }catch(e){if(!res.headersSent&&!res.destroyed)json(res,e instanceof Problem?e.status:500,{error:{code:e instanceof Problem?e.code:'server_error',message:e instanceof Problem?e.message:'节目服务暂时不可用。'}})}
  finally{if(lease)concurrent--;res.off('close',onClose)}
 })
 srv.keepAliveTimeout=5000;srv.maxRequestsPerSocket=100
 return srv
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||8787)
 if(!['127.0.0.1','localhost','::1'].includes(host)&&(!process.env.MOBILE_ACCESS_TOKEN||process.env.MOBILE_ACCESS_TOKEN.length<32))throw Error('Non-loopback bind requires a strong MOBILE_ACCESS_TOKEN.')
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT')
 makeServer().listen(port,host,()=>console.log('RadioEveryDay service ready ('+(process.env.ENABLE_PROVIDERS==='1'?'configured':'demo')+').'))
}
