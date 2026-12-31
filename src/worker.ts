import {createSim} from './sim.ts'
import {DT} from './dynamics.ts'
import type {DriverInput} from './types.ts'

const sim = createSim(43)
let input: DriverInput = {steer:0, throttle:0, brake:0, handbrake:false, analog:false}
// Optional input tape for deterministic captures. Rendering and audio
// still run in real time. Live input resumes after the last recorded tick.
let tape:{first:number,inputs:DriverInput[]}|undefined
let model = 0
let playing = false, reset = false, shift = 0
const step = 1000*DT
let next = performance.now()

function publish() {
  postMessage({frame:sim.read(), at:performance.timeOrigin+next-step})
}
function pump(){
  if (!playing) return
  const now = performance.now()
  if(now-next>200) next=now
  if(now>=next){
    do {
      const tick=sim.tick+1
      const command=tape?.inputs[tick-tape.first]??input
      // Paddle presses are events. Send each to exactly one tick.
      const paddle=Math.sign(shift)
      shift-=paddle
      sim.step(paddle && !tape?{...command,tick,reset,model,shift:paddle}:{...command,tick,reset,model})
      if(tape && tick>=tape.first+tape.inputs.length-1)tape=undefined
      reset=false
      next+=step
    } while (now>=next)
    publish()
  }
  // A fractional delay is truncated. Waking just before the deadline
  // would cost another clamped timer before we can publish that tick.
  timer=setTimeout(pump,Math.max(1,Math.ceil(next-performance.now())))
}
let timer: ReturnType<typeof setTimeout>
onmessage = ({data})=>{
  if(!playing && data.tape)tape=data.tape
  if(data.travel){
    sim.travel(data.travel.s,data.travel.route)
    if(!playing)publish()
  }
  if(data.input) input=data.input
  if(data.model !== undefined) model=data.model
  if(data.reset) reset=true
  if(data.shift && playing) shift=Math.max(-3,Math.min(3,shift+data.shift))
  if(data.playing!==undefined && playing!==data.playing){
    clearTimeout(timer)
    playing=data.playing
    shift=0
    next=performance.now()
    if(playing) pump()
    else publish()
  }
}
// IDs and body types stay fixed when traffic recycles. Send this small roster
// just once so the renderer can stamp the raised plates during loading.
const racers=sim.snapshot().cars.filter(car=>car.highSpeed).map(({id,model})=>({id,model}))
postMessage({frame:sim.read(),at:performance.timeOrigin+next-step,racers})
