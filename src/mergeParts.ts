import * as T from 'three/webgpu'
import {deinterleaveGeometry,mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Imported cars split one material across many primitives. Join opaque siblings
// that already share a material instance and pose, to save a draw in every pass.
// Run after a rig has edited its own parts and before culling ranges are built.
export function mergeParts(root:T.Object3D){
  const identity=new T.Matrix4()
  const sets=new Map<string,T.Mesh<T.BufferGeometry,T.Material>[]>()
  root.traverse(node=>{
    const mesh=node as T.Mesh<T.BufferGeometry,T.Material>
    if(!mesh.isMesh || mesh instanceof T.InstancedMesh || Array.isArray(mesh.material) || mesh.children.length ||
       mesh.material.transparent || !mesh.visible || !mesh.geometry.index || mesh.geometry.groups.length ||
       Object.keys(mesh.geometry.morphAttributes).length)return
    mesh.updateMatrix()
    if(!mesh.matrix.equals(identity))return
    const attributes=Object.entries(mesh.geometry.attributes)
    const layout=attributes.map(([name,a])=>[name,a.itemSize,a.normalized,a.array.constructor.name].join(':')).sort()
    const key=[mesh.parent!.uuid,mesh.material.uuid,mesh.renderOrder,mesh.receiveShadow,mesh.castShadow,mesh.layers.mask,...layout].join('|')
    const set=sets.get(key)
    if(set)set.push(mesh)
    else sets.set(key,[mesh])
  })
  let saved=0
  for(const set of sets.values()){
    if(set.length<2)continue
    // glTF packs attributes together. Unpack only the parts about to be joined.
    for(const mesh of set)deinterleaveGeometry(mesh.geometry)
    const geometry=mergeGeometries(set.map(mesh=>mesh.geometry))
    if(!geometry)continue
    const [first,...rest]=set
    first.geometry=geometry
    for(const mesh of rest)mesh.removeFromParent()
    saved+=rest.length
  }
  return saved
}

// Repeated props are instanced by primitive. Bake each part's local pose and
// return one geometry per material, so a prop costs one draw per finish.
export function bakeParts(root:T.Object3D){
  root.updateMatrixWorld(true)
  const sets=new Map<T.Material,T.BufferGeometry[]>()
  root.traverse(node=>{
    if(!(node instanceof T.Mesh))return
    const geometry=(node.geometry as T.BufferGeometry).clone()
    deinterleaveGeometry(geometry)
    geometry.applyMatrix4(node.matrixWorld)
    const parts=sets.get(node.material)
    if(parts)parts.push(geometry)
    else sets.set(node.material,[geometry])
  })
  const out:{material:T.Material,geometry:T.BufferGeometry}[]=[]
  for(const [material,parts] of sets){
    const layout=(g:T.BufferGeometry)=>!!g.index+Object.entries(g.attributes)
      .map(([name,a])=>[name,a.itemSize,a.normalized,a.array.constructor.name].join(':')).sort().join('|')
    // Primitives with different attributes cannot share a vertex buffer.
    const layouts=new Map<string,T.BufferGeometry[]>()
    for(const part of parts){
      const key=layout(part)
      layouts.set(key,[...layouts.get(key)??[],part])
    }
    for(const same of layouts.values()){
      const merged=same.length>1?mergeGeometries(same):same[0]
      if(merged)out.push({material,geometry:merged})
      else for(const geometry of same)out.push({material,geometry})
    }
  }
  return out
}
