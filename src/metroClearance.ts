import {bayWidth,fork,LENGTH,localStops,noses,parkingBays,road,ROUTES} from './road.ts'

// Side streets end before the slope down to a lower roadway. Check both
// axes because the grid can meet the cut at any angle.
export function streetGrade(at:(x:number,z:number)=>number,x:number,z:number){
  const h=at(x,z)
  return Math.max(Math.abs(at(x+3,z)-h),Math.abs(at(x-3,z)-h),
    Math.abs(at(x,z+3)-h),Math.abs(at(x,z-3)-h))/3
}

// The tree sprites and the masonry beds must agree in all three coordinates.
// Along the cutting, the pavement and the adjacent terrain differ by metres.
export function avenueTrees(){
  const route=10,{exit,merge}=noses[route-1]
  const stops=localStops.filter(q=>q.route===route)
  const trees=[]
  // Place pairs between the lamps, measured along the curve.
  for(let s=exit+22;s<merge-40;s+=33/road(s,0,route).scale){
    const scale=road(s,0,route).scale
    for(const [gap,d] of [[8,17.35],[16.5,-.95],[25,17.35]]){
      const at=s+gap/scale
      if(stops.some(q=>Math.abs((at-q.s)*scale-12)<30))continue
      if([-5,0,5].some(offset=>{
        const q=at+offset/scale
        return fork(q,route) || bayWidth(q,route)>0
      }))continue
      const {x,y,z}=road(at,d,route)
      trees.push({route,s:at,d,x,y:y+.54,z})
    }
  }
  return trees
}

// Freestanding islands on the ground beside the avenue. The reserved radius
// spans the whole plinth, with additional room for a shop's projecting canopy.
type Parcel={x:number,z:number,w:number,l:number,turn:number}
export function plazaSites(ground:(x:number,z:number)=>number,clearance:(x:number,z:number)=>number,
  buildings:readonly Parcel[],masts:readonly [number,number,number,...unknown[]][]=[]){
  const sites:{x:number,y:number,z:number,yaw:number,base:number,kind:number}[]=[]
  const lots=buildings.filter(b=>b.z<0 && b.z>-1230 && b.x< -1000 && b.x> -3300)
  for(const side of [-1,1]){
    let index=side+1
    for(let s=13682+side*4;s<15017;s+=18/road(s,8,10).scale,index++){
      const {x,z,y,yaw}=road(s,8.2+side*19.6,10)
      if(clearance(x,z)<5 || masts.some(m=>Math.hypot(x-m[0],z-m[2])<5.5))continue
      if(lots.some(b=>{
        const dx=x-b.x,dz=z-b.z
        if(Math.abs(dx)>60 || Math.abs(dz)>60)return false
        const c=Math.cos(b.turn),t=Math.sin(b.turn)
        return Math.abs(dx*c-dz*t)<b.w*.5+7 && Math.abs(dz*c+dx*t)<b.l*.5+7
      }))continue
      if(sites.some(p=>(p.x-x)**2+(p.z-z)**2<100))continue
      const c=Math.cos(yaw),t=Math.sin(yaw)
      let low=ground(x,z),high=low
      for(let a=-1.7;a<=1.71;a+=.85)for(let b=-4.2;b<=4.21;b+=.7){
        const level=ground(x+a*c+b*t,z-a*t+b*c)
        low=Math.min(low,level);high=Math.max(high,level)
      }
      if(high-low>.95 || high<y-2.6 || high>y+1.1 || low<13)continue
      // On the approach to the cutting, step planting beds down the slope
      // and reserve seating and rain shelters for the flatter landings.
      const kind=high-low>.38?(index%4===1?6:9):index%9
      sites.push({x,z,y:high+.12,base:low-.4,yaw:yaw+(side<0?Math.PI:0),kind})
    }
  }
  return sites
}

// Swept deck edges. Measuring to a segment also catches buildings between
// stations on local streets where a single station spans several metres.
export function metroClearance(){
  type Segment={x:number,z:number,u:number,v:number,inv:number,half:number}
  const cells=new Map<number,Segment[]>()
  const key=(x:number,z:number)=>x*1024+z
  function connect(p:{x:number,z:number},q:{x:number,z:number},half:number){
    const x=p.x,z=p.z,u=q.x-x,v=q.z-z
    const k=key(Math.floor((x+q.x)/200),Math.floor((z+q.z)/200))
    if(!cells.has(k))cells.set(k,[])
    cells.get(k)!.push({x,z,u,v,inv:1/Math.max(1e-6,u*u+v*v),half})
  }
  function sweep(route:number,from:number,to:number,d:number,half:number){
    let p=road(from,d,route)
    for(let s=from;s<to;){
      s=Math.min(to,s+Math.max(1,Math.floor(12/Math.max(1,p.scale))))
      const q=road(s,d,route)
      connect(p,q,half);p=q
    }
  }
  sweep(0,0,LENGTH,0,19)
  for(const [i,a] of ROUTES.entries())sweep(i+1,a.from,a.to,8.2,a.local?12:10.5)
  for(const {s,route} of parkingBays)sweep(route,s-80,s+80,22,10.5)
  for(const {s,route} of localStops){
    if(route===12)continue
    const station=s+12/road(s,0,route).scale
    connect(road(station,1,route),road(station,-48,route),10)
  }
  return (x:number,z:number)=>{
    let best=160
    const i=Math.floor(x/100),j=Math.floor(z/100)
    for(let a=i-2;a<=i+2;a++)for(let b=j-2;b<=j+2;b++){
      const group=cells.get(key(a,b))
      if(!group)continue
      for(const edge of group){
        const dx=x-edge.x,dz=z-edge.z,t=Math.max(0,Math.min(1,(dx*edge.u+dz*edge.v)*edge.inv))
        const u=dx-edge.u*t,v=dz-edge.v*t,limit=best+edge.half
        if(limit>0&&u*u+v*v<limit*limit)best=Math.sqrt(u*u+v*v)-edge.half
      }
    }
    return best
  }
}
