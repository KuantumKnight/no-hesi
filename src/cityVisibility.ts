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

// Keep the existing cell range. Within it, test each parked car's true
// bounding sphere for this camera instead of sending the entire city block.
export function parkedCars(mesh:T.InstancedMesh){
  const colors=mesh.instanceColor!,matrices=mesh.instanceMatrix
  const original=matrices.array.slice(),paint=colors.array.slice()
  const slots=Int32Array.from({length:mesh.count},(_,i)=>i)
  const matrix=new T.Matrix4()
  if(!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere()
  const bounds=Array.from(slots,i=>{
    mesh.getMatrixAt(i,matrix)
    return mesh.geometry.boundingSphere!.clone().applyMatrix4(matrix)
  })
  return (view:T.Frustum,volume:T.Sphere,temporal:boolean)=>{
    if(!mesh.visible)return
    let count=0,changed=false
    for(let i=0;i<bounds.length;i++){
      const sphere=bounds[i]
      // Ultra's velocity history requires stable slots. Keep off-camera
      // casters that could intersect the sun camera in the forward pass.
      if(!temporal && !view.intersectsSphere(sphere) &&
        !(mesh.castShadow && volume.intersectsSphere(sphere)))continue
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
