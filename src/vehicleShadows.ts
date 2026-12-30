import * as T from 'three/webgpu'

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

export function trafficShadows(scene:T.Scene,horizon:T.Group,models:number) {
  const material=new T.MeshBasicMaterial({side:T.DoubleSide})
  return Array.from({length:models},(_,i)=>{
    // Horizon trim already contains four capped tyres. Its visible LOD
    // instance list is camera-dependent, so pack our own transforms.
    const parts=['paint','trim'].map(key=>(horizon.getObjectByName(i+'_'+key) as T.Mesh).geometry)
    const mesh=caster(new T.InstancedMesh(silhouette(parts,false),material,256))
    mesh.visible=false
    scene.add(mesh)
    return mesh
  })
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
      pose.makeRotationY(wheel.rotation.y).scale(size[i]).setPosition(wheel.position)
      tires.setMatrixAt(i,pose)
    }
    tires.instanceMatrix.needsUpdate=true
  }
}
