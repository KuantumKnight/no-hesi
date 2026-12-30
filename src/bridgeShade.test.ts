import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three/webgpu'
import { bindDriverShade, bridgeShadeGain, exteriorPlateMaterial } from './bridgeShade.ts'
import { CROSSINGS, LENGTH } from './road.ts'

test('each crossing has a continuous, vehicle-local shade envelope',()=>{
  for(const s of CROSSINGS){
    assert.equal(bridgeShadeGain(s),.64)
    assert.equal(bridgeShadeGain(s+5),.64)
    assert.equal(bridgeShadeGain(s-5),.64)
    assert.equal(bridgeShadeGain(s+12),1)
    assert.equal(bridgeShadeGain(s-12),1)
    assert.equal(bridgeShadeGain(s+LENGTH),.64)
    for(let d=5;d<12;d+=.25){
      assert.equal(bridgeShadeGain(s-d),bridgeShadeGain(s+d))
      assert.ok(bridgeShadeGain(s+d)<=bridgeShadeGain(s+d+.25))
    }
  }
  assert.equal(bridgeShadeGain(0),1)
  assert.equal(bridgeShadeGain(LENGTH-.001),1)
})

test('driver shade restores original trim and custom paint without dimming emissive lights or displays',()=>{
  const body=new T.Group()
  const paint = new T.MeshStandardMaterial({color:0xadb9c3})
  const trim = new T.MeshStandardMaterial({color:0x11171c})
  const light = new T.MeshStandardMaterial({color:0x331100,emissive:0xf81314,emissiveIntensity:3})
  const display = new T.MeshBasicMaterial({color:0xb9feff,map:new T.Texture()})
  const plate=exteriorPlateMaterial(display)
  assert.equal(plate.map,display.map)
  const g=new T.BoxGeometry()
  for(const m of [paint,trim,light,display,plate,trim])body.add(new T.Mesh(g,m))
  const bound=bindDriverShade(body,paint)
  const trimBase=trim.color.clone(), displayBase=display.color.clone(), lampBase=light.emissive.clone()
  const s=CROSSINGS[0]
  bound.update(s)
  assert.deepEqual(trim.color,trimBase.clone().multiplyScalar(.64))
  assert.deepEqual(light.emissive,lampBase)
  assert.equal(light.emissiveIntensity,3)
  assert.deepEqual(display.color,displayBase)
  assert.deepEqual(plate.color,displayBase.clone().multiplyScalar(.64))
  bound.setPaint('#ebae0f')
  const custom=new T.Color('#ebae0f')
  assert.deepEqual(paint.color,custom.clone().multiplyScalar(.64))
  bound.update(s+8)
  bound.update(s-28)
  assert.deepEqual(trim.color,trimBase)
  assert.deepEqual(plate.color,displayBase)
  assert.deepEqual(paint.color,custom)
  bound.update(s)
  bound.update(s+50)
  assert.deepEqual(paint.color,custom)
})
