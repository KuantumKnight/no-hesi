import * as T from 'three/webgpu'
import {attribute,mix,positionLocal,sin,smoothstep,step,texture,vec3} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {bakeParts} from './mergeParts.ts'
import type {MetroDetails} from './metroDetails.ts'

type Placement=[number,number,number,number]
type Clearance=(x:number,z:number)=>number
export const QUAY=-1905
export const bayOffset=(bay:number,yaw:number)=>(-51+bay*13.6)*(yaw?-1:1)

export function containerGeometry(){
  const geometry=new T.BoxGeometry(12.2,2.55,2.44)
  // Crop the short ends instead of compressing twelve metres of corrugations.
  const uv=geometry.getAttribute('uv')
  for(let i=0;i<8;i++)uv.setX(i,.08+uv.getX(i)*.2)
  return geometry
}

export function berths(clearance:Clearance){
  const ships:Placement[]=[],cranes:Placement[]=[]
  for(const e of [760,1500,2010,2980,3560]){
    const z=QUAY-31
    // The new cross-harbour road cuts across the old central berth.
    let open=true
    for(let k=-90;k<=90;k+=18)if(clearance(-e+k,z)<20)open=false
    if(!open)continue
    const yaw=e%3?Math.PI:0
    ships.push([-e,0,z,yaw])
    for(const bay of [1,7]){
      const x=-e+bayOffset(bay,yaw)
      if(clearance(x,QUAY+16)>22&&clearance(x,QUAY+44)>8)cranes.push([x,4.3,QUAY+16,Math.PI/2])
    }
  }
  return {ships,cranes}
}

// Extract the moving components before the static crane model is batched.
// One draw for all four parts and the cargo. Vertices at the upper pulley
// stay attached, while the lower vertices track the spreader.
export function hoists(scene:T.Object3D,model:T.Object3D,cranes:Placement[],clock:T.Node<'float'>,steel:T.Texture){
  const parts:T.BufferGeometry[]=[]
  for(const id of ['trolley','cab','rope','spreader']){
    const part=model.getObjectByName(id)!
    const [{geometry,material}]=bakeParts(part)
    part.removeFromParent()
    const {r,g,b}=(material as T.MeshStandardMaterial).color
    const p=geometry.getAttribute('position'),rig=new Float32Array(p.count*4)
    for(let i=0;i<p.count;i++){
      const weight=id==='spreader'?1:id==='rope'?(40.1-p.getY(i))/19:0
      rig.set([r,g,b,weight],i*4)
    }
    geometry.setAttribute('rig',new T.Float32BufferAttribute(rig,4))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(p.count*2),2))
    parts.push(geometry)
  }
  const cargo=containerGeometry().rotateY(-Math.PI/2).translate(33,20.6-2.55/2,0)
  const count=cargo.getAttribute('position').count,tint=new Float32Array(count*4)
  for(let i=0;i<count;i++)tint.set([1.35,.6,.045,2],i*4)
  cargo.setAttribute('rig',new T.Float32BufferAttribute(tint,4))
  parts.push(cargo)
  const geometry=mergeGeometries(parts)
  geometry.setAttribute('cranePhase',new T.InstancedBufferAttribute(Float32Array.from(cranes,(_,i)=>i*2.38),1))
  const mat=new T.MeshStandardNodeMaterial({metalness:.22,roughness:.43})
  const phase=sin(clock.mul(Math.PI/45).add(attribute('cranePhase','float')))
  const travel=smoothstep(-.67,.67,phase).mul(43)
  // The cargo's local base is at 18.05 m. Land on the loading pad or the
  // sixth container on deck, raising clear before traversing the quay edge.
  const lift=smoothstep(-.98,-.68,phase).mul(29.35).sub(18.05).sub(smoothstep(.68,.98,phase).mul(6.05))
  const rig=attribute('rig','vec4')
  mat.positionNode=positionLocal.add(vec3(0,lift.mul(rig.w.min(1)),travel.negate().add(29)))
  mat.colorNode=rig.xyz.mul(mix(vec3(1),texture(steel).rgb,step(1.5,rig.w)))
  const mesh=new T.InstancedMesh(geometry,mat,cranes.length)
  const matrix=new T.Matrix4()
  cranes.forEach(([x,y,z,yaw],i)=>mesh.setMatrixAt(i,matrix.makeRotationY(yaw).setPosition(x,y,z)))
  mesh.computeBoundingSphere()
  mesh.boundingSphere!.radius+=38
  mesh.renderOrder=1
  scene.add(mesh)
  return (on:boolean)=>{mesh.frustumCulled=!on}
}

