import * as T from 'three/webgpu'
import {attribute,exp,float,floor,hash,step,cameraPosition,cross,fract,length,mix,normalize,positionGeometry,smoothstep,uniform,varying,vec2,vec3} from 'three/tsl'
import {ghost} from './landscape.ts'

// Flakes live in a box that wraps around the camera and are moved entirely on
// the GPU. Each one stretches along its path relative to the car.
// Rain uses the same box with thin, fast streaks.
export function createSnowfall(scene:T.Scene,economy:boolean,rain=false){
  const count=rain?(economy?4200:15000):economy?1600:4200,box=rain?vec3(46,22,46):vec3(44,24,44),fall=-1.6
  const geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  geometry.setIndex([0,1,2,0,2,3])
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(count*4).map(()=>Math.random()),4))
  geometry.instanceCount=count
  const drift=uniform(new T.Vector3()),speed=uniform(new T.Vector3()),amount=uniform(0),glow=uniform(1)
  const inverse=uniform(new T.Matrix4())
  const seed=attribute('seed','vec4')
  // Rain is measured, not invented: drop sizes follow the Marshall and Palmer
  // distribution for the rain rate, and each size falls at its own terminal
  // speed (Atlas and others, 1973). Diameters in millimetres, speeds in m/s.
  const heavy=uniform(.2),slope=uniform(2.5),clock=uniform(0)
  const size0=seed.w.mul(.985).oneMinus().log().negate().div(slope).add(.6).min(5.2)
  const falling=rain?float(9.65).sub(exp(size0.mul(-.6)).mul(10.3)):float(-fall)
  const wander=vec3(seed.w.mul(40).add(drift.y.mul(.35)).sin().mul(.6),0,seed.x.mul(50).add(drift.y.mul(.3)).cos().mul(.6))
  const place=fract(seed.xyz.add(drift.div(box)).sub(vec3(0,rain?falling.mul(clock).div(22):0,0)).sub(cameraPosition.div(box)).add(wander.div(box).mul(rain?0:1))).sub(.5).mul(box).add(cameraPosition)
  const path=speed.add(vec3(0,falling.negate(),0)),along=normalize(path),view=normalize(cameraPosition.sub(place))
  const across=normalize(cross(along,view)),streak=length(path).mul(rain?.012:.011).min(rain?.26:9).add(.018)
  // Keep the weather outside the cabin.
  const local=inverse.mul(place).xyz
  const outside=smoothstep(.0,.12,local.x.abs().sub(1.05).max(local.y.sub(1.5)).max(local.z.abs().sub(2.5)))
  // A distant streak never gets thinner than the eye can follow, only fainter.
  const afar=place.distance(cameraPosition),floorWidth=afar.mul(rain?.00095:0)
  const true0=seed.w.mul(rain?0:.012).add(rain?size0.mul(.00095).add(.0011):.011).mul(outside)
  const size=true0.max(floorWidth.mul(outside)),thin=true0.div(size.max(1e-5)).sqrt()
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,fog:false})
  material.forceSinglePass=true
  material.positionNode=place.add(across.mul(positionGeometry.x.mul(size))).add(along.mul(positionGeometry.y.mul(streak).mul(outside)))
  const uv=positionGeometry.xy,fade=varying((rain?thin:float(1)).mul(smoothstep(rain?23:21,rain?11:9,place.distance(cameraPosition)).mul(smoothstep(.5,1.6,place.distance(cameraPosition)))))
  material.colorNode=(rain?vec3(.62,.67,.72):vec3(.93,.96,1)).mul(glow)
  material.opacityNode=smoothstep(1,.1,length(vec2(uv.x,mix(uv.y,uv.y.mul(uv.y),.5)))).mul(fade).mul(amount).mul(rain?heavy:.8)
  material.mrtNode=ghost
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.renderOrder=6
  mesh.visible=false
  mesh.layers.set(3)
  scene.add(mesh)
  let last=0
  const wind=new T.Vector3(1.4,rain?0:-1.9,.8),breeze=new T.Vector3(1.4,0,.8)
  return {setGlow(value:number){glow.value=value},
    update(strength:number,vehicle:T.Matrix4,velocity:T.Vector3,time:number){
      const dt=Math.min(.1,Math.max(0,time-last))
      last=time
      amount.value=rain?Math.min(1,strength*3):strength
      if(rain){
        // Light rain 2.5 mm an hour, steady rain about 12, a cloudburst 60.
        const rate=2.5*24**Math.max(0,(strength-.4)/.6)
        heavy.value=.18+.4*strength**2
        slope.value=4.1*rate**-.21
        geometry.instanceCount=Math.round(count*Math.min(1,.22+.78*(strength/1)**1.5))
        clock.value=time%1000
      }
      mesh.visible=strength>.01
      // Flakes fall and blow across the road. The car drives through them.
      drift.value.addScaledVector(wind,dt)
      speed.value.copy(velocity).multiplyScalar(-1).add(breeze)
      inverse.value.copy(vehicle).invert()
    }}
}

