import {BRIDGES,CROSSINGS,fork,LENGTH,ROUTES,station,TUNNEL,wrap} from './road.ts'

// What each stretch of road is made of and how long it has been down. Roads
// are resurfaced a few hundred metres at a time, so neighbors rarely match.
export const CELL=5 // metres per entry, so joints fall on exact stations
export interface Surface {
  concrete:number // 0 asphalt, 1 concrete slabs
  age:number // 0 laid this year, 1 bleached and worn
  cracks:number // sealed cracks and repairs
  groove:number // tined bridge deck
}
const CELLS=LENGTH/CELL
const random=(a:number,b:number)=>{
  let h=Math.imul(a^0x2545f491,0x9e3779b1)^Math.imul(b+0x51ed27,0x85ebca6b)
  h=Math.imul(h^h>>>15,0xc2b2ae35)
  return ((h^h>>>14)>>>0)/4294967296
}
const between=(s:number,from:number,to:number)=>s>=from && s<to
function ground(s:number,route:number,n:number):Surface {
  const a=random(n,route*7+1),b=random(n,route*7+2)
  if(!route){
    if(BRIDGES.some(({from,to})=>between(s,from,to)))return {concrete:1,age:.25+.5*a,cracks:.12,groove:1}
    if(between(s,...TUNNEL as unknown as [number,number]))return {concrete:1,age:.6+.35*a,cracks:.2,groove:0}
    if(between(s,CROSSINGS[0]-420,CROSSINGS.at(-1)!+420))return {concrete:1,age:.45+.5*a,cracks:.45+.4*b,groove:0}
    if(between(s,station('cliff')-300,TUNNEL[0]))return {concrete:0,age:.6+.4*a,cracks:.55+.45*b,groove:0}
  }
  // The pass suffers frost. The harbor carries trucks.
  if(route===3)return {concrete:0,age:.35+.6*a,cracks:.6+.4*b,groove:0}
  if(route===2 && a<.4)return {concrete:1,age:.5+.4*b,cracks:.7,groove:0}
  return {concrete:0,age:a,cracks:a*(.35+.65*b),groove:0}
}
const kind=(s:number,route:number)=>{
  const {concrete,groove}=ground(s,route,0)
  return route?0:concrete+groove*2+(between(s,...TUNNEL as unknown as [number,number])?4:0)+(between(s,station('cliff')-300,TUNNEL[0])?8:0)
}
function lay(route:number) {
  const row:Surface[]=[]
  let n=0,left=0,last=-1,now=ground(0,route,0)
  for(let i=0;i<CELLS;i++){
    const s=(i+.5)*CELL,k=kind(s,route)
    if(left--<=0 || k!==last){
      // Make the change visible: skip to a noticeably different age.
      const before=now.age
      for(let tries=0;tries<12;tries++){
        now=ground(s,route,++n)
        if(k!==last || Math.abs(now.age-before)>.17)break
      }
      left=Math.round((190+840*random(n,route+40))/CELL)
      last=k
    }
    row.push(now)
  }
  return row
}
const roads=[0,...ROUTES.map((_,i)=>i+1)].map(lay)
export function surfaceAt(s:number,route=0):Surface {
  s=wrap(s)
  // A ramp may leave one local road and rejoin another. Only borrow the
  // parent's surface at our own mouths, never at an unrelated crossing.
  const split=route?fork(s,route):null
  const owner=split?.route===route && split.offset<17?split.parent:route
  return (roads[owner]??roads[0])[Math.floor(s/CELL)]
}
// One row per road, for the pavement shader.
export function historyMap() {
  const width=CELLS,height=roads.length,data=new Uint8Array(width*height*4)
  for(let route=0;route<height;route++)for(let i=0;i<width;i++){
    const {concrete,age,cracks,groove}=surfaceAt((i+.5)*CELL,route)
    const k=(route*width+i)*4
    data[k]=concrete*255
    data[k+1]=Math.round(age*255)
    data[k+2]=Math.round(cracks*255)
    data[k+3]=groove*255
  }
  return {data,width,height}
}
