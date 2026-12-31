// Run against the production preview. This exercises the menu without
// advancing the drive while the camera, garage and weather are changed.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'
import {specs} from '../src/dynamics.ts'
import {STARTS} from '../src/road.ts'
import {PAUSE_MOVES} from '../src/showcase.ts'

const origin=process.env.ORIGIN??'http://127.0.0.1:4173'
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--force-high-performance-gpu']})
try{
  await mkdir('artifacts',{recursive:true})
  const page=await browser.newPage({viewport:{width:1600,height:900},reducedMotion:'no-preference'})
  await page.addInitScript(()=>{
    const buttons=Array.from({length:17},()=>({value:0,pressed:false}))
    Object.defineProperty(navigator,'getGamepads',{value:()=>[{connected:true,buttons,axes:[0,0,0,0]}]})
    window.pressButton=async index=>{
      buttons[index]={value:1,pressed:true}
      await new Promise(requestAnimationFrame)
      buttons[index]={value:0,pressed:false}
      await new Promise(requestAnimationFrame)
    }
  })
  const pad=index=>page.evaluate(index=>window.pressButton(index),index)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,250))})
  const click=selector=>page.click(selector)
  const key=key=>page.keyboard.press(key)
  const ready=()=>page.waitForSelector('#drive:enabled',{timeout:90000})
  const shot=async name=>{
    await page.waitForTimeout(400)
    await page.screenshot({path:'artifacts/menu-'+name+'.jpg',quality:94})
  }
  const state=()=>page.evaluate(()=>{
    const {mode,playing,frame}=driveTest.state()
    return {tick:frame.tick,mode,playing,model:frame.player.model}
  })
  const current=()=>page.getAttribute('#menu','data-panel')
  async function checkSweep(mode){
    const duration=await page.locator('#menu').evaluate(menu=>menu.style.getPropertyValue('--orbit-time'))
    assert.equal(duration,PAUSE_MOVES[mode].duration+'ms')
    assert(await page.locator('#menu.sweeping').count())
    // Allow the worker to publish its final pose before checking the freeze.
    await page.waitForTimeout(140)
    const stopped=await state()
    assert(!stopped.playing && stopped.mode===mode)
    await page.waitForSelector('#menu:not(.sweeping)')
    assert.deepEqual(await state(),stopped)
  }
  await page.goto(origin+'/?test=frames')
  await ready()
  assert.equal(await current(),'home')
  assert.equal(await page.textContent('#drive'),'Play')
  await shot('launch')
  await pad(2)
  assert.equal(await current(),'world')
  await pad(1)
  await pad(13)
  assert.equal(await page.getAttribute('#collection','data-active'),'')
  await pad(0)
  assert.equal(await current(),'collection')
  await pad(1)
  await pad(12)
  await key('c')
  await key('Enter')
  await page.keyboard.down('w')
  await page.waitForFunction(()=>driveTest.state().frame.player.speed>28)
  await page.keyboard.up('w')
  await click('#pause')
  await checkSweep(1)
  for(const mode of [2,0,1]){
    const previous=await state()
    await key('Escape')
    await page.waitForFunction(tick=>driveTest.state().frame.tick>tick+12,previous.tick)
    assert.equal((await state()).mode,previous.mode)
    await key('c')
    await page.waitForTimeout(230)
    await key('Escape')
    await checkSweep(mode)
  }
  const paused=await state()
  assert(!paused.playing && paused.mode===1)
  assert.equal(await page.textContent('#scoreTitle'),'Speed')
  await shot('pause')
  await key('ArrowDown')
  await key('ArrowDown')
  await key('Enter')
  assert.equal(await current(),'settings')
  await shot('driving')
  for(const [group,range,reset,plus,minus,initial] of [
    ['#laneChangeControl','#laneChangeSensitivity','#resetLaneChange','180','170','175'],
    ['#brakeControl','#brakePower','#resetBrakes','2.1','1.9','2']
  ]){
    const input=page.locator(range)
    await click(group+' [data-adjust="1"]')
    assert.equal(await input.inputValue(),plus)
    await input.press('ArrowLeft')
    await click(group+' [data-adjust="-1"]')
    assert.equal(await input.inputValue(),minus)
    await click(reset)
    assert.equal(await input.inputValue(),initial)
  }
  await click('#bindings')
  assert.equal(await current(),'controls')
  await key('Escape')
  assert.equal(await current(),'settings')
  await click('[data-section=sound]')
  await page.selectOption('#orbit','cut')
  await page.check('#scoring')
  assert.equal(await page.textContent('#scoreTitle'),'Run score')
  await page.uncheck('#scoring')
  assert.equal(await page.textContent('#scoreTitle'),'Speed')
  await page.check('#scoring')
  await click('#config')
  await click('#collection')
  for(const spec of [...specs.slice(1),specs[0]]){
    await click('.car-'+spec.id)
    await ready()
    assert.equal(await page.getAttribute('.car-'+spec.id,'aria-pressed'),'true')
    await shot(spec.id)
  }
  await click('#back')
  await click('#world')
  await page.selectOption('#weather','rain')
  await ready()
  await click('#back')
  assert.deepEqual(await state(),paused)
  await click('#quickDrive')
  await page.waitForFunction(tick=>driveTest.state().frame.tick>tick,paused.tick)
  assert.equal((await state()).mode,1)
  await key('Escape')
  assert.equal(await page.locator('#menu.sweeping').count(),0)
  await shot('rain')
  await key('m')
  await page.waitForSelector('#atlas[open]')
  await pad(9)
  assert(!(await state()).playing)
  await pad(1)
  await click('#world')
  await page.selectOption('#destination','2')
  await shot('world')
  await click('#openMap')
  assert.equal(await page.textContent('#startName'),STARTS[2].name)
  await pad(13)
  assert.notEqual(await page.textContent('#startName'),STARTS[2].name)
  await key('Escape')
  assert.equal(await current(),'world')
  assert.equal(await page.inputValue('#destination'),'2')
  await click('#travel')
  await page.waitForFunction(s=>driveTest.state().frame.player.s===s,STARTS[2].s)
  assert.equal(await current(),'home')
  await key('m')
  assert.equal(await page.textContent('#startName'),STARTS[2].name)
  await key('m')
  await page.setViewportSize({width:390,height:844})
  await shot('portrait')
  await click('#config')
  await shot('phone-driving')
  const brakes=await page.locator('#brakeValue').boundingBox()
  assert(brakes && brakes.x>=0 && brakes.x+brakes.width<=390 && brakes.y+brakes.height<=844)
  await pad(9)
  assert((await state()).playing)
  await pad(9)
  assert(!(await state()).playing)
  assert.equal(await page.locator('#menu.sweeping').count(),0)
  assert.deepEqual(errors,[])
  console.log('Menu navigation, pause / resume, tuning, garage, weather and travel passed.')
}finally{await browser.close()}
