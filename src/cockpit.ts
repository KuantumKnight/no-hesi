import * as T from 'three/webgpu'
import {abs,color,length,materialColor,mix,positionGeometry,smoothstep} from 'three/tsl'

// Tuck the front hoop behind the roof edge and run each leg down the
// inside of the A-pillar, leaving the mirror sightlines clear.
export function frontHoop(player:T.Group){
  const points=[
    [.672,.138,.398],[.672,.69,.398],[.652,.945,.46],[.53,1.216,.113],[.48,1.245,.085]
  ]
  const curve=new T.CatmullRomCurve3([
    ...points.map(([x,y,z])=>new T.Vector3(x,y,z)),
    ...points.reverse().map(([x,y,z])=>new T.Vector3(-x,y,z))
  ])
  const tube=new T.TubeGeometry(curve,72,.021,16)
  const finish=new T.MeshStandardMaterial({color:0x505459,roughness:.36,metalness:.48})
  player.add(new T.Mesh(tube,finish))
}

// Follow the crease under the G82 centre vents and passenger trim. The
// original black inlay shares its material with the window surrounds.
export function ambientStrip(player:T.Group){
  const points=[
    [.126,.752,.571],[-.243,.752,.571],[-.264,.767,.579],[-.284,.783,.584],
    [-.479,.802,.590],[-.598,.813,.595],[-.651,.817,.595]
  ]
  const path=new T.CurvePath<T.Vector3>()
  for(let i=1;i<points.length;i++){
    path.add(new T.LineCurve3(new T.Vector3(...points[i-1]),new T.Vector3(...points[i])))
  }
  const trim=new T.Mesh(new T.TubeGeometry(path,96,.0016,6),
    new T.MeshBasicMaterial({color:0x416aff,toneMapped:false,fog:false}))
  trim.position.z=-.002
  player.add(trim)
}

// The rim shares its interior atlas with the cabin. Mask in wheel space so
// the leather follows the steering without colouring the spokes or paddles.
export function supraGrips(pivot:T.Object3D){
  pivot.traverse(node=>{
    const mesh=node as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial|T.MeshStandardNodeMaterial>
    if(!mesh.isMesh || mesh.material.userData.sourceMaterial!==9)return
    const source=mesh.material
    const rim=new T.MeshStandardNodeMaterial()
    rim.setValues({
      map:source.map,normalMap:source.normalMap,roughness:.52,metalness:.12,
      emissive:source.emissive,emissiveMap:source.emissiveMap,
      emissiveIntensity:source.emissiveIntensity,side:source.side
    })
    const {x,y}=positionGeometry
    const radius=length(positionGeometry.xy)
    const side=abs(x)
    const mask=smoothstep(.145,.147,radius)
      .mul(smoothstep(-.002,.002,side.mul(1.25).sub(y)))
      .mul(smoothstep(-.002,.002,side.mul(.61).add(y)))
    rim.colorNode=mix(materialColor.rgb,color(0xc11b31),mask)
    mesh.material=rim
  })
}
