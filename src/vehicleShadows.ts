import * as T from 'three/webgpu'
import { distance } from './road.ts'
import type { CarPose } from './types.ts'

// Approximate skylight blocked by the flat floor of the car. Integrating
// two strips gives a much tighter falloff at the sills than the bumpers.
// The tire patches are deliberately small. The light-space caster still
// provides the moving directional shadow in sunlight.
export function contactOcclusion(x:number,z:number){
  const strip=(at:number,half:number,h:number)=>{
    const a=half-at,b=half+at
    return .5*(a/Math.hypot(h,a)+b/Math.hypot(h,b))
  }
  const floor=strip(x,.9,.24)*strip(z,2.13,.32)
  const u=Math.abs(x)-.792,v=Math.abs(z)-1.394
  const tires=strip(u,.155,.055)*strip(v,.23,.09)
  const edge=T.MathUtils.smoothstep(Math.min(1.6-Math.abs(x),3.25-Math.abs(z)),0,.32)
  return (1-(1-.84*floor)*(1-.99*tires))*edge
}

export function contactTexture(){
  const w=96,h=192,data=new Uint8Array(w*h*4)
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    data[(j*w+i)*4+3]=Math.round(contactOcclusion(((i+.5)/w-.5)*3.2,((j+.5)/h-.5)*6.5)*255)
  }
  const map=new T.DataTexture(data,w,h)
  map.generateMipmaps=true
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.needsUpdate=true
  return map
}

// The imported shells and all horizon parts share one vehicle-space origin.
// Keep just positions and indices. On player cars, cluster the original
// vertices instead of redrawing all the dashboard and body material groups.
function silhouette(parts:T.BufferGeometry[],cluster:boolean) {
  const positions:number[]=[], indices:number[]=[]
  const cells=new Map<number,number>(), weights:number[]=[]
  for(const part of parts){
    const pos=part.getAttribute('position'), index=part.getIndex()!
    const vertex=new Uint32Array(pos.count)
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i)
      const j=positions.length/3
      if(cluster){
        // Finer vertical bins keep thin rear wings and the gap below them.
        const key=Math.round(x*12)+128*(Math.round(y*20)+128*Math.round(z*12))
        const cell=cells.get(key)
        if(cell!==undefined){
          vertex[i]=cell
          positions[cell*3]+=x
          positions[cell*3+1]+=y
          positions[cell*3+2]+=z
          weights[cell]++
          continue
        }
        cells.set(key,j)
        weights.push(1)
      }
      vertex[i]=j
      positions.push(x,y,z)
    }
    for(let i=0;i<index.count;i+=3){
      const a=vertex[index.getX(i)],b=vertex[index.getX(i+1)],c=vertex[index.getX(i+2)]
      if(a!==b && b!==c && a!==c)indices.push(a,b,c)
    }
  }
  for(let i=0;i<weights.length;i++){
    for(let j=0;j<3;j++)positions[i*3+j]/=weights[i]
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setIndex(indices)
  return geometry
}

// Only the sun camera enables layer 2. No extra color or mirror draws.
function caster<M extends T.Mesh>(mesh:M){
  mesh.layers.set(2)
  mesh.castShadow=true
  mesh.matrixAutoUpdate=false
  if(mesh instanceof T.InstancedMesh)mesh.frustumCulled=false
  return mesh
}

// The horizon assets use ten-sided wheels and ~1.6k triangles per vehicle.
// Reuse the ~5.6k-triangle mid-distance visual mesh (tyres included in trim)
// for four nearby sun silhouettes. Never draw both LODs for the same car.
const DETAIL_RADIUS=28, DETAIL_BUDGET=4

export function trafficShadows(scene:T.Scene,horizon:T.Group,sources:T.Group[],allowDetail:boolean) {
  const material=new T.MeshBasicMaterial({side:T.DoubleSide})
  function batch(source:T.Group,prefix:string,capacity:number){
    const parts=['paint','trim'].map(key=>(source.getObjectByName(prefix+key) as T.Mesh).geometry)
    const mesh=caster(new T.InstancedMesh(silhouette(parts,false),material,capacity))
    mesh.count=0
    mesh.visible=false
    scene.add(mesh)
    return mesh
  }
  const coarse=sources.map((_,i)=>batch(horizon,i+'_',256))
  // Build outside the frame loop; unrefined profiles never allocate the detailed meshes.
  const detail=allowDetail?sources.map(source=>batch(source,'far_',DETAIL_BUDGET)):null
  const batches=detail?[...coarse,...detail]:coarse
  const nearest:number[]=[], ranges:number[]=[]
  return (player:CarPose,cars:CarPose[],reach:number,refined:boolean,pose:(car:CarPose)=>T.Matrix4)=>{
    nearest.length=ranges.length=0
    if(refined && detail)for(const car of cars){
      const ds=distance(car.s,player.s),dd=car.d-player.d
      const r2=ds*ds+dd*dd
      if(r2>DETAIL_RADIUS**2 || Math.abs(ds)>reach)continue
      // Bounded nearest-first list; stable IDs break equal-distance ties.
      let i=0
      while(i<ranges.length && (ranges[i]<r2 || (ranges[i]===r2 && nearest[i]<car.id)))i++
      if(i>=DETAIL_BUDGET)continue
      const last=Math.min(nearest.length,DETAIL_BUDGET-1)
      for(let j=last;j>i;j--){nearest[j]=nearest[j-1];ranges[j]=ranges[j-1]}
      nearest[i]=car.id;ranges[i]=r2
    }
    for(const mesh of batches)mesh.count=0
    // Off-camera traffic can cast onto the visible road. Select by world
    // distance, never by a color camera's frustum, frame size or mirror LOD.
    for(const car of cars){
      if(Math.abs(distance(car.s,player.s))>reach)continue
      const mesh=(detail && nearest.includes(car.id)?detail:coarse)[car.model]
      mesh.setMatrixAt(mesh.count++,pose(car))
    }
    for(const mesh of batches){
      mesh.visible=mesh.count>0
      if(!mesh.visible)continue
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0,mesh.count*16)
      mesh.instanceMatrix.needsUpdate=true
    }
  }
}

export function playerShadows(player:T.Group,wheels:T.Object3D[],radii:number[]){
  const parts:T.BufferGeometry[]=[]
  player.getObjectByName('Body')!.traverse(node=>{
    const mesh=node as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
    if(mesh.isMesh && mesh.receiveShadow)parts.push(mesh.geometry)
  })
  const material=new T.MeshBasicMaterial({side:T.DoubleSide})
  const body=caster(new T.Mesh(silhouette(parts,true),material))
  // Wheel meshes are hidden in the cockpit but their suspension and steering
  // poses still update. A depth-only instance follows each hub, even there.
  const tire=new T.CylinderGeometry(1,1,1,16).rotateZ(Math.PI/2)
  const tires=caster(new T.InstancedMesh(tire,material,wheels.length))
  const size=wheels.map((wheel,i)=>{
    const box=new T.Box3().setFromObject(wheel)
    return new T.Vector3(box.max.x-box.min.x,radii[i],radii[i])
  })
  player.add(body,tires)
  const pose=new T.Matrix4()
  return ()=>{
    for(let i=0;i<wheels.length;i++){
      const wheel=wheels[i]
      pose.makeRotationY(wheel.userData.steer??wheel.rotation.y).scale(size[i]).setPosition(wheel.position)
      tires.setMatrixAt(i,pose)
    }
    tires.instanceMatrix.needsUpdate=true
  }
}
