import {bayWidth,LENGTH,localStops,road,ROUTES} from './road.ts'

// Temporary spatial index for placing piers. Shared stations alone cannot
// detect a conflict where one road passes over a different part of another.
export function deckClearance(){
  type Sample={x:number,y:number,z:number,route:number,radius:number}
  const grid=new Map<number,Sample[]>()
  const cell=(x:number)=>Math.floor(x/32)
  const key=(x:number,z:number)=>x*2048+z
  function add(route:number,s:number,d:number,radius:number){
    const {x,y,z}=road(s,d,route),id=key(cell(x),cell(z))
    if(!grid.has(id))grid.set(id,[])
    grid.get(id)!.push({x,y,z,route,radius})
  }
  for(const [route,{from,to}] of [{from:0,to:LENGTH},...ROUTES].entries()){
    for(let s=from;s<to;){
      const width=bayWidth(s,route)
      add(route,s,route?8+width*.5:0,route?11+width*.5:18)
      s+=6/road(s,0,route).scale
    }
  }
  for(const {s,route} of localStops)if(route!==12)
    for(let d=-5;d>=-49;d-=5)add(route,s+12/road(s,0,route).scale,d,11)
  return (p:{x:number,y:number,z:number},route:number)=>{
    const i=cell(p.x),j=cell(p.z)
    for(let x=i-1;x<=i+1;x++)for(let z=j-1;z<=j+1;z++){
      const group=grid.get(key(x,z))
      if(!group)continue
      for(const q of group){
        if(q.route===route || q.y>=p.y-1)continue
        if((p.x-q.x)**2+(p.z-q.z)**2<(q.radius+2.4)**2)return false
      }
    }
    return true
  }
}
