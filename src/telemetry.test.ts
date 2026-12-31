import {test} from 'node:test'
import assert from 'node:assert/strict'
import {newCar,specs} from './dynamics.ts'
import {curve} from './instruments.ts'
import {needleTurn} from './tachometer.ts'
import {createTelemetry,setConditions} from './telemetry.ts'

function drive(model:number,minutes:number,throttle=1,snow=0){
  const read=createTelemetry(model),p=newCar(0,7.3,55,model).pose
  p.throttle=throttle;p.rpm=specs[model].limit*.8
  let r=read(p,0,snow)
  const start={...r}
  for(let t=1;t<=minutes*60*4;t++)r=read(p,t/4,snow)
  return {start,end:{...r}}
}

test('fuel falls slowly but never strands the driver, and range follows it',()=>{
  for(const model of specs.keys()){
    const short=drive(model,5),long=drive(model,240)
    assert(short.end.fuel<short.start.fuel && short.end.fuel>.3,specs[model].id)
    assert(long.end.fuel>=.13 && long.end.range>0)
    assert(short.end.range<short.start.range)
    assert(Math.abs(short.end.trip-16.5)<.2 && short.end.odometer>short.start.odometer)
  }
})

test('temperatures settle where they should and only turbo cars make boost',()=>{
  for(const [model,{id,turbo}] of specs.entries()){
    const {end}=drive(model,6)
    assert(end.coolant>90 && end.coolant<105 && end.oil>100 && end.oil<130)
    assert.equal(end.boost>.5,turbo>0,id)
    assert(drive(model,6,0).end.boost<.01)
  }
})

test('clock and outside temperature follow the sky, the rain and the pass',()=>{
  setConditions('night',1)
  const night=drive(0,4,.3).end
  assert(night.clock.startsWith('23:') && night.lights)
  setConditions('day',0)
  const day=drive(0,4,.3).end,snow=drive(0,4,.3,1).end
  assert(!day.lights && day.outside>night.outside && snow.outside<5)
})

test('the 911 needle spans its printed scale and bent scales pass through every number',()=>{
  assert.equal(needleTurn(0),0)
  assert(Math.abs(needleTurn(8000)*180/Math.PI-233)<.01 && needleTurn(12000)===needleTurn(8200))
  const points=[[0,0],[10,40],[50,70],[90,60]] as const,g=curve(points,1000)
  for(const [i,[x,y]] of points.entries()){const at=g.at(i*1000);assert(Math.hypot(at[0]-x,at[1]-y)<1e-6)}
  assert.deepEqual(g.at(9999),[90,60])
})
