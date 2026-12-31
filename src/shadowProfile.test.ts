import {test} from 'node:test'
import {TUNNEL} from './road.ts'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {shadowProfile,type ShadowQuality} from './shadowProfile.ts'
import {daylight} from './daylight.ts'
import type {Frame} from './types.ts'

test('dedicated sun depth halves the long ground texel without shrinking coverage',()=>{
  const p=shadowProfile(false,8192)
  assert.deepEqual([p.width,p.height,p.spanX,p.spanY],[2048,4096,96,54])
  const sunY=.234/Math.hypot(.21,.234,1)
  const oldGroundPitch=54/2048/sunY
  assert.equal(p.stepX,96/2048)
  assert.equal(p.stepY/sunY,oldGroundPitch/2)
  assert.ok(p.stepY/sunY<.06) // on level pavement, in metres
  assert.equal(p.width*p.height,2*2048**2)
})

test('auto economy doubles only the long axis, with lower cost than the old dedicated map',()=>{
  const p=shadowProfile(true,8192)
  assert.deepEqual([p.width,p.height,p.stepX,p.stepY],[1024,2048,68/1024,36/2048])
  const sunY=.234/Math.hypot(.21,.234,1)
  assert.equal(p.stepY/sunY,(36/1024/sunY)/2)
  assert.ok(p.stepY/sunY<.08)
  assert.equal(p.width*p.height,2048**2/2)
  assert.equal(p.tier,'economy')
  assert.equal(p.quality,'auto')
  assert.equal(p.refined,false)
})

test('explicit fine and performance select texture budget independently of frustum tier',()=>{
  for(const economy of [true,false]){
    const fine=shadowProfile(economy,8192,'fine')
    const performance=shadowProfile(economy,8192,'performance')
    const span=[economy?68:96,economy?36:54]
    assert.deepEqual([fine.width,fine.height,fine.spanX,fine.spanY],[2048,4096,...span])
    assert.equal(fine.quality,'fine')
    assert.equal(fine.refined,true)
    const oldSize=economy?1024:2048
    assert.deepEqual([performance.width,performance.height,performance.spanX,performance.spanY],
      [oldSize,oldSize,...span])
    assert.equal(performance.quality,'performance')
    assert.equal(performance.refined,false)
  }
  assert.equal(shadowProfile(false,8192).refined,true)
})

test('dimensions respect each backend limit and unknown-cap fallback',()=>{
  const limited=shadowProfile(false,3072)
  assert.deepEqual([limited.width,limited.height,limited.stepX,limited.stepY],
    [2048,3072,96/2048,54/3072])
  for(const unknown of [undefined,NaN,Infinity,0]){
    assert.equal(shadowProfile(false,unknown).height,2048)
    assert.equal(shadowProfile(true,unknown,'fine').height,2048)
  }
  assert.equal(shadowProfile(true,512).width,512)
  assert.deepEqual([shadowProfile(true,1536,'fine').width,shadowProfile(true,1536,'fine').height],[1536,1536])
})

test('daylight applies the actual map shape and snaps each light-space axis independently',()=>{
  for(const economy of [true,false])for(const quality of ['auto','fine','performance'] as ShadowQuality[]){
    const renderer={backend:{device:{limits:{maxTextureDimension2D:8192}}},shadowMap:{}} as unknown as T.WebGPURenderer
    const scene=new T.Scene()
    const prepared:{reach:number,refined:boolean}[]=[]
    const light=daylight(renderer,scene,economy,(_,reach,refined)=>prepared.push({reach,refined}),quality)
    const sun=scene.children.find(node=>node instanceof T.DirectionalLight) as T.DirectionalLight
    const p=light.profile
    assert.deepEqual(sun.shadow.mapSize.toArray(),[p.width,p.height])
    assert.equal(light.size,p.width)
    const frame={tick:42,player:{s:1896.123,d:7.3,model:0}} as Frame
    light.update(frame,1)
    light.capture()
    light.update(frame,1)
    assert.deepEqual(prepared,[{reach:economy?93:126,refined:quality==='fine'||(quality==='auto'&&!economy)}])
    const toward=sun.position.clone().sub(sun.target.position).normalize()
    const across=new T.Vector3(toward.z,0,-toward.x).normalize()
    const up=new T.Vector3().crossVectors(toward,across)
    for(const [axis,step] of [[across,p.stepX],[up,p.stepY]] as const){
      const index=sun.target.position.dot(axis)/step
      assert.ok(Math.abs(index-Math.round(index))<1e-8)
    }
    light.update({...frame,player:{...frame.player,s:(TUNNEL[0]+TUNNEL[1])/2}},1)
    assert.equal(prepared.length,1)
  }
})


test('daylight selects and reports supported filtering independently of the screen preset',()=>{
  for(const economy of [true,false])for(const quality of ['auto','fine','performance'] as ShadowQuality[])for(const linear of [false,true]){
    const renderer={backend:{device:{limits:{maxTextureDimension2D:8192}}},shadowMap:{},
      hasCompatibility:(name:T.Compatibility)=>name===T.Compatibility.TEXTURE_COMPARE && linear} as unknown as T.WebGPURenderer
    const light=daylight(renderer,new T.Scene(),economy,()=>{},quality)
    const refined=quality==='fine'||(quality==='auto'&&!economy)
    assert.equal(light.filter,refined && linear?'tent':economy?'basic':'pcf')
  }
})
