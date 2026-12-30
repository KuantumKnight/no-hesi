import test from 'node:test'
import assert from 'node:assert/strict'
import {advance,DT,newCar,specs,wheelAngle} from './dynamics.ts'
import {createSim} from './sim.ts'
import {road} from './road.ts'

const flat={...road(0),curvature:0,grade:0,bank:0,wet:.55}
const coast={throttle:0,brake:0,steer:0,handbrake:false,analog:false}

test('stronger sensitivity moves the car farther even on a 200 ms key or half-stick tap',()=>{
  for(const model of specs.keys())for(const analog of [false,true]){
    function turn(laneChangeSensitivity?:number){
      const car=newCar(0,0,150/3.6,model)
      const steer=analog?.5:1
      for(let tick=0;tick<24+288;tick++){
        advance(car,{...coast,steer:tick<24?steer:0,analog,laneChangeSensitivity},flat)
      }
      return car
    }
    const standard=turn(1)
    assert.deepEqual(standard,turn())
    assert(turn(.5).pose.d < standard.pose.d)
    const boosted=turn(1.75).pose.d
    assert(boosted>standard.pose.d*1.5)
    assert(turn(2.5).pose.d>boosted*1.3)
  }
})

test('sensitivity leaves road following and the return to center unchanged',()=>{
  const slow=newCar(0,0,30),fast=newCar(0,0,30)
  const bend={...flat,curvature:.003}
  for(let i=0;i<100;i++){
    const input={...coast,steer:i<30?-1:0}
    advance(slow,{...input,laneChangeSensitivity:i<30?1:.5},bend)
    advance(fast,{...input,laneChangeSensitivity:i<30?1:2.5},bend)
  }
  assert.deepEqual(slow,fast)
})

test('keyboard pulses build lock progressively and settle about a lane over at highway speeds',()=>{
  for(const model of specs.keys())for(const speed of [85,150,220])for(const sign of [-1,1]){
    const car=newCar(0,0,speed/3.6,model)
    let peak=0
    for(let i=0;i<368;i++){
      const previous=car.steerRate
      advance(car,{...coast,steer:i<80?sign:0},flat)
      assert(Math.abs(car.steerRate-previous)<=40*DT+1e-10)
      assert(Math.abs(car.steerRate*specs[model].steeringRatio)<=24+1e-10)
      // The wheel builds without a snap, so most of the move follows the press.
      if(i===79)assert(sign*car.pose.d>.22)
      peak=Math.max(peak,sign*car.pose.d)
    }
    assert(Math.abs(sign*car.pose.d-3.7)<.3)
    assert(peak-sign*car.pose.d<.16)
    assert(Math.abs(car.pose.yaw)<.02)
  }
})

test('partial stick holds a sustained turn and stronger deflections turn more',()=>{
  for(const model of specs.keys())for(const sign of [-1,1]){
    let last=0
    for(const fraction of [.25,.5,.75]){
      const car=newCar(0,0,150/3.6,model)
      for(let i=0;i<360;i++)advance(car,{...coast,steer:sign*fraction,analog:true},flat)
      assert(-sign*car.spin>last+.01)
      assert(-sign*car.pose.steer>0)
      last=-sign*car.spin
    }
  }
})

test('rapid reversals preserve rack velocity in a JSON snapshot',()=>{
  const sim=createSim(43)
  const drive=(steer:number,count:number)=>{
    for(let i=0;i<count;i++)sim.step({...coast,tick:sim.tick+1,steer})
  }
  drive(1,8)
  const state=JSON.stringify(sim.snapshot())
  assert(sim.snapshot().car.steerRate<0)
  drive(-1,1)
  assert(sim.snapshot().car.steerRate<0)
  drive(-1,43)
  const after=sim.snapshot()
  assert(after.car.pose.steer>0)
  sim.restore(JSON.parse(state))
  drive(-1,44)
  assert.deepEqual(sim.snapshot(),after)
  sim.reset()
  assert.equal(sim.snapshot().car.steerRate,0)
})

test('front contact angles turn around a common center and rear hubs stay straight',()=>{
  for(const [model,{WHEELBASE,TRACK}] of specs.entries()){
    const left=wheelAngle(.54,0,model),right=wheelAngle(.54,1,model)
    assert(left>.54 && right<.54 && right>0)
    assert.equal(left,-wheelAngle(-.54,1,model))
    assert(Math.abs(WHEELBASE*(1/Math.tan(right)-1/Math.tan(left))-TRACK)<1e-9)
    assert.equal(wheelAngle(.54,2,model),0)
    assert.equal(wheelAngle(.54,3,model),0)
  }
})

test('restoring a pre-rack snapshot starts from rest and keeps the stored angle',()=>{
  const sim=createSim(43)
  sim.step({...coast,steer:-1,tick:1})
  const frame=sim.snapshot()
  const old=JSON.parse(JSON.stringify(frame))
  delete old.car.steerRate
  sim.restore(old)
  assert.equal(sim.snapshot().car.steerRate,0)
  assert.equal(sim.read().player.steer,frame.car.pose.steer)
  sim.step({...coast,tick:2})
  assert(Number.isFinite(sim.read().player.d))
})
