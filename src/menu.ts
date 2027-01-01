import {specs} from './dynamics.ts'
import {createMap,nearestStart} from './menuMap.ts'

type Panel='home'|'settings'|'collection'
const element=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const button=(id:string)=>element<HTMLButtonElement>(id)
const select=(id:string)=>element<HTMLSelectElement>(id)

// The selection strip uses the model badge. The spec sheet and accessible
// names always include the full make and trim.
const badges:Record<string,string>={
  wing:'M4 Winged',competition:'M4 Competition',rx8:'RX-8',supra:'GR Supra','911':'911'
}
const torqueScale=Math.max(...specs.flatMap(car=>car.torque))

function showSpecs(spec:typeof specs[number]){
  const {name,frontDrive,GEARS,MASS,limit,torque}=spec
  const format=(value:number)=>value.toLocaleString('en-US')
  const vehicle=element('vehicle')
  vehicle.textContent=name
  vehicle.toggleAttribute('data-long',name.length>20)
  element('drivetrain').textContent=frontDrive?'AWD':'RWD'
  element('transmission').textContent=(GEARS.length-1)+'-speed'
  element('mass').textContent=format(MASS)+' kg'
  element('revLimit').textContent=format(limit)+' RPM limit'

  // Each sample in dynamics.ts is 1,000 RPM apart. Interpolate the last
  // segment at the actual limiter and use one vertical scale for the fleet.
  const samples=torque.slice(0,Math.ceil(limit/1000))
  const k=samples.length-1
  const end=torque[k]+(torque[k+1]-torque[k])*(limit/1000-k)
  const peak=Math.max(...samples,end)
  const points=samples.map((nm,i)=>[i*1000,nm])
  points.push([limit,end])
  const shape=points.map(([rpm,nm])=>100*rpm/limit+'% '+(100-95*nm/torqueScale)+'%')
  const plot=element('torqueCurve')
  plot.style.setProperty('--curve','polygon(0 100%,'+shape.join(',')+',100% 100%)')
  plot.setAttribute('aria-label','Full-load torque peaks at '+peak+' newton metres. Rev limit '+format(limit)+' RPM.')
  element('peakTorque').textContent=peak+' Nm'
}

const bindings=[
  ['Accelerate','W / ↑','RT'],['Brake / reverse','S / ↓','LT'],
  ['Steer','A D / ← →','Left stick'],['Look','Q E / Drag','Right stick'],
  ['Camera','C','Y'],['Handbrake','Space','A'],['Signal','Comma / Period','← →'],
  ['Hazards','H','↓'],['Flash','F','↑'],['Shift down / up','− / +','LB / RB'],
  ['Reset car','R','X'],['Pause / resume','Esc','Start'],['Inspect plate','Hold P','—'],
  ['Map in menu','M','X']
]

interface Actions {
  elevation:(x:number,z:number)=>number
  setCar:(index:number)=>void
  cycleCar:(delta:number)=>void
  cycleView:()=>void
  travelTo:(index:number)=>void
  redraw:()=>void
  highlight:()=>void
  location:()=>{s:number,route?:number}
}

