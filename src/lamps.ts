import * as T from 'three/webgpu'
import { attribute, mix, smoothstep, texture, vec3, vec4, mrt, positionWorld } from 'three/tsl'

// A 40 cm light guide with recessed ends, faint LED partitions and a hot
// center. The same mask fits the clear lower lenses and the spoiler insert.
export function stopLens(channel:number){
  const w=256,h=32
  const data=new Uint8Array(w*h*4)
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=(i+.5)/w,v=((j+.5)/h-.5)*2
    const end=Math.max(0,Math.abs(u-.5)-.45)*22
    const d2=end*end+v*v
    const lens=Math.exp(-8*d2)
    const core=Math.exp(-26*d2)*(.92+.08*Math.cos(2*Math.PI*32*u))
    const k=(j*w+i)*4
    data[k]=255*(.43*lens+.57*core)
    data[k+1]=Math.round(core)
    data[k+3]=255
  }
  const map=new T.DataTexture(data,w,h)
  map.channel=channel
  map.colorSpace=T.LinearSRGBColorSpace
  map.generateMipmaps=channel===0
  map.magFilter=T.LinearFilter
  map.minFilter=map.generateMipmaps?T.LinearMipmapLinearFilter:T.LinearFilter
  map.needsUpdate=true
  return map
}

// The four factory LED meshes already describe their own light guides. The
// other three cars have a red outer shell with no internal optics. Project
// the light guides onto those shells in body space, mirrored across the car.
// Masks store running light, stop light and headlamp power independently.
function lensAtlas() {
  const canvas=document.createElement('canvas')
  canvas.width=512
  canvas.height=512
  const c=canvas.getContext('2d')!
  c.fillStyle='#000000'
  c.fillRect(0,0,512,512)
  c.lineJoin=c.lineCap='round'
  function strip(row:number,color:string,width:number,points:number[]){
    c.strokeStyle=color
    c.lineWidth=width
    c.beginPath()
    for(let i=0;i<points.length;i+=2)c.lineTo(points[i],row*128+points[i+1])
    c.stroke()
  }
  c.globalCompositeOperation='lighter'
  // Corolla. Thin upper running light and a separate bank below the chrome.
  strip(0,'#ae1800',16,[47,30,326,14,450,10,488,19])
  strip(0,'#b52d00',11,[48,85,192,77,362,76,448,81])
  strip(0,'#373200',34,[98,76,219,69,362,67,438,72])
  for(let i=0;i<16;i++){
    const x=106+21*i, y=69+.00019*(x-318)**2
    strip(0,'#1bb900',14,[x,y-8,x+2,y+7])
  }
  // Passat. Two narrow light pipes with interrupted stop segments.
  strip(1,'#e43b00',10,[76,39,169,35,264,36,383,31,470,22])
  strip(1,'#ba5100',12,[90,64,204,77,351,81,428,85])
  strip(1,'#553100',6,[115,77,238,91,415,95])
  for(let i=0;i<14;i++){
    const x=112+22*i
    strip(1,'#14e300',14,[x,46,x+10,54+Math.min(14,i*2)])
  }
  // M4. Tapered bars and a raised outer hook.
  strip(2,'#ed4500',12,[4,60,142,67,272,77,395,88,451,78,461,35])
  strip(2,'#a63700',8,[62,74,174,81,368,100,435,102])
  strip(2,'#1cbb00',14,[9,57,130,60,262,68,384,77,418,72,430,50])
  strip(2,'#24e300',10,[314,66,384,69,409,62,418,43])
  // Solid samples for the existing LED strips, low reflectors and headlamps.
  c.globalCompositeOperation='source-over'
  for(const [x,mask] of ['#dfff00','#140000','#0000ff','#dfff00'].entries()){
    c.fillStyle=mask
    c.fillRect(x*128,384,128,128)
  }
  c.fillStyle='#df0000'
  c.fillRect(423,384,50,128)
  const map=new T.CanvasTexture(canvas)
  map.flipY=false
  return map
}

