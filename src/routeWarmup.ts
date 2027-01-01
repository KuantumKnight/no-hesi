import * as T from 'three/webgpu'

// A material first seen through the rear camera needs a separate pipeline
// (single sample instead of MSAA). Expose one example of each world layout
// to both existing loading passes, including distant or hidden road groups.
export function routeWarmup(world:T.Object3D){
  const examples=new Map<string,T.Mesh>()
  world.traverse(object=>{
    if(!(object instanceof T.Mesh) || !object.frustumCulled ||
      Array.isArray(object.material) || !object.geometry.attributes.position)return
    const g=object.geometry
    const key=[object.material.id,object.receiveShadow,object.layers.mask,
      object instanceof T.InstancedMesh,object instanceof T.InstancedMesh && !!object.instanceColor,!!g.index,
      ...Object.keys(g.attributes)].join(':')
    if(!examples.has(key))examples.set(key,object)
  })
  // Preserve the caller's visibility and frustum settings. The road signs
  // and skyline can already be forced on by their own loading routines.
  const hidden:T.Object3D[]=[],culled:T.Mesh[]=[]
  return (show:boolean)=>{
    if(!show){
      for(const mesh of culled)mesh.frustumCulled=true
      for(const node of hidden)node.visible=false
      hidden.length=culled.length=0
      return
    }
    for(const mesh of examples.values()){
      if(mesh.frustumCulled){
        culled.push(mesh)
        mesh.frustumCulled=false
      }
      for(let node:T.Object3D|null=mesh;node && node!==world;node=node.parent){
        if(!node.visible){
          hidden.push(node)
          node.visible=true
        }
      }
    }
  }
}
