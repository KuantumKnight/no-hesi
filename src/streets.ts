import * as T from 'three/webgpu'
import type {Terrain} from './landscape.ts'
import {bayWidth,fork,localStops,noses,parkingBays,phase,road,ROUTES} from './road.ts'
import {avenueTrees} from './metroClearance.ts'

type Box=(material:T.Material,s:number,d:number,h:number,width:number,height:number,length:number,route:number,level?:boolean)=>void
type Pose=(s:number,d:number,h:number,w:number,b:number,l:number,route:number,level?:boolean)=>T.Matrix4
type Finishes={steel:T.Material,paintedSteel:T.Material,black:T.Material,amber:T.Material,lit:T.Material,concrete:T.Material}

// Two passes of the same turn stencil on the approach, then diagonal stripes
// inside the gore. Project each corner separately onto the banked pavement.
function wayfinding(scene:T.Object3D,paint:T.Material){
  const vertices:number[]=[],uv:number[]=[],indices:number[]=[]
  function mark(s:number,d:number,route:number,outline:number[][],triangles:number[]){
    const base=vertices.length/3,scale=road(s,d,route).scale
    for(const [x,y] of outline){
      const p=road(s+y/scale,d+x,route)
      vertices.push(p.x,p.y+.019,p.z)
      uv.push(x,y)
    }
    for(const index of triangles)indices.push(base+index)
  }
  for(const [i,r] of ROUTES.entries()){
    const {entry,from,ramp}=r
    for(const s of [from-33,from+ramp*.19]){
      mark(s,11,entry,[[-.44,-2.9],[-.08,-2.9],[-.08,.15],[-.44,.15],
        [.68,1.72],[.97,1.44],[.29,1.84],[1.39,2.69],[1.39,.93]],
        [0,1,2,0,2,3,3,2,5,3,5,4,6,8,7])
    }
    for(let s=noses[i].exit-3;s>from;s-=3.4/road(s,0,entry).scale){
      const w=fork(s,entry)!.offset-12.7
      if(w<.12)break
      mark(s,13.15,entry,[[0,0],[w,.7*w],[w,.7*w+.39],[0,.39]],[0,1,2,0,2,3])
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const lines=new T.Mesh(geometry,paint)
  lines.receiveShadow=true
  lines.layers.set(3)
  scene.add(lines)
}

// One print across both pennants. The top and bottom pockets stay on the
// arms while the centre of the fabric bows slightly out of plane.
function streetBanners(scene:T.Object3D,stations:T.Matrix4[],quay:boolean){
  if(!stations.length)return
  const sheet=document.createElement('canvas')
  sheet.width=768;sheet.height=1024
  const c=sheet.getContext('2d')!
  c.fillStyle=quay?'#075a70':'#b62935'
  c.fillRect(0,0,768,1024)
  c.fillStyle=quay?'#008e96':'#e14931'
  c.fillRect(384,0,384,1024)
  c.fillStyle='#ffdfa1'
  c.beginPath();c.arc(546,311,103,0,Math.PI*2);c.fill()
  for(let i=0;i<6;i++){
    c.strokeStyle=i<3?'#fff2dd':quay?'#63c7ca':'#ffab60'
    c.lineWidth=30
    c.beginPath()
    c.moveTo(-32,484+70*i)
    c.lineTo(195,280+70*i);c.lineTo(460,520+70*i)
    c.bezierCurveTo(553,600+70*i,711,432+70*i,820,442+70*i)
    c.stroke()
  }
  c.fillStyle='#fff7ec'
  c.font='bold 79px Arial';c.textAlign='center'
  c.fillText(quay?'NORTH':'CITY',192,959,322)
  c.fillText(quay?'QUAY':'CENTRE',576,959,322)
  const print=new T.CanvasTexture(sheet)
  print.colorSpace=T.SRGBColorSpace;print.anisotropy=4
  const cloth=new T.MeshStandardMaterial({map:print,side:T.DoubleSide,roughness:.97})
  const pos:number[]=[],uv:number[]=[],tri:number[]=[]
  for(let k=0;k<2;k++)for(let j=0;j<=5;j++)for(let i=0;i<=5;i++){
    const u=i/5,v=j/5,n=pos.length/3
    const fold=(.061+.018*Math.cos(u*10+k*4))*Math.sin(v*Math.PI)
    pos.push((k-.5)*1.08+(u-.5)*.84,(v-.5)*2.12,fold)
    uv.push((k+.006+u*.988)*.5,v)
    if(i&&j)tri.push(n-7,n-6,n,n-7,n,n-1)
  }
  const fabric=new T.BufferGeometry()
  fabric.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  fabric.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  fabric.setIndex(tri);fabric.computeVertexNormals()
  const banners=new T.InstancedMesh(fabric,cloth,stations.length)
  stations.forEach((station,i)=>banners.setMatrixAt(i,station))
  banners.receiveShadow=true
  banners.layers.set(3)
  scene.add(banners)
}

// City furniture joins the same spatial instance batches as the expressway.
// The signal lenses alone change during play, at most once per phase.
export function streets(scene:T.Object3D,box:Box,pose:Pose,terrain:Terrain,materials:Finishes){
  const {steel,paintedSteel,black,amber,lit,concrete}=materials
  // Select from the actual fixture locations, including the breaks at exits.
  // Only three lights are shared between the whole highway and this network.
  const lamps: {s:number,position:T.Vector3}[][]=Array.from({length:ROUTES.length+1},()=>[])
  function lightAt(route:number,s:number,d:number,h:number){
    const p=road(s,d,route)
    lamps[route].push({s,position:new T.Vector3(p.x,p.y+h,p.z)})
  }
  const white=new T.MeshStandardMaterial({color:0xd9d5c8,roughness:.86})
  wayfinding(scene,white)
  const asphalt=new T.MeshStandardMaterial({color:0x404144,roughness:.88})
  const fixtures=new T.MeshStandardMaterial({color:0xd4d5c6,emissive:0xffdcab,emissiveIntensity:0})
  const heads:{s:number,index:number,previous:number}[]=[]
  const lenses=new T.InstancedMesh(new T.CircleGeometry(.168,14),new T.MeshBasicMaterial(),localStops.length*9)
  const on=[new T.Color(3.9,.006,.002),new T.Color(3.5,.76,.002),new T.Color(.002,2.65,.43)]
  const off=[new T.Color(0x351818),new T.Color(0x30261a),new T.Color(0x112820)]
  for(const {route,s} of localStops){
    const scale=road(s,0,route).scale,at=(metres:number)=>s+metres/scale
    // The local right of way carries two outbound lanes and one inbound.
    // Each short service street lets local traffic enter or leave the block.
    if(route!==12){
      box(asphalt,at(12),-23.8,-.39,48.8,.76,17.9,route)
      const apron=road(at(12),-24,route)
      const depth=Math.max(2,apron.y-terrain.height(apron.x,apron.z)+6)
      box(concrete,at(12),-24,-.4-depth*.5,48,depth,17.7,route)
      for(const offset of [3.3,20.7]){
        box(concrete,at(offset),-24,.04,49,.3,.52,route)
        for(const d of [-11,-24,-37])box(steel,at(offset),d,.6,.11,1.24,.11,route)
        box(steel,at(offset),-24,1.13,26,.08,.08,route)
      }
      for(let d=-42;d<-7;d+=6)box(white,at(12),d,.008,3,.022,.14,route)
      box(white,at(12),-7,.01,.38,.02,12,route)
      // A loading entrance hides the end of the service road from the driver.
      box(concrete,at(12),-41.4,5.12,14.6,.67,18.6,route)
      for(const end of [3.4,20.6])box(concrete,at(end),-41.4,2.4,14.6,4.92,.6,route)
      box(black,at(12),-48,2.4,.6,4.9,18,route)
      box(black,at(12),-34.13,4.88,.34,.55,17.1,route)
      for(const lane of [7.9,16.1]){
        box(fixtures,at(lane),-35.8,4.7,1.15,.1,2.2,route)
        box(amber,at(lane),-33.94,4.89,.08,.13,1.2,route)
      }
    }
    for(const bar of [2.6,21.4])for(let d=1.65;d<14.6;d+=.95)
      box(white,at(bar),d,.014,.49,.024,2.35,route)
    box(white,s,9.74,.014,8.5,.024,.43,route)
    box(white,at(24),3.48,.014,3.64,.024,.43,route)
    for(const [metres,side,end] of [[19.8,15.78,6.75],[4.2,.38,4.2]]){
      const q=at(metres)
      box(paintedSteel,q,side,3.52,.19,7.12,.19,route)
      box(steel,q,side,.56,.35,1.25,.35,route)
      box(paintedSteel,q,(side+end)/2,6.98,Math.abs(end-side)+.25,.19,.19,route)
    }
    for(const d of [7.3,11,3.6]){
      const reverse=d<5,q=reverse?4.2:19.8,sign=reverse?1:-1
      box(black,at(q),d,6.13,.59,1.53,.35,route)
      box(steel,at(q),d,6.98,.12,.37,.12,route)
      heads.push({s,index:heads.length*3,previous:-1})
      for(let k=0;k<3;k++){
        const h=6.57-k*.44
        box(black,at(q+sign*.25),d,h+.19,.42,.037,.31,route)
        const m=pose(at(q+sign*.19),d,h,1,1,1,route)
        if(!reverse)m.multiply(new T.Matrix4().makeRotationY(Math.PI))
        lenses.setMatrixAt((heads.length-1)*3+k,m)
      }
    }
  }
  lenses.computeBoundingSphere()
  scene.add(lenses)
  for(const {s,d,route} of avenueTrees()){
    // A recessed base, pale stone lip and dark planting bed share batches
    // with the concrete and metalwork of the rest of the street.
    box(black,s,d,.22,.94,.14,2.36,route)
    box(concrete,s,d,.408,1.12,.30,2.54,route)
    box(black,s,d,.56,.92,.014,2.34,route)
  }
  // Spacing follows actual metres so the waterfront and city have the same
  // rhythm even when their station numbers advance at different speeds.
  for(const [i,r] of ROUTES.entries()){
    if(!r.local && i!==4 && i!==5)continue
    const banners:T.Matrix4[]=[]
    for(let s=noses[i].exit+22;s<noses[i].merge-10;s+=(r.local?33:53)/road(s,0,i+1).scale){
      const split=fork(s,i+1)
      if(split?.parent===i+1 || bayWidth(s,i+1)>0)continue
      const h=r.local?7.8:10.6,d=r.local?16.55:16.15
      box(steel,s,d,h*.5,.136,h,.136,i+1)
      box(paintedSteel,s,d,.52,.26,1.1,.26,i+1)
      box(steel,s,d-1.38,h,2.9,.122,.108,i+1)
      box(black,s,d-2.84,h,.92,.19,.43,i+1)
      box(fixtures,s,d-2.84,h-.1,.8,.058,.355,i+1)
      lightAt(i+1,s,d-2.84,h-.65)
      if((i===9 || i===10) && !localStops.some(q=>q.route===i+1 && Math.abs((q.s-s)*road(s,0,i+1).scale)<28)){
        for(const height of [4.6,6.72]){
          box(steel,s,d,height,2.03,.045,.052,i+1)
          box(paintedSteel,s,d,height,.19,.115,.19,i+1)
        }
        banners.push(pose(s,d,5.66,1,1,1,i+1).multiply(new T.Matrix4().makeRotationY(Math.PI)))
      }
    }
    streetBanners(scene,banners,i===10)
  }
  const signs:T.MeshBasicMaterial[]=[]
  for(const {route,s,name} of parkingBays){
    const scale=road(s,0,route).scale
    // Leave a full through lane between the road and the marked stalls.
    for(let i=-10;i<=10;i++){
      const q=s+i*3.1/scale
      box(white,q,26.78,.014,5.72,.024,.128,route)
      if(i===10)break
      const centre=q+1.55/scale
      box(concrete,centre,29.58,.095,.21,.19,1.82,route)
      box(amber,centre,29.44,.132,.05,.072,.38,route)
    }
    for(const delta of [-36,36]){
      const q=s+delta/scale
      box(steel,q,30.72,3.43,.15,6.9,.15,route)
      box(steel,q,29.76,6.91,2.08,.15,.14,route)
      box(fixtures,q,28.84,6.81,.92,.12,.48,route)
      lightAt(route,q,28.84,6.18)
    }
    // Accessible from either gap in the road edge line. Keep every support
    // outside the actual driving envelope, including under the garage roof.
    if(route===10){
      for(let i=-4;i<=4;i++){
        const q=s+i*7.3/scale
        box(concrete,q,30.92,2.86,.61,5.72,.67,route)
        box(steel,q,27.4,5.32,7.6,.32,.23,route)
        box(paintedSteel,q,27.4,5.59,7.85,.25,7.64,route)
        box(lit,q,25.4,5.12,.15,.064,2.68,route)
      }
    }
    const canvas=document.createElement('canvas')
    canvas.width=768;canvas.height=224
    const c=canvas.getContext('2d')!
    c.fillStyle='#153665';c.fillRect(0,0,768,224)
    c.strokeStyle='#fff';c.lineWidth=6;c.beginPath();c.roundRect(9,9,750,206,15);c.stroke()
    c.fillStyle='#fff';c.font='bold 155px Arial';c.fillText('P',37,168)
    c.fillRect(168,26,4,172)
    c.font='bold 65px Arial';c.fillText(name,202,105,527)
    c.font='bold 41px Arial';c.fillText('PARKING   ↗',206,174)
    const map=new T.CanvasTexture(canvas)
    map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
    const material=new T.MeshBasicMaterial({map})
    const sign=new T.Mesh(new T.PlaneGeometry(4.8,1.4),material)
    const q=s-88
    box(steel,q,16.32,1.96,.13,4,.13,route)
    box(paintedSteel,q,18.24,3.27,4.81,1.41,.132,route)
    pose(q-.087/road(q,0,route).scale,18.24,3.27,1,1,1,route).decompose(sign.position,sign.quaternion,sign.scale)
    sign.rotateY(Math.PI)
    scene.add(sign)
    signs.push(material)
  }
  for(const row of lamps)row.sort((a,b)=>a.s-b.s)
  return {
    lightRoad(route:number,s:number,eye:T.Vector3,lights:T.PointLight[],power:number){
      const row=lamps[route]
      let lo=0,hi=row?.length??0
      while(lo<hi){
        const mid=(lo+hi)>>1
        if(row[mid].s<s)lo=mid+1
        else hi=mid
      }
      // The third slot goes to the closer of the next two fixtures.
      const first=lo-((row?.[lo-2]?.position.distanceToSquared(eye)??Infinity)<
        (row?.[lo+1]?.position.distanceToSquared(eye)??Infinity)?2:1)
      for(let i=0;i<lights.length;i++){
        const lamp=row?.[i+first],light=lights[i]
        if(!lamp){light.intensity=0;continue}
        const gain=1-T.MathUtils.smoothstep(lamp.position.distanceToSquared(eye),18**2,44**2)
        light.position.copy(lamp.position)
        light.color.setHex(0xffe0ad)
        light.intensity=145*gain*power
      }
    },
    setNight(power:number){
      fixtures.emissiveIntensity=power*5
      for(const sign of signs)sign.color.setScalar(1-power*.34)
    },
    update(tick:number){
      for(const head of heads){
        const time=phase(head.s,tick),state=time<1560?2:time<1920?1:0
        if(state===head.previous)continue
        head.previous=state
        for(let k=0;k<3;k++)lenses.setColorAt(head.index+k,(state===k?on:off)[k])
        lenses.instanceColor!.needsUpdate=true
      }
    }
  }
}
