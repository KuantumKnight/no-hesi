import * as T from 'three/webgpu'
import {attribute,cameraPosition,cross,fract,length,mix,normalize,positionGeometry,smoothstep,uniform,varying,vec2,vec3} from 'three/tsl'
import {quiet} from './landscape.ts'

// Flakes live in a box that wraps around the camera and are moved entirely on
// the GPU. Each one stretches along its path relative to the car.
export function createSnowfall(scene:T.Scene,economy:boolean){
  const count=economy?1600:4200,box=vec3(44,24,44)
  const geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  geometry.setIndex([0,1,2,0,2,3])
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(count*4).map(()=>Math.random()),4))
  geometry.instanceCount=count
  const drift=uniform(new T.Vector3()),speed=uniform(new T.Vector3()),amount=uniform(0),glow=uniform(1)
  const inverse=uniform(new T.Matrix4())
  const seed=attribute('seed','vec4')
  const wander=vec3(seed.w.mul(40).add(drift.y.mul(.35)).sin().mul(.6),0,seed.x.mul(50).add(drift.y.mul(.3)).cos().mul(.6))
  const place=fract(seed.xyz.add(drift.div(box)).sub(cameraPosition.div(box)).add(wander.div(box))).sub(.5).mul(box).add(cameraPosition)
  const path=speed.add(vec3(0,-1.6,0)),along=normalize(path),view=normalize(cameraPosition.sub(place))
  const across=normalize(cross(along,view)),streak=length(path).mul(.011).add(.018)
  // Keep the weather outside the cabin.
  const local=inverse.mul(place).xyz
  const outside=smoothstep(.0,.12,local.x.abs().sub(1.05).max(local.y.sub(1.5)).max(local.z.abs().sub(2.5)))
  const size=seed.w.mul(.012).add(.011).mul(outside)
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,fog:false})
  material.positionNode=place.add(across.mul(positionGeometry.x.mul(size))).add(along.mul(positionGeometry.y.mul(streak).mul(outside)))
  const uv=positionGeometry.xy,fade=varying(smoothstep(21,9,place.distance(cameraPosition)).mul(smoothstep(.5,1.6,place.distance(cameraPosition))))
  material.colorNode=vec3(.93,.96,1).mul(glow)
  material.opacityNode=smoothstep(1,.1,length(vec2(uv.x,mix(uv.y,uv.y.mul(uv.y),.5)))).mul(fade).mul(amount).mul(.8)
  material.mrtNode=quiet
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.renderOrder=6
  mesh.visible=false
  mesh.layers.set(3)
  scene.add(mesh)
  let last=0
  return {setGlow(value:number){glow.value=value},
    update(strength:number,vehicle:T.Matrix4,velocity:T.Vector3,time:number){
      const dt=Math.min(.1,Math.max(0,time-last))
      last=time
      amount.value=strength
      mesh.visible=strength>.01
      // Flakes fall and blow across the road. The car drives through them.
      drift.value.add(new T.Vector3(1.4,-1.9,.8).multiplyScalar(dt))
      speed.value.copy(velocity).multiplyScalar(-1).add(new T.Vector3(1.4,0,.8))
      inverse.value.copy(vehicle).invert()
    }}
}
