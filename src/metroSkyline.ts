import * as T from 'three/webgpu'
import {attribute,cameraPosition,float,mix,normalGeometry,normalize,positionWorld,reflect,smoothstep,texture,vec2,vec3} from 'three/tsl'
import type {MetroDetails} from './metroDetails.ts'

// Lots in the city grid. The waterfront stays low between clusters, leaving
// windows onto the downtown spire from the port road and the strait bridge.
const landmarks=[
  [3,-7,116,'sail',0x829da8],
  [7,-10,152,'twins',0x688c9a],
  [9,-6,194,'round',0x668598],
  [11,-10,108,'round',0xa89383],
  [14,-6,231,'sail',0x79a0ad],
  [16,-9,139,'twins',0x86a3a9],
  [17,-4,275,'round',0x697f91],
  [20,-6,313,'spire',0x8097ac],
  [22,-11,164,'sail',0x879797],
  [24,-2,252,'twins',0x65869a],
  [26,-8,164.9,'terraces',0x557c89],
  [27,-8,177,'round',0x6a9597],
  [28,-5,217,'sail',0x9da5ae],
  [36,-7,121,'twins',0x9c927f]
] as const

// A plan of real building heights for a single reflected lookup across a
// block. The eight-metre texels conserve the skyline at driving distances.
export function districtRoofs(){
  const w=768,h=512,cell=8
  const data=new Uint8Array(w*h*2)
  const map=new T.DataTexture(data,w,h,T.RGFormat)
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.needsUpdate=true
  function add(x:number,z:number,width:number,depth:number,turn:number,top:number,tint:number){
    const u=(512-x)/cell,v=z/cell+h*.5
    const c=Math.cos(turn),s=Math.sin(turn),radius=Math.hypot(width,depth)/cell*.5+1
    const height=Math.max(1,Math.min(255,Math.round(top*.5)))
    for(let j=Math.max(0,Math.floor(v-radius));j<Math.min(h,v+radius);j++)
      for(let i=Math.max(0,Math.floor(u-radius));i<Math.min(w,u+radius);i++){
        const a=(u-i-.5)*cell,b=(j+.5-v)*cell
        if(Math.abs(a*c-b*s)>width*.5+3 || Math.abs(a*s+b*c)>depth*.5+3)continue
        const k=(j*w+i)*2
        if(data[k]>=height)continue
        data[k]=height
        data[k+1]=Math.round(255*tint)
      }
  }
  function sample(at:T.Node<'vec3'>){
    const uv=vec2(float(512).sub(at.x).div(w*cell),at.z.div(h*cell).add(.5))
    return texture(map,uv).rg
  }
  return {add,sample,map}
}

