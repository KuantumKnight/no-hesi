import * as T from 'three/webgpu'
import { attribute, float, mix, smoothstep, step, texture, vec3, vec4, mrt, positionWorld } from 'three/tsl'

// Original red lens meshes, in player garage order. The Competition has
// separate factory LED pipes. The other three cars need a light guide
// projected onto their curved lens without changing the diffuse material.
export function playerLights(player:T.Group,index:number){
  const name=['red_glass','Material_739','rb_2phong17SG1','red_glass'][index]
  const top=[940,0,880,770][index]
  const materials=new Set<T.MeshStandardMaterial>()
  let guide:T.CanvasTexture|undefined
  player.traverse(node=>{
    const mesh=node as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
    if(!mesh.isMesh)return
    const mat=mesh.material
    // Two source atlases bake colored test patterns into the rear lamp
    // housings. Sample an unlit texel there, leaving front optics intact.
    if((index===2 && mat.name==='rb_2phong5SG1') ||
       (index===3 && mat.name.endsWith('LightA_Material1'))){
      if(!mat.emissiveMap)return
      const g=mesh.geometry,p=g.getAttribute('position')
      const uv=g.getAttribute(mat.emissiveMap.channel?'uv1':'uv').clone()
      for(let i=0;i<p.count;i++)if(p.getZ(i)<0)uv.setXY(i,.45,.85)
      g.setAttribute('uv1',uv)
      mat.emissiveMap.channel=1
    }
    const diffuser=index===0 && mat.name==='wmit_red'
    if(mat.name!==name && !diffuser)return
    materials.add(mat)
    mat.emissive.setRGB(1,.006,.003)
    if(index===1 || diffuser)return
    if(!guide){
      // Body coordinates in millimetres. Keep the mask symmetric around X=0.
      const canvas=document.createElement('canvas')
      canvas.width=640
      canvas.height=192
      const c=canvas.getContext('2d')!
      c.fillStyle='black'
      c.fillRect(0,0,640,192)
      c.setTransform(1,0,0,-1,-240,top)
      c.lineCap=c.lineJoin='round'
      c.strokeStyle='white'
      c.lineWidth=15
      c.beginPath()
      if(index===0){
        c.moveTo(297,861)
        c.lineTo(604,857)
        c.bezierCurveTo(662,855,679,803,760,805)
        c.bezierCurveTo(797,804,795,829,800,886)
      }else if(index===2){
        c.lineWidth=18
        c.arc(495,781,55,0,Math.PI*2)
        c.moveTo(674,784)
        c.arc(619,784,55,0,Math.PI*2)
      }else{
        c.moveTo(306,715)
        c.bezierCurveTo(402,705,558,678,667,668)
        c.bezierCurveTo(707,657,705,694,677,705)
        c.lineTo(617,723)
      }
      c.stroke()
      guide=new T.CanvasTexture(canvas)
      guide.channel=1
      guide.flipY=false
    }
    const g=mesh.geometry,p=g.getAttribute('position')
    const uv=new T.BufferAttribute(new Float32Array(p.count*2),2)
    for(let i=0;i<p.count;i++){
      uv.setXY(i,(Math.abs(p.getX(i))*1000-240)/640,(top-p.getY(i)*1000)/192)
    }
    g.setAttribute('uv1',uv)
    mat.emissiveMap=guide
    mat.depthWrite=false
  })
  if(![...materials].some(mat=>mat.name===name))throw Error('Missing player tail lens '+name)
  return (brake:number)=>{
    const power=brake>.02?3.65:.56
    for(const mat of materials)mat.emissiveIntensity=power/Math.max(.2,mat.opacity)
  }
}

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

// One atlas cell per chassis. Red stores running or headlight power and
// green stores the additional stop power. The blue tint marks projector cells.
// Lens bounds in millimetres, mirrored around the car centerline.
const rearLens=[
  [266,846,731,975], [266,846,731,975], [565,795,720,1220],
  [737,938,1270,1630], [680,960,950,1120], [266,790,550,758],
  [525,850,785,1160], [550,865,672,808], [245,775,571,744],
  [350,890,640,840], [335,778,625,815]
]
const frontLens=[
  [375,812,608,855], [395,807,510,782], [466,792,635,863],
  [564,819,801,1003], [690,995,683,1310], [345,662,514,688],
  [421,807,629,858], [508,758,766,1021], [326,781,446,677],
  [514,842,405,706], [318,782,498,679]
]