// Little crowns of water where drops hit the road ahead of the car.
export function createSplashes(scene:T.Scene){
  const count=1300,span=vec2(30,44),geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,0,0,1,0,0,1,1,0,-1,1,0],3))
  geometry.setIndex([0,1,2,0,2,3])
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(count*2).map(()=>Math.random()),2))
  const clock=uniform(0),center=uniform(new T.Vector2()),origin=uniform(new T.Vector3()),normal=uniform(new T.Vector3(0,1,0)),glow=uniform(1)
  const seed=attribute('seed','vec2'),beat=clock.mul(seed.y.mul(2.5).add(4)).add(seed.x.mul(9)),turn=floor(beat).mul(1.7).add(seed.x.mul(5000)),age=fract(beat)
  // The spot is fixed on the road for one splash, then drawn again.
  const spot=fract(vec2(hash(turn),hash(turn.add(.5))).sub(center.div(span))).sub(.5).mul(span).add(center)
  const y=origin.y.sub(normal.x.mul(spot.x.sub(origin.x)).add(normal.z.mul(spot.y.sub(origin.z))).div(normal.y))
  const base=vec3(spot.x,y,spot.y),range=base.distance(cameraPosition),side=normalize(cross(vec3(0,1,0),cameraPosition.sub(base)))
  const big=hash(turn.add(.25)).pow(2).mul(.75).add(.35),rise=age.mul(age.oneMinus()).mul(4)
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide})
  material.forceSinglePass=true
  material.positionNode=base.add(side.mul(positionGeometry.x.mul(big).mul(age.mul(.045).add(.018)))).add(vec3(0,1,0).mul(positionGeometry.y.mul(big).mul(rise.mul(.075).add(.012))))
  // Droplets fly out along a shallow V with a bright foot.
  const x=positionGeometry.x.abs(),h=positionGeometry.y,crown=smoothstep(.2,.02,x.sub(h.mul(.75).add(.12)).abs()),dots=step(.35,hash(floor(h.mul(5)).add(floor(positionGeometry.x.mul(4)).mul(7)).add(varying(turn))))
  material.colorNode=vec3(.72,.77,.82).mul(glow)
  material.opacityNode=crown.mul(dots).max(smoothstep(.3,0,h).mul(smoothstep(1,.2,x)).mul(.5)).mul(varying(age.oneMinus().mul(smoothstep(26,10,range)).mul(smoothstep(1.5,3,range)))).mul(.5)
  material.mrtNode=ghost
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.renderOrder=5
  mesh.visible=false
  mesh.layers.set(3)
  scene.add(mesh)
  return {setGlow(value:number){glow.value=value},
    update(rain:number,vehicle:T.Matrix4,time:number){
      mesh.visible=rain>.05
      if(!mesh.visible)return
      const e=vehicle.elements
      clock.value=time%1000
      origin.value.set(e[12],e[13]+.015,e[14]);normal.value.set(e[4],e[5],e[6])
      center.value.set(e[12]+e[8]*17,e[14]+e[10]*17)
      geometry.instanceCount=Math.round(count*Math.min(1,.12+.88*rain*rain))
    }}
}
