import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {specs} from '../src/dynamics.ts'

const normal=process.argv.includes('--default')
const origin='http://127.0.0.1:'+(process.env.NOHESI_PORT??4195)
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--force-high-performance-gpu']})
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  await page.addInitScript(()=>{
    const Audio=window.AudioContext
    window.live=new Set()
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.loop){
        live.add(this)
        this.addEventListener('ended',()=>live.delete(this))
      }
      start.apply(this,args)
    }
    window.AudioContext=class extends Audio{
      constructor(...args){
        super(...args)
        window.contexts=(window.contexts??[]).concat(this)
      }
    }
  })
  const errors=[],loaded=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{
    if(r.url().includes('/__audition/')){
      if(r.status()!==200 || r.headers()['cache-control']!=='no-store')errors.push(r.url())
      const path=new URL(r.url()).pathname
      if(normal)errors.push('Unexpected audio request '+path)
      if(path!=='/__audition/catalog')loaded.push(path)
    }
  })
  await page.goto(origin+'/?test=frames'+(normal?'':'&audio=private'))
  const ready=()=>page.waitForFunction(()=>!document.querySelector('#drive').disabled,null,{timeout:90000})
  const clip=name=>page.waitForFunction(name=>driveTest.currentClip()===name,name,{timeout:8000})
  await ready()
  let sharedCount
  for(const [i,spec] of specs.entries()){
    if(i){
      await page.selectOption('#car',String(i),{force:true})
      await ready()
    }
    const active=!normal && await page.isEnabled('#recording')
    if(normal)assert.equal(await page.locator('#recording').count(),0)
    else assert.equal(await page.inputValue('#recording'),active?'preview':'shared')
    await page.click('#drive')
    await page.waitForFunction(i=>driveTest.state().audio==='running' && driveTest.state().frame.player.model===i,i)
    await page.keyboard.press('r')
    await page.waitForTimeout(350)
    if(i===0){
      sharedCount=await page.evaluate(()=>live.size)
      assert.equal(loaded.length,0)
      await page.evaluate(()=>{
        const [ctx]=window.contexts
        const track=driveTest.audioTrack()
        window.meter=ctx.createAnalyser()
        window.input=ctx.createMediaStreamSource(new MediaStream([track]))
        window.input.connect(window.meter)
        window.amplitude=()=>{
          const wave=new Float32Array(window.meter.fftSize)
          window.meter.getFloatTimeDomainData(wave)
          return Math.max(...wave.map(Math.abs))
        }
      })
      await page.waitForFunction(()=>amplitude()>.001)
      const volume=value=>page.evaluate(v=>{
        const slider=document.querySelector('#volume')
        slider.value=v
        slider.dispatchEvent(new Event('input'))
      },value)
      await volume('0')
      await page.waitForTimeout(550)
      assert(await page.evaluate(()=>amplitude()<.0001))
      await volume('72')
      await page.waitForFunction(()=>amplitude()>.001)
    }else if(active){
      await clip(spec.id)
      await page.waitForTimeout(200)
      const withBank=await page.evaluate(()=>live.size)
      assert(withBank>sharedCount)
      await page.keyboard.down('w')
      await page.waitForFunction(()=>driveTest.state().frame.player.throttle>.6&&amplitude()>.001)
      await page.keyboard.up('w')
      await page.waitForFunction(()=>driveTest.state().frame.player.throttle===0)
      await clip(spec.id)
      await page.keyboard.press('b')
      await clip(null)
      await page.waitForFunction(count=>live.size===count,sharedCount)
      await page.keyboard.press('b')
      await clip(spec.id)
      await page.keyboard.press('r')
      await page.waitForTimeout(400)
      await clip(spec.id)
      await page.waitForFunction(()=>amplitude()>.001)
      assert.equal(await page.evaluate(()=>live.size),withBank)
      assert(loaded.includes('/__audition/'+spec.id))
    }else{
      await clip(null)
      await page.waitForFunction(()=>amplitude()>.001)
      assert.equal(await page.evaluate(()=>live.size),sharedCount)
      assert(!loaded.includes('/__audition/'+spec.id))
    }
    await page.keyboard.press('Escape')
    await page.waitForFunction(()=>driveTest.state().audio==='suspended')
    console.log(spec.id,loaded.slice())
  }
  assert.equal(new Set(loaded).size,loaded.length)
  assert.equal(await page.evaluate(()=>window.contexts.length),1)
  assert.deepEqual(errors,[])
}finally{await browser.close()}
