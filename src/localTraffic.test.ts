import assert from 'node:assert/strict'
import test from 'node:test'
import {newCar} from './dynamics.ts'
import {fork, isLocal, LANES, localMetres, localStops, noses, parkingBays, phase, road, ROUTES} from './road.ts'
import {createSim, slipstream, trafficModels} from './sim.ts'
import {createStyle} from './style.ts'
import type {DriverInput} from './types.ts'

const coast:DriverInput={steer:0,throttle:0,brake:0,handbrake:false,analog:false}
const parked={...coast,handbrake:true}
const brake={...coast,brake:1}
type Sim=ReturnType<typeof createSim>
function run(sim:Sim,count:number,input=parked){
  for(let i=0;i<count;i++)sim.step({...input,tick:sim.tick+1})
}
function player(s:number,route:number,lane=1,speed=0){
  const car=newCar(s,LANES[lane],speed)
  car.pose.route=route
  return car
}
const base=createSim().snapshot().cars[0]
function traffic(s:number,route:number,lane=1,dir=1){
  return {...base,id:6,model:0,dir,s,d:LANES[lane],lane,route,speed:10,cruise:26,highSpeed:false,yaw:dir>0?0:Math.PI}
}

test('street starts keep the seeded fleet, assign opposing trips only between intersections and replay exactly',()=>{
  for(const route of [9,10,11,12]){
    const sim=createSim(123)
    const {from,to,limit}=ROUTES[route-1]
    const stops=localStops.filter(stop=>stop.route===route)
    const fleet=sim.snapshot().cars.map(a=>[a.id,a.model,a.highSpeed])
    sim.travel((from+to)/2,route)
    const initial=sim.snapshot(), cars=initial.cars.filter(a=>a.route===route)
    assert.deepEqual(initial.cars.map(a=>[a.id,a.model,a.highSpeed]),fleet)
    assert(cars.some(a=>a.dir>0))
    assert.equal(cars.some(a=>a.dir<0),stops.length>1)
    for(const a of cars){
      assert(!a.highSpeed && a.speed<=limit && a.d===LANES[a.lane])
      if(a.dir>0)assert(a.lane>0)
      else assert(a.lane===0 && a.s>stops[0].s && a.s<stops[1].s)
    }
    run(sim,24)
    const expected=sim.snapshot()
    sim.restore(JSON.parse(JSON.stringify(initial)))
    run(sim,24)
    assert.deepEqual(sim.snapshot(),expected)
  }
})

test('traffic queues in physical metres before every red stop bar and restarts on green',()=>{
  for(const {route,s} of localStops){
    const sim=createSim(), scale=road(s,0,route).scale
    const tick=(1920-phase(s,0)+3000)%3000
    const front=traffic(s-34/scale,route), rear={...front,id:7,s:s-57/scale}
    sim.restore({tick,car:player(s-125,route),cars:[front,rear]})
    run(sim,1050)
    const [a,b]=sim.snapshot().cars
    const room=localMetres(s,route)-localMetres(a.s,route)-trafficModels[a.model].length*.5
    assert(a.speed<.01 && a.brake && room>.6 && room<1.5, 'stop at '+s)
    assert(b.speed<.3 && b.brake && localMetres(a.s,route)-localMetres(b.s,route)>6)
    run(sim,400)
    const [lead,follower]=sim.snapshot().cars
    assert(lead.s>s && lead.speed>4 && follower.speed>2)
  }
})

test('opposing trips stop behind the far bar and follow continuous arcs onto and off service streets',()=>{
  const route=10, [near,far]=localStops.filter(stop=>stop.route===route)
  const sim=createSim(), tick=(1920-phase(near.s,0)+3000)%3000
  const start=near.s+64/road(near.s,0,route).scale
  sim.restore({tick,car:player(near.s-110,route),cars:[traffic(start,route,0,-1)]})
  run(sim,1050)
  let previous=sim.snapshot().cars[0]
  const gap=localMetres(previous.s,route)-localMetres(near.s,route)-24-trafficModels[0].length*.5
  assert(previous.speed<.05 && previous.brake && gap>.65 && gap<1.45)
  let exited=false, entered=false
  for(let i=0;i<4800;i++){
    run(sim,1)
    const next=sim.snapshot().cars[0]
    const a=road(previous.s,previous.d,route), b=road(next.s,next.d,route)
    if(Math.abs(next.s-previous.s)>200){
      assert(previous.d<-42 && next.d<-42)
      exited=true
    }else{
      assert(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)<.14)
      assert(Math.abs(previous.yaw-next.yaw)<.025)
    }
    if(next.d<0)assert.equal(next.signal,1)
    if(exited && next.s<far.s-4 && Math.abs(next.d-LANES[0])<.01){entered=true;break}
    previous=next
  }
  assert(entered)
})

