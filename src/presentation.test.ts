import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DT,newCar} from './dynamics.ts'
import {createPresentation,presentationDelayMs} from './presentation.ts'
import {LENGTH,noses,transfer} from './road.ts'
import type {Frame,TrafficPose} from './types.ts'

const step=DT*1000
const near=(actual:number,expected:number)=>assert(Math.abs(actual-expected)<1e-7,actual+' vs '+expected)
const frame=(tick:number):Frame=>({tick,player:newCar(tick*.5,7.3,60).pose,traffic:[]})
const car=(id:number,s:number,d:number):TrafficPose=>({
  id,s,d,route:2,model:0,highSpeed:false,speed:30,yaw:0,brake:0,signal:0,signalTicks:0
})

test('steady motion at 60–240 Hz despite variable worker delivery and delayed render callbacks',()=>{
  for(const hz of [60,90,144,240]){
    const view=createPresentation()
    let next=0,finished=0,rendered=0
    for(let i=0;i<2*hz;i++){
      // The RAF timestamp refers to the frame start. A busy main thread can
      // process several physics messages before running that callback.
      const raf=50+i*1000/hz
      if(raf<finished)continue
      const callback=raf+[0,4,19,1,8,24,0][rendered++%7]
      finished=callback+2
      while(next*step+[.5,2.6,1.1,2][next%4]<=callback){
        view.receive(frame(next),next*step)
        next++
      }
      const sample=view.sample(raf)
      const target=(raf-presentationDelayMs)/step
      near(sample.tick,target)
      near(sample.player.s,target*.5)
    }
  }
})

test('catch-up snapshots interpolate traffic by id, including lane changes, and never extrapolate',()=>{
  const a=frame(10),b=frame(14)
  a.traffic=[car(2,110,7),car(7,90,11)]
  b.traffic=[car(9,99,3),car(2,110.8,7.08)]
  b.player.steer=.2
  const saved=structuredClone([a,b])
  const view=createPresentation()
  view.receive(a,a.tick*step)
  view.receive(b,b.tick*step)
  const mid=view.sample(12*step+presentationDelayMs)
  near(mid.player.s,6)
  near(mid.player.steer,.1)
  assert.deepEqual(mid.traffic[0],b.traffic[0])
  near(mid.traffic[1].s,110.4)
  near(mid.traffic[1].d,7.04)
  const pose=mid.traffic[1]
  const next=view.sample(13*step+presentationDelayMs)
  assert.notEqual(next,mid,'the renderer caches transforms by frame identity')
  assert.equal(next.traffic[1],pose,'reuse traffic scratch poses')
  assert.equal(view.sample(1000),b)
  assert.deepEqual([a,b],saved)
})

test('interpolation crosses the loop seam and yaw wrap on the shortest path',()=>{
  const a=frame(1),b=frame(2),view=createPresentation()
  a.player.s=LENGTH-.3
  b.player.s=.1
  a.player.yaw=Math.PI-.02
  b.player.yaw=-Math.PI+.02
  a.traffic=[car(3,.1,6)]
  b.traffic=[car(3,LENGTH-.3,6)]
  view.receive(a,step)
  view.receive(b,2*step)
  const mid=view.sample(1.5*step+presentationDelayMs)
  near(mid.player.s,LENGTH-.1)
  near(Math.abs(mid.player.yaw),Math.PI)
  near(mid.traffic[0].s,LENGTH-.1)
})

test('a ramp handoff blends in a common road frame without sliding across the divider',()=>{
  for(const [s,d,from,to] of [[noses[0].exit+1,19,0,1],[noses[0].merge+1,7.3,1,0]]){
    const a=frame(20),b=frame(21),view=createPresentation()
    Object.assign(a.player,{s,d,route:from})
    const origin=transfer(a.player,from,to)
    Object.assign(b.player,origin,{s:origin.s+.3})
    view.receive(a,20*step)
    view.receive(b,21*step)
    const mid=view.sample(20.5*step+presentationDelayMs)
    assert.equal(mid.player.route,to)
    near(mid.player.s,origin.s+.15)
    near(mid.player.d,origin.d)
    near(mid.player.yaw,origin.yaw)
  }
})

test('pause, travel, clock rebasing, model changes and resets discard the previous timeline',()=>{
  const view=createPresentation()
  view.receive(frame(1),step)
  const paused=frame(1)
  view.receive(paused,2*step)
  assert.equal(view.sample(2*step),paused)
  const resumed=frame(2)
  view.receive(resumed,5000)
  assert.equal(view.sample(5000),resumed)
  const model=frame(3)
  model.player.model=1
  view.receive(model,5000+step)
  assert.equal(view.sample(5000+step),model)
  const reset=frame(4)
  Object.assign(reset.player,{model:1,resetTick:4,d:3.6})
  view.receive(reset,5000+2*step)
  assert.equal(view.sample(5000+2*step),reset)
  const travel=structuredClone(reset)
  travel.player.s=21600
  view.receive(travel,5000+2*step)
  assert.equal(view.sample(5000+2*step),travel)
})
