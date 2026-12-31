import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three/webgpu'
import {LEAD,plantBatches,plantPatch,splitGrove,visiblePlants} from './foliage.ts'
import {EDGE,LENGTH,road,ROUTES,TUNNEL} from './road.ts'
import {treeRange} from './forest.ts'
import {brushRange,coastalOpening,roadExclusion} from './understory.ts'

test('forest batches keep both camera views and nearby shadows separate without idle uploads',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,1200)
  const batch=plantBatches(scene,new T.MeshBasicMaterial())
  for(const z of [-80,-300,80]){
    const p=plantPatch([0,0,z,15],[.2,1,0,.5],[3],new T.Sphere(new T.Vector3(0,0,z),10),()=>900)
    p.casts=true
    batch.patches.push(p)
  }
  const view=(layer:number)=> (scene.children.find(m=>m.layers.isEnabled(layer)) as T.Mesh<T.InstancedBufferGeometry>).geometry
  const buffer=()=> (view(3).getAttribute('tree') as T.InterleavedBufferAttribute).data
  batch.select(camera,false,true)
  assert.equal(view(3).instanceCount,2)
  assert.equal(view(2).instanceCount,2)
  assert.equal(buffer().usage,T.StaticDrawUsage)
  const version=buffer().version
  batch.select(camera,false,false)
  assert.equal(buffer().version,version)
  camera.rotateY(Math.PI)
  camera.updateMatrixWorld()
  batch.select(camera,true,false)
  assert.equal(view(4).instanceCount,1)
  assert.equal(view(4).getAttribute('tree').getZ(0),80)
  assert.equal(buffer().version,version)
  batch.select(camera,false,false)
  assert.equal(view(3).instanceCount,1)
  assert.equal(buffer().version,version+1)
})

test('tree shadow storage follows nearby casters and grows when entering a dense stand',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const batch=plantBatches(scene,new T.MeshBasicMaterial())
  const trees:number[]=[],looks:number[]=[],widths:number[]=[]
  for(let i=0;i<1025;i++){
    trees.push(i===0?0:500,0,-20,15)
    looks.push(.2,1,0,.5)
    widths.push(3)
  }
  const patch=plantPatch(trees,looks,widths,new T.Sphere(new T.Vector3(250,0,-20),265),()=>900)
  patch.casts=true
  batch.patches.push(patch)
  const shadow=scene.children.find(m=>m.castShadow) as T.Mesh<T.InstancedBufferGeometry>
  batch.select(camera,false,true)
  assert.equal(shadow.geometry.instanceCount,1)
  assert(shadow.geometry.getAttribute('tree').count<patch.total)
  camera.position.x=500
  camera.updateMatrixWorld()
  batch.select(camera,false,false)
  assert.equal(shadow.geometry.instanceCount,1024)
  assert.equal(shadow.geometry.getAttribute('tree').getX(1023),500)
  camera.position.x=800
  camera.updateMatrixWorld()
  batch.select(camera,false,false)
  assert(!shadow.visible)
})

test('tighter grove bounds enclose all billboard corners, preserving every plant and its fade rank',()=>{
  const trees:number[]=[],looks:number[]=[],widths:number[]=[]
  for(let i=0;i<513;i++){
    trees.push((i*171)%640-320,i,(i*39)%640-320,11)
    looks.push(i/515,2,.1,.3)
    widths.push(3+i%5)
  }
  const tile=plantPatch(trees,looks,widths,new T.Sphere(),rank=>900-500*rank)
  const groups=splitGrove(tile,-320,-320,640),found=new Set<number>()
  assert.equal(groups.length,16)
  for(const {data,bounds} of groups){
    for(let k=0;k<data.length;k+=9){
      const [x,y,z,h,limit]=data.subarray(k,k+5)
      assert.deepEqual(data.subarray(k,k+9),tile.data.subarray(9*y,9*y+9))
      if(k)assert(limit<data[k-5])
      found.add(y)
      for(const side of [-1,1])for(const top of [0,h]){
        assert(bounds.containsPoint(new T.Vector3(x+side*data[k+8],y+top,z)))
        assert(bounds.containsPoint(new T.Vector3(x,y+top,z+side*data[k+8])))
      }
    }
  }
  assert.equal(found.size,tile.total)
})

test('a plant keeps its seeded photo and finishes fading before it leaves the batch',()=>{
  for(const economy of [true,false])for(const {end,reach} of [treeRange(economy),brushRange(economy)]){
    const n=512
    const patch=plantPatch(Array(4*n).fill(0),Array(n).fill([.925,2,.8,.3]).flat(),Array(n).fill(1),new T.Sphere(),end)
    for(let i=0;i<n;i++){
      const cutoff=patch.data[9*i+4]
      assert.equal(patch.data[9*i+5],23)
      assert.ok(cutoff>110 && cutoff<=reach)
      assert.ok(visiblePlants(patch,cutoff+LEAD-.01)>i)
      assert.ok(visiblePlants(patch,cutoff+LEAD+.01)<=i)
    }
    assert.equal(visiblePlants(patch,0),n)
    assert.equal(visiblePlants(patch,reach+LEAD),0)
  }
})

test('roadside plants stay clear of both carriageways, branches and merges',()=>{
  const excluded=roadExclusion()
  for(const [route,{from,to}] of [{from:0,to:LENGTH},...ROUTES].entries()){
    const offsets=route?[EDGE[0],8.2,EDGE[1]]:[-EDGE[1],0,EDGE[1]]
    // Stride across the gaps between the four-metre exclusion samples.
    for(let s=from;s<to;s+=3){
      if(!route && s>TUNNEL[0] && s<TUNNEL[1])continue
      for(const d of offsets){
        const p=road(s,d,route)
        assert.ok(excluded(p.x,p.z,0),'unprotected road surface at '+[route,s,d].join('/'))
      }
    }
  }
  const p=road(720,45)
  assert.equal(excluded(p.x,p.z,1),false)
})

test('the coastal canopy dips at low headlands and stays tall inland',()=>{
  assert.equal(coastalOpening(5270,24,2510),1)
  assert.equal(coastalOpening(5270,24,2800),0)
  assert.equal(coastalOpening(5270,100,2510),0)
  assert.equal(coastalOpening(2300,24,2510),0)
})

test('the outer mountain mesh has complete rows and both edges meet the sea',()=>{
  const data=readFileSync(new URL('../public/map/range.bin',import.meta.url))
  const width=1025,rows=161
  assert.equal(data.length,width*rows*2)
  let highest=0
  for(let i=0;i<width*rows;i++){
    const y=data.readInt16LE(i*2)/8
    if(i<width || i>=width*(rows-1))assert.ok(y<=0)
    highest=Math.max(highest,y)
  }
  assert.ok(highest>2000)
})
