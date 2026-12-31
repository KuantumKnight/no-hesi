import * as T from 'three/webgpu'
import {abs,floor,fract,hash,sin,smoothstep,uniform,vec2} from 'three/tsl'
import type {Sky} from './suns.ts'

// Shared by the road, the ground, the windscreen and the falling rain.
export const rainfall=uniform(0),rainClock=uniform(0)

// Rain on the tarmac: rings that spread and fade, one per cell, never in step.
export function ripples(world:T.Node<'vec2'>){
  const ring=(size:number,seed:number)=>{
    const cell=world.div(size).add(seed),id=floor(cell),key=id.x.mod(700).add(id.y.mod(700).mul(700)).add(seed*31+9000)
    const age=fract(rainClock.mul(hash(key).mul(.5).add(1.25)).add(hash(key.add(5))))
    const from=fract(cell).sub(vec2(hash(key.add(1)),hash(key.add(2))).mul(.5).add(.25)),range=from.length().max(.001)
    const wave=sin(range.sub(age.mul(.42)).mul(62)).mul(smoothstep(.09,0,abs(range.sub(age.mul(.42))))).mul(age.oneMinus())
    return from.div(range).mul(wave)
  }
  return ring(.34,0).add(ring(.21,17.3))
}

// Turn a clear panorama into an unbroken grey one. The old clouds stay on as
// lighter and darker banks, so it still looks like a sky.
export function overcast(source:T.DataTexture,sky:Sky){
  const {data,width,height}=source.image as unknown as {data:Uint16Array,width:number,height:number}
  const w=width/2,h=height/2,out=new Uint16Array(w*h*4),bright=new Float32Array(w*h),half=T.DataUtils.fromHalfFloat
  let sum=0,count=0
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    let v=0
    for(const [x,y] of [[0,0],[1,0],[0,1],[1,1]]){
      const k=((j*2+y)*width+i*2+x)*4
      v+=(Math.min(4,half(data[k]))+Math.min(4,half(data[k+1]))+Math.min(4,half(data[k+2])))/12
    }
    bright[j*w+i]=v
    if(j<h/2){sum+=v;count++}
  }
  const mean=sum/count,[r,g,b]={day:[.8,.86,.93],sunset:[.92,.8,.78],night:[.7,.78,1]}[sky],one=T.DataUtils.toHalfFloat(1)
  for(let j=0;j<h;j++){
    const up=Math.max(0,1-j/(h*.5)),below=j>h*.5
    for(let i=0;i<w;i++){
      const k=j*w+i,v=bright[k]/(bright[k]+mean),bank=.74+.5*v
      // Pale at the horizon where the rain hangs, heavier overhead.
      const level=mean*(below?.32:(.92-.34*Math.min(1,up*2.2))*bank)
      out.set([T.DataUtils.toHalfFloat(level*r),T.DataUtils.toHalfFloat(level*g),T.DataUtils.toHalfFloat(level*b),one],k*4)
    }
  }
  const map=new T.DataTexture(out,w,h,T.RGBAFormat,T.HalfFloatType)
  map.mapping=T.EquirectangularReflectionMapping
  map.colorSpace=source.colorSpace
  map.flipY=source.flipY
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}
