import {CROSSINGS,LENGTH,TUNNEL,wrap} from './road.ts'

/** Fixture rows shared by the lamp models, the road shader and point lights. */
export const OUTDOOR_LAMPS={anchor:18,spacing:50} as const
export const TUNNEL_LAMPS={anchor:TUNNEL[0]+5,spacing:12.5} as const
function stations({anchor,spacing}:{anchor:number,spacing:number},end:number){
  const result:number[]=[]
  for(let s=anchor;s<end;s+=spacing)result.push(s)
  return result
}
export const outdoorLampStations=stations(OUTDOOR_LAMPS,LENGTH).filter(s=>
  !(s>=TUNNEL[0]-6 && s<TUNNEL[1]+6) && !CROSSINGS.some(x=>Math.abs(s-x)<11))
export const tunnelLampStations=stations(TUNNEL_LAMPS,TUNNEL[1])
const outdoor=new Set(outdoorLampStations),tunnel=new Set(tunnelLampStations)
export const lampInstalled=(s:number,inside:boolean)=>(inside?tunnel:outdoor).has(wrap(s))

const row=[
  ...outdoorLampStations.map(s=>({s,inside:false,bridge:false})),
  ...tunnelLampStations.map(s=>({s,inside:true,bridge:false})),
  ...CROSSINGS.map(s=>({s,inside:false,bridge:true}))
].sort((a,b)=>a.s-b.s)
type Visit=(slot:number,station:number,inside:boolean,gain:number,bridge:boolean)=>void

// Three slots hand over smoothly from one fixture to the next. A fractional
// row index keeps the fade even across irregular gaps.
export function forEachLocalLamp(s:number,visit:Visit){
  const count=row.length,first=row[0].s,position=first+wrap(s-first)
  let left=0,right=count
  while(right-left>1){
    const mid=(left+right)>>>1
    if(row[mid].s<=position)left=mid
    else right=mid
  }
  const start=row[left].s,end=row[left+1]?.s??first+LENGTH
  const index=left+(position-start)/(end-start),nearest=Math.round(index)
  for(let slot=0;slot<3;slot++){
    const j=nearest+slot-1,lamp=row[(j+count)%count]
    const fade=Math.min(1,Math.max(0,(1.5-Math.abs(index-j))/.65))
    visit(slot,lamp.s,lamp.inside,fade*fade*(3-2*fade),lamp.bridge)
  }
}
// Tunnel fixtures light the road through the pavement shader instead.
export const forEachLocalPointLamp=(s:number,visit:Visit)=>forEachLocalLamp(s,(slot,at,inside,gain,bridge)=>
  visit(slot,at,inside,inside?0:gain,bridge))
