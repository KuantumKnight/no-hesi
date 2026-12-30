import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'
import {advance,DT,newCar} from '../src/dynamics.ts'
import {road} from '../src/road.ts'

const drive={throttle:1,brake:0,steer:0,handbrake:false,analog:false}
const braking={...drive,throttle:0,brake:1}
const samples=['model,wetness,time_s,s_m,speed_kmh,rpm,gear,throttle,brake,slip,pitch_rad']
const summary=[]
const hundred=100/3.6
for(const model of [0,1,2])for(const wet of [0,.8]){
  const straight={...road(0),curvature:0,grade:0,bank:0,wet}
  let car=newCar(0,7.3,0,model)

  let tick=0
  function step(input){
    advance(car,input,straight)
    tick++
    const p=car.pose
    const row=[model,wet,tick*DT,p.s,p.speed*3.6,p.rpm,p.gear,p.throttle,p.brake,p.slip,p.pitch]
    assert(row.every(Number.isFinite))
    samples.push(row.map(v=>Number(v.toFixed(5))).join(','))
    assert(tick<2400)
  }
  while(car.pose.speed<hundred)step(drive)
  const launch=tick
  // Measure level-surface braking from a fresh, exactly 100 km/h vehicle.
  // The CSV is two back-to-back measurement phases for each surface.
  const from=car.pose.s
  car=newCar(from,7.3,hundred,model)
  while(car.pose.speed>0)step(braking)
  summary.push({model:['Strata','Vela R','911'][model],wet,zeroTo100s:launch*DT,stopSeconds:(tick-launch)*DT,stopMetres:car.pose.s-from})
}
await mkdir('artifacts',{recursive:true})
await writeFile('artifacts/telemetry.csv',samples.join('\n')+'\n')
await writeFile('artifacts/telemetry.json',JSON.stringify(summary,null,2)+'\n')
console.table(summary)
