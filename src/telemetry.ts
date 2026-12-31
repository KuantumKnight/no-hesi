import {clamp,specs} from './dynamics.ts'
import type {Player} from './types.ts'
import type {Sky} from './suns.ts'

// Values a dashboard shows that the driving model has no use for. They follow
// the drive but never affect it, so replays and handling stay the same.
export interface Readings {
  speed:number // km/h as the digits show it, refreshed about eight times a second
  fuel:number // 0 empty to 1 full
  range:number // km
  coolant:number // °C
  oil:number
  boost:number // bar, 0 for the rotary
  trip:number // km
  odometer:number
  clock:string
  outside:number // °C
  lights:boolean
}
const TANK=[59,59,60,52,67],BOOST=[2.1,1.7,0,1.6,1.6],MILES=[8214,12630,34420,6071,4386]
// The gauge falls as you drive but always keeps a reserve. Nobody gets stranded.
const RESERVE=.14
const scene={minutes:14*60+37,outside:26,lights:false}
export function setConditions(sky:Sky,rain:number){
  scene.minutes={day:14*60+37,sunset:19*60+24,night:23*60+8}[sky]
  scene.outside={day:26,sunset:21,night:14}[sky]-6*rain
  scene.lights=sky!=='day' || rain>0
}
const settle=(from:number,to:number,dt:number,seconds:number)=>from+(to-from)*(1-Math.exp(-dt/seconds))

export function createTelemetry(model:number){
  const {limit}=specs[model]
  const r:Readings={speed:0,fuel:.82,range:0,coolant:84,oil:88,boost:0,trip:0,odometer:MILES[model],clock:'',outside:scene.outside,lights:false}
  let elapsed=0,last=-1,shown=-1
  return function update(p:Player,time:number,snow=0):Readings {
    const dt=last<0 || time<last?0:Math.min(.5,time-last)
    last=time
    elapsed+=dt
    if(shown<0 || time<shown || time-shown>.12 || !dt){r.speed=Math.round(Math.abs(p.speed)*3.6);shown=time}
    const km=Math.abs(p.speed)*dt/1000,load=p.throttle*clamp(p.rpm/limit,0,1)
    r.trip+=km
    r.odometer+=km
    // Litres: a steady cruise plus whatever the right foot asks for, times
    // three so that a session is long enough to see the needle move.
    const litres=(km*.085+load*dt*.0095+dt*.0003)*3
    r.fuel=Math.max(RESERVE,r.fuel-litres/TANK[model])
    r.range=Math.round(r.fuel*TANK[model]/.125/5)*5
    r.coolant=settle(r.coolant,90+9*load,dt,25)
    r.oil=settle(r.oil,94+30*load,dt,45)
    r.boost=settle(r.boost,BOOST[model]*p.throttle*clamp((p.rpm-1300)/1700,0,1),dt,.12)
    r.outside=settle(r.outside,scene.outside-(snow>.05?14+10*snow:0),dt,20)
    const minutes=Math.floor(scene.minutes+elapsed/60)%1440
    r.clock=String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0')
    r.lights=scene.lights
    return r
  }
}
