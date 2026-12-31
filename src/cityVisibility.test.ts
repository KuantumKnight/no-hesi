import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {buildingOcclusion,cityShadows,parkedCars} from './cityVisibility.ts'

test('solid building interiors hide cars without blocking sightlines over roofs, beneath gaps or around corners',()=>{
  const blocked=buildingOcclusion([{x:-40,y:35,z:0,w:44,h:40,l:42,turn:.14}])
  const eye=new T.Vector3(-40,18,-80),car=new T.Sphere(new T.Vector3(-40,18,80),3)
  assert.ok(blocked(eye,car))
  eye.y=130
  assert.ok(!blocked(eye,car))
  eye.y=car.center.y=12
  assert.ok(!blocked(eye,car))
  eye.y=car.center.y=25
  eye.x=car.center.x=-18
  assert.ok(!blocked(eye,car))
  eye.x=car.center.x=-40
  car.radius=4
  assert.ok(!blocked(eye,car))
})

test('sun batches keep box dimensions, off-camera edges and enough travel between uploads',()=>{
  const scene=new T.Scene(),casters=cityShadows(scene)
  const source=new T.InstancedMesh(new T.BoxGeometry(20,3,2),new T.MeshBasicMaterial(),3)
  source.castShadow=true
  const pose=new T.Matrix4().makeRotationY(Math.PI/2).scale(new T.Vector3(2,1,1))
  source.setMatrixAt(0,pose.setPosition(0,0,183))
  source.setMatrixAt(1,pose.setPosition(400,0,0))
  source.setMatrixAt(2,pose.setPosition(-600,0,0))
  casters.add(source)
  const update=casters.build(),shadow=scene.children[0] as T.InstancedMesh
  const sun=new T.Sphere(new T.Vector3(),144)
  update(sun)
  assert(!source.castShadow && shadow.castShadow && shadow.layers.isEnabled(2) && !shadow.layers.isEnabled(0))
  assert.equal(shadow.count,1)
  shadow.getMatrixAt(0,pose)
  assert(new T.Vector3(.5,.5,.5).applyMatrix4(pose).distanceTo(new T.Vector3(1,1.5,163))<1e-5)
  const version=shadow.instanceMatrix.version
  sun.center.z=23
  update(sun)
  assert.equal(shadow.instanceMatrix.version,version)
  sun.center.set(400,0,0)
  update(sun)
  assert.equal(shadow.count,1)
  assert.equal(shadow.instanceMatrix.version,version+1)
  shadow.getMatrixAt(0,pose)
  assert.equal(pose.elements[12],400)
  sun.center.set(-2000,0,0)
  update(sun)
  assert(!shadow.visible)
})

test('parked vehicles keep paint and transforms paired across views and restore stable temporal slots',()=>{
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),4)
  const color=new T.Color(),m=new T.Matrix4(),zs=[10,-10,20,-20]
  zs.forEach((z,i)=>{
    mesh.setMatrixAt(i,m.makeTranslation(0,0,z))
    mesh.setColorAt(i,color.setRGB(i,1,0))
  })
  const select=parkedCars(mesh),camera=new T.PerspectiveCamera(65,1,.1,200)
  const sun=new T.Sphere(new T.Vector3(0,0,20),2)
  function check(back:boolean,temporal:boolean,ids:number[]){
    camera.rotation.y=back?Math.PI:0
    camera.updateMatrixWorld()
    select(new T.Frustum().setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)),sun,temporal)
    assert.equal(mesh.count,ids.length)
    ids.forEach((id,i)=>{
      mesh.getMatrixAt(i,m)
      mesh.getColorAt(i,color)
      assert.equal(m.elements[14],zs[id])
      assert.equal(color.r,id)
    })
  }
  check(false,false,[1,3])
  const version=mesh.instanceMatrix.version
  check(false,false,[1,3])
  assert.equal(mesh.instanceMatrix.version,version)
  check(true,false,[0,2])
  mesh.castShadow=true
  check(false,false,[1,2,3])
  check(false,true,[0,1,2,3])
})
