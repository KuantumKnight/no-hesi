// Compare race pace on open asphalt and in the populated loop.
// Leave the player coasting on its start line and sample both directions.
import {createSim,trafficModels} from '../src/sim.ts'
import {distance,LANES} from '../src/road.ts'
import {mkdir,writeFile} from 'node:fs/promises'

const seedNumber=Number(process.env.SEED||43)
const sim=createSim(seedNumber)
const seed=sim.snapshot()
const speed=r=>r.speed*3.6
const steer={steer:0,handbrake:false,throttle:0,brake:0,analog:false}
function run(ticks){
  for(let n=0;n<ticks;n++)sim.step({...steer,tick:sim.tick+1})
}
const racers=seed.cars.filter(car=>car.highSpeed)
const normal=seed.cars.filter(car=>!car.highSpeed)
function summary(list){
  const sorted=list.slice().sort((a,b)=>a-b)
  const pct=q=>sorted[Math.floor(q*(list.length-1))]
  return {min:pct(0),mean:list.reduce((a,b)=>a+b,0)/list.length,median:pct(.5),p95:pct(.95),max:pct(1)}
}
const checks=[]
for(const group of [normal,racers]){
  const lone={...group[0],dir:1,lane:1,d:LANES[1],s:2000,speed:22,wait:60}
  sim.restore({...seed,cars:[lone]})
  run(360)
  const after3s=sim.snapshot().cars[0]
  run(1440)
  const after15s=sim.snapshot().cars[0]
  checks.push({model:trafficModels[lone.model].id,highSpeed:lone.highSpeed,initial:speed(lone),after3s:speed(after3s),after15s:speed(after15s),cruise:lone.cruise*3.6})
}
sim.restore(seed)
const groups=[normal,racers].map(group=>({drivers:group.length,cruiseKmH:summary(group.map(c=>c.cruise*3.6)),laneChanges:0,passes:0,overlaps:0,kmh:[]}))
let previous=seed.cars
const seconds=90
for(let i=0;i<seconds*4;i++){
  run(30)
  const cars=sim.snapshot().cars
  for(let j=0;j<cars.length;j++){
    const a=cars[j],group=groups[+a.highSpeed]
    if(a.lane!==previous[j].lane)group.laneChanges++
    group.kmh.push(speed(a))
    if(!a.highSpeed)continue
    for(let k=0;k<cars.length;k++){
      const b=cars[k]
      if(a.dir!==b.dir || j===k)continue
      const ds=distance(a.s,b.s)*a.dir
      if(Math.abs(ds)>25)continue
      const x=trafficModels[a.model],y=trafficModels[b.model]
      if(ds>=0 && distance(previous[j].s,previous[k].s)*a.dir<0 && Math.abs(a.d-b.d)>(x.width+y.width)/2)group.passes++
      if(Math.abs(ds)<(x.length+y.length)/2 && Math.abs(a.d-b.d)<(x.width+y.width)/2)group.overlaps++
    }
  }
  previous=cars
}
const flow=groups.map(({kmh,passes,overlaps,...stats},i)=>({
  ...stats,highSpeed:!!i,kmh:summary(kmh),changesPerMinute:stats.laneChanges*60/seconds/stats.drivers,
  ...(i?{passes,overlaps,passesPerMinute:passes*60/seconds/stats.drivers}:{})
}))
const out=JSON.stringify({seed:seedNumber,seconds,sampleHz:4,checks,flow},(_k,v)=>typeof v==='number'?+v.toFixed(3):v,2)+'\n'
await mkdir('artifacts',{recursive:true})
await writeFile('artifacts/traffic-'+seedNumber+'.json',out)
console.log(out)