// Indicator window in each rear lens, as fractions from the inner to the outer
// edge and from top to bottom. It sits clear of the stop and running lamps.
// The Aventador uses solid cells, split where its outer Y-shaped lamp begins.
const amberLens:([number,number,number,number]|null)[]=[
  [.72,.97,.3,.76], [.68,.95,.26,.78], [.28,.86,.5,.7], [.2,.62,.42,.62], [.67,.84,.26,.76],
  [.5,.97,.1,.42], [.6,.9,.42,.82], [.7,.93,.2,.8], [.75,.97,.16,.84], null, [.3,.9,.1,.38]
]
const AVENTADOR_SPLIT=.7

function lensAtlas() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=512
  const c=canvas.getContext('2d')!
  c.scale(.5,.5)
  c.fillStyle='black'
  c.fillRect(0,0,1024,1024)
  c.lineJoin=c.lineCap='round'
  function strip(id:number,color:string,width:number,points:number[]){
    const x=(id%2)*512,y=(id>>1)*128
    c.strokeStyle=color
    c.lineWidth=width
    c.beginPath()
    for(let i=0;i<points.length;i+=2)c.lineTo(x+points[i],y+points[i+1])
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
  // Prius and Express have tall vertical lamp stacks.
  strip(2,'#ac3200',9,[94,12,78,93,127,108,374,104])
  for(let i=0;i<5;i++)strip(2,'#78de00',6,[129,22+i*9,179+i*41,22+i*9])
  strip(2,'#994000',8,[104,97,368,94])
  for(let i=0;i<4;i++)strip(3,'#6be000',8,[122,16+i*10,282,16+i*10])
  strip(3,'#8c5b00',12,[206,97,350,97])
  strip(3,'#721200',8,[225,108,350,108])
  // Truck reflectors and the ribbed two-tier E30 lenses.
  for(let i=0;i<3;i++){
    strip(4,'#769200',16,[90,42+i*22,310,42+i*22])
    strip(4,'#555b00',15,[362,42+i*22,409,42+i*22])
    strip(5,'#3cbe00',11,[62,68+i*13,390,68+i*13])
  }
  strip(5,'#ac3500',10,[45,102,449,102])
  // Focus upper hook and lower LEDs.
  strip(6,'#c63c00',12,[122,46,255,42,374,55,418,91,380,101,133,90])
  strip(6,'#606000',16,[141,81,344,86])
  for(let i=0;i<10;i++)strip(6,'#21bf00',12,[145+i*22,80+i*.5,152+i*22,82+i*.5])
  // Low G 63 rounded rectangles. The unlit gap is a separate lens.
  strip(7,'#c98f00',14,[90,31,422,31,436,42,436,87,422,96,90,96,74,82,74,45,90,31])
  strip(7,'#2bf200',17,[95,45,408,45])
  strip(7,'#2be600',16,[95,81,408,81])
  for(let i=0;i<5;i++)strip(8,'#77ba00',12,[60,30+i*17,382,30+i*17])
  // The Aventador's Y-shaped lenses have their own geometry.
  for(let i=0;i<3;i++)strip(10,'#7fa600',12,[65,66+i*15,382,66+i*15])
  strip(10,'#ad6500',12,[235,36,425,36,439,49,439,93])
  c.globalCompositeOperation='source-over'
  // Shared front projection. Dim housing, blue-white projectors and a slim DRL.
  c.fillStyle='#0800ff'
  c.fillRect(512,640,512,128)
  for(const x of [184,325]){
    c.save()
    c.translate(512+x,704)
    c.scale(2.4,1)
    const g=c.createRadialGradient(0,0,1,0,0,34)
    g.addColorStop(0,'#ff00ff')
    g.addColorStop(.45,'#9200ff')
    g.addColorStop(1,'#0800ff')
    c.fillStyle=g
    c.fillRect(-34,-34,68,68)
    c.restore()
  }
  strip(11,'#cc00ff',8,[61,73,122,95,356,95,435,56])
  // Solid samples keep sub-pixel lights from sampling adjacent atlas cells.
  for(const [x,mask] of ['#c9ff00','#140000','#00ff00','#9000ff','#0f00ff','#658200'].entries()){
    c.fillStyle=mask
    c.fillRect(x*128,768,128,128)
  }
  // Round projector and outer ring for the E30 and G 63.
  c.translate(256,960)
  c.scale(4,1)
  const ring=c.createRadialGradient(0,0,0,0,0,64)
  ring.addColorStop(0,'#ff00ff')
  ring.addColorStop(.6,'#1200ff')
  ring.addColorStop(.72,'#0800ff')
  ring.addColorStop(.83,'#c300ff')
  ring.addColorStop(.9,'#c300ff')
  ring.addColorStop(1,'#0500ff')
  c.fillStyle=ring
  c.fillRect(-64,-64,128,128)
  c.setTransform(.5,0,0,.5,0,0)
  // The Aventador's two shades: stop lamp, then stop lamp with an indicator.
  c.fillStyle='#c9ff00'
  c.fillRect(768,768,256,128)
  // E30 bumper lamp. Its round headlights stay out of it.
  c.fillStyle='#0f0000'
  c.fillRect(512,896,128,128)
  // Blue now carries the indicator window alone. Clear the old tint first.
  c.globalCompositeOperation='multiply'
  c.fillStyle='#ffff00'
  c.fillRect(0,0,1024,1024)
  c.globalCompositeOperation='lighter'
  c.fillStyle='#0000ff'
  for(const [id,box] of amberLens.entries())if(box){
    const [left,right,top,bottom]=box
    c.fillRect((id%2)*512+left*512,(id>>1)*128+top*128,(right-left)*512,(bottom-top)*128)
  }
  // Shared front lens: a strip around the outer corner, beside the projectors.
  c.fillRect(512+.75*512,640+.1*128,.21*512,.8*128)
  c.fillRect(896,768,128,128)
  c.fillRect(512,896,128,128)
  // G 63: the ring around the headlight changes color, the projector stays on.
  c.strokeStyle='#0000ff'
  c.lineWidth=8
  c.translate(256,960)
  c.scale(4,1)
  c.beginPath()
  c.arc(0,0,55,0,Math.PI*2)
  c.stroke()
  const map=new T.CanvasTexture(canvas)
  map.flipY=false
  return map
}

