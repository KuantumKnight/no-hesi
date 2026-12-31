import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {createSpray} from './spray.ts'
import type {CarPose} from './types.ts'

function setup(){
  // No renderer or browser is needed to inspect the deterministic instances.
  const original=Object.getOwnPropertyDescriptor(globalThis,'document')
  Object.defineProperty(globalThis,'document',{configurable:true,value:{
    createElement:()=>({
      width:0,height:0,getContext:()=>({
        createImageData:(w:number,h:number)=>({data:new Uint8ClampedArray(w*h*4)}),
        putImageData:()=>{}
      })
    })
  }})
  const scene=new T.Scene()
  try{
    const spray=createSpray(scene)
    return {spray,mist:scene.children[0] as T.InstancedMesh}
  }finally{
    if(original)Object.defineProperty(globalThis,'document',original)
    else Reflect.deleteProperty(globalThis,'document')
  }
}

const player:CarPose={id:0,model:0,s:0,d:7.3,speed:35,yaw:0,brake:0}
const time=.731,wet=.78
const world=new T.Matrix4()
const wheels=[.95,-.95,.95,-.95].map((x,i)=>{
  const wheel=new T.Object3D()
  wheel.position.set(x,.35,i<2?1.7:-1.6)
  return wheel
})
function camera(z=-1.95){
  const rear=new T.PerspectiveCamera(31,4,.15,400)
  rear.position.set(0,1.1,z)
  rear.updateMatrixWorld()
  return rear
}
function particles(mist:T.InstancedMesh){
  const matrix=new T.Matrix4()
  return Array.from({length:mist.count},(_,i)=>{
    mist.getMatrixAt(i,matrix)
    const center=new T.Vector3().setFromMatrixPosition(matrix)
    const color=new T.Color()
    mist.getColorAt(i,color)
    return {center,color}
  })
}

test('rear-view wake uses measured rear hubs and fades near the mirror camera',()=>{
  const {spray,mist}=setup()
  const rear=camera()
  spray.emit(player,world,wet,0,time)
  const exterior=particles(mist)
  assert.equal(exterior.length,36)

  spray.clear()
  spray.emit(player,world,wet,0,time,{camera:rear,wheels})
  spray.flush()
  const mirror=particles(mist)
  assert.ok(mist.visible && mirror.length>0 && mirror.length<exterior.length)
  let faded=false
  for(const {center,color} of mirror){
    const side=Math.sign(center.x)
    const source=exterior.find(p=>Math.sign(p.center.x)===side
      && Math.abs(p.center.y-center.y)<1e-5
      && Math.abs(p.center.z-center.z-.13)<1e-5)
    assert.ok(source,'same deterministic particle with the measured rear axle offset')
    assert.ok(Math.abs(center.x-source.center.x-side*.16)<1e-5)
    const depth=-center.clone().applyMatrix4(rear.matrixWorldInverse).z
    assert.ok(depth>1.2)
    const expected=source.color.r*T.MathUtils.smoothstep(depth,1.2,2.8)
    assert.ok(Math.abs(color.r-expected)<1e-6 && color.r>0)
    if(depth<2.8)faded=true
  }
  assert.ok(faded,'at least one visible particle smoothly fades near the camera')
})

test('player mirror wake clears between passes and remains absent on dry or stationary roads',()=>{
  const {spray,mist}=setup()
  const rear={camera:camera(),wheels}
  spray.emit(player,world,wet,0,time,rear)
  spray.flush()
  assert.ok(mist.visible)
  for(const [p,w,view] of [
    [player,0,rear],
    [{...player,speed:0},wet,rear],
    [player,wet,{camera:camera(-30),wheels}]
  ] as const){
    spray.clear()
    spray.emit(p,world,w,0,time,view)
    spray.flush()
    assert.equal(mist.count,0)
    assert.equal(mist.visible,false)
  }
})
