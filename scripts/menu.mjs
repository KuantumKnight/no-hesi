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
  async function checkTab(id){
    assert.equal(await current(),'settings')
    assert.equal(await page.locator('#categories [aria-selected=true]').getAttribute('aria-controls'),id)
    assert.equal(await page.locator('[role=tabpanel]:visible').getAttribute('id'),id)
  }
  async function checkSweep(mode){
    assert(await page.locator('#menu.sweeping').count())
    const sides=await page.locator('#menu').evaluate(menu=>['::before','::after'].map(side=>{
      const style=getComputedStyle(menu,side)
      return {name:style.animationName,delay:parseFloat(style.animationDelay),ms:1000*parseFloat(style.animationDuration)}
    }))
    assert.deepEqual(sides.map(s=>s.name),['reveal-left','reveal-right'])
    for(const {delay,ms} of sides){
      assert.equal(delay,0)
      assert(ms>0 && ms<=PAUSE_MOVES[mode].duration*.3)
    }
    // The menu must be usable while the camera is still turning.
    await page.waitForTimeout(300)
    assert(await page.locator('#menu.sweeping').count())
    assert(await page.locator('#menu').evaluate(menu=>['::before','::after'].every(side=>
      getComputedStyle(menu,side).translate==='none')))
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
  await checkTab('environment')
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
  await checkTab('driving')
  await key('ArrowDown')
  await checkTab('display')
  await shot('display')
  await pad(13)
  await checkTab('environment')
  await shot('world')
  await pad(15)
  assert(await page.locator('#destination:focus').count())
  await click('#drivingTab')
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
  await checkTab('controlsPanel')
  await key('Escape')
  await checkTab('driving')
  await click('#soundTab')
  await checkTab('sound')
  await shot('sound')
  await click('[aria-label="Increase volume"]')
  assert.equal(await page.textContent('output[for=volume]'),'73%')
  await click('#mute')
  assert.equal(await page.textContent('output[for=volume]'),'0%')
  await click('#mute')
  assert.equal(await page.textContent('output[for=volume]'),'73%')
  await page.locator('#fov').press('ArrowLeft')
  assert.equal(await page.textContent('output[for=fov]'),'63°')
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
  await checkTab('environment')
  await page.selectOption('#weather','rain')
  await ready()
  await click('#config')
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
  await shot('destinations')
  await click('#openMap')
  assert.equal(await page.textContent('#startName'),STARTS[2].name)
  await pad(13)
  assert.notEqual(await page.textContent('#startName'),STARTS[2].name)
  await key('Escape')
  await checkTab('environment')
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
  await click('#drivingTab')
  for(const section of ['display','environment','sound']){
    await key('ArrowRight')
    await checkTab(section)
    assert(await page.locator('#settings .scroll').evaluate(s=>s.scrollWidth===s.clientWidth))
  }
  await pad(9)
  assert((await state()).playing)
  await pad(9)
  assert(!(await state()).playing)
  assert.equal(await page.locator('#menu.sweeping').count(),0)
  assert.deepEqual(errors,[])
  console.log('Menu navigation, pause / resume, tuning, garage, weather and travel passed.')
}finally{await browser.close()}
