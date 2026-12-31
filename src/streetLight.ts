import * as T from 'three/webgpu'
import {float,positionWorld,smoothstep,texture,vec2} from 'three/tsl'
import {road,ROUTES} from './road.ts'
import {SUNS} from './suns.ts'

// A receiver at (x,y,z) looks up the point where its solar ray meets y=0.
// Store the height of the highest blocker on that ray. This extends the
// moving shadow camera through the city without redrawing distant casters.
const step=4,width=1280,height=896,west=512,south=-1792
export function streetField(){
  const map=new T.DataTexture(new Uint8Array(width*height*4),width,height)
  map.magFilter=map.minFilter=T.LinearFilter
  return map
}

export function bakeStreets(map:T.DataTexture,buildings:T.DataTexture){
  const {data:walls,width:w,height:h}=buildings.image
  if(!walls || w!==768 || h!==512)throw new Error('Unexpected metro roof grid')
  const data=map.image.data as Uint8Array
  data.fill(0)
  // Register an overhead deck only along its projected ribbon. Treating a
  // viaduct as a solid building would black out the open space underneath.
  function stamp(x:number,z:number,y:number,channel:number,radius:number){
    const u=(west-x)/step-.5,v=(z-south)/step-.5
    for(let j=Math.max(1,Math.ceil(v-radius));j<=Math.min(height-2,v+radius);j++)
      for(let i=Math.max(1,Math.ceil(u-radius));i<=Math.min(width-2,u+radius);i++){
        if((i-u)**2+(j-v)**2>radius*radius)continue
        const k=(j*width+i)*4+channel
        data[k]=Math.max(data[k],Math.round(y*.5))
      }
  }
  for(const [channel,sun] of [SUNS.day,SUNS.sunset].entries()){
    const [x,y,z]=sun,dx=x/y,dz=z/y
    // Extrude occupied cells toward the top of the corresponding block.
    // March in light space, so a high wall cannot cast a broken line.
    const dzdx=-z/x
    for(let row=0;row<h;row++)for(let col=0;col<w;col++){
      const top=walls[(row*w+col)*2]*2
      if(top<=0)continue
      const start=Math.round(col*8/step),base=Math.round((row*8-2048-south)/step)
      const end=Math.min(width-3,start+Math.floor(top*dx/step))
      for(let i=Math.max(1,start);i<=end;i++){
        const j=base+Math.round((i-start)*dzdx)
        if(j<1||j>=height-2)continue
        const k=(j*width+i)*4+channel
        const value=Math.round((i-start)*step/dx*.5)
        data[k]=Math.max(data[k],value)
        data[k+4]=Math.max(data[k+4],value)
        data[k+width*4]=Math.max(data[k+width*4],value)
        data[k+width*4+4]=Math.max(data[k+width*4+4],value)
      }
    }
    for(const route of [5,6]){
      const r=ROUTES[route-1]
      for(let s=r.from;s<r.to;){
        const p=road(s,8,route)
        if(p.y>24){
          stamp(p.x-p.y*dx,p.z-p.y*dz,p.y,channel,2.35)
          if(!channel)stamp(p.x,p.z,p.y,3,3.4)
        }
        s+=2/p.scale
      }
    }
  }
  // Cosine-weighted solid angle blocked at street height. One short
  // horizon scan per city block texel, amortised over the entire drive.
  for(let j=1;j<height-2;j+=2)for(let i=1;i<width-2;i+=2){
    const u=i>>1,v=(j>>1)+32
    let amount=0
    for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
      if(!x&&!y)continue
      let slope=0
      for(const d of [1,3,6,12,21]){
        const a=u+x*d,b=v+y*d
        if(a<0 || a>=w || b<0 || b>=h)break
        slope=Math.max(slope,(walls[(b*w+a)*2]*2-18)/(8*d))
      }
      const s=slope*slope
      amount+=s/(x*x+y*y+s)
    }
    const k=(j*width+i)*4+2
    data[k]=data[k+4]=data[k+width*4]=data[k+width*4+4]=Math.round(255*amount/8)
  }
  map.needsUpdate=true
}

export function streetIllumination(map:T.DataTexture,direction:T.Node<'vec3'>,day:T.Node<'vec2'>){
  const sample=(p:T.Node<'vec2'>)=>texture(map,vec2(float(west).sub(p.x).div(step*width),p.y.sub(south).div(step*height)))
  const y=positionWorld.y
  const along=direction.xz.div(direction.y.max(.15))
  const top=sample(positionWorld.xz.sub(along.mul(y))).rg.dot(day).mul(510)
  const overhead=sample(positionWorld.xz)
  const sheltered=smoothstep(3,17,overhead.a.mul(510).sub(y))
  const canyon=overhead.b.mul(smoothstep(25,105,y).oneMinus())
  return {
    sun:smoothstep(2.1,8,top.sub(y.max(0))).mul(.87).oneMinus(),
    ambient:canyon.mul(.48).add(sheltered.mul(.27)).min(.59).oneMinus()
  }
}
