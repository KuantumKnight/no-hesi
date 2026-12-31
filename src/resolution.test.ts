import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createResolution} from './resolution.ts'

function scenario(){
  const control=createResolution()
  function run(ms:number,frames:number,cpu=4,gpu?:number){
    for(let i=0;i<frames;i++)control.sample(ms,cpu,i%10===0?gpu:undefined)
    return control.scale
  }
  return {control,run}
}

test('adaptive resolution keeps the full image at 60+ Hz, with jitter and isolated long frames',()=>{
  for(const fps of [60,75,90,120,144,165,240]){
    const {control}=scenario()
    for(let i=0;i<fps*10;i++){
      assert.equal(control.sample(i%180===70?73:1000/fps+(i%2?.18:-.18),6),1)
    }
  }
})

test('sustained missed deadlines lower resolution, hold during reallocation, and recover gradually',()=>{
  const {control,run}=scenario()
  const low=run(25,24,5,23)
  assert(low>=.875 && low<1)
  assert.equal(run(25,10,5,23),low)
  assert.equal(run(25,240,5,23),.75)
  assert.equal(run(8,60,4,6),.75)
  assert.equal(run(8,1700,4,6),1)
  assert(run(1000/52,180)<1)
  control.reset()
  assert.equal(control.scale,1)
})

test('waiting for the CPU or a hidden tab does not force unnecessary cuts',()=>{
  const {control,run}=scenario()
  assert.equal(run(26,200,24),1)
  assert.equal(run(22,200,6,6),1)
  assert.equal(control.sample(2000,18),1)
  assert.equal(run(8,30),1)
})

test('a regular slow pass causes a response and 60 Hz can recover without GPU timestamps',()=>{
  const {control,run}=scenario()
  for(let i=0;i<120;i++)control.sample(i%4===0?29:12,5)
  assert(control.scale<1)
  assert.equal(run(1000/60,1200),1)
})

test('failed scale increases back off instead of resizing every second',()=>{
  const {control,run}=scenario()
  run(25,24)
  let reversals=0
  for(let i=0;i<1200;i++){
    const before=control.scale
    const after=control.sample(before>.875?23:12,5)
    if(after<before)reversals++
  }
  assert(reversals>0 && reversals<=3)
})

test('a quiet GPU does not permanently suppress cuts when timestamp support disappears',()=>{
  const {control,run}=scenario()
  run(23,100,6,5)
  assert.equal(control.scale,1)
  run(23,20)
  assert.equal(control.scale,1)
  assert(run(23,120)<1)
})

test('a pause preserves the chosen resolution but discards stale load and recovery pressure',()=>{
  const {control,run}=scenario()
  run(19,28)
  control.sample(0,0)
  assert.equal(run(19,28),1)
  const reduced=run(19,28)
  assert(reduced<1)
  run(10,120,4,8)
  control.sample(1000,0)
  assert.equal(run(10,100,4,8),reduced)
  assert.equal(run(10,200,4,8),1)
})

test('integrated Performance reacts within a quarter second and still recovers',()=>{
  const {control,run}=scenario()
  control.reset(true)
  assert.equal(run(25,8,5,21),.875)
  assert.equal(run(25,10,5,21),.875)
  assert.equal(run(25,24,5,21),.75)
  assert.equal(run(8,1200,4,6),1)
  control.reset()
  assert.equal(run(25,8,5,21),1)
})

test('integrated Performance ignores a single hitch, CPU stalls and spare GPU capacity',()=>{
  const {control,run}=scenario()
  control.reset(true)
  for(let i=0;i<120;i++)assert.equal(control.sample(i===7?110:1000/60,5),1)
  assert.equal(run(25,80,24),1)
  control.reset(true)
  assert.equal(run(25,80,5,8),1)
})
