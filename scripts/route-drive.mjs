// Exercise the physical car all the way through each oversized interchange
// without calling follow() to move it or mutating the pose mid-drive.
import assert from 'node:assert/strict'
import {clamp,newCar} from '../src/dynamics.ts'
import {fork,LANES,localMetres,road,ROUTES} from '../src/road.ts'
import {createSim} from '../src/sim.ts'

const model=Number(process.env.MODEL??0)
let complete=0
for(const [i,r] of ROUTES.entries()){
  const route=i+1
  const sim=createSim(67),start=r.from-115
  const initial=newCar(start,LANES[2],r.limit||21,model)
  initial.pose.route=r.entry
  sim.restore({car:initial,cars:[],tick:0})
  let active=false,joined=false,maxHit=0,maxGap=0,pathLength=0
  let prev=road(start,LANES[2],r.entry)
  for(let tick=0;tick<120*900;tick++){
    const p=sim.read().player
    const pose=road(p.s,p.d,p.route),ds=Math.hypot(prev.x-pose.x,prev.y-pose.y,prev.z-pose.z)
    maxGap=Math.max(maxGap,ds)
    maxHit=Math.max(maxHit,p.impact)
    pathLength+=ds
    prev=pose
    if(!active && p.route===route)active=true
    if(active && p.route===r.rejoin)joined=true
    if(p.s>r.to+40)break
    const f=fork(p.s,p.route)
    let centre=LANES[1]
    if(!active)centre=LANES[2]+(f?.route===route?f.offset*.72:0)
    if(joined && f?.route===route && f.merging)centre+=f.offset
    const steer=clamp((centre-p.d)*.20+p.yaw*2.65,-.73,.73)
    const target=r.limit || 21
    const throttle=clamp(.09+(target-p.speed)*.23,0,1)
    const brake=clamp((p.speed-target-1)*.21,0,1)
    sim.step({tick:sim.tick+1,analog:true,handbrake:false,steer,throttle,brake})
  }
  const p=sim.read().player
  const ok=active && joined && p.route===r.rejoin && p.s>r.to+40 && maxHit===0 && maxGap<.42
  if(ok)complete++
  console.log(r.name,JSON.stringify({ok,active,joined,km:+(pathLength/1000).toFixed(2),maxHit,maxStep:+maxGap.toFixed(3),end:Math.round(p.s),route:p.route}))
  assert.equal(localMetres(r.to,route),r.length)
}
assert.equal(complete,ROUTES.length)
