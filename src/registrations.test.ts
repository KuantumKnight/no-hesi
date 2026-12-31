import assert from 'node:assert/strict'
import {test} from 'node:test'
import {registration} from './registrations.ts'

test('only the Winged M4 and Supra have personalised registrations',()=>{
  assert.equal(registration(0,0),'SRVS 33')
  assert.equal(registration(0,3),'SRI 46')
  for(const model of [1,2,4])assert.match(registration(0,model),/^[A-Z]{2} \d{4}$/)
})

test('all traffic slots, racer variants and player cars have distinct stable numbers',()=>{
  const serials=new Set([0,1,2,3,4].map(model=>registration(0,model)))
  for(let id=1;id<=480;id++){
    const normal=registration(id,0),racer=registration(id,9,true)
    assert.match(normal,/^[A-Z]{2} \d{4}$/)
    assert.match(racer,/^[RSVI]{2} \d{3}$/)
    assert.equal(registration(id,3),normal)
    assert.equal(registration(id,10,true),racer)
    serials.add(normal)
    serials.add(racer)
  }
  assert.equal(serials.size,965)
})
