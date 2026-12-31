import test from 'node:test'
import assert from 'node:assert/strict'
import {Euler,Quaternion,Vector3} from 'three/webgpu'
import {specs} from './dynamics.ts'
import {hidesRearWheels,poseWheel} from './wheelPose.ts'

test('only the wide-body RX-8 and Supra hide rear wheels, and only in the chase view',()=>{
  for(const [model,{id}] of specs.entries())for(const mode of [-1,0,1,2])
    assert.equal(hidesRearWheels(model,mode),mode===1 && (id==='rx8' || id==='supra'))
})

test('a leaning wheel keeps its axle still through a full turn',()=>{
  const model=specs.findIndex(s=>s.id==='supra'),q=new Quaternion()
  for(let corner=0;corner<4;corner++){
    const lean=[2.5,2.5,2.8,2.8][corner]*(corner%2?-1:1)*Math.PI/180
    const axle=new Vector3(Math.cos(lean),Math.sin(lean),0)
    for(let spin=0;spin<7;spin+=.3){
      assert(axle.clone().applyQuaternion(poseWheel(q,model,corner,spin,0)).distanceTo(axle)<1e-9)
    }
  }
})

test('upright wheels turn exactly as before',()=>{
  for(const [model,{id}] of specs.entries())if(id!=='supra')for(const spin of [0,1.2,4])for(const steer of [-.3,0,.2]){
    const expected=new Quaternion().setFromEuler(new Euler(spin,steer,0,'YXZ'))
    assert(Math.abs(poseWheel(new Quaternion(),model,0,spin,steer).dot(expected))>1-1e-12)
  }
})
