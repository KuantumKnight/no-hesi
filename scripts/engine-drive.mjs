// Check the actual worklet output before road, wind and traffic are mixed in.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {specs} from '../src/dynamics.ts'

const browser=await chromium.launch({channel:'chrome',args:['--force-high-performance-gpu']})
try{
  const page=await browser.newPage({reducedMotion:'reduce'})
  const files=new Set(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
  page.on('response',r=>{if(r.ok())files.add(new URL(r.url()).pathname)})
  await page.addInitScript(()=>{
    window.AudioWorkletNode=class extends AudioWorkletNode{
      constructor(ctx,name,options){
        super(ctx,name,options)
        if(name!=='engine-voice')return
        const meter=ctx.createAnalyser()
        this.connect(meter)
        const wave=new Float32Array(meter.fftSize)
        window.engineRms=()=>{
          meter.getFloatTimeDomainData(wave)
          return Math.sqrt(wave.reduce((sum,x)=>sum+x*x,0)/wave.length)
        }
      }
    }
  })
  const ready=()=>page.waitForSelector('#drive:enabled',{timeout:90000})
  await page.goto((process.env.ORIGIN||'http://127.0.0.1:4187')+'/?test=frames&quality=high')
  await ready()
  for(const [i,{id}] of specs.entries()){
    if(i){
      await page.click('#collection')
      await page.click('.car-'+id)
      await ready()
      await page.click('#back')
    }
    await page.click('#drive')
    await page.keyboard.down('w')
    await page.waitForFunction(i=>{
      const {frame,playing,engine}=driveTest.state()
      return playing && frame.player.model===i && frame.player.throttle>.95 && engine?.ready && window.engineRms()>.001
    },i)
    if(id==='supra')await page.waitForFunction(()=>driveTest.state().frame.player.boost>.8 && driveTest.state().engine.turbine>.35)
    assert(files.has('/sound/engines/'+id+'.mp3'),id+' bank missing')
    const load=await page.evaluate(()=>window.engineRms())
    await page.keyboard.up('w')
    await page.waitForFunction(()=>driveTest.state().frame.player.throttle<.1)
    await page.waitForTimeout(300)
    const lift=await page.evaluate(()=>window.engineRms())
    assert(load>.001 && lift>.001,id+' silent engine')
    console.log(id,{load,lift})
    await page.keyboard.press('Escape')
    await page.waitForFunction(()=>driveTest.state().audio==='suspended')
  }
  assert(!files.has('/sound/engine-2500.mp3'),'The shared fallback loaded alongside the worklet')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
