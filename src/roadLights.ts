import { CROSSINGS, LENGTH, TUNNEL, wrap } from './road.ts'

/** Match the physical fixture rows before constructing either lighting path. */
export const OUTDOOR_LAMPS = { anchor:18, spacing:50 } as const
export const TUNNEL_LAMPS = { anchor:TUNNEL[0]+5, spacing:12.5 } as const
type LampGrid = { anchor:number, spacing:number }

function stations(grid:LampGrid,end:number){
  const result:number[]=[]
  for(let s=grid.anchor;s<end;s+=grid.spacing)result.push(s)
  return result
}
const outdoorGrid=stations(OUTDOOR_LAMPS,LENGTH)
export const outdoorLampStations=outdoorGrid.filter(s=>
  !(s>=TUNNEL[0] && s<TUNNEL[1]) && !CROSSINGS.some(x=>Math.abs(s-x)<9))
export const tunnelLampStations=stations(TUNNEL_LAMPS,TUNNEL[1])
const outdoor=new Set(outdoorLampStations), tunnel=new Set(tunnelLampStations)

// Each absent fixture leaves out its entire cos² lobe. Edges fall on the
// natural zeros half a spacing from the center; combine adjacent gaps so the
// road material only needs a handful of comparisons, not one per lamp.
const intervals:[number,number][]=[]
for(const s of outdoorGrid)if(!outdoor.has(s)){
  const from=s-OUTDOOR_LAMPS.spacing/2,to=s+OUTDOOR_LAMPS.spacing/2
  const last=intervals.at(-1)
  if(last && last[1]===from)last[1]=to
  else intervals.push([from,to])
}
// Keep the map periodic if a future crossing removes a fixture at the seam.
export const missingOutdoorPoolIntervals=intervals.flatMap(([from,to]):[number,number][]=>{
  if(from<0)return [[0,to],[from+LENGTH,LENGTH]]
  if(to>LENGTH)return [[from,LENGTH],[0,to-LENGTH]]
  return [[from,to]]
})

export function lampInstalled(s:number,inside:boolean){
  return (inside?tunnel:outdoor).has(wrap(s))
}

// Only actual fixtures participate in the local row. The new main branch
// installs separate lights under crossings, so include those in the same
// continuous slot handoff rather than resurrecting skipped outdoor masts.
const localRow=[
  ...outdoorLampStations.map(s=>({s,inside:false,bridge:false})),
  ...tunnelLampStations.map(s=>({s,inside:true,bridge:false})),
  ...CROSSINGS.map(s=>({s,inside:false,bridge:true})),
].sort((a,b)=>a.s-b.s)

export function forEachLocalLamp(s:number,visit:(slot:number,station:number,inside:boolean,gain:number,bridge:boolean)=>void){
  const count=localRow.length, first=localRow[0].s
  const position=first+wrap(s-first)
  let left=0, right=count
  while(right-left>1){
    const mid=(left+right)>>>1
    if(localRow[mid].s<=position)left=mid
    else right=mid
  }
  // A continuous row index preserves the normal fade on evenly spaced rows
  // and interpolates across each irregular pole-to-fixture gap at a portal.
  const start=localRow[left].s, end=localRow[left+1]?.s ?? first+LENGTH
  const index=left+(position-start)/(end-start), nearest=Math.round(index)
  for(let slot=0;slot<3;slot++){
    const j=nearest+slot-1, lamp=localRow[(j+count)%count]
    const fade=Math.min(1,Math.max(0,(1.5-Math.abs(index-j))/.65))
    visit(slot,lamp.s,lamp.inside,fade*fade*(3-2*fade),lamp.bridge)
  }
}

// Tunnel fixtures and pavement pools are already stationary. Keep their rows
// in the shared handoff, but clear their dynamic point-light slots on every
// update so amber spill cannot follow the player through the tunnel.
export function forEachLocalPointLamp(s:number,visit:Parameters<typeof forEachLocalLamp>[1]){
  forEachLocalLamp(s,(slot,station,inside,gain,bridge)=>
    visit(slot,station,inside,inside?0:gain,bridge))
}
