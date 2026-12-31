import * as T from 'three/webgpu'
import {bayWidth,localStops,CROSSINGS,fork,localMetres,noses,road,ROUTES,TUNNEL} from './road.ts'

export type Section=[number,number][]
type Profile=(s:number)=>Section|null

// Use the driving path's lateral axis. The two roads share a frame at the
// exact end of a fork, before their independently tabulated headings diverge.
function frame(s:number,route:number) {
  const split=fork(s,route),join=split?.offset===0
  const p=road(s,0,join?split!.parent:route),extra=bayWidth(s,route)
  const flare=extra>0 && extra<15
  // A cubic ramp can be sampled more sparsely than one metre. Pin matching
  // rows on both decks, at most 5 mm off the lateral spread curve.
  let seam=false
  if(split && split.offset<17){
    const {ramp}=ROUTES[split.route-1],{exit,merge}=noses[split.route-1]
    const spacing=ramp>=300?4:ramp>=240?3:2
    seam=join || s%spacing===0 || Math.abs(s-(split.merging?merge:exit))<=2
  }
  const street=ROUTES[route-1]?.local && route!==12
  const counterflow=street && localStops.some(q=>q.route===route && s>=q.s) &&
    localStops.some(q=>q.route===route && s<=q.s+24/p.scale)
  const under=route?0:T.MathUtils.smoothstep(Math.min(s-TUNNEL[0],TUNNEL[1]-s),-2,16)
  let shade=0
  if(!route)for(const at of CROSSINGS)shade=Math.max(shade,T.MathUtils.smoothstep(12-Math.abs(s-at),0,7))
  return {s,route,metres:route?localMetres(s,route):s,x:p.x,y:p.y,z:p.z,dx:-Math.cos(p.yaw),dy:-Math.sin(p.bank),dz:Math.sin(p.yaw),
    wet:p.wet,snow:p.snow,grade:p.grade,under,shade,edge:(split?.parent===route && split.offset<16 || extra>0?1:0)+(counterflow?2:0),
    pin:flare || seam || under>0 && under<1 || shade>0,join,far:false,extra}
}
type Row=ReturnType<typeof frame>

// Rails and posts lean with the road. The turn table smooths its banking, so
// they follow the tire surface exactly, and the main road's at a join.
export function railBank(s:number,route:number) {
  const split=fork(s,route)
  return -Math.sin(road(s,0,split?.offset===0?split.parent:route).bank)
}

// Squared distance to the edge chord. Stations on the branch roads are not
// spaced uniformly in world space, especially where the ramps join.
function error(a:Row,b:Row,p:Row,d:number) {
  const x=b.x-a.x+d*(b.dx-a.dx),y=b.y-a.y+d*(b.dy-a.dy),z=b.z-a.z+d*(b.dz-a.dz)
  const u=p.x-a.x+d*(p.dx-a.dx),v=p.y-a.y+d*(p.dy-a.dy),w=p.z-a.z+d*(p.dz-a.dz)
  const t=(x*u+y*v+z*w)/(x*x+y*y+z*z)
  return (u-t*x)**2+(v-t*y)**2+(w-t*z)**2
}

export function fixedRows(from:number,to:number,route:number,step:number) {
  const path:Row[]=[]
  for(let s=from;s<to;s+=step)path.push(frame(s,route))
  path.push(frame(to,route))
  return path
}

export function roadRows(from:number,to:number,route:number,open?:(s:number)=>boolean) {
  const path=fixedRows(from,to,route,1)
  const barriers=path.map(p=>{
    const {s}=p
    const transition=open && (open(s-1)!==open(s) || open(s+1)!==open(s))
    const f=fork(s,route),tip=f && (s===noses[f.route-1].exit || s===noses[f.route-1].merge)
    return {...p,dy:railBank(s,route),pin:p.join || !!transition || !!tip || (p.pin || !!f && f.offset<17) && s%4===0 || p.extra>0 && p.extra<15}
  })
  return {pavement:refine(path,route),barriers:refine(barriers,route)}
}

function refine(path:Row[],route:number) {
  // Refine the same 1 m samples the driving physics uses. A twisting deck
  // also departs from its two triangles by up to width * deltaBank / 4.
  const out=[path[0]],inner=route?0:-16.2
  function split(lo:number,hi:number,far:boolean) {
    const a=path[lo],b=path[hi],halfWidth=16.2+Math.max(a.extra,b.extra)
    let worst=((b.dy-a.dy)*(halfWidth-inner)/12)**2,pivot=(lo+hi)>>1
    for(let i=lo+1;i<hi;i++){
      const e=Math.max(error(a,b,path[i],inner),error(a,b,path[i],halfWidth))
      if(e>worst){worst=e;pivot=i}
    }
    if(hi-lo>1 && worst>.008**2){
      const coarse=far && worst>.04**2
      split(lo,pivot,coarse)
      split(pivot,hi,coarse)
    }else out.push(b)
    if(far)b.far=true
  }
  path[0].far=true
  // Keep the same stations on both sides of a merge. Retain the short
  // lighting transitions at overpasses and tunnel portals at every distance.
  for(let i=1,last=0;i<path.length;i++)if(path[i].pin || i-last===16 || i===path.length-1){
    split(last,i,true)
    last=i
  }
  return out
}

export function sweep(rows:Row[],profiles:Profile[],kind:'road'|'wall'|'rail'='wall') {
  const pos:number[]=[],tex:number[]=[],near:number[]=[],far:number[]=[]
  const wet:number[]=[],place:number[]=[],normal:number[]=[]
  for(const profile of profiles){
    let last=-1,distant=-1,count=0
    for(const p of rows){
      const shape=profile(p.s)
      if(!shape){last=distant=-1;continue}
      if(shape.length!==count)last=distant=-1
      const start=pos.length/3
      let along=0
      for(let j=0;j<shape.length;j++){
        const [d,h]=shape[j]
        pos.push(p.x+d*p.dx,p.y+h+d*p.dy,p.z+d*p.dz)
        if(kind==='road'){
          tex.push(d,p.metres)
          wet.push(p.wet,p.snow,p.s)
          place.push(p.edge,p.under,p.shade,p.route)
          // Same grade and bank normal at both ends of a shared span.
          const x=-p.dy*p.dx-p.dz*p.grade,z=p.dx*p.grade-p.dy*p.dz
          const n=1/Math.sqrt(1+x*x+z*z)
          normal.push(x*n,n,z*n)
        }else if(kind==='wall'){
          if(j)along+=Math.hypot(d-shape[j-1][0],h-shape[j-1][1])
          tex.push(p.metres/5,along/5)
        }
        // Duplicated W-beam folds split the normals. They need no faces.
        if(!j || last<0 || shape[j]===shape[j-1])continue
        near.push(last+j-1,last+j,start+j-1,last+j,start+j,start+j-1)
        if(p.far && distant>=0)far.push(distant+j-1,distant+j,start+j-1,distant+j,start+j,start+j-1)
      }
      last=start
      if(p.far)distant=start
      count=shape.length
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  if(tex.length)g.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
  g.setIndex(near)
  if(kind==='road'){
    g.setAttribute('normal',new T.Float32BufferAttribute(normal,3))
    g.setAttribute('wet',new T.Float32BufferAttribute(wet,3))
    g.setAttribute('place',new T.Float32BufferAttribute(place,4))
  }else g.computeVertexNormals()
  if(far.length && far.length<near.length){
    g.setIndex(near.concat(far))
    g.setDrawRange(0,near.length)
  }
  return g
}
