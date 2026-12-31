import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beat,createSim, signalDelay, trafficModels } from './sim.ts'
import { advance, newCar, specs } from './dynamics.ts'
import { distance, LANES, LENGTH, road, TUNNEL } from './road.ts'
import type { DriverInput } from './types.ts'

const coast: DriverInput = { throttle: 0, brake: 0, steer: 0, handbrake: false, analog: false }
const gas = { ...coast, throttle: 1 }
const brake = { ...coast, brake: 1 }
type Sim = ReturnType<typeof createSim>

test('car changes are tick-indexed, replayable and retained across roadside reset', () => {
  const sim = createSim(43)
  drive(sim, 80)
  const before = JSON.stringify(sim.snapshot())
  assert.throws(() => sim.step({...coast, tick:81, model:99}),RangeError)
  assert.equal(JSON.stringify(sim.snapshot()),before)
  const swap = () => {
    sim.step({...gas,tick:81,model:1})
    const p=drive(sim, 120, gas)
    assert.equal(p.model,1)
    assert.ok(p.gear<specs[p.model].GEARS.length && p.speed>26)
    sim.step({...coast,tick:202,reset:true})
    assert.equal(sim.read().player.model,1)
    return sim.snapshot()
  }
  const expected=swap()
  sim.restore(JSON.parse(before))
  assert.deepEqual(swap(),expected)
  sim.step({...coast,tick:203,model:0})
  assert.equal(sim.read().player.model,0)
})

test('swapping out of the rotary near redline keeps the new engine in its torque map',()=>{
  const sim=createSim()
  const rotary=newCar(0,LANES[1],30,2)
  rotary.pose.rpm=specs[2].limit
  for(const model of [0,1,3,4]){
    sim.restore({tick:0,car:rotary,cars:[]})
    sim.step({...gas,tick:1,model})
    const p=sim.read().player
    assert.ok(p.rpm<=specs[model].limit+100 && Math.abs(p.speed-30)<.1)
  }
})

test('wheel slip follows the driven axles and the rotary reaches its own redline',()=>{
  const flat={...road(0),curvature:0,grade:0,bank:0,wet:0}
  const runs=specs.map((spec,model)=>{
    const car=newCar(0,7.3,0,model)
    let maxRev=0, frontSlip=0, rearSlip=0
    for(let tick=0;tick<1000;tick++){
      advance(car,gas,flat)
      const p=car.pose
      maxRev=Math.max(maxRev,p.rpm)
      frontSlip=Math.max(frontSlip,p.tread[0]-p.speed)
      rearSlip=Math.max(rearSlip,p.tread[2]-p.speed)
    }
    const stop=newCar(0,7.3,100/3.6,model)
    for(let tick=0;tick<600 && stop.pose.speed>0;tick++)advance(stop,brake,flat)
    assert.equal(stop.pose.speed,0)
    assert.ok(stop.pose.s>30 && stop.pose.s<42)
    assert.ok(rearSlip>1)
    assert.ok(spec.frontDrive ? frontSlip>1 : frontSlip<.1)
    assert.ok(maxRev>spec.limit-450 && maxRev<=spec.limit+100)
    return maxRev
  })
  assert.ok(runs[2]>8500 && runs[2]===Math.max(...runs))
})

test('all five drivetrains reach highway speed and the imported traffic has stable IDs',()=>{
  const flat={...road(0),curvature:0,grade:0,bank:0,wet:0}
  assert.equal(specs.length,5)
  const times=specs.map((_,model)=>{
    const car=newCar(0,7.3,0,model)
    let ticks=0
    while(car.pose.speed<100/3.6 && ticks<720){
      advance(car,gas,flat)
      ticks++
    }
    assert.ok(ticks>300 && ticks<720)
    return ticks
  })
  assert.ok(Math.max(times[0],times[4])<times[3] && times[3]<Math.min(times[1],times[2]))
  const sim=createSim(43)
  const initial=sim.snapshot()
  assert.equal(new Set(initial.cars.map(a=>a.model)).size,11)
  sim.step({...coast,tick:1,model:2})
  const checkpoint=sim.snapshot()
  drive(sim,200,gas)
  const result=sim.snapshot()
  assert.deepEqual(result.cars.map(a=>[a.id,a.model,a.highSpeed]),initial.cars.map(a=>[a.id,a.model,a.highSpeed]))
  sim.restore(JSON.parse(JSON.stringify(checkpoint)))
  drive(sim,200,gas)
  assert.deepEqual(sim.snapshot(),result)
})

