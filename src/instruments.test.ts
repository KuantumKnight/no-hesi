import assert from 'node:assert/strict'
import {test} from 'node:test'
import {newCar,specs} from './dynamics.ts'
import {gearText,kmh,scale,shiftStage} from './instruments.ts'

test('shift cues follow the tune and clear in top gear or reverse',()=>{
  for(const [model,{limit,GEARS}] of specs.entries()){
    const p=newCar(0,0,0,model).pose
    assert.equal(shiftStage(p),0)
    for(let i=1;i<=5;i++){
      p.rpm=limit-2400+i*400
      assert.equal(shiftStage(p),i)
    }
    p.rpm=limit+100
    assert.equal(shiftStage(p),5)
    p.gear=GEARS.length-1
    assert.equal(shiftStage(p),0)
    p.gear=-1
    assert.equal(shiftStage(p),0)
  }
})

test('road speed uses the chassis even with wheel slip and in reverse',()=>{
  for(const [model,spec] of specs.entries()){
    const p=newCar(0,0,85/3.6,model).pose
    p.tread.fill(0)
    assert.equal(Math.round(kmh(p)),85,spec.id)
    p.speed=0
    assert.equal(kmh(p),0)
    p.speed=-12.5
    assert.equal(kmh(p),45)
    p.gear=-1
    assert.equal(gearText(p),'R')
    p.gear=0
    assert.equal(gearText(p),'N')
    p.gear=spec.GEARS.length-1
    assert.equal(gearText(p),model===2?'D6':'D8')
    assert.equal(gearText(p,false),String(p.gear))
  }
})

test('needle calibration spans the zero crossing and clamps both ends',()=>{
  const speed=scale(145,395,330)
  const rpm=scale(36,-84,8000)
  const degrees=(radians:number)=>Math.round(radians*180/Math.PI)
  assert.equal(degrees(speed(-1)),145)
  assert.equal(degrees(speed(165)),270)
  assert.equal(degrees(speed(340)),395)
  assert.equal(degrees(rpm(0)),36)
  assert.equal(degrees(rpm(4000)),-24)
  assert.equal(degrees(rpm(8100)),-84)
})
