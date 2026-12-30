import * as T from 'three/webgpu'
import { CROSSINGS, distance } from './road.ts'

// Match the soft asphalt shade envelope (full shade within 5 m of each
// crossing, none beyond 12 m). Modulate direct/paint cues locally rather
// than the exposure of the whole scene. This is not a cast-shadow pass.
export function bridgeShadeGain(s:number,route=0) {
  if(route)return 1
  let nearest=12
  for(const crossing of CROSSINGS)nearest=Math.min(nearest,Math.abs(distance(s,crossing)))
  return 1-.36*(1-T.MathUtils.smoothstep(nearest,5,12))
}

// The 911 prints its exterior plate on the dashboard atlas. Keep the same
// texture and UVs but give the plate its own material color, not the gauges'.
export function exteriorPlateMaterial(atlas:T.MeshBasicMaterial){
  const plate=atlas.clone()
  plate.userData.exteriorPlate=true
  return plate
}

// Change only the reflective base colors, not lamp emission or displays.
// The selected paint is stored separately so changing cars/finishes in
// shade and subsequent returns to daylight cannot compound the tint.
export function bindDriverShade(player:T.Object3D,paint:T.MeshStandardMaterial) {
  const bases=new Map<T.MeshStandardMaterial|T.MeshBasicMaterial,T.Color>()
  player.traverse(node=>{
    const mesh=node as T.Mesh
    if(!mesh.isMesh)return
    const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material]
    for(const material of materials){
      const exteriorPlate=material instanceof T.MeshBasicMaterial && material.userData.exteriorPlate===true
      if((material instanceof T.MeshStandardMaterial || exteriorPlate) && !bases.has(material))
        bases.set(material,material.color.clone())
    }
  })
  const selected=paint.color.clone()
  bases.set(paint,selected)
  let gain=1
  function update(s:number,route=0) {
    const next=bridgeShadeGain(s,route)
    if(next===gain)return
    gain=next
    for(const [material,base] of bases)material.color.copy(base).multiplyScalar(gain)
  }
  function setPaint(hex:string){
    selected.set(hex)
    paint.color.copy(selected).multiplyScalar(gain)
  }
  return {update,setPaint}
}
