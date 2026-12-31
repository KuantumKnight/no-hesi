import * as T from 'three/webgpu'
import {attribute, materialColor} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {contour,stamp} from './plateType.ts'
import {paintRegistration} from './registrations.ts'

type Style='silver'|'champagne'|'standard'
// Light centers and mounting angle relative to the number plate.
type Lamps=[x:number,y:number,z:number,rake:number]
// sRGB tint, metalness, roughness and amount of light from the number-plate lamp.
type Finish=[number,number,number,number]
const gasket:Finish=[0x141519,.08,.78,.07]
const graphite:Finish=[0x38393c,.69,.46,.23]
const screw:Finish=[0x767575,.81,.29,.18]
const chrome:Finish=[0xf4f3f4,.94,.22,.22]

function rectangle(w:number,h:number,r:number){
  const x=w/2,y=h/2
  return contour([[-x,y,r],[x,y,r],[x,-y,r],[-x,-y,r]])
}

// Upper half of the atlas is the pressed backing. Lower half is the stock
// used for the raised metal. Both carry directional grain and lamp falloff.
function surface(serial:string,style:Style,w:number,h:number,dies:T.Shape[],lamps?:Lamps){
  const canvas=document.createElement('canvas')
  const height=canvas.height=style==='champagne'?256:512
  const width=canvas.width=style==='silver'?1024:height
  const ctx=canvas.getContext('2d',{alpha:false})!
  const image=ctx.createImageData(width,height),pixels=image.data
  let state=7919
  const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)>>>8)/16777216
  const backing=height/2
  const spacing=lamps?lamps[0]/w:0
  for(let y=0;y<height;y++){
    const row=random()-.5, v=(y%backing)/backing
    let grain=0
    for(let x=0;x<width;x++){
      if(random()<.068)grain=random()-.5
      const u=x/width-.5
      const light=Math.exp(-((Math.abs(u)-spacing)**2)*38-v*4)
      const scratch=(random()-.5)*21+row*28+grain*26
      const value=202+scratch+54*light-16*v
      const i=(y*width+x)*4
      pixels[i]=value+light*7
      pixels[i+1]=value
      pixels[i+2]=value-light*14
      pixels[i+3]=255
    }
  }
  ctx.putImageData(image,0,0)
  if(style==='standard'){
    ctx.scale(1,backing*w/(width*h))
    paintRegistration(ctx,0,0,width,width*h/w,serial,false)
  }else{
    // Bake only the tight contact shadow. The highlight follows the actual bevel.
    ctx.save()
    ctx.setTransform(width/w,0,0,-height/(2*h),width/2,height/4)
    ctx.fillStyle='#131417'
    ctx.shadowColor='rgba(0,0,0,.94)'
    ctx.shadowOffsetY=3*backing/h
    ctx.shadowBlur=2.8*width/w
    for(const die of dies){
      ctx.beginPath()
      for(const ring of [die,...die.holes]){
        const pts=ring.getPoints(3)
        ctx.moveTo(pts[0].x,pts[0].y)
        for(const p of pts)ctx.lineTo(p.x,p.y)
        ctx.closePath()
      }
      ctx.fill('evenodd')
    }
    ctx.restore()
    if(lamps)for(const side of [-1,1]){
      const x=width*(.5+side*spacing)
      const r=width*.216
      const pool=ctx.createRadialGradient(x,-14,2,x,-14,r)
      pool.addColorStop(0,'#ffe2ae80')
      pool.addColorStop(.3,'#ffdfa526')
      pool.addColorStop(1,'#ffd89c00')
      ctx.fillStyle=pool
      ctx.fillRect(0,0,width,backing)
    }
    // A few hairline scuffs along the lower rim, away from the lettering.
    ctx.fillStyle='rgba(255,251,239,.35)'
    for(let i=0;i<115;i++){
      const x=(.026+random()*.948)*width
      const y=(.929-.065*random()**3)*backing
      ctx.fillRect(x,y,random()*2.7,.9)
    }
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}