export function trafficLights(){
  const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide})
  const state=attribute('lampState','vec3'), lens=attribute('lens','vec3')
  const power=texture(lensAtlas(),lens.xy).rgb
  const red=power.r.mul(.69).add(power.g.mul(state.x).mul(1.95)).add(.041)
  const lamp=mix(vec3(1,.001,.006).mul(red),vec3(2.2,2.65,3.15),power.b)
  const signal=smoothstep(.51,.62,lens.z.mul(state.y))
  // A far-side emitter must stay dark through gaps in a simplified body.
  const facing=smoothstep(-.45,.1,state.z.mul(power.b.mul(2).sub(1)))
  mat.colorNode=mix(lamp,vec3(4.5,.84,.01),signal).mul(facing)
  return mat
}

export function fitLenses(g:T.BufferGeometry,model:number,level:number,capacity:number){
  const pos=g.getAttribute('position')
  const lens=new T.BufferAttribute(new Float32Array(pos.count*3),3)
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i)
    if(z>0)lens.setXYZ(i,.625,.875,x)
    else if(y<.55)lens.setXYZ(i,.375,.875,0)
    else if(model<4){
      // The fastback has a continuous running light with outer stop sections.
      lens.setXYZ(i,model===3?.875+x*.12:.125,.875,x)
      if(model===3)pos.setZ(i,z-.009)
    }
    else if(y>1.1)lens.setXYZ(i,.125,.875,0)
    else{
      const u=T.MathUtils.clamp((Math.abs(x)-.266)/.58,.005,.995)
      const v=T.MathUtils.clamp((.975-y)/.244,.015,.985)
      lens.setXYZ(i,u,(model-4+v)*.25,x)
      // The Passat's clear protective cover was baked into opaque trim.
      // Move the inner emitter to that cover, including the decimated LODs.
      if(model===5)pos.setZ(i,z-(level===0?.006:.014))
    }
  }
  g.setAttribute('lens',lens)
  const state=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3)
  state.setUsage(T.DynamicDrawUsage)
  g.setAttribute('lampState',state)
  return state
}

// Centre lamps sit flush with a raked glass panel or the rear deck.
// y, lower edge z, upper edge z and width in vehicle metres. The 911
// already has its own centre lens in the spoiler.
const stops=[
  [1.162,-1.770,-1.701,.36], [1.304,-1.689,-1.662,.34],
  [1.580,-2.226,-2.210,.43], [1.146,-1.71,-1.622,.39],
  [1.107,-1.732,-1.678,.32], [1.280,-1.268,-1.19,.31],
  [1.088,-1.895,-1.824,.36], [1.128,-1.707,-1.622,.34],
  [.813,-2.201,-2.196,.42]
]
// Measured outer light guide centres, followed by width and height of
// the small scattered-light footprint. +Z is the front of each model.
const tail=[
  [.625,.893,-2.49,.68,.16], [.687,.854,-1.986,.52,.23],
  [.836,.965,-2.424,.19,.46], [.646,.875,-2.313,.65,.116],
  [.587,.851,-2.144,.59,.19], [.584,.821,-2.28,.58,.21],
  [.574,.834,-2.313,.56,.17], [.601,.878,-2.392,.64,.19],
  [.598,.710,-2.181,.56,.15], [.55,.743,-2.108,.53,.15]
]
const head=[
  [.68,.665,2.295], [.68,.639,1.99], [.75,.861,2.32],
  [.62,.681,2.10], [.604,.751,2.14], [.676,.62,2.24], [.668,.643,2.18]
]

