import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'
import {fork,STARTS} from '../src/road.ts'
import {clamp} from '../src/dynamics.ts'
import {createSim} from '../src/sim.ts'

// A repeatable right turn from Downtown Avenue onto Quay Avenue. The normal
// fleet is active. Only pedals and steering go into the browser worker.
function connectorInputs(){
  const sim=createSim(43)
  sim.travel(13885,10)
  const inputs=[]
  for(let tick=1;tick<=1800;tick++){
    const {player:p}=sim.read(),split=fork(p.s,p.route)
    const centre=p.route===10 ? 11+(split?.route===12?split.offset*.72:0) : 7.3
    const steer=clamp((centre-p.d)*.20+p.yaw*2.65,-.73,.73)
    const throttle=clamp(.09+(11-p.speed)*.23,0,1)
    const brake=clamp((p.speed-12)*.21,0,1)
    const command={analog:true,handbrake:false,steer,throttle,brake}
    inputs.push(command)
    sim.step({...command,model:0,tick})
    assert.equal(p.impact,0)
  }
  assert.equal(sim.read().player.route,12)
  return inputs
}

const browser=await chromium.launch({channel:'chrome',args:['--force-high-performance-gpu']})
const out='artifacts/drive-map'
await mkdir(out,{recursive:true})
try{
  const errors=[]
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
  await page.goto((process.env.ORIGIN||'http://127.0.0.1:4187')+'/?test=frames&car=wing&quality=high&gpu=dedicated&start=13885&route=10')
  await page.waitForFunction(()=>!document.querySelector('#drive').disabled,null,{timeout:90000})
  await page.keyboard.press('m')
  const entries=page.locator('#startList button')
  assert.equal(await entries.count(),STARTS.length)
  for(const [width,height] of [[1440,900],[1024,768],[768,768],[390,840],[1440,900]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(180)
    const bounds=await page.locator('#atlas').boundingBox()
    assert(bounds.width<=width && bounds.height<=height)
    const list=await page.locator('#startList').boundingBox()
    const selected=await page.locator('#startList [aria-pressed=true]').boundingBox()
    assert(selected.y>=list.y && selected.y+selected.height<=list.y+list.height,
      'Selected start is outside the list at '+width+' × '+height)
    await page.screenshot({path:out+'/map-'+width+'.jpg',quality:94})
  }
  await entries.filter({hasText:'Downtown Avenue'}).click()
  await page.click('#mapZoom')
  await page.screenshot({path:out+'/zoom.jpg',quality:94})
  await page.keyboard.press('Escape')
  await page.waitForSelector('#atlas',{state:'hidden'})
  assert.equal(await page.evaluate(()=>driveTest.state().frame.player.route),10)
  assert.equal(await page.evaluate(()=>driveTest.state().audio),'suspended')
  await page.evaluate(inputs=>driveTest.queueTape(1,inputs),connectorInputs())
  const record=process.env.SAVE_TURN==='1'
  if(record)await page.evaluate(async()=>{
    await driveTest.prepareAudio()
    const stream=document.querySelector('#road').captureStream(60)
    stream.addTrack(driveTest.audioTrack())
    const parts=[],recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9,opus',videoBitsPerSecond:18000000})
    recorder.ondataavailable=e=>parts.push(e.data)
    recorder.onstop=()=>{
      const link=document.createElement('a')
      link.download='quay.webm'
      link.href=URL.createObjectURL(new Blob(parts,{type:'video/webm'}))
      link.click()
    }
    window.finishTurn=()=>recorder.stop()
    recorder.start(1000)
  })
  await page.click('#drive')
  await page.waitForFunction(()=>driveTest.state().audio==='running')
  for(const [tick,expected] of [[780,10],[1160,10],[1470,12],[1770,12]]){
    await page.waitForFunction(t=>driveTest.state().frame.tick>=t,tick)
    const state=await page.evaluate(()=>driveTest.state().frame.player)
    console.log('Quay turn',tick,state.route,state.s,state.d,state.impact)
    assert.equal(state.route,expected)
    assert.equal(state.impact,0)
    if(!record)await page.screenshot({path:out+'/turn-'+tick+'.jpg',quality:94})
  }
  if(record){
    const download=page.waitForEvent('download')
    await page.evaluate(()=>window.finishTurn())
    await (await download).saveAs(out+'/quay.webm')
  }
  await page.keyboard.press('Escape')
  await page.waitForSelector('#drive')
  await page.waitForFunction(()=>driveTest.state().audio==='suspended')
  // Each trip starts via the visible map, then uses normal keyboard controls
  // and the real simulation worker. No teleporting inside a running drive.
  for(const name of ['Downtown Avenue','Marina Boulevard','Quay Avenue','Mountain Link','West Headland']){
    const expected=STARTS.find(s=>s.name===name)
    await page.keyboard.press('m')
    await entries.filter({hasText:name}).click()
    await page.click('#applyStart')
    await page.waitForFunction(({s,route})=>{
      const p=driveTest.state().frame.player
      return p.route===route && Math.abs(p.s-s)<1
    },expected)
    const tick=await page.evaluate(()=>driveTest.state().frame.tick)
    await page.click('#drive')
    await page.keyboard.down('w')
    await page.waitForFunction(t=>driveTest.state().frame.tick>=t,tick+145)
    await page.keyboard.up('w')
    await page.waitForFunction(t=>driveTest.state().frame.tick>=t,tick+285)
    const result=await page.evaluate(()=>{
      const state=driveTest.state()
      const {s,d,speed,route,impact}=state.frame.player
      return {s,d,speed,route,impact,traffic:state.frame.traffic.filter(a=>a.route===route).length,playing:state.playing}
    })
    console.log(name,result)
    assert(result.playing && result.s>expected.s+1 && result.route===expected.route && result.impact===0)
    await page.screenshot({path:out+'/'+name+'.jpg',quality:94})
    await page.keyboard.press('Escape')
    await page.waitForSelector('#drive')
    await page.waitForFunction(()=>driveTest.state().audio==='suspended')
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
if(process.env.SAVE_TURN==='1'){
  // Omit the initial garage-to-drive transition and align the variable-rate
  // canvas capture to a playback clock before trimming the audio and video.
  execFileSync('ffmpeg',['-v','error','-i',out+'/quay.webm','-ss','2','-vf','fps=60','-c:v','libx264','-preset','fast',
    '-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart','-y',out+'/quay.mp4'])
}
