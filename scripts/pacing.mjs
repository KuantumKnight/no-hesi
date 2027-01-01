// Run against a production build. Each trial gets a fresh browser and a real
// adapter. Timing excludes screenshots, initial shader warm-up and navigation.
import {chromium} from 'playwright'
import {preview} from 'vite'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {capturePlan} from './drive-inputs.mjs'

const [build='dist',label='local',list='intel,storm,nvidia']=process.argv.slice(2)
const profile=process.env.TIMESTAMPS==='1', trace=process.env.TRACE==='1'
const server=await preview({build:{outDir:build},preview:{host:'127.0.0.1',port:0,open:false}})
const width=1920,height=1200
const stats=values=>{
  if(!values.length)return null
  const a=values.slice().sort((a,b)=>a-b)
  const q=t=>+a[Math.floor(t*(a.length-1))].toFixed(2)
  return {n:a.length,mean:+(a.reduce((a,b)=>a+b,0)/a.length).toFixed(3),p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)}
}
async function run(kind){
  assert.match(kind,/^(intel|nvidia|storm|nvidia-storm)(-tape)?$/)
  const wet=kind.includes('storm'),intel=!kind.startsWith('nvidia')
  const quality=process.env.QUALITY || (intel?'low':'high')
  const tape=kind.endsWith('-tape'),ticks=tape?1440:120*Number(process.env.SECONDS||12)
  const file='artifacts/'+label+'-'+kind
  const browser=await chromium.launch({channel:'chrome',headless:true,args:intel?[]:['--force-high-performance-gpu']})
  try{
    const page=await browser.newPage({viewport:{width,height}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))})
    if(trace)await page.addInitScript(()=>{
      const log=window.trace=[]
      function wrap(type,name,describe){
        const original=type.prototype[name]
        type.prototype[name]=function(...args){
          const d=window.driveTest
          if(d?.state().playing){
            const info=describe(args[0],args[1])
            if(info)log.push([d.state().frame.tick,name,...info])
          }
          return original.apply(this,args)
        }
      }
      wrap(GPUDevice,'createRenderPipeline',o=>[o.label??'',o.vertex.module.label??'',o.fragment?.module.label??''])
      wrap(GPUDevice,'createShaderModule',o=>[o.label??'',o.code.length])
      wrap(GPUDevice,'createBuffer',o=>o.size>262144?[o.label??'',o.size]:null)
      wrap(GPUDevice,'createTexture',o=>[(o.size.width??o.size[0]),(o.size.height??o.size[1]),o.format,o.label??''])
    })
    const t=Date.now()
    const ready=()=>page.waitForFunction(()=>!document.querySelector('#drive').disabled,null,{timeout:90000})
    const start=process.env.START??(wet?'13715':'0')
    const params=new URLSearchParams({test:profile?'gpu':'frames',quality,car:'wing',start,
      resolution:process.env.FIXED==='1'?'fixed':'auto',gpu:intel?'integrated':'dedicated'})
    if(process.env.ROUTE)params.set('route',process.env.ROUTE)
    await page.goto(server.resolvedUrls.local[0]+'?'+params)
    await ready()
    const adapter=await page.evaluate(()=>driveTest.adapter)
    const route=Number(params.get('route')??0)
    assert.equal(await page.evaluate(()=>driveTest.state().frame.player.route??0),route)
    assert.equal(adapter.vendor,intel?'intel':'nvidia')
    assert.equal(await page.inputValue('#quality'),quality)
    if(wet){
      await page.click('#config')
      await page.click('#worldTab')
      await page.selectOption('#weather','storm')
      await ready()
    }
    const readyMs=Date.now()-t
    const first=tape?600:360
    const inputs=tape?capturePlan(false,{contact:true}).inputs:Array.from({length:ticks+30},()=>({
      throttle:.18,steer:0,brake:0,handbrake:false,analog:false,rain:wet?1:0
    }))
    await page.evaluate(({first,inputs})=>driveTest.queueTape(first,inputs),{first,inputs})
    await page.click('#drive')
    await page.waitForFunction(t=>driveTest.state().frame.tick>=t&&driveTest.state().audio==='running',first,{timeout:60000})
    const data=await page.evaluate(async end=>{
      const d=driveTest
      const initial=structuredClone(d.resolution()),start=d.state().frame.tick
      const deadline=performance.now()+30000+(end-start)*1000/60
      d.clear()
      let hit=0,impact=0
      const stalls=[]
      while(d.state().frame.tick<end){
        await new Promise(requestAnimationFrame)
        if(!d.state().playing || performance.now()>deadline)throw Error('Drive stopped before the last tick')
        const {tick,player:p}=d.state().frame
        if(p.impact>impact+.1)hit++
        impact=p.impact
        if(d.ms.at(-1)>33.34)stalls.push([tick,Math.round(p.s),+d.ms.at(-1).toFixed(1),+d.cpu.at(-2)?.toFixed(1)])
      }
      const {tick,player:p}=d.state().frame
      return {start,tick,station:p.s,hit,initial,final:d.resolution(),ms:d.ms,gpu:d.gpu,cpu:d.cpu,stalls,trace:window.trace}
    },first+ticks)
    const {ms,cpu,gpu,trace:events,...run}=data
    const frame=stats(ms)
    const result={kind,adapter,route,startStation:Number(start),quality,viewport:[width,height],browser:browser.version(),readyMs,
      fixed:params.get('resolution')==='fixed',profile,trace,run,frame,cpu:stats(cpu),gpu:stats(gpu),
      fps:+(1000/frame.mean).toFixed(1),over20:ms.filter(x=>x>20).length,over33:run.stalls.length,errors}
    await writeFile(file+'.json',JSON.stringify(result,null,2)+'\n')
    if(events)await writeFile(file+'-events.json',JSON.stringify(events,null,2))
    console.log(label,kind,JSON.stringify({fps:result.fps,frame,cpu:result.cpu,gpu:result.gpu,over20:result.over20,over33:result.over33,scale:run.final.scale,hit:run.hit,events:events?.length}))
    assert.ok(Number.isFinite(run.station)&&frame.n>0)
    if(result.fixed)assert.ok(run.initial.scale===1 && run.final.scale===1,'Render scale changed')
    if(!tape)assert.equal(run.hit,0,'Cruise run made contact')
    if(process.env.CAPTURE==='1'){
      await page.screenshot({path:file+'.png'})
      if(!wet){
        await page.keyboard.press('Escape')
        for(const [s,cam] of [[32,0],[32,2],[340,2],[370,2],[555,2],[13715,0]]){
          await page.evaluate(([s,cam])=>driveTest.inspect(s,cam),[s,cam])
          await page.screenshot({path:file+'-'+s+'-'+cam+'.png'})
        }
      }
    }
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
try{
  await mkdir('artifacts',{recursive:true})
  for(const kind of list.split(','))await run(kind)
}finally{await server.close()}