function diffusion(ground:boolean){
  const size=128, pixels=new Uint8Array(size*size*4)
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=(i+.5)/64-1,y=(j+.5)/64-1
    const r=ground?x*x*8+y*y*3.8:x**4*6+y*y*6
    const a=Math.max(0,Math.exp(-r)-.02)
    const k=(j*size+i)*4
    pixels[k]=pixels[k+1]=pixels[k+2]=255
    pixels[k+3]=Math.round(a*255)
  }
  const map=new T.DataTexture(pixels,size,size)
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  const mat=new T.MeshBasicNodeMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending})
  mat.mrtNode=mrt({normalRough:vec4(0)})
  if(ground){
    // Keep the breakup fixed to the asphalt as the reflection moves over it.
    const grain=new Uint8Array(size*size)
    let seed=412
    for(let i=0;i<grain.length;i++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0
      grain[i]=20+235*(seed/4294967296)**3
    }
    const noise=new T.DataTexture(grain,size,size,T.RedFormat)
    noise.wrapS=noise.wrapT=T.RepeatWrapping
    noise.magFilter=T.LinearFilter
    noise.minFilter=T.LinearMipmapLinearFilter
    noise.generateMipmaps=true
    noise.needsUpdate=true
    mat.opacityNode=texture(noise,positionWorld.xz.mul(.31)).r
  }
  return mat
}

type Batch=(g:T.BufferGeometry,m:T.Material,count?:number)=>T.InstancedMesh

export function lightEffects(batch:Batch){
  const glow=batch(new T.PlaneGeometry(1,1),diffusion(false),512)
  const road=batch(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),diffusion(true),512)
  const bar=new T.PlaneGeometry(1,1).rotateY(Math.PI)
  const uv=bar.getAttribute('uv')
  for(let i=0;i<uv.count;i++)uv.setY(i,.24+.52*uv.getY(i))
  const center=batch(bar,new T.MeshBasicMaterial({map:stopLens(0),color:new T.Color(2.55,1,1)}))
  const local=new T.Matrix4(), eye=new T.Vector3(), color=new T.Color()
  const red=new T.Color(1,.002,.001), white=new T.Color(.66,.8,1),amber=new T.Color(1,.18,.001)
  const add=(mesh:T.InstancedMesh,base:T.Color,gain:number)=>{
    mesh.setColorAt(mesh.count,color.copy(base).multiplyScalar(gain))
    mesh.setMatrixAt(mesh.count++,local)
  }
  return function illuminate(model:number,body:T.Matrix4,ground:T.Matrix4,camera:T.Vector3,
    brake:boolean,signal:number,wet:number,range:number){
    eye.copy(camera).applyMatrix4(local.copy(ground).invert())
    const front=eye.z>0
    const view=eye.z/Math.max(.001,eye.length())
    if(range>150 || (front && model>=7))return view
    const face=Math.abs(view)
    if(!front && stops[model] && eye.z<-1 && brake) {
      const [y,lo,hi,width]=stops[model]
      local.set(width,0,0,0, 0,.024,0,y, 0,hi-lo,1,(lo+hi)/2, 0,0,0,1).premultiply(body)
      center.setMatrixAt(center.count++,local)
    }
    if(face<.25)return view
    const [x,y,z,w=.68,h=.33]=front?head[model]:tail[model]
    const facing=T.MathUtils.smoothstep(face,.25,.96)
    const direction=front?1:-1
    for(let side=-1;side<=1;side+=2){
      const turning=side===signal
      const tint=turning?amber:front?white:red
      const strength=turning?.43:front?.32:brake?.38:.068
      local.makeScale(direction*w,h,1).setPosition(side*x,y,z).premultiply(body)
      add(glow,tint,strength*facing)
      if(wet<.07 || range>85)continue
      // The eye-to-virtual-lamp ray meets the wet road at this fraction.
      const dx=eye.x-side*x,dz=eye.z-z
      const length=Math.hypot(dx,dz)
      if(length<.5 || direction*dz<0)continue
      const t=Math.min(y/(y+Math.max(.25,eye.y)),5/length)
      const span=Math.min(8,1.55+.36*length)
      const width=.7+.062*span
      const c=dz/length,s=dx/length
      local.set(width*c,0,span*s,side*x+t*dx, 0,1,0,.013, -width*s,0,span*c,z+t*dz, 0,0,0,1)
        .premultiply(ground)
      add(road,tint,strength*wet*wet*facing*(1-T.MathUtils.smoothstep(range,40,85))*2.6)
    }
    return view
  }
}
