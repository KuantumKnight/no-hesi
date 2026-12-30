import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSim } from './sim.ts'
import { advance, newCar } from './dynamics.ts'
import { distance, LANES, LENGTH, road } from './road.ts'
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
    assert.ok(p.gear<=7 && p.speed>26)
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

test('rear-drive coupe has distinct wheel slip, powertrain and braking',()=>{
  const flat={...road(0),curvature:0,grade:0,bank:0,wet:0}
  const runs=[0,1].map(model=>{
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
    return {maxRev,frontSlip,rearSlip,metres:stop.pose.s}
  })
  const [sedan,coupe]=runs
  assert.ok(coupe.maxRev>sedan.maxRev+400)
  assert.ok(coupe.frontSlip<.1 && coupe.rearSlip>1 && sedan.frontSlip>1)
  assert.ok(coupe.metres>30 && coupe.metres<sedan.metres)
})

test('all three drivetrains can reach highway speed and the imported traffic has stable IDs',()=>{
  const flat={...road(0),curvature:0,grade:0,bank:0,wet:0}
  const times=[0,1,2].map(model=>{
    const car=newCar(0,7.3,0,model)
    let ticks=0
    while(car.pose.speed<100/3.6 && ticks<720){
      advance(car,gas,flat)
      ticks++
    }
    assert.ok(ticks>300 && ticks<600)
    return ticks
  })
  assert.ok(times[2]<times[0] && times[0]<times[1])
  const sim=createSim(43)
  const initial=sim.snapshot()
  assert.equal(new Set(initial.cars.map(a=>a.model)).size,7)
  sim.step({...coast,tick:1,model:2})
  const checkpoint=sim.snapshot()
  drive(sim,200,gas)
  const result=sim.snapshot()
  assert.deepEqual(result.cars.map(a=>[a.id,a.model]),initial.cars.map(a=>[a.id,a.model]))
  sim.restore(JSON.parse(JSON.stringify(checkpoint)))
  drive(sim,200,gas)
  assert.deepEqual(sim.snapshot(),result)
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
  const stopped = drive(sim, 360, brake)
  assert.equal(stopped.speed, 0)
  assert.ok(stopped.s - fast.s < 63)
  const reversing = drive(sim, 150, brake)
  assert.ok(reversing.speed < -2 && reversing.gear === -1)
  assert.ok(drive(sim, 360, gas).speed > 0)
})

test('speed-sensitive steering changes lanes and releases smoothly, handbrake breaks rear grip', () => {
  const sim = createSim()
  const initial = sim.snapshot()
  drive(sim, 80, { ...gas, steer: 1 })
  const right = drive(sim, 280, gas)
  assert.ok(Math.abs(right.d - LANES[2]) < 1 && Math.abs(right.yaw) < .06)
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
      const extent = 2.405 * Math.abs(Math.sin(p.yaw)) + .96 * Math.abs(Math.cos(p.yaw))
      assert.ok(p.d - extent >= 1 && p.d + extent <= 15.4)
      assert.ok(p.s >= 0 && p.s < LENGTH)
      impact ||= p.impact > .1
    }
    assert.ok(impact)
  }
})

test('JSON snapshot replays a rear impact exactly and reset finds a clear lane', () => {
  const sim = createSim()
  const before = drive(sim, 600, gas)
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

test('the route joins at the seam and is dry inside the covered section', () => {
  const a=road(LENGTH-.001,11), b=road(.001,11)
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<.0025)
  assert.ok(Math.abs(Math.sin(a.yaw-b.yaw))<.00001)
  assert.ok(Math.abs(a.bank-b.bank)<.00001)
  assert.ok(road(32).wet>.5 && road(2300).wet===0)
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
    if(car.signalTicks===0){
      assert.ok(phase>90)
      assert.ok((car.d-origin)*direction>3.4)
      return
    }
    assert.equal(car.signal,direction)
    assert.equal(car.signalTicks,++phase)
    if(phase<=90)assert.ok(Math.abs(car.d-origin)<.01)
    if(phase===160)assert.ok((car.d-origin)*direction>.4)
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
