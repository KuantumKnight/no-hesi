import {createAtlas} from './atlas.ts'
import {createIgnition} from './ignition.ts'
import {createResolution} from './resolution.ts'
import {specs} from './dynamics.ts'
import {DriveAudio} from './audio.ts'
import {MenuAudio} from './menuAudio.ts'
import {availableBanks} from './recordings.ts'
import {createView} from './view.ts'
import {follow,isLocal,STARTS,wrap,districtName,BRIDGES,TUNNEL} from './road.ts'
import {createPresentation} from './presentation.ts'
import {createHud} from './hud.ts'
import {createMenu} from './menu.ts'
import {nearestStart} from './menuMap.ts'
import {PAUSE_MOVES} from './showcase.ts'
import {loadPosterPrint} from './pausePoster.ts'
import {jolt} from './style.ts'
import {lit} from './signals.ts'
import {surroundings,type Surroundings} from './ambience.ts'
import type {Frame, DriverInput} from './types.ts'

const menu = document.querySelector('main')!
const ignition=createIgnition()
let tasks=0
const loaded=(label:string)=>ignition.progress(++tasks,20,label)
ignition.progress(0,20,'Starting renderer')
const drive = document.querySelector<HTMLButtonElement>('#drive')!
const caption = drive.querySelector('span')!
const status = document.querySelector('#status')!
const carChoice = document.querySelector<HTMLSelectElement>('#car')!
const quality = document.querySelector<HTMLSelectElement>('#quality')!
const volume = document.querySelector<HTMLInputElement>('#volume')!
const fov = document.querySelector<HTMLInputElement>('#fov')!
const pause = document.querySelector<HTMLButtonElement>('#pause')!
const snapshot = document.querySelector('#snapshot')!
const orbit = document.querySelector<HTMLSelectElement>('#orbit')!
const params=new URLSearchParams(location.search)
const test = params.has('test')
const audio = new DriveAudio()
const menuAudio = new MenuAudio()
const keys = new Set<string>()
let waitForRelease=false
let laneChangeSensitivity=1, brakePower=2, assist=true, rain=0, manual=false, signal=0, signalFrom=0
const worker = new Worker(new URL('./worker.ts',import.meta.url), {type:'module'})
const {receive,sample:interpolated}=createPresentation()
let current:Frame
let racers:{id:number,model:number}[]=[]
worker.onmessage = ({data}) => {
  if(data.racers)racers=data.racers
  current=receive(data.frame,data.at-performance.timeOrigin)
}
function fail(e:unknown){
  ignition.fail(e)
  console.error(e)
  menu.hidden=false
  drive.disabled=true
  document.body.classList.add('failed')
  caption.textContent='Load failed'
  status.textContent=String(e instanceof Error ? e.message : e)
}
worker.onerror=e=>fail(e.message)
function activePad(){return navigator.getGamepads?.().find(g=>g?.connected)}
function controls(pad:Gamepad|null|undefined):DriverInput {
  const button=(a:string,b:string)=>Number(keys.has(a)||keys.has(b))
  const axis=pad?.axes[0]??0
  const digital=button('KeyD','ArrowRight')-button('KeyA','ArrowLeft')
  const stick=Math.sign(axis)*Math.max(0,(Math.abs(axis)-.075)/.925)
  return {
    throttle:button('KeyW','ArrowUp') || pad?.buttons[7]?.value || 0,
    brake:button('KeyS','ArrowDown') || pad?.buttons[6]?.value || 0,
    steer:digital||stick,
    laneChangeSensitivity,
    brakePower,
    signal,
    flash:keys.has('KeyF')||!!pad?.buttons[12]?.pressed,
    handbrake:keys.has('Space')||(!waitForRelease && !!pad?.buttons[0]?.pressed),
    analog:!digital && !!stick,
    assist,
    rain,
    manual
  }
}

