import {DT} from './dynamics.ts'
import {distance,transfer,wrap} from './road.ts'
import type {CarPose,Frame,Player,TrafficPose} from './types.ts'

const tickMs=1000*DT
// Allow a complete interval to bracket a pose and 3 ms for timer and delivery jitter.
export const presentationDelayMs=tickMs+3
const historySize=8
const mix=(a:number,b:number,t:number)=>a+(b-a)*t

function blend(from:CarPose,to:CarPose,t:number){
  // Station, lateral offset and heading use a different basis after a fork.
  // Change basis before blending or the car jumps sideways by a whole ramp.
  const start=(from.route??0)===(to.route??0)?from:transfer(from,from.route??0,to.route??0)
  to.s=wrap(start.s+distance(to.s,start.s)*t)
  to.d=mix(start.d,to.d,t)
  let turn=to.yaw-start.yaw
  if(turn>Math.PI)turn-=2*Math.PI
  if(turn< -Math.PI)turn+=2*Math.PI
  to.yaw=start.yaw+turn*t
  to.speed=mix(from.speed,to.speed,t)
}

// The worker stamps each snapshot with its simulation deadline. The RAF
// timestamp can predate several deliveries by the time the callback runs.
export function createPresentation(){
  const history:Frame[]=[]
  let head=0,count=0,stamp=0
  const before:(TrafficPose|undefined)[]=[],poses:TrafficPose[]=[],traffic:TrafficPose[]=[]
  let player:Player|undefined

  function receive(frame:Frame,at:number){
    const last=history[head]
    if(last){
      const steps=frame.tick-last.tick
      // Pausing, travel, model swaps and resets all start a new timeline.
      if(steps<=0 || Math.abs(at-stamp-steps*tickMs)>tickMs/2 ||
        frame.player.resetTick!==last.player.resetTick || frame.player.model!==last.player.model ||
        Math.abs(distance(frame.player.s,last.player.s))>Math.max(5,steps*2)){
        count=0
        player=undefined
      }
    }
    head=(head+1)%historySize
    history[head]=frame
    count=Math.min(count+1,historySize)
    stamp=at
    return frame
  }

  // Reuse presentation poses only. The HUD, test harness and worker history
  // always see immutable simulation snapshots.
  function between(a:Frame,b:Frame,tick:number):Frame {
    const t=(tick-a.tick)/(b.tick-a.tick)
    player??={...b.player}
    Object.assign(player,b.player)
    blend(a.player,player,t)
    player.steer=mix(a.player.steer,player.steer,t)
    player.pitch=mix(a.player.pitch,player.pitch,t)
    player.roll=mix(a.player.roll,player.roll,t)
    // Streamed traffic changes array indices. Match its actual motion by
    // stable ID, even on branches where stations are not one metre apart.
    for(const car of a.traffic)before[car.id]=car
    for(let i=0;i<b.traffic.length;i++){
      const car=b.traffic[i],last=before[car.id]
      const out=poses[car.id]??={...car}
      Object.assign(out,car)
      if(last)blend(last,out,t)
      traffic[i]=out
    }
    traffic.length=b.traffic.length
    for(const car of a.traffic)before[car.id]=undefined
    // The renderer keys its per-frame traffic transform cache on this wrapper.
    return {tick,player,traffic}
  }

  function sample(now:number):Frame {
    let i=head,b=history[head]
    // If the worker falls further behind, hold at the last known pose
    // so a collision cannot be passed before the worker reports it.
    const tick=b.tick+(now-stamp-presentationDelayMs)/tickMs
    if(tick>=b.tick)return b
    for(let n=1;n<count;n++){
      i=(i+historySize-1)%historySize
      const a=history[i]
      if(tick>a.tick)return between(a,b,tick)
      b=a
    }
    return b
  }

  return {receive,sample}
}