test('commuters ahead of a quick player form gaps to thread and stay put as it goes by',()=>{
  // Pairs abreast with the middle open, then one alone in the middle.
  for(let bar=-3;bar<303;bar++){
    assert(Math.abs(beat(bar,0)-beat(bar,2))<8)
    assert(beat(bar,1)-beat(bar,0)>38 && beat(bar+1,0)-beat(bar,1)>30)
  }
  const sim=createSim(7),before=new Map<number,number>()
  let open=0,near=0
  for(let tick=1;tick<=120*45;tick++){
    if(tick%6===1){
      const now=sim.snapshot()
      Object.assign(now.car.pose,{speed:46,d:LANES[1],yaw:0})
      // Let the player through: this is about the traffic ahead.
      for(const a of now.cars){
        const ds=distance(a.s,now.car.pose.s)
        if(a.dir>0 && ds>-14 && ds<9)a.s=(now.car.pose.s-15+LENGTH)%LENGTH
      }
      sim.restore(now)
    }
    sim.step({tick,steer:0,throttle:.4,brake:0,handbrake:false,analog:true})
    if(tick<120*20 || tick%60)continue
    const {player:p,traffic}=sim.read()
    const cars=traffic.filter(a=>a.d>0 && !a.highSpeed && (a.route??0)===(p.route??0))
    for(const a of cars){
      const ds=distance(a.s,p.s)
      if(ds>0 && ds<100 && !a.signal){
        const old=before.get(a.id)
        if(old!==undefined && old!==a.d && Math.abs(old-a.d)>1)near++
      }
      before.set(a.id,a.d)
    }
    const at=(d:number)=>cars.filter(a=>Math.abs(a.d-d)<.5)
    if(at(3.6).some(a=>at(11).some(b=>Math.abs(distance(a.s,b.s))<10 && !at(7.3).some(c=>Math.abs(distance(c.s,a.s))<14)
      && distance(a.s,p.s)>0 && distance(a.s,p.s)<250)))open++
  }
  assert(open>25,'only '+open+' of 50 samples had a gap ahead')
  assert(near<6,near+' cars changed lanes right in front')
})

test('one driver per thirty races in both directions with 35% higher open-road targets',()=>{
  for(const seed of [1,19,43,112]){
    const sim=createSim(seed)
    const {cars}=sim.snapshot()
    for(const dir of [1,-1]){
      const flow=cars.filter(a=>a.dir===dir)
      assert.equal(flow.length,240)
      for(let i=0;i<flow.length;i+=30)assert.equal(flow.slice(i,i+30).filter(a=>a.highSpeed).length,1)
      for(const a of flow){
        if(a.highSpeed)assert(a.cruise>=43*1.35 && a.cruise<54*1.35)
        assert.equal(a.highSpeed,a.cruise>40)
        assert.equal(a.highSpeed,['aventador','e46'].includes(trafficModels[a.model].id))
      }
    }
    for(const a of sim.read().traffic)assert.equal(a.highSpeed,cars[a.id-1].highSpeed)
  }
})

test('a racer takes the faster line, signals first and accelerates once clear',()=>{
  const sim=createSim(43)
  const scene=sim.snapshot()
  const racer={...scene.cars[0],dir:1,model:9,highSpeed:true,s:1000,lane:1,d:LANES[1],speed:40,cruise:70,wait:0}
  const slow={...scene.cars[1],dir:1,model:0,highSpeed:false,s:1110,lane:1,d:LANES[1],speed:22,cruise:22,wait:60}
  const left={...slow,id:3,s:1140,lane:0,d:LANES[0]}
  const right={...slow,id:4,s:1125,lane:2,d:LANES[2],speed:35,cruise:35}
  scene.cars=[racer,slow,left,right]
  sim.restore(scene)
  drive(sim,42)
  const waiting=sim.snapshot().cars[0]
  assert.equal(waiting.signal,1)
  assert.equal(waiting.d,LANES[1])
  drive(sim,178)
  const merged=sim.snapshot().cars[0]
  assert.ok(Math.abs(merged.d-LANES[2])<.23)
  assert.ok(merged.speed>45)

  scene.cars=[racer]
  sim.restore(scene)
  drive(sim,120)
  assert(sim.snapshot().cars[0].speed>46)
  drive(sim,960)
  assert(sim.snapshot().cars[0].speed>69)
})

