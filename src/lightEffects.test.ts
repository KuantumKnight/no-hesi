import test from 'node:test'
import assert from 'node:assert/strict'
import {InstancedMesh,type BufferGeometry,type Material} from 'three/webgpu'

test('tinted lamp effects own a color buffer before any shader can be built',async()=>{
  // The glow textures are drawn on a canvas that Node does not have.
  const context=new Proxy({},{get:(_t,key)=>key==='createImageData'||key==='getImageData'
    ?(w:number,h:number)=>({data:new Uint8ClampedArray(w*h*4),width:w,height:h})
    :()=>({addColorStop(){}}),set:()=>true})
  const scope=globalThis as {document?:unknown}
  const original=scope.document
  scope.document={createElement:()=>({width:0,height:0,getContext:()=>context})}
  try{
    const {lightEffects}=await import('./lamps.ts')
    const meshes:InstancedMesh[]=[]
    lightEffects((geometry:BufferGeometry,material:Material,count=256)=>{
      const mesh=new InstancedMesh(geometry,material,count)
      mesh.count=0
      meshes.push(mesh)
      return mesh
    })
    assert.equal(meshes.length,3)
    for(const mesh of meshes.slice(0,2)){
      assert(mesh.instanceColor)
      assert.deepEqual([...mesh.instanceColor.array.slice(0,3)],[0,0,0])
    }
  }finally{scope.document=original}
})
