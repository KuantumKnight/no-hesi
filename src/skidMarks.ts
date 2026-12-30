import * as T from 'three/webgpu'
import {attribute, mrt, smoothstep, texture, uniform, vec4} from 'three/tsl'
import {DT, tireScreech} from './dynamics.ts'
import {road} from './road.ts'
import type {Frame} from './types.ts'

// Tread half widths at the contact patches, front and rear, in model order.
const widths=[[.155,.165],[.135,.145],[.12,.148],[.145,.167],[.124,.16]]
const capacity=2048, lifetime=32
type Wheel={position:{x:number,z:number}}

// One 1.4 m repeat. Grooves clear the asphalt, shoulder ribs feather out,
// and small bits of aggregate interrupt the longitudinal streaks.
function rubber(){
  const w=64,h=256
  const pixels=new Uint8Array(w*h)
  let seed=479
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  for(let x=0;x<w;x++){
    const u=(x+.5)/w
    const groove=Math.min(Math.abs(u-.19),Math.abs(u-.39),Math.abs(u-.62),Math.abs(u-.81))
    const rib=(.29+.71*T.MathUtils.smoothstep(groove,.008,.033))*(.69+.31*noise())
    const shoulder=T.MathUtils.smoothstep(Math.min(u,1-u),0,.10)
    for(let y=0;y<h;y++){
      const phase=y/h*Math.PI*2
      const clump=.78+.11*Math.sin(phase*5+u*21)+.11*Math.cos(phase*13-u*44)
      pixels[y*w+x]=255*rib*shoulder*(noise()<.08 ? .16 : clump*.72+noise()*.28)
    }
  }
  const map=new T.DataTexture(pixels,w,h,T.RedFormat)
  map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.anisotropy=4
  map.needsUpdate=true
  return map
}