test('commuters see a closing racer across the loop seam and ignore the other carriageway',()=>{
  for(const dir of [-1,1]){
    const sim=createSim(43)
    const scene=sim.snapshot()
    scene.car.pose.d=LANES[0]
    const lane={dir,lane:1,d:dir*LANES[1],yaw:dir>0?0:Math.PI}
    const driver={...scene.cars[0],...lane,model:0,highSpeed:false,s:dir>0?180:LENGTH-180,speed:25,cruise:25,wait:5}
    const racer={...scene.cars[1],...lane,model:9,highSpeed:true,s:LENGTH-driver.s,speed:65,cruise:68,wait:60}
    scene.cars=[driver,{...racer,dir:-dir,d:-racer.d,yaw:dir>0?Math.PI:0}]
    sim.restore(scene)
    drive(sim,12)
    assert.equal(sim.snapshot().cars[0].signal,0)
    scene.cars=[driver,racer]
    sim.restore(scene)
    drive(sim,12)
    assert.equal(sim.snapshot().cars[0].signal,1)
  }
})

test('a blocked racer brakes for a slow queue across the route seam',()=>{
  const sim=createSim(43)
  const scene=sim.snapshot()
  scene.car.pose.s=2800
  const racer={...scene.cars[0],dir:1,model:9,highSpeed:true,s:LENGTH-120,lane:1,d:LANES[1],speed:72,cruise:72,wait:0}
  const slow={...scene.cars[1],dir:1,model:0,highSpeed:false,s:120,speed:14,cruise:14,wait:60}
  scene.cars=[racer,...LANES.map((d,lane)=>({...slow,id:lane+2,lane,d}))]
  sim.restore(scene)
  for(let i=0;i<100;i++){
    drive(sim,12)
    const [a,,b]=sim.snapshot().cars
    assert.equal(a.lane,1)
    assert.ok(distance(b.s,a.s)>6)
  }
  assert(sim.snapshot().cars[0].speed<18)
})

test('a pursuing racer leaves braking distance when another racer catches a queue',()=>{
  const sim=createSim(43)
  const scene=sim.snapshot()
  const racer={...scene.cars[0],model:9,dir:1,d:LANES[1],lane:1,highSpeed:true,speed:66,cruise:70,wait:60,s:1000}
  scene.cars=[
    racer,
    {...racer,model:10,id:2,s:1080,speed:60},
    {...racer,id:3,model:3,s:1220,speed:16,cruise:16,highSpeed:false}
  ]
  sim.restore(scene)
  for(let tick=0;tick<120;tick++){
    drive(sim,12)
    const [tail,lead,van]=sim.snapshot().cars
    assert(lead.s-tail.s>5 && van.s-lead.s>6)
  }
  assert(sim.snapshot().cars[0].speed<19)
})

test('high-speed traffic anticipates a pass, checks the adjacent lane and returns when clear',()=>{
  const sim=createSim(43)
  const scene=sim.snapshot()
  const lane={dir:1,d:LANES[1],lane:1,yaw:0,wait:0}
  const fast={...scene.cars[0],...lane,highSpeed:true,model:9,s:1000,speed:36,cruise:50}
  const slow={...scene.cars[1],...lane,highSpeed:false,model:0,s:1100,speed:25,cruise:25,wait:60}
  scene.cars=[fast,slow]
  sim.restore(scene)
  drive(sim,360)
  const passing=sim.snapshot().cars[0]
  assert.ok(Math.abs(passing.d-LANES[0])<.2 && passing.speed>40)
  drive(sim,960)
  const [ahead,behind]=sim.snapshot().cars
  assert.ok(ahead.s>behind.s+20 && Math.abs(ahead.d-LANES[1])<.2)

  // A car in the blind spot rules out a left pass, and another blocks the right.
  scene.cars.push({...slow,id:3,s:998,lane:0,d:LANES[0]}, {...slow,id:4,s:1004,lane:2,d:LANES[2]})
  sim.restore(scene)
  drive(sim,12)
  assert.equal(sim.snapshot().cars[0].signal,0)

  scene.cars=[{...fast,highSpeed:false,model:6,cruise:36},slow]
  sim.restore(scene)
  drive(sim,12)
  assert.equal(sim.snapshot().cars[0].signal,0)

  // A normal driver on the inside can yield to the faster car behind.
  scene.cars=[{...fast,wait:6},{...slow,s:1050,wait:0}]
  sim.restore(scene)
  drive(sim,12)
  assert.equal(sim.snapshot().cars[1].signal,1)
})

