// Production build, one real Intel adapter. Include the first frames after
// resuming at each start. No screenshots, GPU tracing or per-frame IPC.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {preview} from 'vite'
import {STARTS} from '../src/road.ts'

const [build='dist',label='intel-routes',list]=process.argv.slice(2)
const ids=list?list.split(',').map(Number):STARTS.map((_,i)=>i)
const ticks=Math.round(120*Number(process.env.SECONDS||4))
const viewport={width:1920,height:1200}
assert(ids.every(id=>STARTS[id]) && ticks>=120)
const server=await preview({build:{outDir:build},preview:{host:'127.0.0.1',port:0,open:false}})
let browser
try{
  browser=await chromium.launch({channel:'chrome'})
  const page=await browser.newPage({viewport,reducedMotion:'reduce'})
  const errors=[],runs=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,300))})
  await page.goto(server.resolvedUrls.local[0]+'?test=frames&gpu=integrated&quality=low&car=wing&resolution=auto')
  await page.waitForSelector('#drive:enabled',{timeout:90000})
  const adapter=await page.evaluate(()=>driveTest.adapter)
  assert.equal(adapter?.vendor,'intel')
  assert.equal(adapter.fallback,false)
  assert.equal(await page.inputValue('#quality'),'low')
  assert.equal(await page.inputValue('#resolution'),'auto')
  console.log(adapter,viewport)
  for(const id of ids){
    // Keep each start's camera stable when repeating a subset.
    const spot=STARTS[id],mode=id%3
    await page.click('#config')
    await page.selectOption('#place',String(id))
    await page.waitForFunction(({s,route})=>{
      const p=driveTest.state().frame.player
      return Math.abs(p.s-s)<.1 && (p.route??0)===route
    },spot)
    await page.click('#config')
    const before=await page.evaluate(()=>driveTest.state().mode)
    for(let i=0;i<(mode-before+3)%3;i++)await page.keyboard.press('c')
    await page.waitForTimeout(420)
    const data=await page.evaluate(async ticks=>{
      const d=driveTest,first=d.state().frame.tick
      d.queueTape(first+1,Array.from({length:ticks+5},()=>({
        throttle:.35,steer:0,brake:0,handbrake:false,analog:false,rain:0
      })))
      d.clear()
      document.querySelector('#drive').click()
      const deadline=performance.now()+ticks*25+5000
      while(d.state().frame.tick<first+ticks){
        await new Promise(requestAnimationFrame)
        if(!d.state().playing || performance.now()>deadline)throw Error('Drive stopped')
      }
      const {width,height}=d.resolution()
      const result={ms:d.ms.slice(),mode:d.state().mode,audio:d.state().audio,width,height}
      document.querySelector('#pause').click()
      return result
    },ticks)
    assert.equal(data.mode,mode)
    assert.equal(data.audio,'running')
    assert.deepEqual(errors,[])
    const sorted=data.ms.slice().sort((a,b)=>a-b)
    assert(sorted.length>0)
    const fps=1000*sorted.length/sorted.reduce((a,b)=>a+b)
    const stats={id,name:spot.name,camera:['cockpit','chase','hood'][mode],fps:+fps.toFixed(1),
      p95:+sorted[Math.floor(.95*(sorted.length-1))].toFixed(1),max:+sorted.at(-1).toFixed(1),
      over20:sorted.filter(ms=>ms>20).length,over33:sorted.filter(ms=>ms>33.4).length,
      width:data.width,height:data.height}
    console.log(Object.values(stats).join(' '))
    runs.push({...stats,intervals:data.ms})
  }
  await mkdir('artifacts',{recursive:true})
  const report={adapter,viewport,browser:browser.version(),ticks,runs}
  await writeFile('artifacts/'+label+'.json',JSON.stringify(report)+'\n')
  console.log(runs.filter(r=>r.fps>=60).length,'of',runs.length,'starts averaged at least 60 FPS')
}finally{
  await browser?.close()
  await server.close()
}
