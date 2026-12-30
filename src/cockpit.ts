import * as T from 'three/webgpu'
import {abs,color,length,materialColor,mix,positionGeometry,smoothstep} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Tuck the front hoop behind the roof edge and run each leg down the
// inside of the A-pillar, leaving the mirror sightlines clear.
export function frontHoop(player:T.Group){
  const points=[
    [.698,.138,.427],[.698,.69,.436],[.683,.944,.505],[.568,1.235,.16],[.52,1.265,.12]
  ]
  const curve=new T.CatmullRomCurve3([
    ...points.map(([x,y,z])=>new T.Vector3(x,y,z)),
    ...points.reverse().map(([x,y,z])=>new T.Vector3(-x,y,z))
  ])
  const tube=new T.TubeGeometry(curve,56,.021,12)
  const finish=new T.MeshStandardMaterial({color:0xf5f5f0,roughness:.43,metalness:.15})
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

// The Winged mesh ships with the road car wheel. Keep its animated pivot
// and build the smaller suede rim, alignment tape and quick release as
// one vertex-coloured draw. Coordinates here are in the wheel's local frame.
export function trackWheel(pivot:T.Object3D){
  pivot.clear()
  const parts:T.BufferGeometry[]=[]
  function add(shape:T.BufferGeometry,color:number,x=0,y=0,z=0){
    const geometry=shape.index?shape.toNonIndexed():shape
    const rgb=new T.Color(color)
    const colors=new T.BufferAttribute(new Float32Array(geometry.attributes.position.count*3),3)
    for(let i=0;i<colors.count;i++)colors.setXYZ(i,rgb.r,rgb.g,rgb.b)
    geometry.setAttribute('color',colors)
    parts.push(geometry.translate(x,y,z))
  }
  function cap(radius:number,depth:number,x:number,y:number,z:number,color:number,segments=32){
    add(new T.CylinderGeometry(radius,radius,depth,segments).rotateX(Math.PI/2),color,x,y,z)
  }
  const alloy=0x50535a,dark=0x1b1c21,gold=0xffc326
  add(new T.TorusGeometry(.164,.018,16,112),0x28282b)
  add(new T.TorusGeometry(.164,.0186,16,8,.11).rotateZ(Math.PI/2-.055),gold)
  cap(.046,.094,0,0,.044,alloy)
  cap(.047,.012,0,0,.017,gold)
  const plate=new T.Shape()
  plate.moveTo(0,.055)
  for(const side of [1,-1]){
    const outline=[[.093,.045],[.11,.024],[.164,.016],[.164,-.016],[.084,-.027],[.036,-.073],[.016,-.162]]
    for(const [x,y] of side>0?outline:outline.reverse())plate.lineTo(side*x,y)
    if(side===1)plate.lineTo(0,-.162)
  }
  plate.closePath()
  for(const x of [-.126,.126]){
    const hole=new T.Path()
    hole.absarc(x,0,.011,0,2*Math.PI)
    plate.holes.push(hole)
  }
  add(new T.ExtrudeGeometry(plate,{depth:.009,bevelThickness:.001,bevelSize:.001,bevelSegments:2}),0x35383e)
  cap(.036,.009,0,0,-.004,dark)
  for(const [i,tint] of [0x57caff,0x2049ba,0xe43339].entries()){
    add(new T.BoxGeometry(.009,.018,.001).rotateZ(.38),tint,(1-i)*.011,0,-.009)
  }
  for(let i=0;i<6;i++){
    const a=(i+.5)*Math.PI/3,x=.043*Math.cos(a),y=.043*Math.sin(a)
    cap(.005,.004,x,y,-.002,0xa3a6ab,6)
    cap(.0026,.001,x,y,-.004,dark,6)
  }
  for(const side of [-1,1]){
    for(const upper of [true,false]){
      const x=side*(upper?.086:.076),y=upper?.039:-.023
      cap(.015,.016,x,y,-.005,dark)
      cap(.011,.004,x,y,-.013,alloy)
      cap(.008,.007,x,y,-.016,upper?(side>0?0xff2525:gold):(side>0?0x1575ff:0x70da33))
    }
  }
  const wheel=new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({
    vertexColors:true,roughness:.67,metalness:.18,envMapIntensity:1.6
  }))
  pivot.add(wheel)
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
