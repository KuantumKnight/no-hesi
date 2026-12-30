import * as T from 'three/webgpu'

// A convex cone enclosing the ordinary forward cockpit view in vehicle space.
// Expand every clipping plane by the maximum allowed displacement of the eye.
// A triangle spanning an edge must stay, even if all its vertices are outside.
const horizontal=1.72, vertical=1.28, freedom=.085
const padX=freedom*Math.hypot(1,horizontal), padY=freedom*Math.hypot(1,vertical)
const corners=[-1,1] as const

function partition(g:T.BufferGeometry,eye:T.Vector3,frontOnly:boolean){
  const p=g.getAttribute('position'), index=g.getIndex()!
  const outside=new Uint8Array(p.count)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)-eye.x,y=p.getY(i)-eye.y,z=p.getZ(i)-eye.z
    const w=horizontal*z+padX,h=vertical*z+padY
    outside[i]=(x>w?1:0)|(x< -w?2:0)|(y>h?4:0)|(y< -h?8:0)|(z< -freedom?16:0)
  }
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),normal=new T.Vector3()
  const indices=index.array, rejected=indices.slice()
  let count=0,skip=0
  for(let i=0;i<indices.length;i+=3){
    const u=indices[i],v=indices[i+1],w=indices[i+2]
    let hidden=(outside[u]&outside[v]&outside[w])!==0
    if(!hidden && frontOnly){
      a.fromBufferAttribute(p,u)
      b.fromBufferAttribute(p,v).sub(a)
      c.fromBufferAttribute(p,w).sub(a)
      normal.crossVectors(b,c)
      // A back face is safe to omit only if the entire eye sphere is behind it.
      hidden=normal.dot(a.sub(eye))>freedom*normal.length()
    }
    if(hidden){
      rejected[skip++]=u
      rejected[skip++]=v
      rejected[skip++]=w
    }else{
      indices[count++]=u
      indices[count++]=v
      indices[count++]=w
    }
  }
  indices.set(rejected.subarray(0,skip),count)
  return count
}

export function cabinRange(player:T.Group,eye:T.Vector3){
  const ranges:{mesh:T.Mesh,count:number,full:number}[]=[]
  // Work only on opaque static body primitives, before the first upload.
  // Moving wheels, steering, mirror sheets and alpha-blended trim stay intact.
  player.updateMatrixWorld(true)
  const identity=new T.Matrix4()
  player.getObjectByName('Body')?.traverse(node=>{
    const mesh=node as T.Mesh<T.BufferGeometry,T.Material>
    if(!mesh.isMesh || !mesh.matrixWorld.equals(identity) || !mesh.visible ||
       Array.isArray(mesh.material) || mesh.material.transparent)return
    const geometry=mesh.geometry, index=geometry.index
    if(!index || geometry.groups.length || index.count<300)return
    const count=partition(geometry,eye,mesh.material.side===T.FrontSide)
    if(count<index.count)ranges.push({mesh,count,full:index.count})
  })
  const local=new T.Matrix4(),position=new T.Vector3(),ray=new T.Vector3()
  function fits(camera:T.PerspectiveCamera){
    local.copy(player.matrixWorld).invert().multiply(camera.matrixWorld)
    position.setFromMatrixPosition(local)
    if(position.distanceToSquared(eye)>freedom*freedom)return false
    local.multiply(camera.projectionMatrixInverse)
    for(const x of corners)for(const y of corners){
      ray.set(x,y,.5).applyMatrix4(local).sub(position)
      if(Math.abs(ray.x)>ray.z*horizontal || Math.abs(ray.y)>ray.z*vertical)return false
    }
    return true
  }
  let reduced=false
  return (camera:T.PerspectiveCamera,cockpit:boolean)=>{
    const useRange=cockpit && fits(camera)
    if(useRange===reduced)return
    reduced=useRange
    for(const {mesh,count,full} of ranges){
      if(count===0)mesh.visible=!reduced
      else mesh.geometry.setDrawRange(0,reduced?count:full)
    }
  }
}
