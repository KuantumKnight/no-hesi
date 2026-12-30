import test from 'node:test'
import assert from 'node:assert/strict'
import {lit} from './signals.ts'
import {createSim,trafficModels} from './sim.ts'
import {temperaments} from './temperament.ts'

test('signals light the requested side in an even rhythm, starting at once',()=>{
  assert.deepEqual(lit(-1,0),[true,false])
  assert.deepEqual(lit(1,0),[false,true])
  assert.deepEqual(lit(2,79),[false,false])
  assert.deepEqual(lit(2,80),[true,true])
  assert.deepEqual(lit(0,0),[false,false])
  assert.deepEqual(lit(undefined,undefined),[false,false])
})

test('the player pose carries signals and flashes, and restarts the rhythm on a change',()=>{
  const sim=createSim(43),base={throttle:0,brake:0,steer:0,handbrake:false,analog:false}
  for(let i=1;i<=50;i++)sim.step({...base,signal:1,tick:i})
  assert.equal(sim.read().player.signalTicks,49)
  sim.step({...base,signal:-1,flash:true,tick:51})
  const p=sim.read().player
  assert.deepEqual([p.signal,p.signalTicks,p.flash],[-1,0,true])
})

test('every traffic model has its own temperament, in order',()=>{
  assert.deepEqual(temperaments.map(t=>t.id),trafficModels.map(m=>m.id))
  assert.equal(new Set(temperaments.map(t=>JSON.stringify({...t,id:''}))).size,trafficModels.length)
})
