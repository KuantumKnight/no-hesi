import {specs} from './dynamics.ts'
import {createMap,nearestStart} from './menuMap.ts'

type Panel='home'|'settings'|'world'|'collection'|'controls'
const element=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const button=(id:string)=>element<HTMLButtonElement>(id)
const select=(id:string)=>element<HTMLSelectElement>(id)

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
  redraw:()=>void
  location:()=>{s:number,route?:number}
}

export function createMenu(actions:Actions) {
  const menu=element('menu'),board=element('board'),settings=element('settings')
  const config=button('config'),drive=button('drive'),climate=button('climate')
  const back=button('back'),conditions=element('conditions')
  const map=createMap(actions.elevation)
  const panels={settings,world:element('worldPanel'),collection:element('collectionPanel'),controls:element('controlsPanel')}
  const entries={settings:config,world:button('world'),collection:button('collection'),controls:button('bindings')}
  const home=[drive,entries.collection,config]
  const list=element('lineup')
  const cars=specs.map((spec,i)=>{
    const item=document.createElement('button'),model=document.createElement('span'),stats=document.createElement('small')
    model.textContent=spec.name
    stats.textContent=(spec.frontDrive?'AWD':'RWD')+'  ·  '+(spec.GEARS.length-1)+' speed  ·  '+spec.limit.toLocaleString('en-US')+' RPM'
    item.append(model,stats)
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

  const categories=[...document.querySelectorAll<HTMLButtonElement>('#categories button')]
  const scroll=settings.querySelector<HTMLElement>('.scroll')!
  function highlightSection(){
    const last=scroll.scrollTop+scroll.clientHeight>=scroll.scrollHeight-2
    const current=last?categories.at(-1):categories.findLast(b=>
      element(b.dataset.section!).getBoundingClientRect().top<=scroll.getBoundingClientRect().top+18)
    for(const b of categories){
      if(b===(current??categories[0]))b.setAttribute('aria-current','true')
      else b.removeAttribute('aria-current')
    }
  }
  scroll.onscroll=highlightSection
  for(const b of categories)b.onclick=()=>{
    const heading=element(b.dataset.section!)
    scroll.scrollTop+=heading.getBoundingClientRect().top-scroll.getBoundingClientRect().top
    highlightSection()
  }

  let panel:Panel='home',controlsParent:Panel='home'
  function mark(selected:HTMLElement){
    for(const item of home)item.toggleAttribute('data-active',selected===item)
  }
  for(const tile of home){
    tile.addEventListener('pointerenter',()=>{if(panel==='home')mark(tile)})
    tile.addEventListener('focus',()=>{if(panel==='home')mark(tile)})
  }
  board.addEventListener('pointerleave',()=>{
    if(panel==='home') mark(home.find(tile=>tile.matches(':focus-visible'))??drive)
  })
  function setPanel(next:Panel,focus=false){
    const from=panel
    if(next==='controls')controlsParent=from
    panel=next
    menu.dataset.panel=next
    for(const [name,node] of Object.entries(panels))node.hidden=name!==next
    if(next==='world'){
      const {s,route}=actions.location()
      map.locate(s,route)
      element('climateControls').append(conditions)
    }else if(from==='world')element('environment').after(conditions)
    config.setAttribute('aria-expanded',String(next==='settings'))
    config.setAttribute('aria-label',next==='settings'?'Back to drive menu':'Driving settings')
    back.hidden=next==='home'||next==='settings'
    if(next==='home'){
      const entry=from==='home'||from==='controls'?drive:entries[from]
      if(focus)entry.focus({preventScroll:true})
      mark(focus && entry!==entries.world?entry:drive)
    }else{
      panels[next].querySelector('.scroll')!.scrollTop=0
      if(next==='settings')highlightSection()
      if(next==='collection')cars[select('car').selectedIndex]?.scrollIntoView({block:'nearest'})
      if(focus){
        const target={settings:categories[0],world:select('destination'),
          collection:cars[select('car').selectedIndex],controls:element('controlsPanel').querySelector<HTMLElement>('.scroll')!}
        target[next]?.focus()
      }
    }
    if((from==='home')!==(next==='home'))actions.redraw()
  }
  function close(focus=true){
    if(panel==='home')return false
    setPanel(panel==='controls'?controlsParent:'home',focus)
    return true
  }
  back.onclick=e=>close(e.detail===0)
  for(const [id,b] of Object.entries(entries))b.onclick=e=>{
    const next=id as Exclude<Panel,'home'>
    if(panel===next)close(e.detail===0)
    else setPanel(next,e.detail===0)
  }
  climate.onclick=()=>{
    setPanel('world')
    conditions.scrollIntoView({block:'nearest'})
  }
  button('travel').onclick=()=>{
    if(drive.disabled)return
    const place=select('place')
    place.value=select('destination').value
    place.dispatchEvent(new Event('change'))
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
    cars.forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)))
    if(panel==='collection')cars[index].scrollIntoView({block:'nearest'})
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
    if(!pad)return false
    if(panel==='controls' && dy){
      panels.controls.querySelector('.scroll')!.scrollBy(0,dy*90)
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
    const items=[...panels[panel].querySelectorAll<HTMLElement>('button,input,select')]
      .filter(x=>x.offsetWidth && !x.matches(':disabled,#overview button'))
    items.push(panel==='settings'?config:back)
    const index=items.indexOf(current)
    items[index<0?0:(index+(dy||dx)+items.length)%items.length].focus()
    return true
  }
  function gamepad(down:number){
    if(down & (1<<1)){close();return}
    if(panel==='home' && down & (1<<2)){setPanel('world',true);return}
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
    if(panel==='world')return select('destination').selectedIndex
    const {s,route}=actions.location()
    return nearestStart(s,route)
  }
  return {close,reset:()=>setPanel('home'),car,camera,weather,gamepad,navigation,destination,
    get home(){return panel==='home'}}
}
