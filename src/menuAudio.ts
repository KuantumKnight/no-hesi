import {specs} from './dynamics.ts'

// [offset, length] in seconds. The gaps keep the codec's tails out of adjacent
// sounds. Each car gets a full launch and a much smaller blip for the garage.
const cues={
  hover:[0,.125], dial:[.15,.075], press:[.25,.175],
  on:[.45,.175], off:[.65,.175], shift:[.85,.225], tab:[1.1,.225],
  open:[1.35,.36], back:[1.75,.28], garage:[2.05,.42],
  paint:[2.5,.316], camera:[2.85,.22], map:[3.15,.42],
  pin:[3.6,.255], zoom:[3.9,.312], travel:[4.25,.474],
  pause:[4.75,.65], resume:[5.45,.473]
} as const
const engine:Record<string,number>={wing:6,competition:8,rx8:10,supra:12,'911':14}
type Clip=keyof typeof cues|'launch'|'blip'
type Shot={clip:Clip,rate:number,at:number}

// The drive context is suspended while paused. Decode one small sprite during
// world loading and only open a menu output device on player input.
export class MenuAudio {
  private ctx?:AudioContext
  private master?:GainNode
  private voice?:GainNode
  private shutter?:GainNode
  private bank?:AudioBuffer
  private pending?:Shot
  private armed=false
  private driving=false
  private level=.72
  private model=-1
  private hovered:Element|null=null
  private lastHover=-Infinity
  private lastAction=-Infinity
  private lastDial=-Infinity
  private lastTravel=-Infinity

