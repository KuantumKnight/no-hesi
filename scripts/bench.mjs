import {capturePlan} from './drive-inputs.mjs'
import {specs} from '../src/dynamics.ts'
import {chromium} from 'playwright'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const integrated=process.env.DEFAULT_GPU==='1'
const timestampQueries=process.env.TIMESTAMPS!=='0'
const headless=process.env.HEADED!=='1'
const browser=await chromium.launch({channel:'chrome',headless,args:integrated?[]:['--force-high-performance-gpu']})
const width=Number(process.env.WIDTH||1920),height=Number(process.env.HEIGHT||1200)
const fixed=process.env.FIXED==='1',noShadows=process.env.SHADOWS==='0'
const tape=process.env.TAPE==='1'
const seconds=tape?12:Number(process.env.SECONDS||30)
const errors=[]
const profile=process.env.QUALITY||'high'
const temporal=profile==='ultra'
const car=process.env.CAR||'wing'
const model=specs.map(s=>s.id).indexOf(car)
assert(model>=0,'Unknown player car')
const variant=process.env.SURFACES
const surfaceSet=[]
const origin=process.env.ORIGIN||'http://127.0.0.1:4173'
function stats(x){
  const sorted=x.slice().sort((a,b)=>a-b)
  const quantile=n=>sorted[Math.floor((sorted.length-1)*n)]
  return {n:x.length,mean:x.reduce((a,b)=>a+b,0)/x.length,p50:quantile(.5),p95:quantile(.95),p99:quantile(.99),max:sorted.at(-1)}
}
try {
  const page=await browser.newPage({viewport:{width,height}})
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,500))})
  page.on('requestfailed',r=>console.error(r.url(),r.failure()?.errorText))
  if (variant)page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,260))})
  page.on('console',x=>{if(x.type()==='error')errors.push(x.text().slice(0,260))})
  if(variant){
    assert(['1k-jpg','2k-jpg','2k-png','2k-mixed'].includes(variant))
    const candidates=JSON.parse(await readFile('artifacts/texture-sources.json','utf8'))
    const [size,ext]=variant.split('-')
    for(const original of candidates.filter(c=>c.size==='2k'&&c.format==='jpg')){
      const format=ext==='mixed'?(original.channel==='Diffuse'?'jpg':'png'):ext
      const pick=candidates.find(c=>c.size===size && c.format===format && c.material===original.material && c.channel===original.channel)
      await page.route('**/surface/'+original.path.split('/').pop(),async route=>{
        surfaceSet.push({file:pick.path,bytes:pick.bytes})
        await route.fulfill({path:pick.path})
      })
    }
  }
  const session=await browser.newBrowserCDPSession()
  const {gpu}=await session.send('SystemInfo.getInfo')
  const start=Date.now()
  await page.goto(origin+(timestampQueries?'/?test':'/?test=frames')+(car?'&car='+car:'')+(['ultra','native'].includes(profile)?'&quality='+profile:'')+
    (fixed?'&resolution=fixed':'')+(noShadows?'&shadows=off':''))
  await page.waitForFunction(()=>!document.querySelector('#drive').disabled || document.querySelector('#status').textContent,{},{timeout:65000})
  if(await page.locator('#drive').isDisabled())throw Error(JSON.stringify({errors,surfaceSet,error:await page.locator('#status').textContent()}))
  const readyMs=Date.now()-start
  const initialProfile=await page.locator('#quality').inputValue()
  if(profile!==initialProfile) {
    await page.click('#config')
    await page.click('#displayTab')
    await page.selectOption('#quality',profile)
    await page.click('#config')
  }
  if(process.env.BLUR){
    await page.selectOption('#motionBlur',process.env.BLUR,{force:true})
    assert.equal(await page.inputValue('#motionBlur'),process.env.BLUR)
  }
  const adapter=await page.evaluate(async()=>{
    // When available report the actual initialized renderer, which can differ
    // from a newly requested default adapter on hybrid laptops.
    if(driveTest.adapter)return driveTest.adapter
    const a=await navigator.gpu?.requestAdapter()
    return {vendor:a?.info.vendor,architecture:a?.info.architecture,fallback:a?.info.isFallbackAdapter}
  })
  if(variant)assert.equal(surfaceSet.length,5)
  const button=await page.locator('#drive')
  if(tape){
    assert(car==='wing'||car==='911','Tape only available for the winged M4 or 911')
    await page.evaluate(inputs=>driveTest.queueTape(600,inputs),capturePlan(car==='911').inputs)
  }
  await button.click()
  await page.waitForFunction(()=>driveTest.state().audio==='running')
  if(tape)await page.waitForFunction(()=>driveTest.state().frame.tick>=600)
  else await page.waitForTimeout(3200)
  const result=await page.evaluate(async ({seconds,tape})=>{
    const {ms,cpu,passes,gpu,state,backend}=window.driveTest
    window.driveTest.clear()
    const start=state().frame
    const initial=structuredClone(driveTest.resolution())
    const log=[],stalls=[],longTasks=[]
    const observer=new PerformanceObserver(list=>{
      for(const task of list.getEntries())longTasks.push({t:+((task.startTime-t0)/1000).toFixed(3),ms:+task.duration.toFixed(1)})
    })
    if(PerformanceObserver.supportedEntryTypes.includes('longtask'))observer.observe({type:'longtask'})
    let impactCount=0,prevImpact=0
    const t0=performance.now()
    let last=0
    let w=false,a=false,d=false
    function key(code,isDown){window.dispatchEvent(new KeyboardEvent(isDown?'keydown':'keyup',{code}))}
    while(tape?state().frame.tick<600+seconds*120:performance.now()-t0<seconds*1000){
      const raf=await new Promise(requestAnimationFrame)
      const {player:p}=state().frame
      const t=(performance.now()-t0)/1000
      if(ms.at(-1)>33.34)stalls.push({t:+t.toFixed(2),s:+p.s.toFixed(1),ms:+ms.at(-1).toFixed(1),
        callbackMs:+(performance.now()-raf).toFixed(1),lastSubmitMs:+cpu.at(-2)?.toFixed(1),scale:driveTest.resolution().scale})
      if(!tape){
        const throttle=p.speed<40 && t%6<4.9
        if(w!==throttle)key('KeyW',w=throttle)
        const left=t%10>2.0&&t%10<2.64&&p.d>3.2
        const right=t%10>6.25&&t%10<6.92&&p.d<10.9
        if(left!==a)key('KeyA',a=left)
        if(right!==d)key('KeyD',d=right)
      }
      if(p.impact>prevImpact+.1)impactCount++
      prevImpact=p.impact
      if(t-last>.25){log.push([+t.toFixed(2),+p.s.toFixed(2),+p.d.toFixed(2),+(p.speed*3.6).toFixed(1),p.gear]);last=t}
    }
    observer.disconnect()
    const {player,tick}=state().frame
    const canvas=document.querySelector('#road')
    return {startTick:start.tick,endTick:tick,pixels:[canvas.width,canvas.height],initial,resolution:driveTest.resolution(),last:player,ticks:tick-start.tick,impactCount,log,ms,cpu,passes,gpu,backend,stalls,longTasks}
  },{seconds,tape})
  const {ms,cpu,passes,gpu:gpuMs,log,...run}=result
  // GPU work is submitted asynchronously. Inspect more than one following
  // interval before attributing spikes to a mirror or instrument update.
  const cadence=passes?.length?['forward','mirror','cluster','both'].map((pass,mask)=>{
    const group=cpu.filter((_,i)=>passes[i]===mask)
    const lag=Array.from({length:5},(_,n)=>stats(ms.filter((_,i)=>passes[i-n]===mask)).mean)
    return {pass,n:group.length,cpu:stats(group).mean,lag}
  }):null
  const frame=stats(ms)
  if(variant){
    // The location helper changes a copy of the most recent frame. Reload
    // first so each set has exactly the same car positions and camera poses.
    await page.reload()
    await page.waitForFunction(()=>!document.querySelector('#drive').disabled,{},{timeout:65000})
    for(const [s,cam] of [[555,1],[1000,2],[2360,0]]){
      await page.evaluate(([s,c])=>driveTest.inspect(s,c),[s,cam])
      await page.screenshot({path:'artifacts/surface-'+variant+'-'+s+'.png'})
    }
  }
  const report={
    captured:new Date().toISOString(),blur:process.env.BLUR||'auto',browser:browser.version(),origin,profile,seconds,tape,readyMs,headless,timestampQueries,fixed,noShadows,
    viewport:[width,height],initialProfile,adapter,glRenderer:gpu.auxAttributes.glRenderer,webgpu:gpu.featureStatus.webgpu,
    surfaces:variant?{variant,files:surfaceSet.slice(0,5),bytes:surfaceSet.slice(0,5).reduce((sum,q)=>sum+q.bytes,0)}:undefined,
    run,cadence,averageFps:1000/frame.mean,frameMs:frame,over20ms:ms.filter(v=>v>20).length,over16_7ms:ms.filter(v=>v>16.7).length,
    cpuSubmitMs:stats(cpu),gpuMs:gpuMs.length?stats(gpuMs):null,errors
  }
  console.log(JSON.stringify({...report,run:{...run,stalls:run.stalls.length}},null,2))
  if(profile==='native'||profile==='high')assert.deepEqual(run.pixels,[width,height])
  const {resolution:r}=run
  if(profile==='low'&&width===1920&&height===1200)assert.deepEqual([r.targetWidth,r.targetHeight],[1280,800])
  if(profile==='native'||fixed)assert.equal(r.scale,1)
  assert.ok(r.scale>=.75&&r.scale<=1)
  assert.deepEqual(run.pixels,temporal?[r.targetWidth,r.targetHeight]:[r.width,r.height])
  const shadowPasses=r.shadowPasses-run.initial.shadowPasses
  if(noShadows)assert.equal(shadowPasses,0)
  else assert(shadowPasses>0 && shadowPasses<=frame.n+1,'Unexpected shadow pass count '+shadowPasses)
  if(temporal)assert.deepEqual(r.targets,{scene:[r.width,r.height],color:[r.width,r.height],history:run.pixels})
  if(profile==='high'){
    const effects=run.pixels.map(n=>Math.round(n*.5*r.scale))
    assert.deepEqual(r.targets,{scene:run.pixels,samples:4,ao:effects,ssr:effects})
  }
  assert.equal(run.last.model,model)
  const name='artifacts/'+adapter.vendor+'-'+profile+(timestampQueries?'':'-frames')+(variant?'-'+variant:'')+(car?'-'+car:'')+(fixed?'-fixed':'')+(noShadows?'-unshaded':'')
  await mkdir('artifacts',{recursive:true})
  await writeFile(name+'.json',JSON.stringify(report,null,2)+'\n')
  await writeFile(name+'.csv','seconds,s,d,kmh,gear\n'+log.map(x=>x.join(',')).join('\n')+'\n')
  assert(!errors.length)
  assert(Number.isFinite(run.last.speed) && run.ticks>seconds*110)
  if(tape)assert.equal(run.impactCount,0)
  if(!integrated)assert.equal(adapter.vendor,'nvidia')
}finally{await browser.close()}