export function portStructures(trim:MetroDetails,clearance:Clearance,cranes:Placement[],ships:Placement[]){
  const steel=0x505958,amber=0xffaa35,white=0xfff1cd
  // Sheet pile wall and rubbing strips, with fenders below the bollards.
  for(let e=590;e<3800;e+=20){
    if(clearance(-e,QUAY-7)<13)continue
    trim.box(-e,1,QUAY-6,20,6.5,10,0,0x706e66)
    trim.box(-e,4.32,QUAY-10,20,.22,2.2,0,0xa4a294)
    trim.box(-e,1.9,QUAY-11.4,2.3,4.45,.91,0,0x28282a)
    trim.box(-e,4.9,QUAY-9,1.22,1.13,1.08,0,0xd39731)
  }
  for(const [x,y,z] of cranes){
    // Machinery deck, maintenance access and head blocks. Keep the
    // travelling hoist envelope between the two side trusses clear.
    const enamel=0xdcdacf,livery=0x23415b,safety=0xefaa37
    const brace=(a:number,b:number,h:number,k:number,l:number,t:number,size:number,paint:number)=>
      trim.beam(new T.Vector3(x+a,y+h,z+b),new T.Vector3(x+k,y+t,z+l),size,paint)
    trim.box(x,y+45.31,z+18.6,11,.62,18.5,0,steel)
    trim.box(x,y+51.76,z+19,9.4,.4,15.6,0,enamel)
    trim.box(x,y+52.16,z+17,5.4,.61,4.2,0,steel)
    trim.box(x,y+44.18,z-68.66,7.8,1.39,.73,0,enamel)
    trim.box(x,y+69.02,z-5,11.3,.42,3.55,0,steel)
    for(const side of [-1,1]){
      const edge=x+4.36*side
      trim.box(edge,y+48.4,z+18.9,.18,3.97,14.9,0,livery)
      trim.box(edge+side*.14,y+48.54,z+23,.18,2.36,4.7,0,steel)
      for(let j=0;j<6;j++)
        trim.box(edge+side*.25,y+47.52+j*.4,z+23,.085,.114,4.5,0,enamel,0,true)
      for(let j=0;j<3;j++)trim.box(edge+side*.17,y+48.56,z+13.95+2.07*j,.14,1.64,1.39,0,white,.64)
      // Catwalk, toe board and handrail around the service house.
      trim.box(x+side*5.36,y+46.52,z+18.6,.099,.115,18.4,0,safety)
      trim.box(x+side*5.36,y+45.72,z+18.6,.11,.27,18.4,0,safety)
      for(let k=0;k<=8;k++)trim.box(x+side*5.36,y+46,z+9.5+2.28*k,.11,1.11,.11,0,enamel,0,true)
      // Outer leg trusses and an access stair on the landward frame.
      const a=side*9.6
      brace(a,10.95,5,a,-10.9,17,.66,enamel)
      brace(a,10.95,29,a,-10.9,17,.66,enamel)
      brace(a,10.95,29,a,-10.9,39,.66,enamel)
      for(const h of [17,29])trim.box(x+a,y+h,z,.7,.69,22,0,enamel)
      for(let k=0;k<6;k++){
        const h=4+k*6,run=k%2?1:-1
        trim.box(x+a+side*1.11,y+h,z+7.8+run*3,2.3,.27,2.56,0,steel)
        brace(a+side*1.14,7.8+run*3,h,a+side*1.14,7.8-run*3,h+6,.74,enamel)
        brace(a+side*1.64,7.8+run*3,h+1,a+side*1.64,7.8-run*3,h+7,.135,safety)
      }
      for(const offset of [3,14,27,40,52]){
        const end=z-offset
        trim.box(x+side*3.94,y+44.11,end,1.25,.36,1.33,0,enamel)
        trim.box(x+side*4.31,y+43.44,end,.36,1.31,.43,0,steel)
      }
      trim.box(x+side*4,y+69.1,z-5,.66,.84,.68,0,0xff371b,8)
      trim.box(x+side*3.1,y+44.53,z-68,.61,.6,.61,0,amber,5)
      trim.box(x+side*3.72,y+42.7,z-20,.17,.24,97.5,0,0xe6d8be)
      for(let k=0;k<6;k++)trim.box(x+side*3,y+41.5,z+21-17*k,1.2,.46,1.68,0,white,3)
    }
    for(let i=-3;i<=3;i++)trim.box(x+i,y+49.2,z+26.51,.79,1.24,.16,0,white,i%3?1.24:.1)
  }
  // Floodlight masts follow the apron behind the cranes at each berth.
  for(const [centre] of ships)for(const side of [-1,1]){
    const x=centre+side*81,z=QUAY+46
    if(clearance(x,z)<9)continue
    trim.box(x,18.6,z,.42,29,.42,0,steel)
    trim.box(x,32.8,z,4.6,.33,1.1,0,steel)
    for(const d of [-1.89,-.63,.63,1.89]){
      trim.box(x+d,33.42,z,1.05,.99,.64,0,steel)
      trim.box(x+d,33.45,z+.34,.88,.83,.12,0,white,3.6)
    }
  }
  for(const [x,,z,yaw] of ships){
    const dir=Math.cos(yaw)
    trim.box(x+84*dir,26.9,z,.65,.86,.65,0,white,6)
    for(const side of [-1,1])trim.box(x-73*dir,35.67,z+side*13,.8,.64,.8,0,side===dir?0xf72818:0x44e6af,5)
  }
  // Rubber-tyred gantries straddle five stack lanes. The bogies run in
  // the alleys between rows with the longitudinal carriage above eye level.
  for(let i=0;i<21;i++){
    const x=-(640+14.5*(36+i*8)),z=i%3?-1412:-1332
    if(clearance(x,z)<30)continue
    const red=i%4?0xad422e:0x316d77
    for(const side of [-1,1]){
      const a=x+side*4,b=z+side*20
      trim.box(a,29.9,z,1.25,2,51,0,red)
      trim.box(a,30.99,z,1.5,.3,51.3,0,0xe0d8c5)
      trim.box(x,6.7,b,13,1.8,1.8,0,red)
      trim.box(x,24.5,b,9,1.2,1.2,0,red)
      for(const end of [-1,1]){
        trim.box(a,5.27,z+end*20,4,2,1.8,0,0x24282c)
        trim.box(a,18.14,z+end*20,1.1,22.25,1.3,0,red)
        trim.beam(new T.Vector3(a,22,z+end*20),new T.Vector3(a,29,z+end*13),.76,red)
        trim.box(a,31.48,z+end*24,.6,.75,.6,0,amber,4)
        trim.box(a,28.74,z+end*12,.82,.41,1.4,0,white,4)
      }
    }
    const cab=z+Math.sin(i*3.7)*12
    trim.box(x,29.5,cab,8,2,4,0,steel)
    trim.box(x+2.35,27.22,cab,2.4,2.65,3.3,0,0xe6ddca)
    trim.box(x+2.35,27.65,cab,2.51,1.44,3.42,0,0x333d40)
    for(const side of [-1,1])trim.box(x+side*2,23,cab,.12,11.4,.12,0,steel)
    trim.box(x,17.17,cab,12.5,.7,2.75,0,0xd89135)
  }
}
