import {test} from 'node:test'
import assert from 'node:assert/strict'
import {blades,chooseMode,createWipers,HIGH,LOW} from './wipers.ts'
import {specs} from './dynamics.ts'

const cycles=(rain:number,soaking:number,speed:number,seconds=60)=>{
  const w=createWipers()
  let n=0,last=0
  for(let i=0;i<seconds*120;i++){w.update(rain,soaking,speed,1/120);if(w.phase<last)n++;last=w.phase}
  return n
}

test('every car has its own blades, and the 911 has the longer one on the passenger side',()=>{
  assert.equal(blades.length,specs.length)
  const at=(id:string)=>blades[specs.findIndex(s=>s.id===id)]
  assert(at('911').passenger>at('911').driver)
  for(const id of ['wing','competition','rx8','supra'])assert(at(id).driver>at(id).passenger)
})

test('the wipers keep real speeds, slow at a standstill and stop when it is dry',()=>{
  assert(Math.abs(cycles(1,0,40)-HIGH)<=1 && Math.abs(cycles(.7,0,40)-LOW)<=1)
  // US rule: 45 a minute on one speed, 20 on another, 15 apart.
  assert(HIGH>=45 && LOW>=20 && HIGH-LOW>=15)
  assert.equal(chooseMode(1,0,0),'low')
  assert.equal(chooseMode(.7,0,0),'interval')
  assert.equal(chooseMode(.7,1,40),'high')
  const light=cycles(.35,0,20)
  assert(light>8 && light<LOW*.7,String(light))
  assert.equal(cycles(0,0,40),0)
  const w=createWipers()
  for(let i=0;i<240;i++)w.update(1,0,40,1/120)
  for(let i=0;i<120*20;i++)w.update(0,0,40,1/120)
  assert(w.mode==='off' && w.phase===0)
})
