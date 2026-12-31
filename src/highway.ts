import * as T from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {bakeParts} from './mergeParts.ts'
import {BRIDGES,CROSSINGS,distance,fork,LANES,LENGTH,noses,road,ROUTES,station,TUNNEL} from './road.ts'
import {pavement} from './pavement.ts'
import {forEachLocalPointLamp,outdoorLampStations,tunnelLampStations} from './roadLights.ts'
import type {Terrain} from './landscape.ts'
import type {Player} from './types.ts'

function board(title:string, sub:string, lane:string,exit='') {
  const canvas=document.createElement('canvas')
  canvas.width=1536;canvas.height=480
  const c=canvas.getContext('2d')!
  c.fillStyle='#0b5c3c';c.fillRect(0,0,1536,480)
  c.lineWidth=11;c.strokeStyle='#f1f6ed'
  c.beginPath();c.roundRect(17,17,1502,446,24);c.stroke()
  c.fillStyle='#1a4070';c.fillRect(70,65,226,132)
  c.lineWidth=6;c.strokeRect(70,65,226,132)
  c.fillStyle='#fff';c.font='bold 96px Arial';c.textAlign='center';c.fillText(lane,183,165,200);c.textAlign='left'
  c.font='bold 145px Arial';c.fillText(title,339,175,1125)
  c.font='87px Arial';c.fillText(sub,346,290,1090)
  if(exit){
    // Yellow exit-only panel along the lower edge.
    c.fillStyle='#f2b90f';c.fillRect(36,328,1464,112)
    c.fillStyle='#14130d';c.font='bold 92px Arial';c.fillText(exit,80,416)
    c.beginPath();c.moveTo(1290,416);c.lineTo(1400,352);c.lineTo(1362,346);c.lineTo(1446,338);c.lineTo(1440,420);c.lineTo(1426,384);c.lineTo(1320,440);c.fill()
  }else for (const x of [260,768,1276]) {
    c.beginPath();c.moveTo(x-16,321);c.lineTo(x+16,321);c.lineTo(x+16,372)
    c.lineTo(x+69,350);c.lineTo(x+69,372);c.lineTo(x,425)
    c.lineTo(x-69,372);c.lineTo(x-69,350);c.lineTo(x-16,372);c.fill()
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  return new T.MeshBasicMaterial({map,color:0xb2c6c0})
}

function warningSign(kind:'rock'|'left'|'right'){
  const face=document.createElement('canvas')
  face.width=face.height=256
  const c=face.getContext('2d')!
  c.translate(128,128)
  c.rotate(Math.PI/4)
  c.fillStyle='#ffbf19'
  c.beginPath();c.roundRect(-89,-89,178,178,9);c.fill()
  c.strokeStyle=c.fillStyle='#15191b';c.lineWidth=4
  c.beginPath();c.roundRect(-82,-82,164,164,6);c.stroke()
  c.rotate(-Math.PI/4)
  if(kind==='rock'){
    c.fill(new Path2D('M-57 42 L-8 18 L6 -10 L28 -25 L28 -55 L44 -52 L75 -3 L50 42 Z'))
    for(const [x,y,r] of [[5,-48,9],[-19,-25,7],[-40,0,11],[-58,23,6]]){
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
    }
  }else{
    if(kind==='left')c.scale(-1,1)
    c.lineWidth=21
    c.stroke(new Path2D('M-16 62 V9 Q-16 -29 24 -29'))
    c.fill(new Path2D('M14 -58 L57 -29 L14 0 Z'))
  }
  const map=new T.CanvasTexture(face)
  map.colorSpace=T.SRGBColorSpace
  return new T.MeshStandardMaterial({map,alphaTest:.45,roughness:.48})
}

// Five metre enamel sections, with construction joints and residue at wheel height.
function wallPanels(source:T.Texture) {
  const panel=document.createElement('canvas')
  panel.width=1024;panel.height=640
  const c=panel.getContext('2d')!
  c.drawImage(source.image as HTMLImageElement,0,0,1024,640)
  const stain=c.createLinearGradient(0,0,0,640)
  stain.addColorStop(0,'#738181a0')
  stain.addColorStop(.05,'#bfc8c4cb')
  stain.addColorStop(.34,'#dae1deda')
  stain.addColorStop(.73,'#cddad5b1')
  stain.addColorStop(1,'#73797472')
  c.fillStyle=stain;c.fillRect(0,0,1024,640)
  for(let y=0;y<640;y+=80){
    for(let x=0;x<1024;x+=128){
      c.fillStyle='#282d303a'
      c.fillRect(x,y,128,1.5)
      c.fillRect(x,y,1.5,80)
      c.fillStyle='#ffffff48'
      c.fillRect(x+2,y+2,126,1)
    }
  }
  c.fillStyle='#202831aa'
  for(const x of [0,510,1020]) {
    c.fillRect(x,0,4,640)
    for(const y of [15,218,422,625]) {
      c.fillRect(x+9,y,4,4)
      c.fillRect(x-9,y,4,4)
    }
  }
  const map=new T.CanvasTexture(panel);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  return new T.MeshStandardMaterial({map,roughness:.37,emissive:0x6c6560,emissiveMap:map,emissiveIntensity:.31})
}

type Section=[number,number][]
const within=(s:number,[a,b]:readonly [number,number])=>s>a && s<b
export const onBridge=(s:number)=>BRIDGES.some(b=>s>b.from && s<b.to)
const covered=(s:number,route:number)=>route?0:T.MathUtils.smoothstep(Math.min(s-TUNNEL[0],TUNNEL[1]-s),-2,16)
const overhead=(s:number,route:number)=>route?0:Math.max(0,...CROSSINGS.map(c=>T.MathUtils.smoothstep(12-Math.abs(s-c),0,7)))

// Extrude cross sections along a road. The limits may vary with the station.
function sweep(from:number,to:number,route:number,profiles:((s:number)=>Section|null)[],step=4) {
  const pos:number[]=[],tex:number[]=[],index:number[]=[],wet:number[]=[],place:number[]=[]
  for(const profile of profiles){
    let last=-1,count=0
    for(let s=from;s<=to+.01;s+=step){
      const at=Math.min(s,to),shape=profile(at)
      if(!shape){last=-1;continue}
      const start=pos.length/3,split=fork(at)
      const edge=!route && split && split.offset<16?1:0,under=covered(at,route),shade=overhead(at,route)
      let along=0
      for(const [j,[d,h]] of shape.entries()){
        const p=road(at===LENGTH?at-1e-6:at,d,route)
        pos.push(p.x,p.y+h,p.z)
        if(j)along+=Math.hypot(d-shape[j-1][0],h-shape[j-1][1])
        tex.push(at/5,along/5)
        wet.push(p.wet,p.snow)
        place.push(edge,under,shade)
        if(last>=0 && j && shape.length===count)
          index.push(last+j-1,last+j,start+j-1,last+j,start+j,start+j-1)
      }
      last=start
      count=shape.length
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
  g.setAttribute('wet',new T.Float32BufferAttribute(wet,2))
  g.setAttribute('place',new T.Float32BufferAttribute(place,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
// Pavement uses its lateral and station coordinates for markings.
function carriageway(from:number,to:number,route:number,limits:(s:number)=>[number,number]|null){
  const g=sweep(from,to,route,[s=>{
    const l=limits(s)
    return l?[0,1,2,3].map(k=>[l[0]+(l[1]-l[0])*k/3,0] as [number,number]):null
  }])
  const uv=g.getAttribute('uv') as T.BufferAttribute
  for(let s=from,i=0;s<=to+.01;s+=4){
    const at=Math.min(s,to),l=limits(at)
    if(l)for(let k=0;k<4;k++,i++)uv.setXY(i,l[0]+(l[1]-l[0])*k/3,at)
  }
  return g
}

export async function createHighway(scene:T.Object3D,terrain:Terrain,compressed:boolean) {
  const loader=new GLTFLoader()
  const [surface,lamp,fan,tower,catchPost]=await Promise.all([
    pavement(terrain,compressed),loader.loadAsync('/davit.glb'),loader.loadAsync('/ventilation.glb'),loader.loadAsync('/map/causeway-tower.glb'),
    loader.loadAsync('/map/rockfall-post.glb')
  ])
  const steel=new T.MeshStandardMaterial({color:0x8d9496,roughness:.42,metalness:.72})
  const paintedSteel=new T.MeshStandardMaterial({color:0x7d929c,roughness:.5,metalness:.3})
  const cable=new T.MeshStandardMaterial({color:0x9aa5a9,roughness:.5,metalness:.4})
  const enamel=wallPanels(surface.panel)
  const lit=new T.MeshBasicMaterial({color:new T.Color(4,3.6,2.9)})
  const amber=new T.MeshBasicMaterial({color:new T.Color(1.7,.54,.04)})
  const black=new T.MeshStandardMaterial({color:0x131a21,roughness:.66})
  const yellow=new T.MeshStandardMaterial({color:0xe0a010,roughness:.55})
  const orange=new T.MeshStandardMaterial({color:0xb3431a})
  const clear=new T.MeshBasicMaterial({color:new T.Color(.1,4,1.45)})

  // Road sections, culled as a unit by distance from the player.
  interface Piece {x:number,z:number,group:T.Group,reach:number}
  const pieces:Piece[]=[]
  function piece(s:number,route:number,reach:number,parts:[T.BufferGeometry,T.Material,number,boolean][]){
    const group=new T.Group(),p=road(s,0,route)
    for(const [g,mat,order,casts] of parts){
      if(!g.index?.count)continue
      const mesh=new T.Mesh(g,mat)
      mesh.receiveShadow=true
      mesh.castShadow=casts
      mesh.renderOrder=order
      group.add(mesh)
    }
    pieces.push({x:p.x,z:p.z,group,reach})
    scene.add(group)
  }
  // Concrete barrier with a steel rail on top, and a plain guardrail for the
  // two scenic roads. `side` is +1 on the right of the travelled way.
  const wall=(d:number,side:number):Section=>[[d,-.15],[d,.2],[d+.26*side,.52],[d+.33*side,.84],[d+.75*side,.84],[d+.75*side,-1.3]]
  const rail=(d:number,side:number):Section=>[[d+.52*side,1.12],[d+.44*side,1.2],[d+.52*side,1.28],[d+.6*side,1.2],[d+.52*side,1.12]]
  const guard=(d:number,side:number):Section=>{
    // Fold the W-beam towards traffic on both shoulders. Duplicate the bends
    // so the upper flanges catch the sky independently of the lower ones.
    const folds:Section=[[.31,.42],[.18,.49],[.18,.52],[.27,.60],[.18,.68],[.18,.71],[.31,.78],[.36,.78],[.36,.42]]
    const profile:Section=[]
    for(const [i,[offset,h]] of folds.entries()){
      const point:[number,number]=[d+offset*side,h]
      profile.push(point)
      if(i>0 && i<folds.length-1)profile.push(point)
    }
    return side<0?profile.reverse():profile
  }
  // Where there is something to see, a low kerb and open rails replace the wall.
  const open=(s:number,route=0)=>route===2 || !route && (onBridge(s) || s<station('westBridge') || s>28900 ||
    s>station('island')-60 && s<station('eastBridge') || s>station('cliff')-500 && s<TUNNEL[0]-60)
  const kerb=(d:number,side:number):Section=>[[d,-.15],[d,.24],[d+.12*side,.34],[d+.75*side,.34],[d+.75*side,-1.3]]
  const bar=(h:number,r=.055)=>(d:number,side:number):Section=>[[d+.46*side,h-r],[d+.46*side-r,h],[d+.46*side,h+r],[d+.46*side+r,h],[d+.46*side,h-r]]
  const edgeWall=(s:number,d:number,side:number,route=0)=>open(s,route)?kerb(d,side):wall(d,side)
  const rails=[bar(.56,.035),bar(.8,.035),bar(1.04,.035)]
  const nose=(s:number,i:number)=>s>=noses[i].exit && s<=noses[i].merge
  const openRight=(s:number)=>{const f=fork(s);return !!f && !nose(s,f.route-1)}
  const SPAN=1200
  for(let s=0;s<LENGTH;s+=SPAN){
    const to=Math.min(LENGTH,s+SPAN)
    const deck=(q:number):Section=>[[-16.2,.84],[-16.2,-1.5],[-13,-2.1],[13,-2.1],[16.2,-1.5],[16.2,.3]]
    piece(s+SPAN/2,0,3600,[[carriageway(s,to,0,()=>[-15.65,15.65]),surface.mat,-1,false]])
    piece(s+SPAN/2,0,2300,[
      [sweep(s,to,0,[
        ()=>[[-1,-.1],[-1,.2],[-.68,.52],[-.42,.86],[.42,.86],[.68,.52],[1,.2],[1,-.1]],
        q=>edgeWall(q,-15.4,-1).reverse() as Section,q=>openRight(q)?null:edgeWall(q,15.4,1),deck]),surface.divider,-2,true],
      [sweep(s,to,0,[()=>rail(-15.4,-1),q=>openRight(q)?null:rail(15.4,1),...rails.flatMap(r=>[
        (q:number)=>open(q)?r(-15.4,-1):null,(q:number)=>open(q) && !openRight(q)?r(15.4,1):null])],8),steel,-2,true]
    ])
  }
  for(const [i,alt] of ROUTES.entries()){
    const route=i+1,scenic=alt.name!=='Harbor Front'
    // Beside the loop only the part beyond its own pavement is added.
    const limits=(s:number):[number,number]|null=>{
      const f=fork(s),left=f && f.route===route?Math.max(.35,15.62-f.offset):.35
      return left<15.64?[left,15.65]:null
    }
    for(let s=alt.from;s<alt.to;s+=SPAN){
      const to=Math.min(alt.to,s+SPAN),inner=(q:number)=>nose(q,i)
      piece((s+to)/2,route,3600,[[carriageway(s,to,route,limits),surface.mat,-1,false]])
      const under=(q:number):Section|null=>{
        const l=limits(q)
        return l?[[Math.max(l[0]-.2,.05),-.12],[Math.max(l[0]-.2,.05),-1.5],[15.4,-1.5],[16.2,-1.2],[16.2,.2]]:null
      }
      const steelParts=scenic?[(q:number)=>inner(q)?guard(1,-1):null,()=>guard(15.4,1)]
        :[(q:number)=>inner(q)?rail(1,-1):null,()=>rail(15.4,1),...rails.flatMap(r=>[(q:number)=>inner(q)?r(1,-1):null,()=>r(15.4,1)])]
      piece((s+to)/2,route,2300,[
        [sweep(s,to,route,scenic?[under]:[(q:number)=>inner(q)?edgeWall(q,1,-1,route).reverse() as Section:null,(q:number)=>edgeWall(q,15.4,1,route),under]),surface.divider,-2,true],
        [sweep(s,to,route,steelParts,scenic?4:8),steel,-2,true]
      ])
      if(alt.name==='Alpine Pass'){
        // Ploughed banks: lumpy ridges behind both rails and thin drifts inside.
        const lump=(q:number,k:number)=>.62+.3*Math.sin(q*.083+k)+.22*Math.sin(q*.31+k*2.3)+.13*Math.sin(q*.93+k*5)
        const bank=(k:number,d:number,side:number)=>(q:number):Section|null=>{
          const depth=road(q,0,route).snow
          if(depth<.12 || (side<0 && !inner(q)))return null
          const h=lump(q,k)*Math.min(1,depth*1.5)
          const line:Section=[[d-.55*side,-.03],[d-.1*side,.13*h],[d+.55*side,.55*h],[d+1.3*side,.98*h],[d+2.3*side,.86*h],[d+3.6*side,.3*h-.2],[d+4.4*side,-1.1]]
          return side<0?line.reverse():line
        }
        piece((s+to)/2,route,1500,[[sweep(s,to,route,[bank(1,1,-1),bank(4,15.4,1)],3),surface.snow,1,true]])
      }
    }
  }

  // Repeated objects, instanced in cells so each camera skips distant ones.
  const lines=new Map<T.Material,T.Matrix4[]>(),unit=new T.BoxGeometry(),m=new T.Object3D()
  function pose(s:number,d:number,h:number,w=1,b=1,l=1,route=0,level=false) {
    const r=road(s,d,route)
    m.position.set(r.x,r.y+h,r.z)
    m.rotation.set(level?0:-Math.atan(r.grade),r.yaw,level?0:r.bank,'YXZ')
    m.scale.set(w,b,l);m.updateMatrix()
    return m.matrix.clone()
  }
  function box(mat:T.Material,s:number,d:number,h:number,w:number,b:number,l:number,route=0,level=false) {
    if(!lines.has(mat))lines.set(mat,[])
    lines.get(mat)!.push(pose(s,d,h,w,b,l,route,level))
  }
  function batch(geo:T.BufferGeometry,mat:T.Material,transforms:T.Matrix4[],reach=1600,detail=false) {
    const cells=new Map<string,T.Matrix4[]>()
    for(const matrix of transforms){
      const e=matrix.elements,key=Math.floor(e[12]/900)+','+Math.floor(e[14]/900)
      if(!cells.has(key))cells.set(key,[])
      cells.get(key)!.push(matrix)
    }
    for(const [key,items] of cells){
      const mesh=new T.InstancedMesh(geo,mat,items.length)
      items.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix))
      const plain=mat===amber || mat===clear || mat===lit || mat===enamel
      mesh.castShadow=!plain && !detail
      mesh.receiveShadow=!plain
      if(detail || mat===amber || mat===clear || mat===orange)mesh.layers.set(3)
      mesh.computeBoundingSphere()
      const [i,j]=key.split(',').map(Number),group=new T.Group()
      group.add(mesh)
      pieces.push({x:(i+.5)*900,z:(j+.5)*900,group,reach:reach+600})
      scene.add(group)
    }
  }
  const poles=outdoorLampStations.map(s=>pose(s,0,.84))
  for(const {geometry,material} of bakeParts(lamp.scene)){
    if(material.name==='luminaire')surface.lamps.push(material as T.MeshStandardMaterial)
    batch(geometry,material,poles,1800)
  }
  // Diamond wire panels follow the ground independently of the road bank.
  // Repeat a small tile rather than modelling thousands of individual wires.
  const wire=document.createElement('canvas')
  wire.width=wire.height=128
  const pen=wire.getContext('2d')!
  pen.strokeStyle='#fff';pen.lineWidth=2
  for(let x=-128;x<=256;x+=32){
    pen.moveTo(x,0);pen.lineTo(x+128,128)
    pen.moveTo(x,0);pen.lineTo(x-128,128)
  }
  pen.stroke()
  const net=new T.CanvasTexture(wire)
  net.wrapS=net.wrapT=T.RepeatWrapping
  net.anisotropy=4
  const meshWire=new T.MeshStandardMaterial({color:0x667273,map:net,side:T.DoubleSide,
    transparent:true,depthWrite:false,roughness:.75})
  const posts:T.Matrix4[]=[]
  for(const [start,end,side] of [[-480,3180,-1],[22500,25500,1]]){
    for(let s=start;s<end;s+=60){
      const face=road(s+30,side*56)
      if(terrain.height(face.x,face.z)-face.y<23)continue
      const pos:number[]=[],uv:number[]=[],indices:number[]=[]
      for(let k=0;k<=10;k++){
        const at=s+k*6,p=road(at,side*21)
        const y=terrain.height(p.x,p.z)
        // Adjacent panels share the last support of the preceding run.
        const post=pose(at,side*21,y-p.y,1,1,1,0,true)
        if(side>0)post.multiply(new T.Matrix4().makeRotationY(Math.PI))
        if(k || !posts.length || !posts.at(-1)!.equals(post))posts.push(post)
        const i=k*2
        pos.push(p.x,y+.33,p.z,p.x,y+3.35,p.z)
        uv.push(k*6,0,k*6,3)
        if(k)indices.push(i-2,i-1,i,i-1,i+1,i)
      }
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      g.setIndex(indices)
      g.computeVertexNormals()
      piece(s+30,0,400,[[g,meshWire,1,false]])
    }
  }
  for(const {geometry,material} of bakeParts(catchPost.scene))batch(geometry,material,posts,580)

  // Rail posts, reflectors and the piers under raised road.
  function roadside(route:number,from:number,to:number){
    const alt=ROUTES[route-1],scenic=alt && alt.name!=='Harbor Front',index=route-1
    for(let s=from;s<to;s+=4){
      const sides=alt?[[1,-1],[15.4,1]]:[[-15.4,-1],[15.4,1]]
      for(const [d,side] of sides){
        if(alt?side<0 && !nose(s,index):side>0 && openRight(s))continue
        if(scenic){
          box(steel,s,d+.45*side,.28,.14,1.05,.12,route)
          box(steel,s,d+.218*side,.60,.095,.046,.048,route)
          if(s%16<4)box(amber,s,d+.17*side,.6,.08,.09,.16,route)
        }else{
          if(open(s,route))box(steel,s,d+.5*side,.74,.07,.92,.13,route)
          else box(steel,s,d+.52*side,1,.09,.36,.11,route)
          if(s%24<4)box(amber,s,d+(open(s,route)?.4:.3)*side,open(s,route)?.4:.74,.07,.1,.2,route)
        }
      }
      if(!alt && s%24<4)for(const side of [-1,1])box(amber,s,side*.62,.62,.06,.1,.2)
    }
    for(let s=from+20;s<to;s+=44){
      const f=fork(s)
      if(!alt && (within(s,TUNNEL) || onBridge(s)))continue
      if(alt && f && f.offset<22)continue
      const columns=alt?[8.2]:[-8.2,8.2]
      for(const d of columns){
        const p=road(s,d,route),drop=p.y-2-terrain.height(p.x,p.z)
        if(drop<5)continue
        box(surface.barrier,s,d,-2-drop/2-1,2.6,drop+2,2.6,route,true)
        box(surface.barrier,s,d,-2.6,alt?12.5:13,1.5,3.2,route)
      }
    }
  }
  roadside(0,0,LENGTH)
  for(const [i,alt] of ROUTES.entries())roadside(i+1,alt.from,alt.to)

  // A line of timber power poles follows the open country road.
  const timber=new T.MeshStandardMaterial({color:0x5b4a3a,roughness:.95}),wireMaterial=new T.MeshStandardMaterial({color:0x15171a,roughness:.6})
  let previous:T.Vector3[]|null=null
  const strands:T.Matrix4[]=[],from=new T.Vector3(),to=new T.Vector3(),span=new T.Object3D()
  for(let s=40;s<LENGTH;s+=46){
    const p=road(s,-31),y=terrain.height(p.x,p.z)
    if(y<2.5 || y>p.y+9 || y<p.y-14 || onBridge(s) || s>TUNNEL[0]-90 && s<TUNNEL[1]+90 || terrain.sample(terrain.extra,0,p.x,p.z)>.12 || terrain.sample(terrain.ground,3,p.x,p.z)<.5){previous=null;continue}
    const h=y-p.y
    box(timber,s,-31,h+5.2,.26,11.4,.26,0,true)
    box(timber,s,-31,h+9.9,2.5,.13,.15,0,true)
    box(timber,s,-31,h+8.7,1.9,.12,.14,0,true)
    const tops=[[-1.1,10.2],[0,11],[1.1,10.2],[-.8,8.95],[.8,8.95]].map(([a,b])=>{const q=road(s,-31+a);return new T.Vector3(q.x,y+b,q.z)})
    for(const [a,b] of [[-1.1,10.05],[1.1,10.05],[-.8,8.85],[.8,8.85]])box(steel,s,-31+a,h+b,.09,.2,.09,0,true)
    if(previous)for(const [k,end] of tops.entries())for(let j=0;j<6;j++){
      const start=previous[k],hang=(t:number,v:T.Vector3)=>{v.lerpVectors(start,end,t);v.y-=t*(1-t)*4.6;return v}
      hang(j/6,from);hang((j+1)/6,to)
      span.position.lerpVectors(from,to,.5);span.lookAt(to);span.scale.set(.045,.045,from.distanceTo(to));span.updateMatrix()
      strands.push(span.matrix.clone())
    }
    previous=tops
  }
  batch(unit,wireMaterial,strands,120,true)

  // Crash cushions where the pavement divides.
  for(const [i,{exit}] of noses.entries()){
    const f=fork(exit+14)!,mid=(15.9+f.offset)/2
    for(let k=0;k<7;k++)box(k%2?black:yellow,exit+7+k*1.1,mid+.25,.5,1.1,1.05,1)
    box(yellow,exit+5.6,mid+.25,.75,1.35,1.4,.14)
    for(let k=0;k<4;k++)box(black,exit+5.5,mid+.25,.28+k*.36,1.25,.14,.05)
    const back=noses[i].merge
    box(yellow,back-6,(15.9+fork(back-6)!.offset)/2,.55,.9,1.1,2)
  }

  // Long Cliff Tunnel.
  const [start,end]=TUNNEL
  const shell=new T.Mesh(sweep(start,end,0,[
    ()=>[[-16.5,-1],[-16.5,8.8],[16.5,8.8],[16.5,-1]],
    ()=>[[15.8,-.4],[15.8,6.9],[14.8,7.95],[-14.8,7.95],[-15.8,6.9],[-15.8,-.4]],
    ()=>[[-.66,0],[-.66,8],[.66,8],[.66,0]]
  ]),surface.barrier)
  shell.receiveShadow=shell.castShadow=true
  scene.add(shell)
  for(let s=start;s<end;s+=5)for(const dir of [-1,1]){
    box(enamel,s,dir*15.61,2.66,.14,3.46,4.93)
    box(amber,s,dir*15.48,1.56,.14,.13,4.96)
    box(steel,s,dir*8.7,7.61,.46,.35,5.1)
    box(steel,s,dir*15.56,4.53,.23,.21,5.03)
    box(steel,s,dir*15.56,5.04,.21,.17,5.03)
    box(enamel,s,dir*.79,2.4,.15,2.85,4.93)
    if((s-start)%25===0)box(orange,s,dir*15.47,2.78,.13,.95,.6)
  }
  for(const s of tunnelLampStations)for(const dir of [-1,1]){
    for(const d of [3.6,12.6])box(lit,s,d*dir,7.6,.28,.13,4.75)
    box(steel,s,dir*8,7.81,14,.22,.16)
  }
  const fans:T.Matrix4[]=[]
  for(let s=start+48;s<end;s+=84){
    for(const d of [6.3,7.95])fans.push(pose(s,d,7.06))
    box(steel,s,15.37,2.27,.2,2.86,2.46)
    box(black,s,15.12,2.12,.1,2.6,1.23)
    box(clear,s,15.11,3.35,.16,.17,1.22)
  }
  for(const {geometry,material} of bakeParts(fan.scene))batch(geometry,material,fans,700,true)
  for(let s=start+1;s<end;s+=168){
    box(steel,s,8,7.43,15.9,.32,.3)
    for(const lane of LANES){
      box(black,s,lane,6.69,1.54,1.42,.24)
      box(clear,s-.14,lane,6.78,.13,.79,.055)
    }
  }
  for(const s of TUNNEL){
    // Portal: a stone-faced arch wall standing in the hillside.
    box(surface.bridgeMaterial,s,0,11.6,52,7.4,2.2)
    for(const d of [-21.5,21.5])box(surface.bridgeMaterial,s,d,4.2,9,8.4,2.2)
    box(surface.barrier,s,0,8.45,34,1.1,2.8)
    for(const d of [-16.6,0,16.6]){
      box(surface.barrier,s,d,3.9,1.2,8.6,2.6)
      for(let j=0;j<6;j++)box(j%2?black:yellow,s-1.32,d,1.16+j*.35,1.21,.35,.06)
      for(let j=0;j<6;j++)box(j%2?black:yellow,s+1.32,d,1.16+j*.35,1.21,.35,.06)
    }
  }

  // Downtown: retaining walls and cross streets at ground level.
  const retaining=surface.barrier.clone()
  retaining.color.setHex(0xffffff).multiplyScalar(1.9)
  const trench=[CROSSINGS[0]-730,CROSSINGS.at(-1)!+730] as const
  const ground=(s:number,d:number)=>{const p=road(s,d);return Math.max(.4,20.2-p.y)}
  const wallOf=(d:number)=>(s:number):Section=>{
    const h=ground(s,d),out=Math.sign(d)
    const line:Section=[[d,-.6],[d+.35*out,h],[d+.35*out,h+.9],[d+1*out,h+.9],[d+1*out,h+.02],[d+17*out,h+.02],[d+17*out,h-3]]
    return out<0?line.reverse():line
  }
  for(let s=trench[0];s<trench[1];s+=SPAN)
    piece(s+SPAN/2,0,1600,[[sweep(s,Math.min(trench[1],s+SPAN),0,[wallOf(-18.7),wallOf(18.7)]),retaining,-2,true]])
  // Retaining wall coping, vertical drainage channels and pedestrian rails.
  // The deck edge follows the road grade while the sidewalks stay level.
  for(let s=trench[0];s<trench[1];s+=6)for(const side of [-1,1]){
    if(CROSSINGS.some(at=>Math.abs(s-at)<10))continue
    const d=side*19,h=ground(s,d)
    box(surface.bridgeMaterial,s,d,h-.08,.79,.37,6.03,0,true)
    box(steel,s,d,h+1.18,.09,.09,6.03,0,true)
    box(steel,s,d,h+.96,.07,.07,6.03,0,true)
    box(steel,s,d,h+.61,.09,1.22,.09,0,true)
    if((s-trench[0])%24===0 && h>1.5){
      box(paintedSteel,s,side*18.46,h*.5,.24,h,.25,0,true)
      for(let k=.7;k<h;k+=2.5)box(steel,s,side*18.5,k,.47,.11,.38,0,true)
    }
  }
  for(const s of CROSSINGS){
    const h=ground(s,0)
    box(surface.bridgeMaterial,s,0,h-.7,44,1.5,15,0,true)
    for(const offset of [-7.2,7.2]){
      box(surface.barrier,s+offset,0,h+.45,44,.95,.4,0,true)
      box(steel,s+offset,0,h+1.15,44,.09,.09,0,true)
      box(steel,s+offset*.9,0,h-1.7,40,.75,.45,0,true)
    }
    box(surface.barrier,s,0,(h-1.4)/2,1.1,h-1.4,11)
  }

  // Suspension bridges. The main cables hang in parabolas between the towers.
  const towers:T.Matrix4[]=[],hangers:T.Matrix4[]=[]
  for(const {from,to} of BRIDGES){
    const a=from+(to-from)*.22,b=to-(to-from)*.22,top=79.5
    for(const s of [a,b])towers.push(pose(s,0,0,1,1,1,0,true).multiply(new T.Matrix4().makeRotationY(-Math.PI/2)))
    const cableHeight=(s:number)=>{
      if(s<a)return 1.4+(top-1.4)*((s-from)/(a-from))**1.35
      if(s>b)return 1.4+(top-1.4)*((to-s)/(to-b))**1.35
      const t=(s-(a+b)/2)/((b-a)/2)
      const chord=road(a).y+(road(b).y-road(a).y)*(s-a)/(b-a)-road(s).y
      return 4.5+(top-4.5+chord)*t*t+chord*(1-t*t)*.2
    }
    for(const side of [-1,1]){
      const d=side*19.6
      // Pin the cable to both saddles and every hanger. Sampling a spline by
      // arc length can otherwise round off the crests and miss the clamps.
      const stations=[from,a,b,to]
      for(let s=from+24;s<to-18;s+=12){
        if(Math.abs(s-a)<7 || Math.abs(s-b)<7)continue
        stations.push(s)
        const h=cableHeight(s)+road(s).y-road(s,d).y
        for(const o of [-.22,.22])hangers.push(pose(s+o,d,h/2-.55,.105,h+1.1,.105,0,true))
        box(paintedSteel,s,d,h,1.02,1.04,.78,0,true)
        box(steel,s,d,h-.58,.52,.48,.72,0,true)
        box(paintedSteel,s,d,-.58,.66,1.24,.86)
        box(paintedSteel,s,side*18,-1.1,3.8,.7,.5)
      }
      const points=stations.sort((u,v)=>u-v).map(s=>{
        const p=road(s,d)
        return new T.Vector3(p.x,road(s).y+cableHeight(s),p.z)
      })
      const curve=new T.CatmullRomCurve3(points)
      curve.getPointAt=(t,target)=>curve.getPoint(t,target)
      curve.getTangentAt=(t,target)=>curve.getTangent(t,target)
      const mesh=new T.Mesh(new T.TubeGeometry(curve,(points.length-1)*3,.42,10),cable)
      mesh.castShadow=mesh.receiveShadow=true
      scene.add(mesh)
      for(const s of [from,to]){
        box(surface.bridgeMaterial,s,d,-2,6.8,9.6,13,0,true)
        box(paintedSteel,s,d,2.96,3.6,.34,5.5,0,true)
      }
    }
    // Paired steel nosings across the travel lanes at each expansion gap.
    for(const s of [from,a,b,to])for(const side of [-1,1]){
      box(black,s,side*8.2,.006,14.5,.016,.32)
      for(const offset of [-.12,.12])box(steel,s+offset,side*8.2,.015,14.5,.012,.075)
    }
    // Stiffening truss below the deck edge, and the outer walkway.
    for(let s=from;s<to;s+=6)for(const side of [-1,1]){
      box(paintedSteel,s+3,side*16.6,-4.6,.4,.45,6.1)
      box(paintedSteel,s,side*16.6,-3.2,.3,3,.3)
      lines.get(paintedSteel)!.push(pose(s+3,side*16.6,-3.2).multiply(new T.Matrix4().makeRotationX(s%12<6?1.1:-1.1)).scale(new T.Vector3(.24,.24,6.4)))
    }
    for(let s=from;s<to;s+=12)box(paintedSteel,s,0,-3.4,33,.5,.5)
  }
  for(const {geometry,material} of bakeParts(tower.scene)){
    const mesh=new T.InstancedMesh(geometry,material,towers.length)
    towers.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix))
    mesh.castShadow=mesh.receiveShadow=true
    mesh.computeBoundingSphere()
    scene.add(mesh)
  }
  batch(unit,cable,hangers,3000)

  // Overhead signs. Each branch is announced twice before its exit.
  function gantry(s:number,mat:T.Material,d=7.45,width=11.95){
    for(const at of [0,16.4]){
      for(const offset of [-.45,.45])box(steel,s+offset,at,4.8,.24,9.7,.24)
      box(steel,s,at,1.26,.74,.54,1.42)
    }
    for(const h of [6.45,8.9])for(const offset of [-.45,.45])box(steel,s+offset,8.2,h,16.6,.16,.14)
    for(let q=.25;q<16;q+=1.76)box(steel,s+.45,q,7.7,.082,2.66,.115)
    const sign=new T.Mesh(new T.PlaneGeometry(width,width*.3125),mat)
    pose(s-.64,d,7.9).decompose(sign.position,sign.quaternion,sign.scale)
    sign.rotateY(Math.PI)
    sign.castShadow=true
    ;(sign.material as T.MeshBasicMaterial).shadowSide=T.DoubleSide
    scene.add(sign)
    surface.signs.push(mat as T.MeshBasicMaterial)
  }
  const exits=[['Rocha Summit','Lighthouse  ·  Scenic Route'],['Harbor Front','Port  ·  Container Terminal'],['Alpine Pass','Route 9  ·  Snow Zone']]
  for(const [i,alt] of ROUTES.entries()){
    gantry(alt.from-620,board(exits[i][0],exits[i][1],['EXIT 5','EXIT 12','EXIT 18'][i],'NEXT EXIT  ·  600 m'))
    gantry(alt.from+18,board(exits[i][0],exits[i][1],['EXIT 5','EXIT 12','EXIT 18'][i],'EXIT  ·  KEEP RIGHT'))
  }
  for(const [s,a,b] of [[420,'Pacific Expressway','Isla de la Rocha   /   Metro Center'],[station('westBridge')-260,'Island Causeway','Isla de la Rocha'],
    [7600,'Metro Center','Rocha Strait Bridge'],[station('downtown')-420,'Downtown','Port   /   Tuning District'],[16400,'Riverside','Long Cliff   /   Alpine Pass'],
    [21600,'Long Cliff','North Coast'],[TUNNEL[0]-280,'Long Cliff Tunnel','North Coast'],[28000,'Pacific Expressway','Isla de la Rocha']] as const)
    gantry(s,board(a,b,'RT 33'))

  // Yellow bend markers on the outside of the tight alpine corners.
  const chevron=document.createElement('canvas')
  chevron.width=128;chevron.height=160
  const c=chevron.getContext('2d')!
  c.fillStyle='#f3b712';c.fillRect(0,0,128,160)
  c.fillStyle='#16140c';c.beginPath()
  c.moveTo(30,14);c.lineTo(68,14);c.lineTo(108,80);c.lineTo(68,146);c.lineTo(30,146);c.lineTo(70,80);c.fill()
  const arrow=new T.CanvasTexture(chevron)
  arrow.colorSpace=T.SRGBColorSpace
  const marker=new T.MeshStandardMaterial({map:arrow,roughness:.5,side:T.DoubleSide}),left:T.Matrix4[]=[],right:T.Matrix4[]=[]
  for(const route of [1,3]){
    const alt=ROUTES[route-1]
    for(let s=alt.from+420;s<alt.to-420;s+=26){
      const {curvature}=road(s,0,route)
      if(Math.abs(curvature)<.00165)continue
      const outer=curvature>0?17.1:-.7
      box(steel,s,outer,.9,.07,2,.07,route)
      ;(curvature>0?left:right).push(pose(s-.06,outer,1.75,.78,.98,1,route).multiply(new T.Matrix4().makeRotationY(Math.PI)))
    }
  }
  const card=new T.PlaneGeometry(),mirrored=card.clone(),flip=mirrored.getAttribute('uv')
  for(let i=0;i<flip.count;i++)flip.setX(i,1-flip.getX(i))
  // Keep the signs outside the shoulder, attached to the top of the kerb.
  for(const [kind,stations] of [['left',[98,22980]],['right',[2790,24660]],['rock',[22230,23790]]] as const){
    const faces:T.Matrix4[]=[]
    for(const at of stations){
      box(steel,at,15.95,1.57,.09,2.58,.09)
      for(const h of [2.24,2.76])box(steel,at,15.95,h,.91,.06,.08)
      faces.push(pose(at-.065,15.95,2.5,1.85,1.85,1).multiply(new T.Matrix4().makeRotationY(Math.PI)))
    }
    batch(card,warningSign(kind),faces,500)
  }
  const firstMarker=pieces.length
  batch(mirrored,marker,left,700)
  batch(card,marker,right,700)
  const bend=pieces[firstMarker],bendReach=bend?.reach
  for(const [mat,items] of lines)batch(unit,mat,items,mat===amber?700:mat===steel?1100:mat===cable || mat===paintedSteel || mat===surface.barrier || mat===surface.bridgeMaterial?3200:1500)

  // Reuse exactly three local lights for masts and crossings after dark.
  const lights=Array.from({length:3},()=>new T.PointLight(0xffffff,0,34,2))
  scene.add(...lights)
  const last=new T.Vector3(Infinity,0,0)
  return {pavement:surface.mat,setWarming(on:boolean){
    // One batch compiles the shared chevron shader for both directions.
    if(!bend)return
    bend.reach=on?Infinity:bendReach
    bend.group.children[0].frustumCulled=!on
    last.x=Infinity
  },setNight(power:number,wet:number){
    surface.setNight(power,wet)
    for(const light of lights)light.visible=power>0
  },update(p:Player,vehicle:T.Matrix4,camera:T.Vector3) {
    forEachLocalPointLamp(p.s,(slot,at,_inside,gain,bridge)=>{
      const light=lights[slot],power=p.route?0:surface.night
      if(!gain || !power){light.intensity=0;return}
      light.color.setHex(bridge?0xffdbad:0xffc48a)
      const range=bridge?26:42
      const attenuation=1-T.MathUtils.smoothstep(Math.abs(distance(at,p.s)),.54*range,range)
      light.intensity=(bridge?175:300)*gain*attenuation*power
      const path=road(at,bridge?8:4)
      // Keep the point source below the emitting lens. A light inside the
      // housing gives singular specular highlights in the HDR bloom pass.
      light.position.set(path.x,path.y+(bridge?6.5:11.35),path.z)
    })
    if(last.distanceToSquared(camera)>64){
      last.copy(camera)
      for(const {x,z,group,reach} of pieces)group.visible=(x-camera.x)**2+(z-camera.z)**2<reach*reach
    }
    surface.update(vehicle,p.flash)
  }}
}
