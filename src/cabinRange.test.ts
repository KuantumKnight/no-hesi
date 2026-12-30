import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {cabinRange} from './cabinRange.ts'

function setup(doubleSided=false){
  const rig=new T.Group(), body=new T.Group(), eye=new T.Vector3()
  body.name='Body'
  rig.add(body)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([
    -4,-2,1, 0,4,1, 4,-2,1,   // crosses the view even with all vertices outside
    -1,-1,-3, -1,1,-3, 1,1,-3, // behind the driver
    4,-1,1, 4,1,1, 6,1,1        // off to the side
  ],3))
  const indices=Array.from({length:30},()=>[3,4,5, 0,1,2, 6,7,8, 2,1,0]).flat()
  g.setIndex(indices)
  const mat=new T.MeshBasicMaterial({side:doubleSided?T.DoubleSide:T.FrontSide})
  body.add(new T.Mesh(g,mat))
  const range=cabinRange(rig,eye)
  const camera=new T.PerspectiveCamera(64,1.6,.04,2600)
  rig.position.set(202,16,-391)
  rig.rotation.set(.03,1.18,.08)
  rig.add(camera)
  function render(yaw=0,cockpit=true){
    camera.rotation.y=Math.PI+yaw
    rig.updateMatrixWorld(true)
    range(camera,cockpit)
    return g.drawRange.count
  }
  return {g,indices,camera,render}
}

test('cabin range keeps triangles across the view and restores the whole index on camera cuts',()=>{
  const {g,indices,render}=setup()
  assert.equal(render(),90)
  assert.deepEqual([...g.index!.array.slice(0,90)],Array.from({length:30},()=>[0,1,2]).flat())
  assert.equal(render(.87),indices.length)
  assert.equal(render(),90)
  assert.equal(render(0,false),indices.length)
  assert.deepEqual([...g.index!.array].sort(),indices.slice().sort())
})

test('double-sided surfaces, large eye displacements and ultrawide projections are conservative',()=>{
  const {render,indices,camera}=setup(true)
  assert.equal(render(),180)
  camera.position.x=.09
  assert.equal(render(),indices.length)
  camera.position.x=.02
  assert.equal(render(),180)
  camera.aspect=3.6
  camera.updateProjectionMatrix()
  assert.equal(render(),indices.length)
})

test('an entirely hidden part skips the draw and returns on an exterior view',()=>{
  const player=new T.Group(), camera=new T.PerspectiveCamera(60,1.6,.04,2600)
  const body=new T.Mesh(new T.SphereGeometry(.35,16,16).translate(0,0,-2),new T.MeshBasicMaterial())
  body.name='Body'
  player.add(body)
  camera.rotateY(Math.PI)
  camera.updateMatrixWorld()
  const range=cabinRange(player,new T.Vector3())
  range(camera,true)
  assert.equal(body.visible,false)
  range(camera,false)
  assert.equal(body.visible,true)
})
