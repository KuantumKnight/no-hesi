import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three/webgpu'
import { LENGTH } from './road.ts'
import { trafficShadows } from './vehicleShadows.ts'
import type { CarPose } from './types.ts'

// Tag instance transforms with IDs; inspect the actual depth batches, not just
// a copy of the LOD predicate. An ID must occur exactly once across batches.
const matrix=new T.Matrix4()
const pose=(car:CarPose)=>matrix.makeTranslation(car.id,0,0)
const car=(id:number,s:number,d=0,model=0):CarPose=>({id,s,d,model,yaw:0,speed:0,brake:0})
function fixture(allowDetail:boolean){
  const scene=new T.Scene(),horizon=new T.Group()
  const sources=[new T.Group(),new T.Group()]
  function add(g:T.Group,prefix:string,detail:boolean){
    for(const key of ['paint','trim']){
      const mesh=new T.Mesh(detail?new T.BoxGeometry():new T.PlaneGeometry())
      mesh.name=prefix+key
      g.add(mesh)
    }
  }
  for(const [i,source] of sources.entries()){
    add(horizon,i+'_',false)
    if(allowDetail)add(source,'far_',true)
  }
  const pack=trafficShadows(scene,horizon,sources,allowDetail)
  const meshes=scene.children as T.InstancedMesh[]
  return {pack,meshes}
}
function ids(mesh:T.InstancedMesh) {
  const result=[]
  for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix)
    result.push(matrix.elements[12])
  }
  return result.sort((a,b)=>a-b)
}

test('detail uses at most four nearest cars across both models, including across the lap seam',()=>{
  const {pack,meshes}=fixture(true)
  const cars=[car(10,1),car(20,LENGTH-1,0,1),car(30,4),car(40,5,0,1),
    car(50,5,0,1),car(60,1,29),car(70,28.01),car(80,126),car(90,126.01)]
  const check=()=>{
    assert.deepEqual(ids(meshes[0]),[60,70,80])
    assert.deepEqual(ids(meshes[1]),[50])
    assert.deepEqual(ids(meshes[2]),[10,30])
    assert.deepEqual(ids(meshes[3]),[20,40])
    for(const mesh of meshes){
      assert.equal(mesh.layers.mask,1<<2)
      assert.ok(mesh.castShadow && !mesh.receiveShadow && mesh.visible)
      assert.deepEqual(mesh.instanceMatrix.updateRanges,[{start:0,count:mesh.count*16}])
    }
    assert.equal(meshes[2].instanceMatrix.count,4)
    assert.ok(meshes[2].geometry.getIndex()!.count>meshes[0].geometry.getIndex()!.count)
  }
  pack(car(0,0),cars,126,true,pose);check()
  pack(car(0,0),[...cars].reverse(),126,true,pose);check()
  pack(car(0,0),[],126,true,pose)
  assert.ok(meshes.every(m=>!m.visible && m.count===0))
})

test('detail threshold includes 28 m but fallback and economy use only the horizon caster',()=>{
  const {pack,meshes}=fixture(true)
  const cars=[car(1,28),car(2,28.01),car(3,0,28.01),car(4,0,28,1)]
  pack(car(0,0),cars,126,true,pose)
  assert.deepEqual(meshes.map(ids),[[2,3],[],[1],[4]])
  pack(car(0,0),cars,126,false,pose)
  assert.deepEqual(meshes.map(ids),[[1,2,3],[4],[],[]])
  const economy=fixture(false)
  assert.equal(economy.meshes.length,2)
  // At most 240 same-model cars can spawn: adjacent same-model cars within
  // each of the six lanes are excluded. All fit even in this extreme cluster.
  const crowded=Array.from({length:240},(_,i)=>car(i+1,5))
  economy.pack(car(0,0),crowded,93,false,pose)
  assert.deepEqual(ids(economy.meshes[0]),crowded.map(c=>c.id))
  assert.ok(economy.meshes[0].count<=economy.meshes[0].instanceMatrix.count)
})