export function trafficLights(){
  const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide})
  const state=attribute('lampState','vec3'), lens=attribute('lens','vec4')
  const power=texture(lensAtlas(),lens.xy).rgb
  const red=power.r.mul(.69).add(power.g.mul(state.x).mul(1.95)).add(.041)
  // Keep front/rear classification independent of filtering at atlas edges.
  const lamp=mix(vec3(1,.001,.006).mul(red),vec3(2.2,2.65,3.15).mul(power.r),lens.w)
  // Near lenses use their own indicator window. Beyond about 200 m the lamp is
  // a few pixels wide, so the outer part of the solid lens stands in for it.
  const same=lens.z.mul(state.y), window=power.b.mul(step(.05,same))
  const signal=window.max(smoothstep(.6,.72,same))
  // An unlit rear indicator is amber plastic, not a dead patch of red.
  const resting=mix(lamp,vec3(.2,.052,.003),power.b.mul(.85).mul(float(1).sub(lens.w)))
  // A far-side emitter must stay dark through gaps in a simplified body.
  const facing=smoothstep(-.45,.1,state.z.mul(lens.w.mul(2).sub(1)))
  mat.colorNode=mix(resting,vec3(4.5,.95,.012),signal).mul(facing)
  return mat
}

export function fitLenses(g:T.BufferGeometry,model:number,level:number,capacity:number){
  const pos=g.getAttribute('position')
  const lens=new T.BufferAttribute(new Int16Array(pos.count*4),4,true)
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i)
    // Below .6 the side only selects a window. Far lenses store a true position.
    const side=Math.sign(x)*.4
    lens.setW(i,z>0?1:0)
    if(z<0 && Math.abs(x)<.274 && y>.8)lens.setXYZ(i,.3125,.8125,0)
    else if(z<0 && y<(model===7?.65:.5))lens.setXYZ(i,.1875,.8125,0)
    else if(z>0 && y<.46)lens.setXYZ(i,.5625,model===5?.9375:.8125,model===5?side:0)
    else if(level===2){
      const [left,right]=z>0?frontLens[model]:rearLens[model]
      const across=T.MathUtils.clamp((Math.abs(x)*1000-left)/(right-left),.05,1)
      lens.setXYZ(i,z>0?.4375:.6875,.8125,Math.sign(x)*across)
    }
    else if(z<0 && model===9)lens.setXYZ(i,Math.abs(x)>AVENTADOR_SPLIT?.9375:.8125,.8125,side)
    else if(z>0 && (model===5 || model===7)){
      const a=Math.abs(x)
      const dx=(a-(model===7?.632:a>.5?.591:.414))/(model===7?.109:.068)
      const dy=(y-(model===7?.894:.603))/(model===7?.109:.068)
      lens.setXYZ(i,.25+.25*T.MathUtils.clamp(dx,-.99,.99),
        .9375+.0625*T.MathUtils.clamp(dy,-.97,.97),model===7?side:0)
    }
    else{
      const [left,right,bottom,top]=z>0?frontLens[model]:rearLens[model]
      const id=z>0?11:model
      const u=T.MathUtils.clamp((Math.abs(x)*1000-left)/(right-left),.01,.99)
      const v=T.MathUtils.clamp((top-y*1000)/(top-bottom),.03,.97)
      // The truck stacks its projector pair vertically.
      if(z>0 && model===4)lens.setXYZ(i,(1+v)*.5,(5+u)*.125,side)
      else lens.setXYZ(i,((id%2)+u)*.5,((id>>1)+v)*.125,side)
    }
  }
  g.setAttribute('lens',lens)
  const state=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3)
  g.setAttribute('lampState',state)
  return state
}

