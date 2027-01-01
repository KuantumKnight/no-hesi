import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {routeWarmup} from './routeWarmup.ts'

test('loading exposes one example per world layout and restores hidden road groups',()=>{
  const world=new T.Group(),route=new T.Group(),sign=new T.Group()
  const geometry=new T.BoxGeometry(),material=new T.MeshBasicMaterial()
  const first=new T.Mesh(geometry,material),duplicate=first.clone(),shadow=first.clone()
  const instanced=new T.InstancedMesh(geometry,material,1)
  shadow.receiveShadow=true
  route.visible=sign.visible=first.visible=false
  sign.add(first,duplicate,shadow,instanced)
  route.add(sign)
  world.add(route)
  const warm=routeWarmup(world)
  for(let i=0;i<2;i++){
    warm(true)
    assert(route.visible && sign.visible && first.visible)
    assert(!first.frustumCulled && !instanced.frustumCulled && !shadow.frustumCulled)
    assert(duplicate.frustumCulled)
    warm(false)
    assert(!route.visible && !sign.visible && !first.visible)
    assert(first.frustumCulled && instanced.frustumCulled && shadow.frustumCulled)
    assert(duplicate.visible && shadow.visible && instanced.visible)
  }
})

test('loading leaves streamed meshes and the existing sign warm-up alone',()=>{
  const world=new T.Group(),sign=new T.Mesh(new T.PlaneGeometry()),stream=sign.clone()
  stream.frustumCulled=stream.visible=false
  world.add(stream,sign)
  const warm=routeWarmup(world)
  sign.frustumCulled=false
  warm(true)
  assert(!stream.visible)
  warm(false)
  assert(!sign.frustumCulled && sign.visible)
  assert(!stream.frustumCulled && !stream.visible)
})
