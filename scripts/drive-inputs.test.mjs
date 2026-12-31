import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createSim} from '../src/sim.ts'
import {specs} from '../src/dynamics.ts'
import {capturePlan} from './drive-inputs.mjs'

// Catch contact on the exact physics tick even if the browser drops a frame.
for(const id of ['wing','911'])test(id+' benchmark completes a clean overtake',()=>{
  const sim=createSim(43),model=specs.findIndex(s=>s.id===id)
  const {inputs}=capturePlan(id==='911')
  const coast={steer:0,throttle:0,brake:0,handbrake:false,analog:false}
  for(let tick=1;tick<600+inputs.length;tick++){
    sim.step({tick,model,...(inputs[tick-600]??coast)})
    assert.equal(sim.read().player.impact,0,'Contact at tick '+tick)
  }
  assert.ok(sim.read().player.s>600)
})