function drive(sim: Sim, ticks: number, input = coast) {
  for (let i = 0; i < ticks; i++) sim.step({...input,tick:sim.tick+1})
  return sim.read().player
}

test('seeded traffic flows both ways, changes lanes, brakes and leaves a starting gap', () => {
  const sim = createSim(28)
  const { traffic } = sim.read()
  assert.deepEqual(traffic, createSim(28).read().traffic)
  assert.notDeepEqual(traffic, createSim(29).read().traffic)
  assert.ok(traffic.some(a => a.d < 0 && a.yaw === Math.PI && a.speed > 0))
  assert.ok(traffic.some(a => a.d > 0 && a.yaw === 0 && a.speed > 0))
  assert.ok(!traffic.some(a => a.d === LANES[1] && a.s < 65))
  let changing = false, braking = false
  for (let i = 0; i < 24; i++) {
    drive(sim, 60)
    const cars = sim.read().traffic
    changing ||= cars.some(a => LANES.every(d => Math.abs(Math.abs(a.d) - d) > 1))
    braking ||= cars.some(a => a.brake > 0)
    for (const a of cars) {
      assert.ok(!cars.some(b => b.id !== a.id && Math.abs(b.d - a.d) < 2 && Math.abs(distance(a.s, b.s)) < 5))
    }
  }
  assert.ok(changing && braking)
})

test('turbo launch, automatic upshift, ABS stop, held brake to reverse, forward again', () => {
  const sim = createSim()
  sim.restore({ tick: 0, car: newCar(0, 7.3, 0), cars: [] })
  const fast = drive(sim, 540, gas)
  assert.ok(fast.speed > 100 / 3.6 && fast.gear >= 3 && fast.pitch > 0)
  const slowing = drive(sim, 120, brake)
  assert.ok(slowing.speed < fast.speed - 7 && slowing.pitch < 0)
  assert.ok(sim.snapshot().car.wheels.every(w => w.speed > 10))
  let stopped = slowing
  for (let i = 0; i < 360 && stopped.speed > 0; i++) stopped = drive(sim, 1, brake)
  assert.equal(stopped.speed, 0)
  assert.ok(stopped.s - fast.s < fast.speed**2/(2*8)) // average deceleration above 8 m/s²
  const reversing = drive(sim, 170, brake)
  assert.ok(reversing.speed < -2 && reversing.gear === -1)
  assert.ok(drive(sim, 360, gas).speed > 0)
})

test('speed-sensitive steering changes lanes and releases smoothly, handbrake breaks rear grip', () => {
  const sim = createSim()
  const initial = sim.snapshot()
  for(const model of specs.keys()){
    sim.restore({tick:0,car:newCar(0,LANES[1],85/3.6,model),cars:[]})
    drive(sim, 80, { ...gas, steer: 1 })
    const right = drive(sim, 280, gas)
    assert.ok(Math.abs(right.d - LANES[2]) < 1 && Math.abs(right.yaw) < .06 && !right.impact)
  }
  sim.restore(initial)
  const left = drive(sim, 80, { ...gas, steer: -.5, analog: true })
  assert.ok(left.d < LANES[1] && left.steer > 0 && left.roll > 0)
  sim.restore(initial)
  const slide = drive(sim, 44, { ...coast, handbrake: true, steer: -1 })
  assert.ok(slide.slip > .8 && sim.snapshot().car.wheels[2].speed === 0)
  assert.ok(drive(sim, 360).slip < .1)
})

test('high-speed impacts keep the whole chassis inside both barriers', () => {
  const sim = createSim()
  for (const steer of [-1, 1]) {
    sim.restore({ tick: 0, car: newCar(LENGTH - 20, 7.3, 62), cars: [] })
    let impact = false
    for (let i = 0; i < 480; i++) {
      const p = drive(sim, 1, { ...coast, steer })
      const {halfLength,halfWidth}=specs[p.model]
      const extent = halfLength * Math.abs(Math.sin(p.yaw)) + halfWidth * Math.abs(Math.cos(p.yaw))
      assert.ok(p.d - extent >= 1 && p.d + extent <= 15.4)
      assert.ok(p.s >= 0 && p.s < LENGTH)
      impact ||= p.impact > .1
    }
    assert.ok(impact)
  }
})

