import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as T from 'three/webgpu'
import {createPlateBatch} from './plates.ts'
import {stamp} from './plateType.ts'

test('plates and all truck markings inherit only their own car shade in each view',()=>{
  const scene=new T.Scene(),batch=createPlateBatch(scene,new T.Texture())
  const mesh=scene.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardNodeMaterial>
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
  add(480,2,.73) // last cell in the atlas
  add(7,3,.64) // van: folded plate, header, sill, three seams, rear logo, two side logos
  add(8,4,1)   // truck: folded plate, rear stripe, two side logos
  checkGains([...Array(5).fill(.73),...Array(13).fill(.64),...Array(8).fill(1)])
  const uv=mesh.geometry.getAttribute('uv')
  assert.equal(Math.floor(16*uv.getX(0)),15)
  assert.equal(Math.floor(32*(1-uv.getY(0))),29)
  // The van's separate header and sill meet the registration face exactly.
  const p=mesh.geometry.getAttribute('position')
  for(const [i,j] of [[20,42],[22,44]]){
    assert.deepEqual([p.getX(i),p.getY(i),p.getZ(i)],[p.getX(j),p.getY(j),p.getZ(j)])
  }
  assert.equal(scene.children.length,1)
  add(4,0,1)   // packed from slot zero again
  add(7,3,.8)
  checkGains([...Array(5).fill(1),...Array(13).fill(.8)])
  assert.equal(Math.floor(16*uv.getX(0)),3)
  assert.equal(Math.floor(32*(1-uv.getY(0))),0)
  // Warm-up must neither re-draw a stale plate nor submit zero indices.
  batch.flush(true)
  assert.equal(mesh.visible,true)
  assert.equal(mesh.geometry.drawRange.count,6)
  assert.ok(p.array.slice(0,12).every(n=>n===0))
  checkGains([])
  assert.equal(mesh.visible,false)
})

test('raised lettering retains the open counters and a finite bevel for every die',()=>{
  for(const [serial,holes] of [
    ['SRVS 33',[0,1,0,0,0,0]],
    ['SRI 46',[0,1,0,0,1]],
    ['0123456789',[1,0,0,0,0,0,1,0,2,1]]
  ] as const){
    const dies=stamp(serial,serial.length*48,86)
    assert.deepEqual(dies.map(d=>d.holes.length),holes)
    const g=new T.ExtrudeGeometry(dies,{depth:2.35,bevelSize:1.38,bevelThickness:1.38,bevelSegments:2,curveSegments:4})
    assert(g.getAttribute('position').array.every(Number.isFinite))
    assert(g.getAttribute('normal').array.every(Number.isFinite))
    g.dispose()
  }
})
