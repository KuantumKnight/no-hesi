import assert from 'node:assert/strict'
import {test} from 'node:test'
import * as T from 'three/webgpu'
import {panelShade,trafficTrim,vehicleFinish} from './vehicleFinish.ts'

test('panel creases shade only short concave folds and retain authored colour and alpha',()=>{
  function strip(direction:number,width=.018){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute([0,1,0,width,1,0,0,1,.5],3))
    g.setAttribute('normal',new T.Float32BufferAttribute([direction,.8,0,-direction,.8,0,0,1,0],3))
    g.setAttribute('color',new T.Uint8BufferAttribute([192,255,0,96,255,255,255,255,255,255,255,255],4,true))
    g.setIndex([0,1,2])
    panelShade(g)
    return g.getAttribute('color')
  }
  const crease=strip(.6),flat=strip(0)
  assert.ok(crease.getY(0)<.8 && crease.getY(0)>.7)
  assert.ok(crease.getX(0)<crease.getY(0))
  assert.equal(crease.getZ(0),0)
  assert.equal(crease.getW(0),flat.getW(0))
  assert.equal(crease.getY(2),1)
  assert.equal(strip(-.6).getY(0),1)
  assert.equal(strip(.6,.4).getY(0),1)
})

test('paint restores the compact layer, tires lose metallic glare and glass keeps its opacity',()=>{
  const model=new T.Group()
  const paint=new T.MeshPhysicalMaterial({clearcoat:0,color:0x385589})
  const pane=new T.MeshPhysicalMaterial({metalness:.85,opacity:.35,transparent:true,clearcoat:1})
  const tire=new T.MeshStandardMaterial({metalness:.9})
  tire.userData.sourceMaterial=21
  const g=new T.BoxGeometry()
  const wheel=new T.Mesh(g,tire)
  model.add(new T.Mesh(new T.BoxGeometry(),paint),wheel)
  const setGloss=vehicleFinish(model,paint,[pane],[wheel],0)
  setGloss(true)
  assert.ok(paint.clearcoat===1 && paint.clearcoatRoughness<paint.roughness)
  assert.ok(tire.metalness===0 && tire.roughness>.6)
  assert.equal(pane.metalness,0)
  assert.equal(pane.opacity,.35)
  const version=paint.version
  setGloss(true)
  assert.equal(paint.version,version)
  setGloss(false)
  assert.equal(paint.clearcoat,0)
  assert.equal(paint.color.getHex(),0x385589)
})

test('mixed Supra wheel uses one shared finish strip and keeps its imported UVs',()=>{
  const model=new T.Group(),m=new T.MeshPhysicalMaterial(),map=m.map=new T.Texture()
  m.userData.sourceMaterial=4
  const wheels=[0,1].map(()=>{
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute([0,0,.13,0,.31,0],3))
    g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,1],2))
    return new T.Mesh(g,m)
  })
  vehicleFinish(model,new T.MeshStandardMaterial(),[],wheels,3)
  assert.equal(m.map,map)
  assert.equal(m.metalnessMap,m.roughnessMap)
  assert.equal(m.metalnessMap?.channel,2)
  for(const {geometry:g} of wheels){
    assert.equal(g.getAttribute('uv').getX(0),0)
    assert.equal(g.getAttribute('uv2').getX(0),.25)
    assert.equal(g.getAttribute('uv2').getX(1),.75)
  }
  const trim=trafficTrim()
  assert.ok(trim.vertexColors && trim.metalnessNode && trim.roughnessNode)
})