// Extra center stop mounts for cars without a dedicated lens in the
// simplified mesh. Height, lower edge depth, upper edge depth and width
// in metres. Existing high brake lamp mesh IDs take the null entries.
const stops=[
  [1.108,-1.732,-1.679,.32], [1.28,-1.26,-1.187,.31], null, null,
  [1.348,-3.234,-3.23,.34], [1.104,-1.417,-1.38,.29], [1.312,-1.746,-1.708,.34],
  null, [1.068,-1.449,-1.408,.32], null, [1.10,-1.59,-1.535,.31],
  [1.252,-1.375,-1.292,.36], [1.248,-1.365,-1.288,.36],
  [.908,-2.135,-2.134,.15], [1.10,-1.336,-1.261,.29], null
]
// Measured LED centers, width and height of their scattered-light footprints.
// Traffic first, then the player garage. Front glows only apply to traffic.
const tail=[
  [.57,.851,-2.145,.59,.19], [.584,.821,-2.28,.58,.21],
  [.653,1.04,-2.046,.21,.34], [.824,1.51,-2.659,.18,.30],
  [.818,1.032,-3.29,.32,.18], [.514,.63,-2.099,.5,.17],
  [.683,.934,-1.995,.35,.28], [.708,.742,-2.123,.32,.14],
  [.493,.658,-2.135,.51,.16], [.685,.754,-2.223,.38,.17],
  [.556,.70,-2.165,.42,.17],
  [.566,.842,-2.297,.56,.17], [.599,.875,-2.259,.53,.14],
  [.552,.782,-2.135,.32,.18], [.535,.7,-2.077,.47,.14],
  [.55,.743,-2.108,.53,.15]
]
const head=[
  [.604,.751,2.09], [.676,.62,2.14], [.636,.746,2.042],
  [.686,.91,2.551], [.813,.955,3.261], [.497,.605,2.051],
  [.624,.736,2.04], [.632,.894,2.221], [.558,.571,2.058],
  [.688,.55,2.074], [.529,.598,2.121]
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
  // Allocate tints before the first draw. A shader built without this buffer
  // would keep drawing every reflection at full white.
  for(const mesh of [glow,road])mesh.setColorAt(0,color.setScalar(0))
  const add=(mesh:T.InstancedMesh,base:T.Color,gain:number)=>{
    mesh.setColorAt(mesh.count,color.copy(base).multiplyScalar(gain))
    mesh.setMatrixAt(mesh.count++,local)
  }
  return function illuminate(model:number,body:T.Matrix4,ground:T.Matrix4,camera:T.Vector3,
    brake:boolean,signal:number,wet:number,range:number){
    eye.copy(camera).applyMatrix4(local.copy(ground).invert())
    const front=eye.z>0
    const view=eye.z/Math.max(.001,eye.length())
    if(range>150 || (front && model>=head.length))return view
    const face=Math.abs(view)
    const stop=stops[model]
    if(!front && stop && eye.z<-1 && brake) {
      const [y,lo,hi,width]=stop
      local.set(width,0,0,0, 0,.024,0,y, 0,hi-lo,1,(lo+hi)/2, 0,0,0,1).premultiply(body)
      center.setMatrixAt(center.count++,local)
    }
    if(face<.25)return view
    const [x,y,z,w=.49,h=.26]=front?head[model]:tail[model]
    const facing=T.MathUtils.smoothstep(face,.25,.96)
    const direction=front?1:-1
    for(let side=-1;side<=1;side+=2){
      // Two on one car means hazards. The blinker adds to the lamp beside it.
      const turning=side===signal || signal===2
      const tint=front?white:red
      const strength=front?.24:brake?.38:.068
      local.makeScale(direction*w,h,1).setPosition(side*x,y,z).premultiply(body)
      add(glow,tint,strength*facing)
      if(turning){
        local.makeScale(direction*w*.62,h,1).setPosition(side*(x+w*.12),y,z).premultiply(body)
        add(glow,amber,.4*facing)
      }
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
      const shine=wet*wet*facing*(1-T.MathUtils.smoothstep(range,40,85))*2.6
      add(road,tint,strength*shine)
      if(turning)add(road,amber,.3*shine)
    }
    return view
  }
}
