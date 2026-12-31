import {Vector3} from 'three/webgpu'
import {BRIDGES,LANES,road} from './road.ts'
import type {MetroDetails} from './metroDetails.ts'

// The saddles, suspension cables and lamps must share the same vertical curve.
// Heights are above the road centre, before banking the deck.
export function bridgeRig(from:number,to:number){
  const a=from+(to-from)*.22,b=to-(to-from)*.22,top=79.5
  const start=road(a).y,rise=road(b).y-start
  function cableHeight(s:number){
    if(s<a)return 1.4+(top-1.4)*((s-from)/(a-from))**1.35
    if(s>b)return 1.4+(top-1.4)*((to-s)/(to-b))**1.35
    const t=(s-(a+b)/2)/((b-a)/2)
    const chord=start+rise*(s-a)/(b-a)-road(s).y
    return 4.5+(top-4.5+chord)*t*t+chord*(1-t*t)*.2
  }
  return {a,b,cableHeight}
}

export function bridgeDetails(trim:MetroDetails){
  const frame=0x364348,aluminium=0x97a0a1
  for(const [k,{from,to}] of BRIDGES.entries()){
    const {a,b,cableHeight}=bridgeRig(from,to)
    const pearl=k?0xc0e0ff:0xffcb88
    // Lamps clamp to the unbanked cable between each pair of suspender rods.
    for(let s=from+24;s<to-18;s+=12){
      if(Math.abs(s-a)<7||Math.abs(s-b)<7)continue
      const y=road(s).y+cableHeight(s)
      for(const side of [-1,1]){
        const p=road(s,side*19.6)
        trim.box(p.x,y+.81,p.z,.55,.61,.56,p.yaw,pearl,6)
        trim.box(p.x,y+1.15,p.z,.65,.1,.68,p.yaw,frame,0,true)
      }
    }
    for(const s of [a,b,from,to]){
      const p=road(s),c=Math.cos(p.yaw),sn=Math.sin(p.yaw)
      const point=(d:number,h:number,f:number)=>new Vector3(p.x-c*d+sn*f,p.y+h,p.z+sn*d+c*f)
      const box=(d:number,h:number,f:number,w:number,r:number,l:number,color:number,power=0)=>{
        const at=point(d,h,f)
        trim.box(at.x,at.y,at.z,w,r,l,p.yaw,color,power)
      }
      if(s===from||s===to){
        for(const side of [-1,1]){
          // Steel shoes, bearing plates and cast cheeks around the two anchorages.
          const d=side*19.6
          box(d,2.81,0,7.1,.36,13.15,frame)
          for(const u of [-2.3,2.3]){
            box(d+u,3.38,0,.8,.85,8.4,aluminium)
            for(const f of [-3.8,3.8])box(d+u,3.97,f,.39,.42,.39,0xff9c39,4)
          }
          for(let j=-2;j<=2;j++)box(d-side*3.41,.15,j*2.8,.15,4.95,.6,aluminium)
        }
        continue
      }
      for(const side of [-1,1]){
        const d=side*19.6
        // Recessed light strips on the tower uprights and transverse catwalk.
        for(const [foot,top,f] of [[2,37,3.39],[41.5,77,2.95]]){
          box(d,(foot+top)/2,side*f,1.25,top-foot,.29,frame)
          box(d,(foot+top)/2,side*(f+.16),.35,top-foot-.4,.11,pearl,1.9)
          box(-d,(foot+top)/2,side*f,1.25,top-foot,.29,frame)
          box(-d,(foot+top)/2,side*(f+.16),.35,top-foot-.4,.11,pearl,1.9)
        }
        box(0,37.18,side*2.94,35.8,.18,.15,pearl,1.7)
        box(0,69.6,side*1.96,35.8,.44,.28,pearl,1.25)
        // Lane control indicators on both approaches, in the girder shadow.
        for(const lane of LANES){
          const f=-side*2.26,l=side*lane
          box(l,33.6,f,2.78,2.68,.63,0x1e282b)
          const at=(u:number,h:number)=>point(l+u,33.6+h,f-side*.35)
          trim.beam(at(0,.86),at(0,-.8),.22,0x63ffc6,3)
          for(const dir of [-1,1])trim.beam(at(dir*.76,-.04),at(0,-.81),.24,0x63ffc6,3)
        }
      }
    }
  }
}
