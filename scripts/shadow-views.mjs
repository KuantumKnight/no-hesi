// Deterministic, lossless sun-on/off pairs. LIST_CASES does not need a browser.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {specs} from '../src/dynamics.ts'
import {trafficModels} from '../src/sim.ts'
import {TUNNEL,CROSSINGS} from '../src/road.ts'

const tick=240, station=155, lane=7.3, width=1280, height=800
const fixture=(id,car,cam,model=null,offset=0,s=station)=>({id,car,cam,model,offset,s})
const all=[
  ...specs.map(({id},i)=>fixture('player-'+id,i,-1)), // fixed oblique player view
  ...trafficModels.map(({id},i)=>fixture('traffic-'+id,0,2,i,12)), // fixed hood view
  fixture('control-empty',0,2), // identical framing without the nearby NPC
  fixture('control-far-npr',0,2,trafficModels.findIndex(m=>m.id==='npr'),55),
  fixture('control-tunnel',0,0,null,0,2360)
]
assert.equal(new Set(all.map(c=>c.id)).size,all.length)
assert.equal(specs.length,5);assert.equal(trafficModels.length,11)
assert(all.filter(c=>c.id.startsWith('traffic-')).every(c=>c.offset===12 && c.s===station && c.cam===2))
assert(all.every(c=>c.model===null || (c.model>=0 && c.model<trafficModels.length)))
assert(station+55<TUNNEL[0] && CROSSINGS.every(s=>Math.abs(s-station)>150))
assert(2360>TUNNEL[0]+24 && 2360<TUNNEL[1]-24)
const list=process.env.LIST_CASES==='1'
const selectors=(process.env.CASES || (list?'all':'player-wing,traffic-aventador,traffic-npr,control-empty,control-tunnel')).split(',').map(s=>s.trim())
for(const s of selectors)assert(s && (s==='all'||all.some(c=>c.id.startsWith(s))),'No matching fixture: '+s)
const cases=all.filter(c=>selectors.some(s=>s==='all'||c.id.startsWith(s)))
if(list){console.table(cases);process.exit(0)}

const shadowQuality=process.env.SHADOW_QUALITY || 'auto'
assert(['auto','fine','performance'].includes(shadowQuality),'Unknown shadow quality')
const quality=process.env.QUALITY || 'native'
assert(['native','low','high','medium'].includes(quality),'Unknown quality preset')
const label=process.argv[2]
assert(label && /^[\w-]+$/.test(label),'Supply a fresh run label, e.g. before-rtx')
const root=process.env.OUT_DIR || 'artifacts/shadow-views'
await mkdir(root,{recursive:true})
const out=join(root,label)
// Exclusive directory creation also rejects existing junctions/symlinks.
await mkdir(out)
const report={quality,requestedShadowQuality:shadowQuality,tick,width,height,requestedGPU:process.env.DEFAULT_GPU==='1'?'low-power':'high-performance',browser:null,
  adapter:null,backend:null,initial:null,cases:[],errors:[]}
let browser
try{
  const {chromium}=await import('playwright')
  browser=await chromium.launch({headless:process.env.HEADED!=='1',
    ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:process.env.DEFAULT_GPU==='1'?[]:['--force-high-performance-gpu']})
  report.browser=browser.version()
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text().slice(0,400))})
  const url=new URL(process.env.ORIGIN||'http://127.0.0.1:4173')
  url.searchParams.set('test','frames')
  url.searchParams.set('resolution','fixed')
  if(shadowQuality!=='auto')url.searchParams.set('shadowQuality',shadowQuality)
  url.searchParams.set('car',specs[cases[0].car].id)
  if(quality==='native')url.searchParams.set('quality','native')
  if(process.env.DEFAULT_GPU==='1')url.searchParams.set('gpu','integrated')
  await page.goto(url.href)
  const ready=async()=>{
    await page.waitForFunction(()=>document.querySelector('#drive')?.disabled===false || document.body.classList.contains('failed'),null,{timeout:120000})
    assert(!(await page.locator('#drive').isDisabled()),await page.locator('#status').textContent())
    assert.equal(await page.locator('#status').textContent(),'','Requested car/quality failed to load')
  }
  await ready()
  // inspect() hides the menu. Use the normal select change handlers even when
  // hidden, including their asynchronous model load; don't just change frame.model.
  const select=async(id,value)=>{
    if(await page.locator(id).inputValue()!==value){
      await page.locator(id).evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))},value)
      await ready()
      assert.equal(await page.locator(id).inputValue(),value)
    }
  }
  await select('#quality',quality)
  Object.assign(report,await page.evaluate(()=>({adapter:driveTest.adapter??null,backend:driveTest.backend,
    initial:driveTest.resolution(),pixels:[document.querySelector('#road').width,document.querySelector('#road').height]})))
  assert.deepEqual(report.pixels,[width,height],'Comparisons require a 1:1 drawing buffer')
  assert.equal(report.initial.scale,1)
  if(process.env.EXPECT_VENDOR){
    assert(!report.adapter?.fallback && report.backend==='WebGPU' &&
      report.adapter?.vendor?.toLowerCase().includes(process.env.EXPECT_VENDOR.toLowerCase()),
    'Renderer did not report the requested hardware: '+JSON.stringify(report.adapter))
  }
  console.log('Observed backend / adapter:',report.backend,report.adapter)
  for(const c of cases){
    await select('#car',String(c.car))
    const row={...c,passes:{},files:{}}
    let off
    for(const on of [false,true]){
      const key=on?'on':'off'
      const result=await page.evaluate(async({c,tick,lane,on})=>{
        const {playing,frame}=driveTest.state()
        if(playing)throw Error('Fixture requires a paused simulation')
        frame.tick=tick
        Object.assign(frame.player,{s:c.s,d:lane,yaw:0,speed:0,brake:0,steer:0,throttle:0,pitch:0,roll:0,
          slip:0,impact:0,rpm:800,gear:1,tread:[0,0,0,0],wheelSlip:[0,0,0,0]})
        delete frame.player.resetTick
        frame.traffic.length=0
        if(c.model!==null)frame.traffic.push({id:13,model:c.model,s:c.s+c.offset,d:lane,yaw:0,speed:0,
          brake:0,signal:0,signalTicks:0,highSpeed:false})
        const cb=document.querySelector('#sunShadows')
        const before=driveTest.resolution().shadowPasses
        if(cb.checked!==on)cb.click()
        await driveTest.inspect(c.s,c.cam)
        if(driveTest.state().playing || driveTest.state().frame.tick!==tick)throw Error('Fixture changed during capture')
        return driveTest.resolution().shadowPasses-before
      },{c,tick,lane,on})
      assert.equal(result,on && c.s===station?1:0,c.id+' '+key+' unexpected depth renders')
      row.passes[key]=result
      const file=c.id+'-'+key+'.png'
      const image=await page.screenshot({path:join(out,file),animations:'disabled',type:'png'})
      assert.equal(image.readUInt32BE(16),width);assert.equal(image.readUInt32BE(20),height)
      row.files[key]=file
      if(!on)off=image
      else{
        row.identicalImages=image.equals(off)
        if(c.s===station)assert(!row.identicalImages,'Sun toggle made no visible difference: '+c.id)
      }
      assert(!report.errors.length,report.errors.join('\n'))
    }
    report.cases.push(row)
    console.log(c.id,row.passes)
  }
}catch(e){report.errors.push(String(e));throw e}
finally{
  try{await browser?.close()}
  finally{await writeFile(join(out,'results.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'})}
}