export function createMenu(actions:Actions) {
  const menu=element('menu'),board=element('board'),settings=element('settings')
  const config=button('config'),drive=button('drive'),climate=button('climate')
  const back=button('back'),collection=button('collection'),world=button('world')
  const lineup=element('collectionPanel')
  const map=createMap(actions.elevation)
  const home=[drive,collection,config]
  const list=element('lineup')
  const cars=specs.map((spec,i)=>{
    const item=document.createElement('button'),model=document.createElement('span')
    model.textContent=badges[spec.id]??spec.name
    item.setAttribute('aria-label',spec.name)
    item.append(model)
    item.className='car-'+spec.id
    item.onclick=()=>{if(!drive.disabled)actions.setCar(i)}
    list.append(item)
    return item
  })
  for(const row of bindings){
    const tr=document.createElement('tr')
    for(const value of row){
      const cell=document.createElement('td')
      cell.textContent=value
      tr.append(cell)
    }
    element('controlList').append(tr)
  }

  const categories=element('categories')
  const tabs=[...categories.querySelectorAll('button')]
  const scroll=settings.querySelector<HTMLElement>('.scroll')!
  const portrait=matchMedia('(max-aspect-ratio: 1/1)')
  function orientTabs(){
    categories.setAttribute('aria-orientation',portrait.matches?'horizontal':'vertical')
  }
  orientTabs()
  portrait.addEventListener('change',orientTabs)
  const pageFor=(tab:HTMLButtonElement)=>element(tab.getAttribute('aria-controls')!)
  const controls=button('bindings'),worldTab=button('worldTab')
  let panel:Panel='home',active=tabs[0],previous:HTMLButtonElement|undefined
  let opener=drive
  function choose(tab:HTMLButtonElement,focus=false){
    previous=tab===controls && active!==controls?active:undefined
    active=tab
    for(const item of tabs){
      const selected=item===active
      item.tabIndex=selected?0:-1
      item.setAttribute('aria-selected',String(selected))
      pageFor(item).hidden=!selected
    }
    scroll.scrollTop=0
    if(tab===worldTab){
      const {s,route}=actions.location()
      map.locate(s,route)
    }
    if(focus)tab.focus({preventScroll:true})
  }
  function focusSetting(){
    const page=pageFor(active)
    const target=page.querySelector<HTMLElement>('select:enabled,input:enabled,button:enabled')??page
    target.focus()
  }
  for(const tab of tabs)tab.onclick=e=>{
    if(panel==='home')openSettings(tab)
    else if(active!==tab)choose(tab)
    else if(e.detail===0)focusSetting()
  }

  function mark(selected:HTMLElement){
    if(selected.hasAttribute('data-active'))return
    for(const item of home)item.toggleAttribute('data-active',selected===item)
    actions.highlight()
  }
  for(const tile of home){
    tile.addEventListener('pointerenter',()=>{if(panel==='home')mark(tile)})
    tile.addEventListener('focus',()=>{if(panel==='home')mark(tile)})
  }
  board.addEventListener('pointerleave',()=>{
    if(panel==='home') mark(home.find(tile=>tile.matches(':focus-visible'))??drive)
  })
  function setPanel(next:Panel,focus=false){
    if(panel===next){
      if(next==='home')mark(drive)
      return
    }
    panel=next
    menu.dataset.panel=next
    settings.hidden=next!=='settings'
    lineup.hidden=back.hidden=next!=='collection'
    config.setAttribute('aria-expanded',String(next==='settings'))
    config.setAttribute('aria-label',next==='settings'?'Back to drive menu':'Settings')
    if(next==='home'){
      if(focus)opener.focus({preventScroll:true})
      mark(focus && opener!==world?opener:drive)
    }else if(next==='collection'){
      opener=collection
      cars[select('car').selectedIndex]?.focus({preventScroll:true})
      element('carDetails').scrollTop=0
    }
    actions.redraw()
  }
  function openSettings(tab:HTMLButtonElement){
    opener=tab===worldTab?world:config
    setPanel('settings')
    choose(tab,true)
    previous=undefined
  }
  function close(focus=true){
    if(panel==='home')return false
    if(panel==='settings' && previous)choose(previous,focus)
    else setPanel('home',focus)
    return true
  }
  back.onclick=e=>close(e.detail===0)
  config.onclick=e=>{
    if(panel==='settings')close(e.detail===0)
    else openSettings(tabs[0])
  }
  collection.onclick=()=>setPanel('collection')
  world.onclick=()=>openSettings(worldTab)
  climate.onclick=()=>{
    openSettings(worldTab)
    select('sky').scrollIntoView({block:'nearest'})
  }
  button('travel').onclick=()=>{
    if(drive.disabled)return
    actions.travelTo(select('destination').selectedIndex)
    setPanel('home')
  }
  button('cameraHint').onclick=()=>actions.cycleView()
  button('quickDrive').onclick=()=>drive.click()
  for(const control of document.querySelectorAll<HTMLButtonElement>('[data-adjust]')){
    const input=control.parentElement!.querySelector('input')!
    control.onclick=()=>step(input,Number(control.dataset.adjust))
  }
  function step(input:HTMLInputElement,direction:number){
    if(direction>0)input.stepUp()
    else input.stepDown()
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(new Event('change'))
  }
  function camera(mode:number){
    const cameras=select('camera')
    cameras.selectedIndex=mode
    button('cameraHint').querySelector('span')!.textContent=cameras.options[mode].text
  }
  function car(index:number){
    select('car').toggleAttribute('data-long',specs[index].name.length>20)
    showSpecs(specs[index])
    cars.forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)))
    if(panel==='collection' && list.contains(document.activeElement))cars[index].focus({preventScroll:true})
  }
  function weather(){
    const sky=select('sky'),rain=select('weather')
    const label=rain.value==='clear'?sky.selectedOptions[0].text:rain.selectedOptions[0].text
    climate.querySelector('span')!.textContent=label
    climate.disabled=false
    climate.dataset.sky=rain.value==='clear'?sky.value:'rain'
  }

  // D-pad and keyboard follow the actual tile arrangement. A gamepad also
  // steps through native settings without requiring the OS select popup.
  function navigation(key:string,pad=false){
    const current=document.activeElement as HTMLElement
    const dx=Number(key==='ArrowRight')-Number(key==='ArrowLeft')
    const dy=Number(key==='ArrowDown')-Number(key==='ArrowUp')
    if(panel==='home'){
      if(dx){actions.cycleCar(dx);return true}
      const index=Math.max(0,home.findIndex(b=>b===current))
      home[(index+dy+home.length)%home.length].focus()
      return true
    }
    if(panel==='collection'){
      if(dx)actions.cycleCar(dx)
      else {
        const index=cars.findIndex(b=>b===current)
        if(!pad && index<0 && current!==document.body)return false
        const start=index<0?select('car').selectedIndex:index
        cars[(start+dy+cars.length)%cars.length].focus()
      }
      return true
    }
    if(categories.contains(current)){
      const step=portrait.matches?dx:dy
      if(step)choose(tabs[(tabs.indexOf(active)+step+tabs.length)%tabs.length],true)
      else if((portrait.matches?dy:dx)>0)focusSetting()
      else config.focus()
      return true
    }
    if(!pad)return false
    if(active===controls && dy && current===pageFor(controls)){
      scroll.scrollBy(0,dy*90)
      return true
    }
    if(dx && current instanceof HTMLSelectElement){
      const count=current.options.length
      current.selectedIndex=(current.selectedIndex+dx+count)%count
      current.dispatchEvent(new Event('change'))
      return true
    }
    if(dx && current instanceof HTMLInputElement && current.type==='range'){
      step(current,dx)
      return true
    }
    const items=[...pageFor(active).querySelectorAll<HTMLElement>('button,input,select')]
      .filter(x=>x.offsetWidth && !x.matches(':disabled,#overview button'))
    items.unshift(active)
    items.push(config)
    const index=items.indexOf(current)
    items[index<0?0:(index+(dy||dx)+items.length)%items.length].focus()
    return true
  }
  function gamepad(down:number){
    if(down & (1<<1)){close();return}
    if(panel==='home' && down & (1<<2)){openSettings(worldTab);return}
    if(down & 1){
      const current=document.activeElement
      if(current instanceof HTMLSelectElement)navigation('ArrowRight',true)
      else if(current instanceof HTMLButtonElement || current instanceof HTMLInputElement)current.click()
      else if(panel==='home')drive.click()
    }
    if(down & (1<<4))actions.cycleCar(-1)
    if(down & (1<<5))actions.cycleCar(1)
    if(down & (1<<3))actions.cycleView()
    for(const [i,key] of ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].entries())
      if(down & (1<<(12+i)))navigation(key,true)
  }
  function destination(){
    if(panel==='settings' && active===worldTab)return select('destination').selectedIndex
    const {s,route}=actions.location()
    return nearestStart(s,route)
  }
  return {close,reset:()=>setPanel('home'),car,camera,weather,gamepad,navigation,destination,
    get selection(){return home.findIndex(tile=>tile.hasAttribute('data-active'))},
    get panel(){return panel}}
}