// Local dimensions in millimetres. Pressings, rolled trim, fasteners and
// the raised characters share one geometry and one opaque material.
export function metalPlate(serial:string,style:Style,w:number,h:number,lamps?:Lamps){
  const parts:T.BufferGeometry[]=[]
  const gold=style==='champagne',custom=style!=='standard'
  const rim:Finish=gold?[0xffca72,.92,.245,.38]:chrome
  const dies=custom?stamp(serial,w*.746,h*.637,w*.044):[]
  function press(shape:T.Shape|T.Shape[],z:number,depth:number,bevel:number,finish:Finish,backing=false){
    const g=new T.ExtrudeGeometry(shape,{depth,bevelThickness:bevel,bevelSize:bevel,
      bevelSegments:gold?1:2,curveSegments:gold?2:4})
    g.translate(0,0,z+bevel)
    // The back cap and rear bevel are buried in the pressing.
    const p=g.getAttribute('position'),normal=g.getAttribute('normal')
    const front=new T.BufferGeometry()
    let count=0
    for(let i=0;i<p.count;i+=3)if(normal.getZ(i)>=-.001)count+=3
    const pos=new T.BufferAttribute(new Float32Array(count*3),3)
    const n=new T.BufferAttribute(new Float32Array(count*3),3)
    const uv=new T.BufferAttribute(new Float32Array(count*2),2)
    const tint=new T.BufferAttribute(new Uint8Array(count*3),3,true)
    const alloy=new T.BufferAttribute(new Float32Array(count*3),3)
    const [hex,metal,roughness,lamp]=finish,color=new T.Color(hex)
    for(let i=0,j=0;i<p.count;i++){
      const nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i)
      if(nz<-.001)continue
      const x=p.getX(i)/w,y=p.getY(i)/h
      pos.setXYZ(j,p.getX(i),p.getY(i),p.getZ(i))
      n.setXYZ(j,nx,ny,nz)
      uv.setXY(j,.5+x*.99,(backing?.75:.25)+y*.48)
      // Approximate the fixed light above the number. Its grazing rays strike
      // the upper bevels while the recessed walls stay dark. PBR handles
      // the changing environment and view-dependent glints.
      const bevel=nz<.998
      const incidence=Math.max(0,ny*.84-nx*.36+nz*.4)
      const shine=bevel?Math.pow(incidence,5)*2.2:0
      const edge=bevel?.34+.66*incidence:1
      tint.setXYZ(j,color.r*edge,color.g*edge,color.b*edge)
      alloy.setXYZ(j,metal,bevel?roughness*.66:roughness,bevel?.025+shine:lamp)
      j++
    }
    front.setAttribute('position',pos)
    front.setAttribute('normal',n)
    front.setAttribute('uv',uv)
    front.setAttribute('tint',tint)
    front.setAttribute('alloy',alloy)
    parts.push(front)
    return front
  }
  const radius=Math.min(18,h*.14)
  press(rectangle(w-2,h-2,radius),0,1.6,.9,gasket)
  press(rectangle(w-9,h-9,radius-3),3.1,.8,.65,custom?graphite:[0xffffff,.21,.43,.39],true)
  const rolled=rectangle(w-10,h-10,radius-4)
  rolled.holes.push(rectangle(w-14,h-14,radius-6))
  press(rolled,4.2,.9,.72,custom?rim:screw)
  if(custom){
    press(dies,4.85,2.35,1.38,[gold?0xffcb76:0xe7e9ed,.88,.34,gold?.62:.36])
    const colors=gold?[0x976632,0xd19a51,0xffdc95]:[0x14afff,0x154aa2,0xf62232]
    for(const [i,hex] of colors.entries()){
      const x=-w*.46+i*w*.025,y=h*.039
      press(contour([[x,y],[x+w*.020,y],[x+w*.054,y+h*.17],[x+w*.034,y+h*.17]]),
        4.9,1.2,.45,[hex,.38,.22,.53])
    }
  }
  const size=Math.min(h*.056,w*.018)
  for(const sign of [-1,1]){
    const boltUV=sign<0?(h/w>.32?84:74):487
    const x=custom?sign*(w*.5-18):w*(boltUV/512-.5),y=custom?-h*.055:0
    const disk=(r:number)=>{
      const face=new T.Shape()
      for(let i=0;i<16;i++){
        const a=i*Math.PI/8
        if(i===0)face.moveTo(x+r,y)
        else face.lineTo(x+r*Math.cos(a),y+r*Math.sin(a))
      }
      face.closePath()
      return face
    }
    press(disk(size),4.8,.6,.6,gasket)
    const bolt=disk(size*.78),socket=new T.Path()
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6+sign*.3,r=size*(i%2?.25:.4)
      if(i===0)socket.moveTo(x+Math.cos(a)*r,y+Math.sin(a)*r)
      else socket.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r)
    }
    socket.closePath()
    bolt.holes.push(socket)
    press(bolt,6,1,.38,screw)
  }
  // Recessed warm diffusers share the plate draw, including on integrated graphics.
  if(lamps){
    const [x,y,z,rake]=lamps
    for(const side of [-1,1]){
      const lens=press(rectangle(58,16,3),0,.3,.35,[0xffeed7,.07,.38,3.75])
      lens.rotateX(Math.PI/2+rake).translate(side*x,y,z)
    }
  }
  const geometry=mergeGeometries(parts)!
  geometry.scale(.001,.001,.001)
  const material=new T.MeshStandardNodeMaterial()
  material.map=surface(serial,style,w,h,dies,lamps)
  const finish=attribute('alloy','vec3'),base=materialColor.rgb.mul(attribute('tint','vec3'))
  material.colorNode=base
  material.metalnessNode=finish.x
  material.roughnessNode=finish.y
  material.emissiveNode=base.mul(finish.z)
  const plate=new T.Mesh(geometry,material)
  plate.name='Plate '+serial
  return plate
}