export function createSkidMarks(scene:T.Scene){
  const geometry=new T.BufferGeometry()
  const position=new T.BufferAttribute(new Float32Array(capacity*4*3),3)
  // Each vertex carries tread UV, deposited rubber and simulation time.
  const ink=new T.BufferAttribute(new Float32Array(capacity*4*4),4)
  geometry.setAttribute('position',position)
  geometry.setAttribute('ink',ink)
  // Duplicate just the index stream. A wrapped ring still needs one draw.
  const indices=new Uint16Array(capacity*6*2)
  for(let i=0;i<capacity;i++){
    const a=i*4
    indices.set([a,a+1,a+2,a+2,a+1,a+3],i*6)
  }
  indices.copyWithin(capacity*6,0,capacity*6)
  geometry.setIndex(new T.BufferAttribute(indices,1))
  const material=new T.MeshBasicNodeMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,color:0x070709
  })
  material.forceSinglePass=true
  material.mrtNode=mrt({normalRough:vec4(0)})
  const time=uniform(0), deposit=attribute('ink','vec4')
  const fade=smoothstep(0,10,deposit.w.add(lifetime).sub(time))
  material.opacityNode=texture(rubber(),deposit.xy).r.mul(deposit.z).mul(fade)
  const mesh=new T.Mesh(geometry,material)
  mesh.visible=mesh.frustumCulled=false
  // Rubber breaks up the specular streaks from the rear lamps on wet roads.
  mesh.renderOrder=1
  scene.add(mesh)

  const trails=Array.from({length:4},(_,i)=>({
    active:false,x:0,y:0,z:0,dx:0,dy:0,dz:0,v:i*.27,strength:0,time:0
  }))
  let head=0,count=0,lastTick=-1,model=-1,resetTick:number|undefined,used=false
  return function update({tick,player:p}:Frame,wheels:Wheel[]){
    if(tick===lastTick && model===p.model && resetTick===p.resetTick){
      // Draw one zero-area quad while the menu settles. This builds the shader
      // for each graphics preset before the first slide needs it.
      if(!used){
        geometry.setDrawRange(0,6)
        mesh.visible=true
      }
      return
    }
    if(tick<lastTick)head=count=0
    const elapsed=(tick-lastTick)*DT
    const t=time.value=tick*DT
    if(model!==p.model || resetTick!==p.resetTick || elapsed<=0 || elapsed>.2){
      for(const trail of trails)trail.active=false
    }
    lastTick=tick
    model=p.model
    resetTick=p.resetTick
    while(count && ink.getW(head*4+2)<=t-lifetime){
      head=(head+1)%capacity
      count--
    }
    const start=(head+count)%capacity
    let added=0, here:ReturnType<typeof road>|undefined
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    for(let i=0;i<4;i++){
      const trail=trails[i]
      const pressure=tireScreech(p.speed,p.wheelSlip[i])
      const skid=pressure>.055
      if(!skid && !trail.active)continue

      // Convert the actual hub offsets to the road's curved coordinate frame.
      const hub=wheels[i].position
      const forward=hub.z*c-hub.x*s
      const d=p.d-hub.x*c-hub.z*s
      here??=road(p.s,0,p.route)
      const at=road(p.s+forward/(1+d*here.curvature)/here.scale,d,p.route)
      const x=at.x,y=at.y+.008,z=at.z
      const vx=x-trail.x,vz=z-trail.z
      const length=Math.hypot(vx,vz)
      // Never drag rubber across a reset, a model switch or a stopped wheel.
      if(!trail.active || length>Math.max(2,elapsed*(Math.abs(p.speed)+14)*2)){
        trail.dx=trail.dy=trail.dz=trail.strength=0
      }else if(length<.32){
        if(!skid)trail.active=false
        continue
      }else{
        // Span the direction of travel even in a sideways slide. Reuse the
        // previous edge so adjacent sections meet without translucent seams.
        const half=widths[p.model][i>>1]/length
        const dx=vz*half, dz=-vx*half
        const sin=Math.sin(at.yaw),cos=Math.cos(at.yaw)
        const dy=(dx*sin+dz*cos)*at.grade+(dx*cos-dz*sin)*Math.sin(at.bank)
        if(!trail.strength){
          trail.dx=dx
          trail.dy=dy
          trail.dz=dz
        }
        const a=((start+added)%capacity)*4
        const strength=skid?Math.sqrt(pressure-.055)*(1-.26*at.wet):0
        const v=trail.v+length/1.4
        position.setXYZ(a,trail.x-trail.dx,trail.y-trail.dy,trail.z-trail.dz)
        position.setXYZ(a+1,trail.x+trail.dx,trail.y+trail.dy,trail.z+trail.dz)
        position.setXYZ(a+2,x-dx,y-dy,z-dz)
        position.setXYZ(a+3,x+dx,y+dy,z+dz)
        ink.setXYZW(a,0,trail.v,trail.strength,trail.time)
        ink.setXYZW(a+1,1,trail.v,trail.strength,trail.time)
        ink.setXYZW(a+2,0,v,strength,t)
        ink.setXYZW(a+3,1,v,strength,t)
        trail.dx=dx
        trail.dy=dy
        trail.dz=dz
        trail.v=v
        trail.strength=strength
        added++
      }
      trail.x=x
      trail.y=y
      trail.z=z
      trail.time=t
      trail.active=skid
    }
    if(added){
      used=true
      const first=Math.min(capacity-start,added)
      for(const buffer of [position,ink]){
        const stride=4*buffer.itemSize
        buffer.clearUpdateRanges()
        buffer.addUpdateRange(start*stride,first*stride)
        if(added>first)buffer.addUpdateRange(0,(added-first)*stride)
        buffer.needsUpdate=true
      }
      count+=added
      if(count>capacity){
        head=(head+count-capacity)%capacity
        count=capacity
      }
    }
    geometry.setDrawRange(head*6,count*6)
    mesh.visible=count>0
  }
}
