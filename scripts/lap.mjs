// Endurance test controller. This is a headless test fixture, never used for player input.
import {createSim} from '../src/sim.ts'
import {distance,LANES,LENGTH,TUNNEL} from '../src/road.ts'
import {clamp,DT} from '../src/dynamics.ts'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const model=Number(process.env.MODEL??0)
const file=model?'artifacts/lap-'+model:'artifacts/lap'
const sim=createSim(43)
let previous=0,metres=0,peakSpeed=0,minGap=Infinity,impact=0,tunnel=false,maxOffset=0
const center=LANES[1]
const log=['tick,metres,s_m,lateral_m,speed_kmh,gear,leadGap_m,contact']
while(metres<LENGTH+25 && sim.tick<120*480) {
  const {player:p,traffic}=sim.read()
  metres+=distance(p.s,previous)
  previous=p.s
  tunnel||=p.s>TUNNEL[0]&&p.s<TUNNEL[1]
  peakSpeed=Math.max(peakSpeed,p.speed)
  impact=Math.max(impact,p.impact)
  maxOffset=Math.max(maxOffset,Math.abs(p.d-center))
  let gap=160,target=31
  for(const car of traffic){
    const ds=distance(car.s,p.s)
    if(Math.abs(car.d-p.d)>2.8||ds<0||ds>=gap)continue
    gap=ds
    target=Math.min(31,car.speed+.28*(gap-10-1.3*p.speed))
  }
  minGap=Math.min(minGap,gap)
  if(sim.tick%120===0)log.push([sim.tick,metres,p.s,p.d,p.speed*3.6,p.gear,gap,p.impact].map(x=>x.toFixed(3)).join(','))
  const steer=clamp((center-p.d)*.17+p.yaw*2,-.5,.5)
  const throttle=clamp(.105+(target-p.speed)*.18,0,1)
  const brake=throttle>0?0:clamp((p.speed-target-.5)*.19,0,1)
  for(let n=0;n<6;n++)sim.step({tick:sim.tick+1,model,steer,throttle,brake,handbrake:false,analog:true})
}
const {cars}=sim.snapshot()
const uniqueIDs=new Set(cars.map(a=>a.id)).size
const fastDrivers=cars.filter(a=>a.highSpeed).length
const report={model,ticks:sim.tick,seconds:sim.tick*DT,metres,peakKmh:peakSpeed*3.6,minGap,maxOffset,impact,tunnel,uniqueIDs,fastDrivers}
console.log(report)
await mkdir('artifacts',{recursive:true})
await writeFile(file+'.json',JSON.stringify(report,null,2)+'\n')
await writeFile(file+'.csv',log.join('\n')+'\n')
assert(metres>LENGTH && tunnel && maxOffset<1 && impact===0)
assert(cars.length===480 && fastDrivers===16 && uniqueIDs===cars.length && cars.every(a=>Number.isFinite(a.s+a.d+a.speed)))
