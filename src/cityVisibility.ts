import * as T from 'three/webgpu'

// Depth-only copies of solid building and container boxes. Their ordinary
// batches span kilometres, but only a small patch can intersect the sun map.
// Group in world space once. Upload a contiguous set on a 24 m travel budget.
const travel=24
export function cityShadows(scene:T.Object3D){
  const cells=new Map<string,{box:T.Box3,matrices:number[]}>()
  const matrix=new T.Matrix4(),box=new T.Box3()
  const last=new T.Vector3(Infinity,0,0)
  let total=0
  function add(source:T.InstancedMesh<T.BoxGeometry>){
    const {width,height,depth}=source.geometry.parameters
    const span=new T.Vector3(width,height,depth)
    const cube=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5))
    for(let i=0;i<source.count;i++){
      source.getMatrixAt(i,matrix)
      matrix.scale(span)
      box.copy(cube).applyMatrix4(matrix)
      const key=Math.floor(matrix.elements[12]/96)+','+Math.floor(matrix.elements[14]/96)
      let cell=cells.get(key)
      if(!cell)cells.set(key,cell={box:new T.Box3(),matrices:[]})
      cell.box.union(box)
      matrix.toArray(cell.matrices,cell.matrices.length)
      total++
    }
    source.castShadow=false
  }
  function build(){
    const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),total)
    mesh.layers.set(2)
    mesh.castShadow=true
    mesh.frustumCulled=mesh.visible=false
    scene.add(mesh)
    const blocks=Array.from(cells.values(),({box,matrices})=>({box,matrices:new Float32Array(matrices)}))
    cells.clear()
    let lastRadius=-1
    return ({center,radius}:T.Sphere)=>{
      if(lastRadius===radius && last.distanceToSquared(center)<travel*travel)return
      last.copy(center)
      lastRadius=radius
      let size=0
      for(const cell of blocks){
        if(cell.box.distanceToPoint(center)>radius+travel)continue
        mesh.instanceMatrix.array.set(cell.matrices,size)
        size+=cell.matrices.length
      }
      mesh.count=size/16
      mesh.visible=size>0
      if(!size)return
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0,size)
      mesh.instanceMatrix.needsUpdate=true
    }
  }
  return {add,build}
}

// Rasterise only solid, rectangular buildings. A cell is a valid blocker
// when even its far corner, plus the vehicle radius, is inside a wall.
// The camera can be above the roof or below the building on a lower road.
export function buildingOcclusion(boxes:readonly {x:number,y:number,z:number,w:number,h:number,l:number,turn:number}[]){
  const width=768,height=512,step=8,radius=3.5
  const bottom=new Int16Array(width*height),top=new Int16Array(width*height)
  for(const b of boxes){
    if(b.h<9 || b.w<16 || b.l<16)continue
    const c=Math.cos(b.turn),s=Math.sin(b.turn)
    const margin=radius+(Math.abs(c)+Math.abs(s))*step*.5
    const u=(512-b.x)/step-.5,v=(b.z+2048)/step-.5,r=Math.hypot(b.w,b.l)/(2*step)
    for(let j=Math.max(0,Math.ceil(v-r));j<=Math.min(height-1,v+r);j++){
      for(let i=Math.max(0,Math.ceil(u-r));i<=Math.min(width-1,u+r);i++){
        const x=(u-i)*step,z=(j-v)*step
        if(Math.abs(x*c-z*s)+margin>=b.w*.5 || Math.abs(x*s+z*c)+margin>=b.l*.5)continue
        const k=j*width+i
        // Prefer the lower occupied floors over a penthouse above a gap.
        const lo=Math.ceil(b.y-b.h*.5),hi=Math.floor(b.y+b.h*.5)
        if(top[k] && bottom[k]<=lo)continue
        bottom[k]=lo;top[k]=hi
      }
    }
  }
  return (eye:T.Vector3,sphere:T.Sphere)=>{
    if(sphere.radius>radius)return false
    const dx=sphere.center.x-eye.x,dy=sphere.center.y-eye.y,dz=sphere.center.z-eye.z
    const count=Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/step)
    for(let n=1;n<count;n++){
      const t=n/count,i=Math.floor((512-eye.x-dx*t)/step),j=Math.floor((eye.z+dz*t+2048)/step)
      if(i<0 || i>=width || j<0 || j>=height)continue
      const k=j*width+i,y=eye.y+dy*t,r=sphere.radius*t
      if(top[k]>y+r && bottom[k]<y-r)return true
    }
    return false
  }
}

// Keep the existing cell range. Reject parked cars only when the whole
// bounding sphere is outside the frustum or obscured by a solid building.
export function parkedCars(mesh:T.InstancedMesh,hidden?:ReturnType<typeof buildingOcclusion>){
  const colors=mesh.instanceColor!,matrices=mesh.instanceMatrix
  const original=matrices.array.slice(),paint=colors.array.slice()
  const slots=Int32Array.from({length:mesh.count},(_,i)=>i)
  const matrix=new T.Matrix4()
  if(!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere()
  const bounds=Array.from(slots,i=>{
    mesh.getMatrixAt(i,matrix)
    return mesh.geometry.boundingSphere!.clone().applyMatrix4(matrix)
  })
  return (view:T.Frustum,volume:T.Sphere,temporal:boolean,eye?:T.Vector3)=>{
    if(!mesh.visible)return
    let count=0,changed=false
    for(let i=0;i<bounds.length;i++){
      const sphere=bounds[i]
      // Ultra's velocity history requires stable slots. Keep off-camera
      // casters that could intersect the sun camera in the forward pass.
      if(!temporal && !(mesh.castShadow && volume.intersectsSphere(sphere)) &&
        (!view.intersectsSphere(sphere) || (eye && hidden?.(eye,sphere))))continue
      if(slots[count]!==i){
        changed=true
        slots[count]=i
        for(let k=0;k<16;k++)matrices.array[count*16+k]=original[i*16+k]
        for(let k=0;k<3;k++)colors.array[count*3+k]=paint[i*3+k]
      }
      count++
    }
    mesh.count=count
    if(!changed)return
    // Never discard dirty slots that weren't drawn last time (frustum cull).
    // Each original 420 m group has only a few dozen entries.
    matrices.needsUpdate=colors.needsUpdate=true
  }
}