// Store one tile of leased office suites. The mip chain averages glass,
// tungsten and fluorescent light separately, avoiding distant pinprick noise.
export function officeTexture(){
  const n=512,bytes=new Uint8Array(n*n*4)
  let seed=9057
  const random=()=>(seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296
  for(let row=0;row<32;row++){
    const tenants=random()*.5+.06
    let remaining=0,lit=false,warm=false
    for(let col=0;col<64;col++){
      if(remaining===0){
        remaining=2+Math.floor(random()*6)
        lit=random()<tenants
        warm=random()<.58
      }
      remaining--
      const blind=Math.floor(random()**4*9),shade=134+random()*90
      for(let y=0;y<16;y++)for(let x=0;x<8;x++){
        const i=((row*16+y)*n+col*8+x)*4
        const aperture=y>=3&&y<=14&&x>0
        const light=aperture&&lit&&y<15-blind?shade*(.3+y*.045):0
        bytes[i]=aperture?255:x===0?0:46
        bytes[i+1]=warm?light:0
        bytes[i+2]=warm?0:light
        bytes[i+3]=aperture?(y>=15-blind?230:shade):y===15?185:104
      }
    }
  }
  const map=new T.DataTexture(bytes,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.anisotropy=4
  map.needsUpdate=true
  return map
}

export function metroSkyline(trim:MetroDetails,turn:number,roofs=districtRoofs()){
  type Cell={positions:number[],indices:number[],uv:number[],glass:number[]}
  const cells=new Map<number,Cell>(),c=Math.cos(turn),s=Math.sin(turn)
  function place(i:number,j:number,x:number,y:number,z:number){
    const site=landmarks.find(([a,b])=>a===i&&b===j)
    if(!site)return false
    const [,,height,style,tint]=site
    const key=Math.floor(-x/1200)
    if(!cells.has(key))cells.set(key,{positions:[],indices:[],uv:[],glass:[]})
    const {positions,indices,uv,glass}=cells.get(key)!
    const color=new T.Color(tint)
    function vertex(p:T.Vector3,u:number,v:number){
      positions.push(p.x,p.y,p.z)
      uv.push(u/64,v/32)
      glass.push(color.r,color.g,color.b)
    }
    const point=(a:number,h:number,b:number)=>new T.Vector3(x+c*a+s*b,y+h,z-s*a+c*b)
    if(style==='terraces'){
      // Four ten-storey wings step across the podium. The facade has a
      // continuous core behind the projecting concrete loggias.
      const slab=(a:number,h:number,b:number,w:number,t:number,d:number,colour:number,light=0)=>{
        const p=point(a,h,b)
        trim.box(p.x,p.y,p.z,w,t,d,turn,colour,light)
      }
      const tile=0xd0cbbc,copper=0xb07451,rail=0x43575b
      const floor=3.85
      for(let wing=0;wing<4;wing++){
        const shift=[-3,-1,2,4][wing],rx=23-wing,rz=16
        const start=10.9+10*floor*wing,end=start+10*floor
        roofs.add(x+c*shift,z-s*shift,rx*2+4,rz*2+4,turn,y+end,color.b)
        const corners=[[rx,rz],[-rx,rz],[-rx,-rz],[rx,-rz]]
        for(let k=0;k<4;k++){
          const [a,b]=corners[k],[e,f]=corners[(k+1)%4],idx=positions.length/3
          const u=Math.round(Math.hypot(a-e,b-f)/1.62)
          vertex(point(a+shift,start,b),0,wing*10)
          vertex(point(a+shift,end,b),0,wing*10+10)
          vertex(point(e+shift,end,f),u,wing*10+10)
          vertex(point(e+shift,start,f),u,wing*10)
          indices.push(idx,idx+1,idx+2,idx,idx+2,idx+3)
        }
        // Edge beam and exposed terrace at the change of footprint.
        slab(shift,start,0,rx*2+7,.62,rz*2+5,tile)
        for(let j=0;j<10;j++){
          const h=start+j*floor
          for(const side of [-1,1]){
            const d=side*(rz+1.11)
            slab(shift,h,d,rx*2+.15,.35,2.36,tile)
            slab(shift,h+.71,d+side*1.04,rx*2,.94,.135,rail)
            slab(shift,h+1.2,d+side*1.04,rx*2,.068,.17,tile)
            // Offset the dividers on alternate floors to pick up side light.
            for(let bay=0;bay<5;bay++){
              const x=shift+rx*((bay*2+(j%2?.42:1.48))/5-1)
              slab(x,h+floor*.5,d,.53,floor,2.52,bay===2?copper:tile)
            }
            const a=shift+side*(rx+.95),b=side*(j%2?3:-3)
            slab(a,h,b,2,.36,25,tile)
            slab(a+side*.9,h+.71,b,.16,1.06,25,rail)
            for(const offset of [-12,0,12])slab(a,h+floor*.5,b+offset,2.14,floor,.49,tile)
          }
        }
      }
      // Cap the terraces with a copper-trimmed, recessed plant room.
      slab(4,height,0,44,.7,37,tile)
      slab(4,height+.46,0,43.5,.13,36.5,0xffb979,.78)
      slab(4,height+2.8,0,30,5.1,20,rail)
      slab(4,height+5.45,0,31,.35,21,copper)
      return true
    }
    const twin=style==='twins',needle=style==='spire',sail=style==='sail'
    const rim=twin?0xffce89:needle?0xffe0ac:0xd3e4f5
    const count=twin?8:needle?12:20
    const corner=(v:number)=>Math.sign(v)*Math.pow(Math.abs(v),twin?.29:needle?.48:1)
    for(const offset of twin?[-17,17]:[0]){
      const h=offset>0?height*.79:height
      const rx=twin?13:needle?29:26,rz=twin?19:22
      roofs.add(x+c*offset,z-s*offset,rx*2,rz*2,turn,y+h,color.b)
      const ring=(level:number,scale:number,shift=0,slant=0)=>Array.from({length:count},(_,k)=>{
        const theta=(k+(needle||twin?.5:0))*Math.PI*2/count
        return point(offset+shift+corner(Math.cos(theta))*rx*scale,level+slant*Math.cos(theta),
          corner(Math.sin(theta))*rz*scale)
      })
      const tiers=needle?[ring(10.9,1),ring(132,.97),ring(227,.76),ring(295,.43),ring(h,.32)]:
        sail?[ring(10.9,1),ring(h*.56,.96),ring(h,.72,7,h*.14)]:
        [ring(10.9,1),ring(h*.56,1),ring(h,.975)]
      const roof=tiers.at(-1)!
      const cap=point(offset+(sail?7:0),h,0)
      let u=i
      for(let k=0;k<count;k++){
        const next=(k+1)%count
        const end=u+Math.round(tiers[0][k].distanceTo(tiers[0][next])/1.62)
        for(let r=1;r<tiers.length;r++){
          const low=tiers[r-1],high=tiers[r],base=positions.length/3
          // Duplicate seams for crisp planar reflections on adjoining panels.
          for(const p of [low[k],high[k]])vertex(p,u,(p.y-y)/3.85)
          for(const p of [high[next],low[next]])vertex(p,end,(p.y-y)/3.85)
          indices.push(base,base+1,base+2,base,base+2,base+3)
          if(needle||twin||k%2===0)trim.beam(low[k],high[k],needle?.94:.55,0xadb3b3)
          if(r===tiers.length-1)trim.beam(high[k],high[next],.8,rim,1.65)
          else if(!sail)trim.beam(high[k],high[next],1.7,0x465259)
        }
        const base=positions.length/3
        for(const p of [cap,roof[next],roof[k]])vertex(p,0,0)
        indices.push(base,base+1,base+2)
        u=end
      }
      // A fluted crown and a battens-and-mast silhouette over the CBD.
      if(needle){
        trim.box(x,y+h+7,z,9,14,8,turn,0x4b5760)
        for(const dx of [-3,0,3])for(const dz of [-4,4]){
          const p=point(dx,h+7,dz)
          trim.box(p.x,p.y,p.z,.55,13,.36,turn,rim,2)
        }
        trim.box(x,y+h+32,z,1.2,41,1.2,turn,0x879299)
        trim.box(x,y+h+53,z,1.5,1.5,1.5,turn,0xff241a,8)
      }
    }
    if(twin){
      trim.box(x,y+height*.56,z,23,6,11,turn,0x52606a)
      trim.box(x,y+height*.56+3,z,23,.42,11.3,turn,rim,1.4)
    }
    return true
  }
  function finish(scene:T.Object3D,night:T.Node<'float'>){
    const mat=new T.MeshStandardNodeMaterial()
    const map=texture(officeTexture()),tint=attribute('glassTint','vec3')
    const ray=normalize(positionWorld.sub(cameraPosition)),n=normalize(normalGeometry)
    const hit=positionWorld.add(reflect(ray,n).mul(90))
    const skyline=roofs.sample(hit).r.mul(510)
    const sky=smoothstep(-5,5,hit.y.sub(skyline))
    const shade=smoothstep(18,95,positionWorld.y).mul(.39).add(.61)
    const silver=mix(vec3(.07,.09,.098),tint.mul(map.a.mul(.65).add(.28)),sky)
    mat.colorNode=mix(vec3(.049,.067,.076),silver,map.r).mul(shade)
    mat.roughnessNode=mix(float(.47),float(.14),map.r)
    mat.metalnessNode=map.r.mul(.45).add(.10)
    mat.emissiveNode=vec3(1,.67,.38).mul(map.g).add(vec3(.64,.84,1).mul(map.b)).mul(night).mul(1.55)
    let first:T.Mesh|undefined
    for(const {positions,indices,uv,glass} of cells.values()){
      const geometry=new T.BufferGeometry()
      geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
      geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      geometry.setAttribute('glassTint',new T.Float32BufferAttribute(glass,3))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      geometry.computeBoundingSphere()
      const mesh=new T.Mesh(geometry,mat)
      mesh.receiveShadow=mesh.castShadow=true
      mesh.renderOrder=1
      scene.add(mesh)
      first??=mesh
    }
    cells.clear()
    return (on:boolean)=>{if(first)first.frustumCulled=!on}
  }
  return {place,finish}
}
