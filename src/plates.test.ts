import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as T from 'three/webgpu'
import {createPlateBatch} from './plates.ts'

test('plates and all truck markings inherit only their own car shade in each view',()=>{
  const scene=new T.Scene(),batch=createPlateBatch(scene,new T.Texture())
  const mesh=scene.children[0] as T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>
  const color=mesh.geometry.getAttribute('color') as T.BufferAttribute
  const m=new T.Matrix4()
  const add=(id:number,model:number,gain:number)=>batch.add({id,model,s:0,d:0,speed:0,yaw:0,brake:0},m,gain)
  assert.equal(mesh.material.vertexColors,true)
  function checkGains(quads:number[]){
    batch.flush()
    assert.equal(mesh.geometry.drawRange.count,quads.length*6)
    quads.forEach((gain,i)=>{
      for(let j=i*4;j<i*4+4;j++){
        for(const channel of [color.getX(j),color.getY(j),color.getZ(j)])assert.equal(channel,Math.fround(gain))
      }
    })
  }
  add(0,2,.73) // player plate first in chase view
  add(7,3,.64) // van: plate, three seams, rear logo, two side logos
  add(8,4,1)   // truck: plate, rear stripe, two side logos
  checkGains([.73,...Array(7).fill(.64),...Array(4).fill(1)])
  add(0,4,.64) // 911's dedicated plate is not part of this batch
  add(4,0,1)   // packed from slot zero again
  add(7,3,.8)
  checkGains([1,...Array(7).fill(.8)])
  checkGains([])
  assert.equal(mesh.visible,false)
})
