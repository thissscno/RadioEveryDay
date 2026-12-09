"""Rebuild the original Mandarin host + original synthesized music assets. No network or provider keys.
Requires Python 3, numpy, ffmpeg/ffprobe with libmp3lame, and espeak-ng with Mandarin data.
Set ESPEAK and ESPEAK_DATA_PARENT if espeak-ng isn't installed system-wide.
"""
import json, os, subprocess, tempfile
from pathlib import Path
from math import pi
import numpy as np

root=Path(__file__).resolve().parents[2]
audio=root/'mobile/assets/audio'; programs=root/'mobile/assets/program'
audio.mkdir(parents=True,exist_ok=True); programs.mkdir(parents=True,exist_ok=True)
host={
'daily':('电波来信','你好，欢迎收听每日电台。这是一档离线试听节目，不是今天的新闻。把手边的事情放一放，我们从一段轻盈的旋律开始。'),
'commute':('下班以后','欢迎回到每日电台。车窗外的灯一盏接一盏，今天剩下的这段路，不用赶。我们一起听点音乐。'),
'quiet':('慢下来','夜深了，欢迎来到每日电台。把音量放轻一点，今晚的第一段旋律，留给此刻的你。'),
'chat':('有话慢慢说','你好，我是你的电台搭档。想换个节奏，可以给我留言。眼下这首，我们先一起听完。'),
'keys':('下一站，微光','接下来是窗边微光。一点琴声，一点留白，给忙碌的耳朵一个靠窗的位置。'),
'path':('继续向前','下一首叫沿途。低音跟着脚步慢慢向前，听听旋律怎样从拐角走出来。'),
'moon':('夜色入场','这首叫慢月。把思绪搁在旁边，留意最后一个音，怎样在安静里慢慢落下。'),
'outro':('收听愉快','今天的节目到这里。谢谢你，把这一小段时间留给每日电台。下次见。')}
music={
'keys':('窗边微光',94,[60,64,67,71,69,67,64,62,65,69,72,69,67,64,62,60],[48,53,45,55]),
'path':('沿途',112,[62,65,69,67,65,64,62,57,60,64,67,69,67,65,62,60],[50,46,53,48]),
'moon':('慢月',72,[57,60,64,67,64,60,59,55,53,57,60,64,62,59,57,52],[45,41,48,43]),
'dawn':('慢慢天亮',83,[67,69,72,74,71,67,64,62,65,69,72,76,74,71,67,64],[48,45,53,55])}
rate=32000
def render(name,raw):
 p=subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','f32le','-ar',str(rate),'-ac','1','-i','pipe:0','-c:a','libmp3lame','-b:a','64k','-map_metadata','-1',str(audio/(name+'.mp3'))],input=raw.astype('<f4').tobytes(),check=True)
def pluck(freq,duration,tau,level):
 t=np.arange(int(duration*rate))/rate
 env=np.minimum(1,t/.012)*np.exp(-t/tau)*np.minimum(1,(duration-t)/.07)
 return level*env*(np.sin(2*pi*freq*t)+.32*np.sin(2*pi*2*freq*t)+.12*np.sin(2*pi*3*freq*t))
def hz(n): return 440*2**((n-69)/12)
def score(name,meta):
 _,bpm,melody,bass=meta; beat=60/bpm
 out=np.zeros(round((beat*32+1.5)*rate))
 def add(time,wave):
  start=int(rate*time); out[start:start+len(wave)]+=wave[:min(len(wave),len(out)-start)]
 for k in range(2):
  for i,note in enumerate(melody):
   p=(16*k+i)*beat
   # Small differences in phrasing between the two passes, not a repetitive test beep.
   w=pluck(hz(note+(12 if k==1 and i in [4,8] else 0)),beat*2,.36 if name=='path' else .61,.31 if i%4==0 else .24)
   add(p,w);add(p+.115,.115*w)
  for bar,n in enumerate(bass):
   for step,note in enumerate([n,n+7,n+12,n+7]):
    add((k*16+bar*4+step)*beat,pluck(hz(note),beat*2.4,.73,.16 if step==0 else .085))
 out[:320]*=np.linspace(0,1,320); out[-rate:]*=np.linspace(1,0,rate)
 render('music-'+name,out*.74/max(.74,np.max(abs(out))))
def speak(name,text):
 with tempfile.TemporaryDirectory() as tmp:
  wav=Path(tmp)/'voice.wav'
  args=[os.getenv('ESPEAK','espeak-ng')]
  if os.getenv('ESPEAK_DATA_PARENT'):args.append('--path='+os.getenv('ESPEAK_DATA_PARENT'))
  subprocess.run(args+['-v','cmn','-s','161','-p','43','-w',str(wav),text],check=True)
  subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),'-af','highpass=f=90,lowpass=f=6800,loudnorm=I=-18:LRA=9:TP=-2','-ar',str(rate),'-ac','1','-c:a','libmp3lame','-b:a','48k','-map_metadata','-1',str(audio/('host-'+name+'.mp3'))],check=True)
def item(kind,key,idx):
 title,text=host[key] if kind=='host' else (music[key][0],'')
 fname=('host-' if kind=='host' else 'music-')+key+'.mp3'
 d=subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(audio/fname)],text=True)
 return dict(id=f'{idx:02}-{kind}-{key}',kind=kind,title=title,artist='每日电台 · 合成示例主持' if kind=='host' else 'Radio EveryDay · 原创器乐',text=text,audio='asset:assets/audio/'+fname,durationMs=round(float(d)*1000))
def main():
 for k,meta in music.items():score(k,meta)
 for k,(_,text) in host.items():speak(k,text)
 for key,title,tracks in [('daily','今日电台 · 离线样刊',['dawn','keys','path']),('commute','下班路上',['path','keys','moon']),('quiet','深夜独处',['moon','keys','path']),('chat','你的点播室',['keys','path','moon'])]:
  q=[item('host',key,0)]
  for i,track in enumerate(tracks):
   if i:q.append(item('host',track,len(q)))
   q.append(item('song',track,len(q)))
  q.append(item('host','outro',len(q)))
  ep=dict(id='demo-'+key,title=title,mode=key if key in ('daily','chat') else 'scene',isDemo=True,notice='离线示例 · 主持为本地合成语音，音乐为原创器乐。'+('不是当日新闻。' if key=='daily' else ''),sources=[],segments=q)
  (programs/(key+'.json')).write_text(json.dumps(ep,indent=2,ensure_ascii=False)+'\n')
if __name__=='__main__': main()
