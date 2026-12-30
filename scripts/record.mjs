import {chromium} from 'playwright'
import {mkdir} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const integrated=process.env.DEFAULT_GPU==='1'
const browser=await chromium.launch({channel:'chrome',headless:true,args:integrated?[]:['--force-high-performance-gpu']})
let trim
const errors=[]
const selected=process.env.CAR==='911'
const lead=integrated?19:4
const raw=integrated?'artifacts/drive-intel.webm':'artifacts/drive.webm'
const output=integrated?'artifacts/Saltline-Intel.mp4':selected?'artifacts/Saltline-911.mp4':'artifacts/Saltline.mp4'
try{
  const page=await browser.newPage({viewport:integrated?{width:1280,height:800}:{width:1440,height:900},acceptDownloads:true})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await mkdir('artifacts',{recursive:true})
  await page.goto((process.env.ORIGIN||'http://127.0.0.1:4173')+ (selected?'/?test=frames&car=911':'/?test'))
  await page.waitForFunction(()=>!document.querySelector('#drive').disabled,{},{timeout:65000})
  if(integrated)assert.equal(await page.evaluate(()=>driveTest.vendor),'intel')
  if(integrated)await page.evaluate(()=>driveTest.prepareAudio())
  else{
    await page.click('#drive')
    await page.waitForFunction(()=>driveTest.state().audio==='running'&&driveTest.state().frame.tick>=120)
  }
  const download=page.waitForEvent('download',{timeout:60000})
  const run=await page.evaluate(async ({integrated,lead,selected})=>{
    const stream=document.querySelector('#road').captureStream(60)
    stream.addTrack(driveTest.audioTrack())
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9,opus',videoBitsPerSecond:16500000})
    const parts=[]
    recorder.ondataavailable=event=>parts.push(event.data)
    const done=new Promise((resolve,reject)=>{
      recorder.onstop=resolve
      recorder.onerror=reject
    })
    // The worker commits car selection on tick 1. During a paused warm-up
    // its initial player pose still describes the default sedan.
    const schedule=selected?[
      [0,'W',1],[2.5,'D',1],[3.41,'D',0],[3.5,'C',1],[3.58,'C',0],
      [5.25,'A',1],[5.4,'W',0],[5.86,'A',0],[7.58,'C',1],[7.65,'C',0],
      [8.64,'A',1],[9.32,'A',0],[9.57,'C',1],[9.64,'C',0],[10.63,'W',1]
    ]:[
      [0,'W',1],[2.5,'D',1],[3.26,'D',0],[3.35,'C',1],[3.43,'C',0],
      [5.4,'W',0],[5.8,'A',1],[6.48,'A',0],[7.58,'C',1],[7.65,'C',0],
      [9.57,'C',1],[9.64,'C',0],[9.91,'A',1],[10.57,'A',0],[10.63,'W',1]
    ]
    // Intel's encoder sometimes drops the initial several seconds. Warm it
    // using only the paused renderer, then start the ordinary 120 Hz drive.
    let t=0,peakKmh=0,impact=0
    recorder.start(1000)
    const startAt=performance.now()
    if(integrated){
      const previewMs=(lead-5)*1000
      for(const [s,mode] of [[32,0],[248,1],[358,2],[482,0]])await driveTest.inspect(s,mode)
      while(performance.now()-startAt<previewMs)await driveTest.inspect(32,0)
      // Queue only driving inputs. Camera buttons stay in the presentation.
      // This preserves the steering pulses when frame intervals vary.
      const motion=schedule.filter(([,key])=>key!=='C')
      const keys={A:0,D:0,W:0}
      const inputs=Array.from({length:1500},(_,tick)=>{
        while(motion.length && Math.round(motion[0][0]*120)<=tick){
          const [,key,value]=motion.shift()
          keys[key]=value
        }
        return {throttle:keys.W,steer:keys.D-keys.A,brake:0,handbrake:false,analog:false}
      })
      driveTest.queueTape(600,inputs)
      document.querySelector('#drive').click()
    }
    const trimSeconds=(performance.now()-startAt)/1000+(integrated?5:4)
    const start=driveTest.state().frame.tick+(integrated?600:480)
    driveTest.clear()
    while(t<12.2){
      const {frame,playing}=driveTest.state()
      if(!playing)throw Error('Drive interrupted')
      t=(frame.tick-start)/120
      while(schedule.length && schedule[0][0]<=t) {
        const [,letter,pressed]=schedule.shift()
        if(integrated && letter!=='C')continue
        window.dispatchEvent(new KeyboardEvent(pressed?'keydown':'keyup',{code:'Key'+letter}))
      }
      impact=Math.max(impact,frame.player.impact)
      peakKmh=Math.max(peakKmh,frame.player.speed*3.6)
      await new Promise(requestAnimationFrame)
    }
    recorder.stop()
    await done
    const a=document.createElement('a')
    a.download='drive.webm'
    a.href=URL.createObjectURL(new Blob(parts,{type:'video/webm'}))
    a.click()
    return {model:driveTest.state().frame.player.model,trimSeconds,start,elapsed:t,peakKmh,impact,position:driveTest.state().frame.player.s,chunks:parts.length,frames:driveTest.ms.length,
      hitches:driveTest.ms.filter(d=>d>85).map(v=>Math.round(v)).slice(0,20)}
  },{integrated,lead,selected})
  await (await download).saveAs(raw)
  console.log(run)
  trim=run.trimSeconds
  assert(!errors.length,errors.join('\n'))
  assert.equal(run.model,selected?2:0)
  assert(run.peakKmh>135&&run.chunks>5)
  if(integrated && selected)assert.equal(run.impact,0,'Collision during the recorded pass')
}finally{await browser.close()}

const timestamps=execFileSync('ffprobe',['-v','error','-select_streams','v','-show_entries','packet=pts_time',
  '-of','json',raw],{encoding:'utf8'})
const frames=JSON.parse(timestamps).packets.map(p=>Number(p.pts_time)).filter(t=>t>=trim)
const maxFrameGapMs=Math.round(1000*Math.max(...frames.slice(1).map((t,i)=>t-frames[i])))
console.log({sourceFrames:frames.length,maxFrameGapMs})
assert(frames.length>240&&frames[0]<trim+.2&&maxFrameGapMs<240,'Recording dropped too many frames')
execFileSync('ffmpeg',['-v','error','-i',raw,'-ss',String(trim),'-vf','fps=60','-c:v','libx264',
  '-preset','fast','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart','-y',
  output],{stdio:'inherit'})