  constructor(){
    void fetch('/audio/menu/mechanics.ogg').then(async response=>{
      if(!response.ok)throw Error('Menu audio unavailable')
      const bytes=await response.arrayBuffer()
      this.bank=await new OfflineAudioContext(2,1,48000).decodeAudioData(bytes)
      this.flush()
    }).catch(e=>console.warn('Menu sounds unavailable',e))

    const arm=(e:Event)=>{if(e.isTrusted && !this.driving)this.arm()}
    window.addEventListener('keydown',arm,true)
    window.addEventListener('pointerdown',arm,true)
    window.addEventListener('blur',()=>this.cut())
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.cut()})

    const menu=document.getElementById('menu')!,atlas=document.getElementById('atlas')!
    for(const root of [menu,atlas]){
      // Pointer movement, not pointerenter. Replacing the UI under a stationary
      // mouse must not tick, nor should moving over an icon inside a button.
      root.addEventListener('pointermove',e=>{
        if(!e.buttons && e.pointerType!=='touch')this.hover(e.target)
      })
      root.addEventListener('focusin',e=>{
        // A panel switch moves focus too. Let its heavier sound win.
        const target=e.target
        setTimeout(()=>{if(document.activeElement===target)this.hover(target)},0)
      })
      root.addEventListener('click',e=>this.click(e.target),true)
      // Keyboard and pad adjustments dispatch non-bubbling events.
      root.addEventListener('change',e=>this.change(e.target),true)
      root.addEventListener('input',e=>{
        const el=e.target
        if(!(el instanceof HTMLInputElement) || el.type!=='range')return
        if(el.id==='volume')this.setVolume(el.valueAsNumber/100)
        const now=performance.now()
        if(now-this.lastDial<44)return
        this.lastDial=now
        this.sound('dial',.78+.53*(el.valueAsNumber-Number(el.min))/(Number(el.max)-Number(el.min)))
      },true)
    }
    // Follow actual transitions. ESC, Start, and D-pad shortcuts can skip
    // button clicks and a canvas pin can be chosen without moving focus.
    const observer=new MutationObserver(changes=>{
      if(this.driving)return
      const closing=()=>{if(performance.now()-this.lastTravel>80)this.sound('back')}
      if(changes.some(c=>c.target===atlas && c.attributeName==='open')){
        if(atlas.hasAttribute('open'))this.sound('map')
        else closing()
      }else if(changes.some(c=>c.target===menu && c.attributeName==='data-panel')){
        if(menu.dataset.panel==='home')closing()
        else this.sound(menu.dataset.panel==='collection'?'garage':'open')
      }else if(changes.some(c=>c.attributeName==='aria-selected' && (c.target as Element).getAttribute('aria-selected')==='true')){
        this.sound('tab')
      }else if(atlas.hasAttribute('open')){
        const zoom=changes.find(c=>(c.target as Element).id==='mapZoom')
        if(zoom)this.sound('zoom',(zoom.target as Element).getAttribute('aria-pressed')==='true'?1:.78)
        else if(changes.some(c=>(c.target as Element).matches('#startList [aria-pressed="true"]')))this.sound('pin')
      }
    })
    observer.observe(menu,{subtree:true,attributeFilter:['data-panel','aria-selected']})
    observer.observe(atlas,{subtree:true,attributeFilter:['open','aria-pressed']})
  }

  setVolume(level:number){
    this.level=level
    if(!level)this.cut()
    if(this.master)this.master.gain.setTargetAtTime(level,this.master.context.currentTime,.005)
  }
  car(model:number){
    const changed=this.model!==-1 && model!==this.model
    this.model=model
    if(changed && !this.driving)this.sound('blip')
  }
  camera(){this.sound('camera')}
  plate(show:boolean){this.sound('camera',show?1.18:.78)}
  gamepad(){if(!this.driving)this.arm()}
  enter(active:boolean,started:boolean){
    this.driving=active
    this.hovered=null
    this.cut()
    if(document.hasFocus())this.sound(active?(started?'resume':'launch'):'pause')
  }

  private hover(target:EventTarget|null){
    if(!(target instanceof Element) || this.driving || !this.armed)return
    const item=target.closest('button:enabled,select:enabled,input:enabled')
    if(this.hovered===item)return
    this.hovered=item
    const now=performance.now()
    if(!item || now-this.lastHover<85 || now-this.lastAction<110)return
    this.lastHover=now
    this.sound('hover',.965+Math.random()*.07)
  }
  private click(target:EventTarget|null){
    if(!(target instanceof Element))return
    const b=target.closest('button:enabled')
    if(!b)return
    if(b.matches('#travel,#applyStart')){
      this.lastTravel=performance.now()
      this.sound('travel')
    }else if(b.closest('#paints'))this.sound('paint')
    else if(b.closest('#overview'))this.sound('pin')
    else if(b.id==='mute'){
      // The mute handler updates the shared volume before this task runs.
      setTimeout(()=>{if(this.level)this.sound('on')},0)
    }else if(b.matches('#fullscreen,#credits,#resetBrakes,#resetLaneChange'))this.sound('press')
  }
  private change(el:EventTarget|null){
    if(el instanceof HTMLInputElement && el.type==='checkbox')this.sound(el.checked?'on':'off')
    if(el instanceof HTMLSelectElement){
      if(el.id==='camera')this.camera()
      else if(el.id==='destination' || el.id==='place')this.sound('pin')
      else this.sound('shift')
    }
  }
  private arm(){
    this.armed=true
    if(!this.level || document.hidden)return
    if(!this.ctx){
      try{
        const ctx=this.ctx=new AudioContext({latencyHint:'interactive'})
        this.master=ctx.createGain()
        this.master.gain.value=this.level
        this.master.connect(ctx.destination)
        ctx.onstatechange=()=>this.flush()
      }catch{return}
    }
    if(this.ctx.state==='suspended')void this.ctx.resume().catch(()=>{})
  }
  private cut(){
    this.pending=undefined
    for(const node of [this.voice,this.shutter])node?.gain.setTargetAtTime(0,node.context.currentTime,.005)
    this.voice=this.shutter=undefined
  }
  private sound(clip:Clip,rate=1){
    if(!this.armed || !this.level || document.hidden || !document.hasFocus())return
    if(clip==='camera' && this.pending?.clip==='launch')return
    if(!this.ctx || this.ctx.state==='suspended')this.arm()
    const at=performance.now()
    if(clip!=='hover')this.lastAction=at
    this.pending={clip,rate,at}
    this.flush()
  }
  private flush(){
    const ctx=this.ctx,shot=this.pending
    if(!ctx || ctx.state!=='running' || !this.master || !this.bank || !shot)return
    this.pending=undefined
    const {clip,rate,at}=shot
    // Never replay a backlog when autoplay was blocked or decoding was slow.
    if(performance.now()-at>(clip==='launch'?250:110))return
    const rev=engine[specs[this.model]?.id]??engine.wing
    const [offset,duration]=clip==='launch'?[rev,1.26]:clip==='blip'?[rev+1.3,.66]:cues[clip]
    const source=ctx.createBufferSource(),gain=ctx.createGain()
    if(clip!=='hover' && clip!=='dial'){
      // Changing the view during a launch must not cut off the exhaust.
      const slot=clip==='camera' && this.driving?'shutter':'voice'
      this[slot]?.gain.setTargetAtTime(0,ctx.currentTime,.005)
      this[slot]=gain
      source.onended=()=>{
        if(this[slot]!==gain)return
        this[slot]=undefined
        if(this.driving && !this.voice && !this.shutter)void ctx.suspend().catch(()=>{})
      }
    }
    source.buffer=this.bank
    source.playbackRate.value=rate
    source.connect(gain).connect(this.master)
    source.start(ctx.currentTime,offset,duration)
  }
}
