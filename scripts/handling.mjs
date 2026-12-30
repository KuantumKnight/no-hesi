// Exercise live keyboard edges and a simulated gamepad through the worker.
// Capture a race pass from the same unmodified traffic simulation afterward.
import {chromium} from 'playwright'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {createSim} from '../src/sim.ts'
import {distance} from '../src/road.ts'

const browser=await chromium.launch({channel:'chrome',headless:true,args:['--force-high-performance-gpu']})
const origin=process.env.ORIGIN??'http://127.0.0.1:4173'
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,250))})
  await mkdir('artifacts/handling',{recursive:true})
  const photo=name=>page.screenshot({path:'artifacts/handling/'+name+'.jpg',quality:95})
  await page.goto(origin+'/?test=frames')
  await page.waitForFunction(()=>!document.querySelector('#drive').disabled,null,{timeout:85000})
  await page.click('#drive')
  await page.waitForFunction(()=>driveTest.state().frame.tick>100)
  const player=()=>page.evaluate(()=>driveTest.state().frame.player)
  await photo('center')
  await page.keyboard.down('d')
  await page.waitForFunction(()=>driveTest.state().frame.player.steer<-.04)
  // Release first. A screenshot can take long enough to steer into the wall.
  await page.keyboard.up('d')
  await photo('right')
  await page.waitForTimeout(1200)
  const right=await player()
  assert(right.d>7.55 && right.d<13.8 && !right.impact)
  await page.evaluate(()=>{
    const pad={connected:true,buttons:[],axes:[-.53,0,0,0]}
    Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]})
    window.testPad=pad
  })
  await page.waitForFunction(()=>driveTest.state().frame.player.steer>.012)
  await photo('stick-left')
  await page.keyboard.down('ArrowRight')
  await page.waitForFunction(()=>driveTest.state().frame.player.steer<-.02)
  await page.keyboard.up('ArrowRight')
  await page.waitForFunction(()=>driveTest.state().frame.player.steer>.012)
  await page.evaluate(()=>{testPad.axes[0]=0})
  await page.waitForTimeout(1300)
  assert(Math.abs((await player()).steer)<.03)
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>!driveTest.state().playing)
  const sim=createSim(43)
  let pass
  for(let tick=1;tick<=120*70;tick++){
    sim.step({tick,throttle:0,steer:0,brake:0,analog:false,handbrake:false})
    if(tick%6)continue
    const frame=sim.read()
    const racer=frame.traffic.find(a=>a.highSpeed && a.d>0 && Math.abs(distance(a.s,frame.player.s)-2)<1.2 && a.speed>frame.player.speed+6)
    if(racer){
      pass={tick,id:racer.id,speed:racer.speed*3.6,frame}
      break
    }
  }
  assert(pass)
  await page.evaluate(async frame=>{
    const render=driveTest.state().frame
    Object.assign(render,frame)
    await driveTest.inspect(frame.player.s,1)
  },pass.frame)
  await photo('overtake')
  assert.deepEqual(errors,[])
  console.log('Keyboard, stick, reversal and neutral passed. Racer',pass.id,'at',Math.round(pass.speed),'km/h at tick',pass.tick)
}finally{await browser.close()}
