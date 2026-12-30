import * as T from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { CROSSINGS, distance, LANES, LENGTH, road, TUNNEL } from './road.ts'
import { pavement } from './pavement.ts'
import type { Player } from './types.ts'

function board(title:string, sub:string, lane:string) {
  const canvas=document.createElement('canvas')
  canvas.width=1536;canvas.height=480
  const c=canvas.getContext('2d')!
  c.fillStyle='#065047';c.fillRect(0,0,1536,480)
  c.lineWidth=11;c.strokeStyle='#f1f6ed'
  c.beginPath();c.roundRect(17,17,1502,446,24);c.stroke()
  c.fillStyle='#1a4070';c.fillRect(70,65,226,132)
  c.lineWidth=6;c.strokeRect(70,65,226,132)
  c.fillStyle='#fff';c.font='bold 96px Arial';c.fillText(lane,110,165)
  c.font='bold 145px Arial';c.fillText(title,339,175,1125)
  c.font='87px Arial';c.fillText(sub,346,290,1090)
  for (const x of [260,768,1276]) {
    c.beginPath();c.moveTo(x-16,321);c.lineTo(x+16,321);c.lineTo(x+16,372)
    c.lineTo(x+69,350);c.lineTo(x+69,372);c.lineTo(x,425)
    c.lineTo(x-69,372);c.lineTo(x-69,350);c.lineTo(x-16,372);c.fill()
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  return new T.MeshBasicMaterial({map,color:0xb2c6c0})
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

type Section = [number,number][]
function sweep(from:number,to:number,profiles:Section[],surface:boolean) {
  const pos:number[]=[],tex:number[]=[],indices:number[]=[], wet:number[]=[]
  for (const profile of profiles) {
    const n=profile.length
    for(let s=from;s<=to;s+=4) {
      let along=0
      for (let j=0;j<n;j++){
        const [d,h]=profile[j]
        const edge=road(s,d)
        const i=pos.length/3
        pos.push(edge.x,edge.y+h,edge.z)
        if(j) along+=Math.hypot(d-profile[j-1][0],h-profile[j-1][1])
        tex.push(surface?d:s/5,surface?s:along/5)
        wet.push(edge.wet)
        if(s>from&&j>0) indices.push(i-n-1,i-n,i, i-n-1,i,i-1)
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
  g.setAttribute('wet',new T.Float32BufferAttribute(wet,1))
  g.setIndex(indices); g.computeVertexNormals()
  return g
}

export async function createHighway(scene:T.Object3D,compressed:boolean) {
  const loader=new GLTFLoader()
  const [surface,lamp,fan,truss] = await Promise.all([
    pavement(compressed),loader.loadAsync('/davit.glb'),loader.loadAsync('/ventilation.glb'),loader.loadAsync('/rail-bridge.glb')
  ])
  const sections:{s:number,group:T.Group}[]=[]
  const profile:Section[]=[
    [[-16.2,-1.4],[-16.2,-.06],[16.2,-.06],[16.2,-1.4],[-16.2,-1.4]],
    [[-1,-.1],[-1,.21],[-.68,.57],[-.55,1.07],[.55,1.07],[.68,.57],[1,.21],[1,-.1]]
  ]
  for (const dir of [-1,1]) profile.push([[15.4*dir,-.15],[15.4*dir,.22],[15.68*dir,.57],[15.75*dir,.91],[16.2*dir,.91],[16.2*dir,-.1]])
  for(let s=0;s<LENGTH;s+=200) {
    const end=Math.min(LENGTH,s+200)
    const group = new T.Group()
    const tarmac=new T.Mesh(sweep(s,end,[[[-15.65,0],[0,0],[15.65,0]]],true),surface.mat)
    const walls=new T.Mesh(sweep(s,end,profile,false),surface.barrier)
    walls.castShadow=walls.receiveShadow=tarmac.receiveShadow=true
    walls.renderOrder=-2
    tarmac.renderOrder=-1
    group.add(walls,tarmac)
    sections.push({s:(s+end)/2,group})
    scene.add(group)
  }
  const [start,end]=TUNNEL
  const covered = new T.Mesh(sweep(start,end,[
    [[-16.5,-1],[-16.5,8.8],[16.5,8.8],[16.5,-1]],
    [[-15.8,-.4],[-15.8,6.9],[-14.8,7.95],[14.8,7.95],[15.8,6.9],[15.8,-.4]],
    [[-.66,0],[-.66,8],[.66,8],[.66,0]]
  ],false),surface.barrier)
  covered.castShadow=covered.receiveShadow=true
  scene.add(covered)
  const steel=new T.MeshStandardMaterial({color:0x686f71,roughness:.52,metalness:.62})
  const enamel=wallPanels(surface.panel)
  const lit=new T.MeshBasicMaterial({color:new T.Color(4,3.6,2.9)})
  const amber=new T.MeshBasicMaterial({color:new T.Color(1.7,.54,.04)})
  const black=new T.MeshStandardMaterial({color:0x131a21,roughness:.66})
  const orange=new T.MeshStandardMaterial({color:0xb3431a})
  const clear=new T.MeshBasicMaterial({color:new T.Color(.1,4,1.45)})
  const lines=new Map<T.Material,T.Matrix4[]>()
  const unit=new T.BoxGeometry()
  const m = new T.Object3D()
  function pose(s:number,d:number,h:number,w=1,b=1,l=1) {
    const r=road(s,d)
    m.position.set(r.x,r.y+h,r.z)
    m.rotation.set(-Math.atan(r.grade),r.yaw,r.bank,'YXZ')
    m.scale.set(w,b,l);m.updateMatrix()
    return m.matrix.clone()
  }
  function box(mat:T.Material,s:number,d:number,h:number,w:number,b:number,l:number) {
    if(!lines.has(mat)) lines.set(mat,[])
    lines.get(mat)!.push(pose(s,d,h,w,b,l))
  }
  function batch(geo:T.BufferGeometry,mat:T.Material,transforms:T.Matrix4[]) {
    // Spatially split the longest batches so the mirror and forward camera can
    // discard whole groups of guardrails and luminaires independently.
    const cells=new Map<string,T.Matrix4[]>()
    for(const matrix of transforms){
      const e=matrix.elements
      const key=transforms.length<100?'all':Math.floor(e[12]/640)+','+Math.floor(e[14]/640)
      if(!cells.has(key))cells.set(key,[])
      cells.get(key)!.push(matrix)
    }
    for(const items of cells.values()){
      const mesh=new T.InstancedMesh(geo,mat,items.length)
      items.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix))
      // Skip emissive strips, reflectors and decorative tunnel panels.
      mesh.castShadow=mat===steel || mat===black || mat===surface.bridgeMaterial ||
        mat===surface.barrier || geo!==unit
      mesh.receiveShadow=mat===surface.bridgeMaterial || mat===steel
      mesh.computeBoundingSphere()
      scene.add(mesh)
    }
  }
  // The same station list drives the fixture meshes and their light pools.
  // Keep world positions fixed when moving a light slot across the portal.
  const fixtures:{position:T.Vector3,s:number,range:number,intensity:number,color:number,overcast:number}[]=[]
  function fixture(s:number,d:number,h:number,range:number,intensity:number,color:number,overcast=intensity){
    const {x,y,z}=road(s,d)
    fixtures.push({position:new T.Vector3(x,y+h,z),s,range,intensity,color,overcast})
  }
  const poles:T.Matrix4[]=[]
  for(let s=0;s<LENGTH;s+=50) {
    const h=road(s).y
    for(const sign of [-1,1]){
      box(surface.barrier,s,sign*9,-h*.5-1,2.25,h-2,2.1)
      box(surface.barrier,s,sign*8,-2.1,14,1.65,2.75)
    }
    if ((s+18>=start && s+18<end) || CROSSINGS.some(x=>Math.abs(s+18-x)<9)) continue
    poles.push(pose(s+18,0,1.03))
    fixture(s+18,4,12.6,42,315,0xffbb79,135)
  }
  lamp.scene.updateMatrixWorld()
  lamp.scene.traverse(obj=>{
    if(!(obj instanceof T.Mesh))return
    const mat=obj.material as T.MeshStandardMaterial
    if(mat.name==='luminaire') mat.emissiveIntensity=8
    batch(obj.geometry,mat,poles.map(p=>p.clone().multiply(obj.matrixWorld)))
  })
  const fans:T.Matrix4[]=[]
  for(let s=start+48;s<end;s+=84){
    for(const d of [6.3,7.95]) fans.push(pose(s,d,7.06))
    box(steel,s,15.37,2.27,.2,2.86,2.46)
    box(orange,s,15.22,2.17,.12,2.78,2.1)
    box(black,s,15.12,2.12,.1,2.6,1.23)
    box(clear,s,15.11,3.35,.16,.17,1.22)
    box(lit,s,15.05,2.35,.08,.4,.52)
  }
  fan.scene.updateMatrixWorld()
  fan.scene.traverse(obj=>{
    if(obj instanceof T.Mesh)batch(obj.geometry,obj.material,fans.map(p=>p.clone().multiply(obj.matrixWorld)))
  })
  // Lane indicators mounted to the portal, repeated at the escape bays.
  for(let s=start+1;s<end;s+=168){
    box(steel,s,8,7.43,15.9,.32,.3)
    for(const lane of LANES){
      box(black,s,lane,6.69,1.54,1.42,.24)
      box(clear,s-.14,lane,6.78,.13,.79,.055)
      for (const dir of [-1,1]){
        lines.get(clear)!.push(pose(s-.14,lane+dir*.19,6.52)
          .multiply(new T.Matrix4().makeRotationZ(dir*Math.PI*.25))
          .scale(new T.Vector3(.13,.61,.055)))
      }
    }
  }
  const railSpans=[645,3310,5880]
  truss.scene.updateMatrixWorld()
  truss.scene.traverse(obj=>{
    if(obj instanceof T.Mesh)batch(obj.geometry,obj.material,railSpans.map(s=>pose(s,0,10.31).multiply(obj.matrixWorld)))
  })
  // Cross streets over the elevated inner ring.
  for(const s of CROSSINGS){
    box(surface.bridgeMaterial,s,0,9.6,127,1.42,13.5)
    for(const offset of [-6,6]){
      box(steel,s+offset,0,8.66,128,.53,.4)
      box(surface.bridgeMaterial,s+offset,0,10.8,127,1,.56)
      box(steel,s+offset,0,11.49,127,.14,.12)
    }
    for(const d of [-44,-19,19,44]){
      box(surface.bridgeMaterial,s,d,-6,2.66,30,9.8)
      box(steel,s,d,8.25,6.9,1.06,12.5)
    }
    fixture(s,8,8.36,26,175,0xffdbad)
    for(const d of [-12,-4,4,12])box(lit,s,d,8.75,.22,.12,4.8)
  }
  for(const dir of [-1,1]) {
    for (let s=0;s<LENGTH;s+=5) {
      const inTunnel = s>=start && s<end
      if (!inTunnel) {
        box(steel,s,dir*16,1.19,.105,.62,.12)
        box(steel,s,dir*16,1.49,.17,.105,5.02)
        box(steel,s,dir*16,1.18,.1,.065,5.02)
      } else {
        box(enamel,s,dir*15.61,2.66,.14,3.46,4.93)
        box(amber,s,dir*15.48,1.56,.14,.13,4.96)
        box(steel,s,dir*8.7,7.61,.46,.35,5.1)
        box(steel,s,dir*15.56,4.53,.23,.21,5.03)
        box(steel,s,dir*15.56,5.04,.21,.17,5.03)
        box(steel,s,dir*.82,4.9,.23,.18,5.03)
        box(steel,s,dir*.82,5.21,.21,.14,5.03)
        box(enamel,s,dir*.79,2.4,.15,2.85,4.93)
        box(amber,s,dir*.9,1.55,.14,.13,4.93)
        if (s%25===0) box(orange,s,dir*15.47,2.78,.13,.95,.6)
      }
      if(s%15===0) {
        box(amber,s,dir*.82,.63,.08,.118,.55)
        box(lit,s,dir*15.66,.73,.085,.17,.295)
      }
    }
    for(let s=start+5;s<end;s+=12.5) {
      if(dir>0)fixture(s,8.1,7.2,18.75,200,0xffd5a0)
      for (const d of [3.6,12.6]) box(lit,s,d*dir,7.6,.28,.13,4.75)
      box(steel,s,dir*8,7.81,14,.22,.16)
    }
  }
  // Full-depth portal fascia and protected service walkways.
  for (const s of TUNNEL) {
    box(surface.barrier,s,0,8.3,33.8,1.02,1.5)
    for(const d of [-16.48,0,16.48]){
      box(surface.barrier,s,d,3.9,1.1,8.6,1.1)
      for(let j=0;j<6;j++)box(j%2?black:amber,s-.56,d,1.16+j*.35,1.11,.35,.09)
    }
  }
  // Amber matrix advisories over the wet approach and the tunnel descent.
  for (const [s,top,bottom] of [
    [448,'WET ROAD','REDUCE SPEED'], [1810,'TUNNEL AHEAD','LIGHTS ON'],[4730,'SOUTH BASIN','WET ROAD']
  ] as const) {
    for(const d of [0,16]) {
      box(steel,s,d,4.14,.31,8.3,.38)
      box(steel,s,d,1.32,.66,.64,.74)
    }
    for(const height of [6.6,8.12])box(steel,s,8,height,16,.175,.21)
    for(let i=0;i<16;i++){
      const flip=i%2?1:-1
      lines.get(steel)!.push(pose(s,i+.5,7.36).multiply(new T.Matrix4().makeRotationZ(flip*.58))
        .scale(new T.Vector3(.082,1.8,.11)))
    }
    box(black,s-.22,7.5,7.37,7.28,2.14,.32)
    const canvas=document.createElement('canvas')
    canvas.width=1024;canvas.height=272
    const c=canvas.getContext('2d')!
    c.fillStyle='#0b0c0e';c.fillRect(0,0,1024,272)
    c.font='bold 110px monospace';c.textAlign='center'
    c.fillStyle='#ffa238';c.fillText(top,512,111);c.fillText(bottom,512,241)
    c.fillStyle='#080b0db0'
    for(let x=0;x<1024;x+=7)c.fillRect(x,0,1,272)
    for(let y=0;y<272;y+=7)c.fillRect(0,y,1024,1)
    const map=new T.CanvasTexture(canvas)
    map.colorSpace=T.SRGBColorSpace
    const sign=new T.Mesh(new T.PlaneGeometry(6.94,1.85),new T.MeshBasicMaterial({map,color:new T.Color(2.2,2.2,2.2)}))
    pose(s-.39,7.5,7.37).decompose(sign.position,sign.quaternion,sign.scale)
    sign.rotateY(Math.PI)
    sign.material.shadowSide=T.DoubleSide
    sign.castShadow=true
    scene.add(sign)
  }
  const signMats = [
    board('North Quay','Port Meridian   /   Terminal  3','A6'),
    board('Breakwater','West Terminal   /   Docks','A6'),
    board('Signal Hill','Meridian Central','A6'),
    board('South Basin','Freight Terminal   /   Quay','A6')
  ]
  for (const [s,i] of [[174,0],[1020,1],[1920,1],[2980,2],[3830,2],[4650,3],[5420,3],[6300,0]]) {
    for(const d of [0,15.93]) {
      for(const offset of [-.45,.45]) box(steel,s+offset,d,4.8,.24,9.7,.24)
      box(steel,s,d,1.26,.74,.54,1.42)
    }
    for(const h of [6.45,8.9]) {
      for(const offset of [-.45,.45]) box(steel,s+offset,8,h,16.2,.16,.14)
    }
    for(let d=.25;d<16;d+=.88) box(steel,s+.45,d,7.7,.082,2.66,.115)
    box(steel,s,7.45,5.84,12.1,.13,1.7)
    const sign=new T.Mesh(new T.PlaneGeometry(11.95,3.74),signMats[i])
    pose(s-.64,7.45,7.9).decompose(sign.position,sign.quaternion,sign.scale)
    sign.rotateY(Math.PI)
    sign.material.shadowSide=T.DoubleSide
    sign.castShadow=true
    scene.add(sign)
    for (const d of [3.5,7.45,11.4]) box(lit,s-1.1,d,5.99,1.32,.065,.24)
  }
  for(const [mat,items] of lines) batch(unit,mat,items)
  // Three overlapping pools cover the median, crossing and tunnel spacings.
  // A fixture fades to zero before its slot is recycled.
  const lights=Array.from({length:3},()=>new T.PointLight(0xffffff,0,34,2))
  scene.add(...lights)
  return { pavement:surface.mat, update(p:Player,cloudy:boolean) {
    let n=0
    for(const lamp of fixtures){
      const delta=Math.abs(distance(lamp.s,p.s))
      if(delta>=lamp.range)continue
      if(n===lights.length)break
      const light=lights[n++]
      light.position.copy(lamp.position)
      light.color.setHex(lamp.color)
      light.intensity=(cloudy?lamp.overcast:lamp.intensity)*
        (1-T.MathUtils.smoothstep(delta,.54*lamp.range,lamp.range))
    }
    while(n<lights.length)lights[n++].intensity=0
    for(const section of sections) section.group.visible=Math.abs(distance(section.s,p.s)) < 1100
    surface.update(p)
  }}
}
