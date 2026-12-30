// Endurance driver for the loop and every branch. A headless test fixture,
// never used for player input. ROUTES=0,1,2,3 picks roads, MODEL picks a car.
import {createSim} from '../src/sim.ts'
import {distance,fork,LANES,LENGTH,road,ROUTES,TUNNEL} from '../src/road.ts'
import {clamp,DT} from '../src/dynamics.ts'
import assert from 'node:assert/strict'
const model=Number(process.env.MODEL??0)
for(const route of (process.env.ROUTES??'0').split(',').map(Number)){
  const sim=createSim(43),alt=ROUTES[route-1]
  const from=alt?alt.from-500:0,goal=alt?alt.to-alt.from+1000:LENGTH+25
  const scene=sim.snapshot()
  scene.car.pose.s=from
  for(const a of scene.cars)a.s=(a.s+from)%LENGTH
  sim.restore(scene)
  let previous=from,along=0,impact=0,peak=0,off=0,taken=!alt,tunnel=false,slowest=99,merged=0
  while(along<goal && sim.tick<120*1200){
    const {player:p,traffic}=sim.read()
    along+=distance(p.s,previous);previous=p.s
    if(route && p.route===route)taken=true
    tunnel||=p.s>TUNNEL[0]&&p.s<TUNNEL[1]&&!p.route
    if(p.impact>impact+.02){const o=fork(p.s);console.log('  touch',alt?.name??'loop','at',Math.round(along),'m, fork',o&&[o.merging?'merge':'exit',o.offset.toFixed(1)].join(' '),'route',p.route,'d',p.d.toFixed(1),'speed',p.speed.toFixed(0),JSON.stringify(traffic.filter(a=>a.d>0&&Math.abs(distance(a.s,p.s))<8).map(a=>[distance(a.s,p.s).toFixed(1),a.d.toFixed(1),a.route,a.speed.toFixed(0),a.signal])))}
    impact=Math.max(impact,p.impact);peak=Math.max(peak,p.speed)
    const split=fork(p.s),exiting=alt && !p.route && split && !split.merging && split.route===route
    let center=LANES[2]+(exiting?split.offset*.6+2.6*Math.min(1,split.offset/6):0)
    if(p.route)center=LANES[1]
    if(!alt)center=LANES[1]
    if(alt && !p.route && along>goal*.6)center=LANES[1]+(split?.merging?split.offset:0)
    let gap=170,target=route===3?30:33
    for(const reach of [0,40,90])target=Math.min(target,Math.sqrt(7/Math.max(1e-5,Math.abs(road(p.s+reach,0,p.route).curvature))))
    for(const a of traffic){
      if(a.d<0)continue
      const ds=distance(a.s,p.s),shift=(a.route?fork(p.s)?.offset??99:0)-(p.route?fork(p.s)?.offset??99:0)
      if((a.route??0)!==(p.route??0) && !(fork(p.s)?.offset<24))continue
      const across=a.d+((a.route??0)!==(p.route??0)?shift:0)
      if(Math.min(Math.abs(across-p.d),fork(p.s)?.merging?Math.abs(across-center):9)>2.9||ds<0||ds>=gap)continue
      gap=ds;target=Math.min(target,a.speed+.28*(gap-10-1.3*p.speed))
    }
    if(!exiting&&!(alt&&!p.route))off=Math.max(off,Math.abs(p.d-center)*(split?0:1))
    const steer=clamp((center-p.d)*.17+p.yaw*2,-.6,.6),throttle=clamp(.105+(target-p.speed)*.18,0,1)
    const brake=throttle>0?0:clamp((p.speed-target-.5)*.19,0,1)
    slowest=Math.min(slowest,p.speed)
    for(let n=0;n<6;n++)sim.step({tick:sim.tick+1,model,steer,throttle,brake,handbrake:false,analog:true})
  }
  const {cars}=sim.snapshot(),p=sim.read().player
  console.log(alt?.name??'Main loop',JSON.stringify({km:+(along/1000).toFixed(1),minutes:+(sim.tick*DT/60).toFixed(1),peak:Math.round(peak*3.6),slowest:Math.round(slowest*3.6),off:+off.toFixed(2),impact:+impact.toFixed(2),taken,backOnLoop:!p.route}))
  assert(along>=goal && impact===0 && taken && !p.route && (alt||tunnel))
  assert(cars.every(a=>Number.isFinite(a.s+a.d+a.speed)) && cars.every(a=>Math.abs(distance(a.s,p.s))<4600))
}