async function main() {
  const profileGPU=test && params.get('test')!=='frames'
  const canvas=document.querySelector('canvas')!
  // Audio loads alongside the world. Never block driving on a sound device.
  void audio.prepare().catch(e=>console.warn('Audio will retry on Start drive',e))
  const view=await createView(canvas,profileGPU,loaded)
  caption.textContent='Loading car'
  const vendor=view.adapter?.vendor
  const graphics=document.querySelector('#graphics')!
  const device=[view.backend,vendor?.toUpperCase(),view.adapter?.architecture].filter(Boolean).join(' · ')
  if(view.economy)quality.value='low'
  const preset=params.get('quality')
  if(preset && [...quality.options].some(option=>option.value===preset))quality.value=preset
  function previewFrame(s:number,route=0) {
    const frame=structuredClone(current)
    frame.player.model=selectedCar
    const ds=s-frame.player.s
    frame.player.s=s
    frame.player.route=route
    if(ds || frame.player.route!==current.player.route){
      // Keep a local street's counterflow off the ramp in camera previews.
      frame.traffic=frame.traffic.filter(car=>!isLocal(car.route) && !(isLocal(route) && car.d<5.45))
      for(const car of frame.traffic){
        car.s=wrap(car.s+ds)
        car.route=car.d>0?follow(car.s,car.d,route).route:0
      }
    }
    return frame
  }
  let mode=0, started=false, playing=false, dirty=true, last=0
  void loadPosterPrint().then(()=>{dirty=true})
  let orbitStart:number|undefined
  let menuRise:number|undefined
  let pauseMove=PAUSE_MOVES[mode]
  const portrait=matchMedia('(max-aspect-ratio: 1/1)')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  orbit.value=recall('orbit')==='cut'||(!recall('orbit') && reduced.matches)?'cut':'sweep'
  orbit.onchange=()=>remember('orbit',orbit.value)
  const livery=document.querySelector<HTMLSelectElement>('#livery')!
  livery.value=params.get('pause')||recall('livery')||'time'
  if(!livery.value)livery.value='time'
  menu.dataset.livery=livery.value
  livery.onchange=()=>{
    menu.dataset.livery=livery.value
    remember('livery',livery.value)
    dirty=true
  }
  const ms:number[]=[],cpu:number[]=[],passes:number[]=[]
  let warmed=false, warmedMenu=false
  let around:Surroundings|undefined,aroundTick=0
  // Hold and drag to glance around the cabin. Release to return to the road.
  let pointer:number|undefined, startX=0, startY=0, lookX=0, lookY=0
  function centerLook(){
    pointer=undefined
    lookX=lookY=0
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!playing||mode!==0||e.button!==0||pointer!==undefined)return
    pointer=e.pointerId
    startX=e.clientX
    startY=e.clientY
    canvas.setPointerCapture(pointer)
  })
  canvas.addEventListener('pointermove',e=>{
    if(pointer!==e.pointerId)return
    lookX=(e.clientX-startX)*3.5/innerWidth
    lookY=(e.clientY-startY)*1.4/innerHeight
  })
  canvas.addEventListener('lostpointercapture',e=>{if(e.pointerId===pointer)centerLook()})
  const cameraChoice=document.querySelector<HTMLSelectElement>('#camera')!
  function changeView(value:number) {
    mode=value
    centerLook()
    driveMenu.camera(mode)
  }
  function cycleView(){changeView((mode+1)%3);menuAudio.camera()}
  cameraChoice.onchange=()=>changeView(cameraChoice.selectedIndex)
  const controller=createResolution()
  const resolution=document.querySelector<HTMLSelectElement>('#resolution')!
  const resolutionLabel=document.querySelector('#resolutionLabel')!
  const shadows=document.querySelector<HTMLInputElement>('#sunShadows')!
  if(params.get('resolution')==='fixed')resolution.value='fixed'
  if(params.get('shadows')==='off')shadows.checked=false
  view.light.setEnabled(shadows.checked)
  const changes:{tick:number,scale:number,width:number,height:number}[]=[]
  let cpuMs=0,applied=1
  function updateGraphics(){
    const {width,height,scale}=view.dimensions()
    const suffix=scale===1?'':' · '+Math.round(scale*100)+'%'+(quality.value==='high'?' effects':'')
    graphics.textContent=device+' · '+width+' × '+height+suffix
  }
  function adapt(scale:number){
    if(applied===scale)return
    view.resolution(scale)
    applied=scale
    updateGraphics()
    if(test)changes.push({tick:current.tick,...view.dimensions()})
  }
  let padButtons=0, lastFeedback=0
  const showFps=document.querySelector<HTMLInputElement>('#showFps')!
  const fps=document.querySelector<HTMLElement>('#fps')!
  const reading=fps.querySelector('b')!
  showFps.checked=recall('showFps')==='on'
  showFps.onchange=()=>remember('showFps',showFps.checked?'on':'off')
  let fpsStart=0,frames=0
  const blur=document.querySelector<HTMLSelectElement>('#motionBlur')!
  blur.value=recall('motionBlur')||'auto'
  if(!blur.value)blur.value='auto'
  const motion=document.querySelector<HTMLInputElement>('#motion')!
  const savedMotion=recall('motion')
  motion.checked=savedMotion?savedMotion==='on':!matchMedia('(prefers-reduced-motion: reduce)').matches
  view.setMotion(motion.checked)
  let lastInput:DriverInput|undefined, settle=12
  function resize(){
    const automatic=quality.value==='ultra'?'natural':quality.value==='high'?'subtle':'off'
    const setting=blur.value==='auto'?automatic:blur.value
    blur.options[0].textContent='Auto · '+automatic
    blur.disabled=!motion.checked
    view.resize(quality.value,!motion.checked || setting==='off'?0:setting==='strong'?6:setting==='natural'?3.5:1.8)
    controller.reset(!!view.economy && quality.value==='low')
    applied=1
    last=cpuMs=0
    resolution.disabled=quality.value==='native'
    resolutionLabel.textContent=quality.value==='high'?'Effect resolution':'Resolution'
    resolution.closest('label')!.hidden=resolution.disabled
    updateGraphics()
    dirty=true
    settle=12
  }
  resize()
  window.addEventListener('resize',resize)
  resolution.onchange=resize
  shadows.onchange=()=>{
    view.light.setEnabled(shadows.checked)
    dirty=true
    settle=12
  }
  const sky=document.querySelector<HTMLSelectElement>('#sky')!
  const prev=document.querySelector<HTMLButtonElement>('#prev')!
  const next=document.querySelector<HTMLButtonElement>('#next')!
  const swatches=document.querySelector('#paints')!
  const colors={
    'Marina blue':'#305577','Isle green':'#105346','Carmine':'#ad1020','Ember':'#f25114',
    'Glacier silver':'#9ba9af','Pearl white':'#e7e5dc','Graphite':'#25292f','Aubergine':'#522e60',
    'Racing yellow':'#f6bd18','Pacific blue':'#228ab6','British green':'#1b4531'
  }
  const finishes:(keyof typeof colors)[][]=[
    ['Marina blue','Pearl white','Aubergine','Graphite','Racing yellow'],
    ['Isle green','Glacier silver','Pacific blue','Graphite','Carmine'],
    ['Carmine','Pacific blue','Pearl white','Aubergine','Graphite'],
    ['Ember','Pearl white','Racing yellow','Graphite','British green'],
    ['Glacier silver','British green','Carmine','Marina blue','Racing yellow']
  ]
  const paint=specs.map(spec=>spec.id==='wing'?finishes[0].indexOf('Racing yellow'):0)
  for(const [model,spec] of specs.entries())carChoice.add(new Option(spec.name,String(model)))
  let selectedCar=0
  const preview=location.hostname==='127.0.0.1' && params.get('audio')==='private'
  const choice=document.createElement('select')
  choice.id='recording'
  const installed=preview?await availableBanks():new Set<string>()
  const enabled=new Set(installed)
  if(preview){
    const label=document.createElement('label')
    label.append('Exhaust only',choice)
    volume.closest('.tuning')!.before(label)
    choice.onchange=()=>{
      const id=specs[selectedCar].id
      if(choice.value==='preview')enabled.add(id)
      else enabled.delete(id)
      audio.setPreview(enabled.has(id))
    }
  }
  function paintCar(label:keyof typeof colors){
    view.setPaint(colors[label])
    document.querySelector('#paintName')!.textContent=label
  }
  function showCar(){
    menuAudio.car(selectedCar)
    audio.preloadEngine(selectedCar)
    if(preview){
      const id=specs[selectedCar].id
      choice.replaceChildren(new Option('Normal game mix','shared'))
      choice.disabled=!installed.has(id)
      if(!choice.disabled)choice.add(new Option(id==='wing'?'Filtered engine':'Local exhaust','preview'))
      choice.value=enabled.has(id)?'preview':'shared'
      audio.setPreview(enabled.has(id))
    }
    driveMenu.car(selectedCar)
    swatches.replaceChildren()
    for(const [i,label] of finishes[selectedCar].entries()){
      const button=document.createElement('button')
      button.title=label
      button.setAttribute('aria-label',label)
      button.style.setProperty('--finish',colors[label])
      button.onclick=()=>{
        if(carChoice.disabled)return
        paint[selectedCar]=i
        paintCar(label)
        for(const b of swatches.children)b.setAttribute('aria-pressed',String(b===button))
        dirty=true
        settle=4
      }
      button.setAttribute('aria-pressed',String(i===paint[selectedCar]))
      swatches.append(button)
    }
    paintCar(finishes[selectedCar][paint[selectedCar]])
  }
  function setCar(index:number){
    if(carChoice.disabled||playing)return
    if(index===selectedCar)return
    carChoice.value=String(index)
    carChoice.dispatchEvent(new Event('change'))
  }
  function cycleCar(delta:number){setCar((selectedCar+delta+specs.length)%specs.length)}
  prev.onclick=()=>cycleCar(-1)
  next.onclick=()=>cycleCar(1)
  const place=document.querySelector<HTMLSelectElement>('#place')!
  for(const [i,{name}] of STARTS.entries())place.add(new Option(name,String(i)))
  function updateLocation(s:number,route=0){
    const bridge=!route && BRIDGES.find(b=>s>=b.from && s<=b.to)
    document.querySelector('#location b')!.textContent=bridge?bridge.name:districtName(s,route)
  }
  function travel(s:number,route:number){
    if(playing)return
    worker.postMessage({travel:{s,route}})
    updateLocation(s,route)
    dirty=true
    settle=20
  }
  const driveMenu=createMenu({setCar,cycleCar,cycleView,travelTo:choosePlace,elevation:view.terrain.height,location:()=>current.player,
    highlight:()=>{if(!portrait.matches && livery.value!=='classic')dirty=true},
    redraw:()=>{
      if(!playing && menu.dataset.panel==='home' && !reduced.matches && orbit.value==='sweep')menuRise=performance.now()
      dirty=true
      settle=10
    }})
  function choosePlace(index:number){
    const {s,route,name}=STARTS[index]
    place.selectedIndex=index
    travel(s,route)
    document.querySelector('#location b')!.textContent=name
  }
  place.onchange=()=>choosePlace(place.selectedIndex)
  const atlas=createAtlas(view.terrain,index=>{
    choosePlace(index)
    driveMenu.reset()
    drive.focus({preventScroll:true})
  },()=>started?current.player:undefined,driveMenu.destination)
  const startAt=params.get('start')
  if(startAt!==null && Number.isFinite(+startAt)){
    const s=wrap(+startAt),route=follow(s,7.3,Number(params.get('route'))||0).route
    const index=nearestStart(s,route)
    if(STARTS[index].s===s && STARTS[index].route===route)choosePlace(index)
    else{
      place.selectedIndex=index
      travel(s,route)
    }
  }else{
    choosePlace(STARTS.findIndex(p=>p.name==='Rocha Strait Bridge'))
  }
  const requested=params.get('car')
  let selectedQuality=quality.value
  const initialCar=Math.max(0,specs.findIndex(spec=>spec.id===requested))
  try{
    await view.loadDriver(initialCar,selectedQuality)
    selectedCar=initialCar
  }catch(e){
    if(!initialCar)throw e
    await view.loadDriver(0,selectedQuality)
    status.textContent='Requested car unavailable. BMW M4 Winged is ready.'
  }
  carChoice.value=String(selectedCar)
  showCar()
  loaded('Warming the cameras')
  // Build every shader the new scene needs before the start button comes back,
  // or the first seconds of the drive freeze while the graphics chip catches up.
  async function prepared(){
    dirty=true
    warmed=false
    settle=12
    await new Promise<void>(done=>{
      const check=()=>{if(warmed && settle<=2)done();else requestAnimationFrame(check)}
      check()
    })
    await view.idle()
  }
  quality.onchange=carChoice.onchange=async()=>{
    if(playing)return
    const saved=caption.textContent
    quality.disabled=carChoice.disabled=sky.disabled=weather.disabled=drive.disabled=true
    caption.textContent='Loading car'
    try{
      await view.loadDriver(+carChoice.value,quality.value)
      selectedQuality=quality.value
      resize()
      selectedCar=+carChoice.value
      showCar()
      status.textContent=''
      await prepared()
    }catch(e){
      console.error(e)
      carChoice.value=String(selectedCar)
      quality.value=selectedQuality
      status.textContent='Could not load this car. Your previous car is ready.'
    }finally{
      quality.disabled=carChoice.disabled=sky.disabled=weather.disabled=drive.disabled=false
      caption.textContent=saved
    }
  }
  const weather=document.querySelector<HTMLSelectElement>('#weather')!
  const strengths:Record<string,number>={clear:0,light:.4,rain:.7,storm:1}
  weather.onchange=sky.onchange=async ()=>{
    if(playing)return
    quality.disabled=carChoice.disabled=sky.disabled=weather.disabled=drive.disabled=true
    const previousCaption=caption.textContent
    caption.textContent='Loading sky'
    try{
      const wet=strengths[weather.value]
      await view.changeSky(sky.value as 'day'|'sunset'|'night',wet)
      rain=wet
      await prepared()
    }catch(error){
      sky.value='day'
      weather.value=Object.keys(strengths).find(k=>strengths[k]===rain)!
      console.error(error)
      status.textContent='This sky is unavailable. Clear day is still ready.'
    }finally{
      caption.textContent=previousCaption
      quality.disabled=carChoice.disabled=sky.disabled=weather.disabled=drive.disabled=false
      driveMenu.weather()
    }
  }
  const sensitivity=document.querySelector<HTMLInputElement>('#laneChangeSensitivity')!
  const readout=document.querySelector<HTMLOutputElement>('#laneChangeValue')!
  const storageKey='no-hesi.laneChangeSensitivity'
  try {
    const saved=Number(localStorage.getItem(storageKey))
    if(saved>=+sensitivity.min && saved<=+sensitivity.max)sensitivity.valueAsNumber=saved
  }catch{ /* Storage may be disabled. The slider still works for this session. */ }
  function updateTrack(input:HTMLInputElement){
    const fill=(input.valueAsNumber-Number(input.min))/(Number(input.max)-Number(input.min))
    input.parentElement!.style.setProperty('--fill',fill*100+'%')
  }
  function updateSensitivity(){
    updateTrack(sensitivity)
    laneChangeSensitivity=sensitivity.valueAsNumber/100
    readout.value=sensitivity.value+'%'
    sensitivity.setAttribute('aria-valuetext',readout.value)
  }
  function saveSensitivity(){
    try{localStorage.setItem(storageKey,sensitivity.value)}catch{ /* Session only. */ }
  }
  updateSensitivity()
  sensitivity.oninput=updateSensitivity
  sensitivity.onchange=saveSensitivity
  document.querySelector<HTMLButtonElement>('#resetLaneChange')!.onclick=()=>{
    sensitivity.value=sensitivity.defaultValue
    updateSensitivity()
    saveSensitivity()
  }
  function remember(key:string,value:string){
    try{localStorage.setItem('no-hesi.'+key,value)}catch{ /* Session only. */ }
  }
  function recall(key:string){
    try{return localStorage.getItem('no-hesi.'+key)}catch{return null}
  }
  const brakes=document.querySelector<HTMLInputElement>('#brakePower')!
  const brakeReadout=document.querySelector<HTMLOutputElement>('#brakeValue')!
  const savedBrakes=Number(recall('brakeLevel'))
  if(savedBrakes>=+brakes.min && savedBrakes<=+brakes.max)brakes.valueAsNumber=savedBrakes
  function updateBrakes(){
    updateTrack(brakes)
    brakePower=brakes.valueAsNumber
    brakeReadout.value=brakePower.toFixed(1)+'×'
    brakes.setAttribute('aria-valuetext',brakePower.toFixed(1)+' times')
  }
  updateBrakes()
  brakes.oninput=updateBrakes
  brakes.onchange=()=>remember('brakeLevel',brakes.value)
  document.querySelector<HTMLButtonElement>('#resetBrakes')!.onclick=()=>{
    brakes.value=brakes.defaultValue
    updateBrakes()
    remember('brakeLevel',brakes.value)
  }
  const steering=document.querySelector<HTMLInputElement>('#assist')!
  assist=steering.checked=recall('assist')!=='off'
  steering.onchange=()=>{
    assist=steering.checked
    remember('assist',assist?'on':'off')
  }
  const gearbox=document.querySelector<HTMLSelectElement>('#gearbox')!
  if(recall('gearbox')==='manual')gearbox.value='manual'
  manual=gearbox.value==='manual'
  gearbox.onchange=()=>{
    manual=gearbox.value==='manual'
    remember('gearbox',gearbox.value)
  }
  blur.onchange=()=>{
    remember('motionBlur',blur.value)
    resize()
  }
  motion.onchange=()=>{
    view.setMotion(motion.checked)
    remember('motion',motion.checked?'on':'off')
    resize()
    dirty=true
  }
  const hud=createHud(()=>recall('records'),text=>remember('records',text))
  const scoring=document.querySelector<HTMLInputElement>('#scoring')!
  scoring.checked=recall('scoring')!=='off'
  hud.setEnabled(scoring.checked)
  function showResults(){
    const {enabled,score,combo,records,lastPass}=hud.summary
    const speed=started?Math.round(Math.abs(current.player.speed)*3.6):0
    const title=document.querySelector('#scoreTitle')!
    const value=document.querySelector<HTMLElement>('#scoreValue')!
    const multiple=document.querySelector('#scoreCombo')!
    title.textContent=enabled?(started?'Run score':'Best run'):'Speed'
    value.textContent=(enabled?(started?score:records.best):speed).toLocaleString('en-US')
    value.style.setProperty('--digits',String(Math.max(6,value.textContent.length)))
    multiple.textContent=enabled?'×'+(started?combo:records.combo||1):'km/h'
    snapshot.textContent=!enabled?'':started?lastPass||speed+' km/h':records.close?
      records.close.toLocaleString('en-US')+' close '+(records.close===1?'pass':'passes'):''
  }
  showResults()
  scoring.onchange=()=>{
    hud.setEnabled(scoring.checked)
    showResults()
    remember('scoring',scoring.checked?'on':'off')
  }
  // Press again to cancel. A turn signal also cancels once the lane change is done.
  function indicate(side:number){
    if(!playing)return
    signal=signal===side?0:side
    signalFrom=current.player.d
  }
  const [leftArrow,beamLight,rightArrow]=document.querySelectorAll('#turn svg')
  let arrowState=0,beamState=false
  function showSignals(){
    const p=current.player
    if(Math.abs(signal)===1 && (p.d-signalFrom)*signal>2.7 && Math.abs(p.yaw)<.035)signal=0
    if(!!p.flash!==beamState){
      beamState=!!p.flash
      beamLight.classList.toggle('on',beamState)
    }
    const [left,right]=lit(p.signal,p.signalTicks)
    const next=+left+2*+right
    if(next===arrowState)return
    // Silent when the driver cancels, a click for every flash in between.
    if(next || p.signal)audio.tick(!!next)
    arrowState=next
    leftArrow.classList.toggle('on',left)
    rightArrow.classList.toggle('on',right)
  }
  function paddle(shift:number){if(playing && manual)worker.postMessage({shift})}
  const mute=document.querySelector<HTMLButtonElement>('#mute')!
  function restoreRange(input:HTMLInputElement){
    const v=recall(input.id)
    if(v!==null && +v>=+input.min && +v<=+input.max)input.value=v
  }
  restoreRange(volume)
  restoreRange(fov)
  let unmuted=+volume.value || 72
  function updateSound(){
    updateTrack(volume)
    audio.setVolume(+volume.value/100)
    menuAudio.setVolume(+volume.value/100)
    const silent=volume.value==='0'
    if(!silent)unmuted=+volume.value
    mute.setAttribute('aria-pressed',String(silent))
    mute.title=silent?'Unmute sound':'Mute sound'
    mute.setAttribute('aria-label',mute.title)
    document.querySelector('output[for=volume]')!.textContent=volume.value+'%'
  }
  function updateFov(){
    updateTrack(fov)
    document.querySelector('output[for=fov]')!.textContent=fov.value+'°'
    dirty=true
  }
  volume.oninput=updateSound
  fov.oninput=updateFov
  volume.onchange=fov.onchange=()=>{remember('volume',volume.value);remember('fov',fov.value)}
  mute.onclick=()=>{
    volume.value=volume.value==='0'?String(unmuted):'0'
    updateSound()
    remember('volume',volume.value)
  }
  updateSound()
  updateFov()
  document.querySelector('#fullscreen')!.addEventListener('click',()=>{
    if(document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen()
  })
  document.querySelector('#credits')!.addEventListener('click',()=>window.open('/credits.html','_blank','noopener'))
  let inspectingPlate=false
  function showPlate(show:boolean){
    if(playing || inspectingPlate===show)return
    menuAudio.plate(show)
    inspectingPlate=show
    orbitStart=undefined
    menu.classList.remove('sweeping')
    menu.hidden=show
    dirty=true
    settle=3
  }
  function enter(active:boolean) {
    if(drive.disabled||playing===active)return
    menuAudio.enter(active,started)
    menuRise=undefined
    inspectingPlate=false
    playing=active
    pause.hidden=!active
    fps.hidden=true
    fpsStart=frames=0
    started=true
    keys.clear()
    centerLook()
    last=0
    controller.sample(0,0)
    menu.hidden=active
    hud.setVisible(active)
    document.querySelector<HTMLElement>('#turn')!.hidden=!active
    if(!active)hud.checkpoint()
    driveMenu.reset()
    menu.toggleAttribute('data-paused',!active)
    if(!active){
      // C and Esc can arrive together between frames. Match the image
      // actually on screen, and leave the selected mode intact for resume.
      pauseMove=PAUSE_MOVES[view.drivingMode??mode]
      menu.style.setProperty('--reveal-ms',pauseMove.reveal+'ms')
    }
    orbitStart=!active && view.drivingMode!==undefined && orbit.value==='sweep' && !document.hidden?performance.now():undefined
    menu.classList.toggle('sweeping',orbitStart!==undefined)
    if(active){
      if(motion.checked && !reduced.matches && !portrait.matches && livery.value!=='classic'){
        document.getElementById('release')!.animate(
          [{translate:'0 0'},{translate:'-105% 0'}],
          {duration:180,easing:'cubic-bezier(.4,0,.18,1)'})
      }
      waitForRelease=!!activePad()?.buttons[0]?.pressed
      // The pause menu renders at full quality. Restore the last driving
      // budget before the first frame back on the road.
      if(resolution.value==='auto' && !resolution.disabled)adapt(controller.scale)
    }
    if(active)void audio.start().catch(e=>{console.error(e);status.textContent="Sound unavailable. Reload to retry."})
    else {
      audio.pause()
      caption.textContent='Resume'
      adapt(1)
      settle=10
      document.querySelector('#mode')!.textContent='PAUSED'
      document.querySelector('#quickDrive kbd')!.textContent='Esc'
      document.querySelector('#quickDrive span')!.textContent='Resume'
      updateLocation(current.player.s,current.player.route)
      showResults()
    }
    drive.blur()
    dirty=true
    lastInput=controls(activePad())
    worker.postMessage({playing, model:selectedCar, input:lastInput})
  }
  function sendInput(pad:Gamepad|null|undefined){
    const input=controls(pad)
    if(!lastInput || input.steer!==lastInput.steer || input.laneChangeSensitivity!==lastInput.laneChangeSensitivity ||
        input.throttle!==lastInput.throttle || input.brake!==lastInput.brake ||
        input.handbrake!==lastInput.handbrake || input.analog!==lastInput.analog || input.manual!==lastInput.manual ||
        input.brakePower!==lastInput.brakePower || input.signal!==lastInput.signal || input.assist!==lastInput.assist || input.rain!==lastInput.rain || input.flash!==lastInput.flash){
      lastInput=input
      worker.postMessage({input})
    }
  }
  drive.onclick=()=>enter(true)
  pause.onclick=()=>enter(false)
  window.addEventListener('keydown',e=>{
    if(e.repeat){
      if(playing)e.preventDefault()
      return
    }
    if(atlas.dialog.open){
      if(e.code==='KeyM' && !e.ctrlKey && !e.metaKey && !e.altKey)atlas.dialog.close()
      return
    }
    if(!playing && !drive.disabled && e.code==='KeyM' && !inspectingPlate && !e.ctrlKey && !e.metaKey && !e.altKey){
      e.preventDefault()
      document.getElementById('openMap')!.click()
      return
    }
    if(e.code==='Escape') {
      if(inspectingPlate)showPlate(false)
      else if(driveMenu.close())e.preventDefault()
      else if(started) enter(!playing)
      return
    }
    if(!playing) {
      if(e.ctrlKey||e.metaKey||e.altKey||inspectingPlate)return
      if(!(e.target instanceof HTMLSelectElement)){
        if(e.code==='KeyP' && !drive.disabled)showPlate(true)
        if(e.code==='KeyC')cycleView()
      }
      if(e.code==='KeyK' && driveMenu.panel==='home')document.querySelector<HTMLButtonElement>('#bindings')!.click()
      if(e.code.startsWith('Arrow') && driveMenu.navigation(e.code))e.preventDefault()
      if(e.code==='Enter'&&document.activeElement===document.body && driveMenu.panel==='home')enter(true)
      return
    }
    e.preventDefault()
    keys.add(e.code)
    // Dispatch keyboard edges even if the renderer is busy between frames.
    sendInput(activePad())
    if(e.code==='KeyC')cycleView()
    if(preview && e.code==='KeyB' && !choice.disabled){
      choice.value=choice.value==='preview'?'shared':'preview'
      choice.dispatchEvent(new Event('change'))
    }
    if(e.code==='KeyR')worker.postMessage({reset:true})
    if(e.code==='Comma')indicate(-1)
    if(e.code==='Period')indicate(1)
    if(e.code==='KeyH')indicate(2)
    // Match the printed symbol, wherever a keyboard layout puts it.
    if(e.key==='+' || e.key==='=' || e.code==='NumpadAdd')paddle(1)
    if(e.key==='-' || e.key==='_' || e.code==='NumpadSubtract')paddle(-1)
  })
  window.addEventListener('keyup',e=>{
    if(e.code==='KeyP')showPlate(false)
    if(keys.delete(e.code) && playing)sendInput(activePad())
  })
  window.addEventListener('blur',()=>{showPlate(false);enter(false)})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)enter(false)})
  if(test)Object.assign(window,{driveTest:{ms,cpu,passes,scene:view.scene,gpu:view.gpu,backend:view.backend,vendor:view.adapter?.vendor,
    adapter:view.adapter && {vendor,architecture:view.adapter.architecture,fallback:view.adapter.isFallbackAdapter},
    resolution:()=>({...view.dimensions(),targets:view.targets(),changes,shadowPasses:view.light.passes,
      shadowMap:view.light.size,shadowProfile:{...view.light.profile,filter:view.light.filter}}),
    setScale(value:number){
      if(playing || value<.75 || value>1 || !Number.isFinite(value))throw RangeError('Invalid test resolution')
      adapt(value)
    },
    state:()=>({frame:current,mode,playing,audio:audio.state(),engine:audio.engine(),calls:view.renderer.info.render.drawCalls,triangles:view.renderer.info.render.triangles}),
    clear(){ms.length=cpu.length=passes.length=view.gpu.length=0},
    prepareAudio:()=>audio.start(),
    queueTape(first:number,inputs:DriverInput[]){
      if(playing || first<=current.tick)throw Error('Queue future ticks while paused')
      worker.postMessage({tape:{first,inputs}})
    },
    audioTrack:()=>audio.capture(),
    currentClip:()=>audio.currentClip(),
    async inspect(s:number,cam:number,route=0,speed=0){
      if(playing)throw Error('Pause before inspecting a location')
      menu.hidden=true
      orbitStart=undefined
      // A pending menu redraw would overwrite the fixed camera at the next RAF.
      dirty=false
      view.light.invalidate()
      const frame=previewFrame(s,route)
      const start=performance.now()
      for(let i=0;i<12;i++){
        const time=await new Promise<number>(done=>requestAnimationFrame(done))
        // A repeatable moving camera ending at the requested station for paired captures.
        if(speed){
          frame.player.speed=speed
          frame.player.s=wrap(s-speed*(11-i)/60)
          frame.tick+=2
        }
        view.render(frame,cam,speed?start+i*1000/60:time,+fov.value)
      }
    }
  }})
  function loop(now:number){
    const pad=activePad()
    const pressed=pad?.buttons.reduce((bits,b,i)=>bits|(Number(b.pressed)<<i),0)??0
    const down=pressed&~padButtons
    if(down)menuAudio.gamepad()
    padButtons=pressed
    if(!(pressed & 1))waitForRelease=false
    if(atlas.dialog.open){
      if(down)atlas.gamepad(down)
    }else if(down & (1<<9))enter(!playing)
    else if(down && !playing && !drive.disabled && !inspectingPlate)driveMenu.gamepad(down)
    if(playing){
      if(down & (1<<3))cycleView()
      if(down & (1<<2))worker.postMessage({reset:true})
      if(down & (1<<5))paddle(1)
      if(down & (1<<4))paddle(-1)
      if(down & (1<<14))indicate(-1)
      if(down & (1<<15))indicate(1)
      if(down & (1<<13))indicate(2)
    }
    if(current && (playing||dirty)){
      const t0=performance.now()
      const adaptive=playing && resolution.value==='auto' && !resolution.disabled
      if(adaptive && last)adapt(controller.sample(now-last,cpuMs,view.timing()))
      const frame=playing&&current.player.model===selectedCar?interpolated(now):{...current,player:{...current.player,model:selectedCar}}
      if(playing){
        if(!around || frame.tick-aroundTick>30 || frame.tick<aroundTick){
          around=surroundings(frame.player,view.terrain,view.rain,view.night)
          aroundTick=frame.tick
        }
        audio.update(frame,mode===0,around)
        showSignals()
        // Score the worker's own frames. Presented poses are interpolated.
        for(const {kind,combo,side,gap,chain} of hud.update(current,now)){
          if(kind==='pass')continue
          const strength=kind==='close'?.55:kind==='razor'?.85:1
          audio.accent(side,strength,combo,chain)
          view.pulse(jolt(gap))
          if(pad?.vibrationActuator?.playEffect){
            lastFeedback=now
            void pad.vibrationActuator.playEffect('dual-rumble',{duration:90,weakMagnitude:.5*strength,strongMagnitude:.12}).catch(()=>{lastFeedback=now+5000})
          }
        }
        const {slip,impact}=frame.player
        if(pad?.vibrationActuator?.playEffect && now-lastFeedback>80 && (slip>.15||impact>.05)) {
          lastFeedback=now
          void pad.vibrationActuator.playEffect('dual-rumble',{
            duration:95,weakMagnitude:slip*.43,strongMagnitude:impact*.8
          }).catch(()=>{lastFeedback=now+5000})
        }
        sendInput(pad)
        if(test && last)ms.push(now-last)
        last=now
      } else last=0
      if(!warmed) {
        // Cover both light environments and rear-camera material variants.
        // These are presentation-only frames. The worker is still paused at tick 0.
        view.setWarming(true,racers)
        view.render(previewFrame(TUNNEL[0]+160),0,now-100,+fov.value)
        if(!warmedMenu)loaded('Warming the cameras')
        view.render(frame,0,now,+fov.value)
        if(!warmedMenu)loaded('Framing the car')
        view.setWarming(false)
        warmed=true
      }
      const axis=(i:number)=>{
        const value=pad?.axes[i]??0
        return Math.sign(value)*Math.max(0,Math.abs(value)-.12)/.88
      }
      const glance=(Number(keys.has('KeyE'))-Number(keys.has('KeyQ')))*.87
      const horizontal=playing&&mode===0?glance+lookX+axis(2)*1.62:0
      const vertical=playing&&mode===0?lookY+axis(3)*.42:0
      const progress=orbitStart===undefined?1:Math.min(1,Math.max(0,(now-orbitStart)/pauseMove.duration))
      if(menuRise!==undefined && now-menuRise>=pauseMove.reveal)menuRise=undefined
      const shot=playing||inspectingPlate?undefined:{
        from:pauseMove.from,front:started || driveMenu.panel==='collection',progress,portrait:portrait.matches,
        detail:driveMenu.panel==='collection',settings:driveMenu.panel==='settings',
        poster:driveMenu.panel==='home' && !portrait.matches && livery.value!=='classic' ? {
          livery:livery.value,selection:driveMenu.selection,
          view:started ? pauseMove.from : 'launch' as const,
          reveal:reduced.matches || orbit.value==='cut' ? 1 : !warmedMenu ? 0 :
            (menuRise===undefined ? progress*pauseMove.duration : now-menuRise)/pauseMove.reveal
        }:undefined
      }
      const mask=view.render(frame,playing?mode:inspectingPlate?3:-1,now,+fov.value,horizontal,vertical,adaptive,shot)
      if(orbitStart!==undefined){
        // Accumulate stationary frames for Ultra after the last orbit frame.
        settle=10
        if(progress===1){
          orbitStart=undefined
          menu.classList.remove('sweeping')
        }
      }
      cpuMs=performance.now()-t0
      if(test && playing){cpu.push(cpuMs);passes.push(mask)}
      // Only count completed driving renders. Paused redraws and physics ticks are independent.
      if(playing && showFps.checked){
        if(!fpsStart)fpsStart=now
        else frames++
        if(now-fpsStart>=500){
          const value=String(Math.round(frames*1000/(now-fpsStart)))
          if(reading.textContent!==value)reading.textContent=value
          if(fps.hidden)fps.hidden=false
          fpsStart=now
          frames=0
        }
      }
      if(!started) {
        if(!warmedMenu && tasks===17)loaded('Finishing the paint')
        if(settle<=1 && !warmedMenu){
          warmedMenu=true
          loaded('Checking the grid')
          void view.idle().then(()=>{
            loaded('Ready')
            ignition.finish()
            prev.disabled=next.disabled=quality.disabled=sky.disabled=weather.disabled=carChoice.disabled=false
            document.body.classList.remove('loading')
            if(!reduced.matches && orbit.value==='sweep' && !portrait.matches && livery.value!=='classic'){
              menuRise=performance.now()
              dirty=true
              settle=10
            }
            drive.disabled=false
            caption.textContent='Play'
            driveMenu.weather()
          })
        }
      }
      dirty=settle>0 || menuRise!==undefined
      if(settle>0)settle--
    }
    requestAnimationFrame(loop)
  }
  loop(performance.now())
}
main().catch(fail)