test('braking through a local stop holds until a fresh reverse command',()=>{
  const sim=createSim()
  sim.restore({tick:0,car:player(14280,10,1,10),cars:[]})
  run(sim,490,brake)
  const held=sim.read().player
  assert.equal(held.speed,0)
  assert(held.gear>0)
  run(sim,180,brake)
  assert.equal(sim.read().player.s,held.s)
  run(sim,1,coast)
  run(sim,140,brake)
  assert(sim.read().player.speed<0 && sim.read().player.gear===-1)
})

test('a nested street exit takes commuters and rejoins its own receiving street',()=>{
  const route=12, {entry,rejoin,from,to}=ROUTES[route-1]
  const sim=createSim()
  sim.restore({tick:0,car:player(from-80,entry),cars:[traffic(from-.05,entry)]})
  run(sim,24)
  assert.equal(sim.snapshot().cars[0].route,route)
  sim.restore({tick:0,car:player(to-80,route),cars:[traffic(to-.05,route)]})
  run(sim,24)
  assert.equal(sim.snapshot().cars[0].route,rejoin)
  const racer={...traffic(from-.05,entry),highSpeed:true}
  sim.restore({tick:0,car:player(from-80,entry),cars:[racer]})
  run(sim,24)
  assert.equal(sim.snapshot().cars[0].route,entry)
})

test('middle-lane drivers keep going if a faster car would cross their exit path',()=>{
  for(const route of [9,10,11,12]){
    const {from,entry}=ROUTES[route-1]
    const sim=createSim()
    const exiting=traffic(from-.2,entry)
    const passing={...traffic(from-16,entry,2),id:1,speed:24,cruise:24}
    const car=player(from-80,entry)
    sim.restore({tick:0,car,cars:[exiting]})
    run(sim,18)
    assert.equal(sim.snapshot().cars[0].route,route)
    sim.restore({tick:0,car,cars:[exiting,passing]})
    run(sim,18)
    assert.equal(sim.snapshot().cars[0].route,entry)
  }
})

test('parking stays accessible and reset chooses a through lane clear of the junction',()=>{
  const sim=createSim()
  for(const {route,s} of parkingBays){
    const car=player(s,route)
    car.pose.d=26
    sim.restore({tick:0,car,cars:[]})
    run(sim,20)
    assert(Math.abs(sim.read().player.d-26)<.02)
  }
  for(const {route,s} of localStops){
    sim.restore({tick:0,car:player(s,route,0),cars:[traffic(s+40,route)]})
    sim.reset()
    const p=sim.read().player
    assert.equal(p.route,route)
    assert(p.d===LANES[1] || p.d===LANES[2])
    assert(Math.abs(localMetres(p.s,route)-localMetres(s,route))>=40)
    assert(p.speed<=ROUTES[route-1].limit)
  }
})

test('player transfers at each branch nose and rejoins the correct deck',()=>{
  for(const [i,{entry,rejoin}] of ROUTES.entries()){
    const route=i+1, sim=createSim()
    for(const merge of [false,true]){
      const {exit,merge:back}=noses[i]
      const s=merge ? back+1 : exit+1, current=merge ? route : entry
      const car=player(s,current)
      if(!merge)car.pose.d+=fork(s,current)!.offset
      const start=road(s,car.pose.d,current)
      sim.restore({tick:0,car,cars:[]})
      run(sim,1)
      const p=sim.read().player
      assert.equal(p.route,merge ? rejoin : route)
      const end=road(p.s,p.d,p.route)
      assert(Math.hypot(start.x-end.x,start.z-end.z)<.05)
    }
  }
})

test('overlapping decks cannot exchange impacts, drafts or passes, but opposing street traffic is solid',()=>{
  const s=14400, sim=createSim()
  for(const [mine,theirs] of [[10,11],[11,12],[5,6],[0,11]]){
    const car=player(s,mine,1,36), other={...traffic(s+1,theirs),speed:18}
    sim.restore({tick:0,car,cars:[other]})
    run(sim,1,coast)
    assert.equal(sim.read().player.impact,0)
    assert.equal(slipstream(car.pose,[{...other,s:s+8}]),0)
    const style=createStyle()
    style.update({tick:1,player:car.pose,traffic:[other]})
    assert.equal(style.update({tick:13,player:{...car.pose,s:s+3},traffic:[other]}).events.length,0)
  }
  const opposing=traffic(s+4.25/road(s,0,11).scale,11,0,-1)
  sim.restore({tick:0,car:player(s,11,0,15),cars:[opposing]})
  run(sim,1,coast)
  assert(sim.read().player.impact>.7)
  assert(sim.snapshot().cars[0].speed<opposing.speed)
  assert(isLocal(sim.read().player.route))
})

test('choosing a pull-off starts parked and holds on a grade until throttle',()=>{
  for(const {route,s} of parkingBays){
    const sim=createSim(12)
    sim.travel(s,route)
    const p=sim.read().player
    assert(p.d>17 && p.d<23)
    assert.equal(p.route,route)
    run(sim,240,coast)
    assert.equal(sim.read().player.s,p.s)
    run(sim,120,{...coast,throttle:.65})
    assert(sim.read().player.speed>1)
  }
})
