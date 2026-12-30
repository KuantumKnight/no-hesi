import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3 } from 'three/webgpu'
import { headlightBasis } from './headlights.ts'
import { road, LENGTH } from './road.ts'

function bodyAt(s:number,d:number,yaw=0,pitch=0,roll=0) {
  const path=road(s,d), body=new Object3D()
  body.position.set(path.x,path.y,path.z)
  body.rotation.set(-Math.atan(path.grade),path.yaw,path.bank,'YXZ')
  body.rotateY(yaw)
  body.rotateX(-pitch)
  body.rotateZ(roll)
  body.updateMatrixWorld()
  return body
}

// Mirror the two shader dot products using the actual uniform.
function project(basis:ReturnType<typeof headlightBasis>,x:number,z:number) {
  const [ox,oz,fx,fz]=basis, dx=x-ox, dz=z-oz
  return {forward:dx*fx+dz*fz,side:Math.abs(-dx*fz+dz*fx)}
}

test('headlight axes use the actual rotated body, flattened to world metres',()=>{
  const body=bodyAt(1614,7.3,.53,.06,-.04)
  const basis=headlightBasis(body.matrixWorld.elements)
  const direction=new Vector3(0,0,1).transformDirection(body.matrixWorld)
  direction.y=0
  direction.normalize()
  assert.ok(Math.abs(Math.hypot(basis[2],basis[3])-1)<1e-12)
  const ahead=body.position.clone().addScaledVector(direction,25)
  assert.ok(Math.abs(project(basis,ahead.x,ahead.z).forward-25)<1e-9)
  assert.ok(project(basis,ahead.x,ahead.z).side<1e-9)
  const behind=body.position.clone().addScaledVector(direction,-5)
  assert.ok(project(basis,behind.x,behind.z).forward<0)
})

test('the light does not curve with the lane around the sharpest bends',()=>{
  const sharp=[...Array(3000).keys()].map(i=>i*10).sort((a,b)=>Math.abs(road(b).curvature)-Math.abs(road(a).curvature))
  for(const station of sharp.slice(0,2)){
    const body=bodyAt(station,7.3)
    const basis=headlightBasis(body.matrixWorld.elements)
    const point=road(station+50,7.3)
    const projected=project(basis,point.x,point.z)
    // Same lane, but the curved road drifts well off a straight beam.
    // The old road-station projection returned zero lateral offset.
    assert.ok(projected.forward>48 && projected.forward<51)
    assert.ok(projected.side>1.3 && projected.side<3)
  }
})

test('the world-space beam remains forward at the lap seam',()=>{
  const basis=headlightBasis(bodyAt(LENGTH-2,7.3).matrixWorld.elements)
  const point=road(6,7.3)
  const projected=project(basis,point.x,point.z)
  assert.ok(projected.forward>7 && projected.forward<9)
  assert.ok(projected.side<.2)
})