test('JSON snapshot replays a rear impact exactly and reset finds a clear lane', () => {
  const sim = createSim()
  const van={...sim.snapshot().cars[0],model:3,highSpeed:false,s:25,lane:1,d:LANES[1],speed:16,cruise:16}
  sim.restore({tick:0,car:newCar(0,LANES[1],42),cars:[van]})
  const before = sim.read().player
  assert.ok(before.speed > 40 && before.impact === 0)
  const checkpoint = JSON.stringify(sim.snapshot())
  const after = drive(sim, 120, gas)
  assert.ok(after.impact > 0 && after.speed < before.speed)
  const result = sim.read()
  sim.restore(JSON.parse(checkpoint))
  drive(sim, 120, gas)
  assert.deepEqual(sim.read(), result)
  sim.step({...coast,tick:sim.tick+1,reset:true})
  const { player, traffic } = sim.read()
  assert.equal(player.impact, 0)
  assert.ok(!traffic.some(a => Math.abs(a.d - player.d) < 2.5 && Math.abs(distance(a.s, player.s)) < 20))
})

test('input ticks reject gaps and repeated commands and replay across 30 and 144 Hz frame pacing', () => {
  const commands=Array.from({length:1440},(_,i)=>({
    ...gas,tick:i+1,steer:i>=260&&i<335?-1:i>=650&&i<735?1:0,reset:i===1160
  }))
  function play(hz:number) {
    const sim=createSim(43)
    assert.throws(()=>sim.step(commands[1]),RangeError)
    for(let frame=1;sim.tick<commands.length;frame++){
      const end=Math.min(commands.length,Math.floor(frame*120/hz))
      while(sim.tick<end)sim.step(commands[sim.tick])
      sim.read()
    }
    assert.throws(()=>sim.step(commands.at(-1)!),RangeError)
    return sim.snapshot()
  }
  assert.deepEqual(play(30),play(144))
})

test('wet asphalt increases braking distance at 100 km/h on equal grade', () => {
  function distanceToStop(wet:number) {
    const car=newCar(0,7.3,100/3.6)
    const flat={...road(0),curvature:0,grade:0,bank:0,wet}
    for(let t=0;t<700 && car.pose.speed>0;t++) advance(car,brake,flat)
    assert.equal(car.pose.speed,0)
    return car.pose.s
  }
  const dry=distanceToStop(0), wet=distanceToStop(.8)
  assert.ok(dry>30 && dry<43 && wet>dry*1.15 && wet<58)
})

test('the route joins at the seam and is dry inside the tunnel', () => {
  const a=road(LENGTH-.001,11), b=road(.001,11)
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<.0025)
  assert.ok(Math.abs(Math.sin(a.yaw-b.yaw))<.00001)
  assert.ok(Math.abs(a.bank-b.bank)<.00001)
  assert.ok(road(32).wet>0 && road((TUNNEL[0]+TUNNEL[1])/2).wet===0)
})

test('a driver reserves the destination and signals before the lane change starts', () => {
  const sim = createSim(43)
  let watched = -1, origin = 0, direction = 0, phase = 0
  for(let n=0;n<2400;n++) {
    sim.step({...coast,tick:sim.tick+1})
    const cars=sim.read().traffic
    const car=watched<0 ? cars.find(c=>c.d>0 && c.signalTicks===1) : cars.find(c=>c.id===watched)
    if(!car)continue
    if(watched<0) {
      watched=car.id
      direction=car.signal
      origin=car.d
      assert.equal(Math.abs(direction),1)
    }
    const delay=signalDelay(sim.snapshot().cars.find(c=>c.id===car.id)!)
    if(car.signalTicks===0){
      assert.ok(phase>delay)
      assert.ok((car.d-origin)*direction>3.4)
      return
    }
    assert.equal(car.signal,direction)
    assert.equal(car.signalTicks,++phase)
    if(phase<=delay)assert.ok(Math.abs(car.d-origin)<.01)
    if(phase===delay+70)assert.ok((car.d-origin)*direction>.4)
  }
  assert.fail('No complete signalled lane change')
})

test('the presentation reports rear wheel lock and cannot mutate wheel state', () => {
  const sim=createSim()
  const p=drive(sim,44,{...coast,handbrake:true})
  assert.equal(p.tread[2],0)
  assert.equal(p.tread[3],0)
  assert.ok(p.tread[0]>15 && p.tread[1]>15)
  p.tread[0]=0
  assert.ok(sim.read().player.tread[0]>15)
})
