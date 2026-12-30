import {test} from 'node:test'
import assert from 'node:assert/strict'
import { CROSSINGS, LENGTH, TUNNEL } from './road.ts'
import { lampInstalled, missingOutdoorPoolIntervals, forEachLocalLamp, forEachLocalPointLamp, outdoorLampStations, OUTDOOR_LAMPS, tunnelLampStations, TUNNEL_LAMPS } from './roadLights.ts'

function localLamps(s:number) {
  const result=new Map<number,{inside:boolean,gain:number}>()
  forEachLocalLamp(s,(slot,station,inside,gain)=>{
    assert.equal(slot,result.size)
    result.set(station,{inside,gain})
  })
  assert.equal(result.size,3)
  return result
}

test('physical fixtures and the local point-light row agree at both portals and the lap seam',()=>{
  assert.equal(outdoorLampStations.length,124)
  for(const s of outdoorLampStations){
    assert.deepEqual(localLamps(s).get(s),{inside:false,gain:1})
    assert.ok(lampInstalled(s,false) && lampInstalled(s+LENGTH,false) && lampInstalled(s-LENGTH,false))
    assert.ok(!CROSSINGS.some(x=>Math.abs(s-x)<9))
    assert.ok(s<TUNNEL[0] || s>=TUNNEL[1])
  }
  assert.deepEqual(localLamps(-1),localLamps(LENGTH-1))
  assert.deepEqual(localLamps(0),localLamps(LENGTH))
  assert.equal(tunnelLampStations.length,50)
  assert.equal(tunnelLampStations[0],TUNNEL[0]+5)
  assert.equal(tunnelLampStations.at(-1),2717.5)
  for(const s of tunnelLampStations){
    assert.deepEqual(localLamps(s).get(s),{inside:true,gain:1})
    assert.ok(lampInstalled(s,true))
    assert.ok(s>TUNNEL[0] && s<TUNNEL[1])
  }
  assert.ok(!lampInstalled(tunnelLampStations[0]-TUNNEL_LAMPS.spacing,true))
  assert.ok(!lampInstalled(tunnelLampStations.at(-1)!+TUNNEL_LAMPS.spacing,true))
})

test('every unbuilt outdoor lamp masks its baked lobe, but leaves neighbouring real pools intact',()=>{
  const omitted:number[]=[]
  const masked=(s:number)=>missingOutdoorPoolIntervals.some(([from,to])=>s>=from && s<=to)
  for(let s=OUTDOOR_LAMPS.anchor;s<LENGTH;s+=OUTDOOR_LAMPS.spacing){
    const installed=lampInstalled(s,false)
    if(!installed)omitted.push(s)
    for(const delta of [-24.9,-12.5,0,12.5,24.9]){
      const point=(s+delta+LENGTH)%LENGTH
      assert.equal(masked(point),!installed,'Incorrect road pool near station '+s)
    }
  }
  assert.deepEqual(omitted.filter(s=>s<TUNNEL[0] || s>=TUNNEL[1]),[1418,3318,5018])
  assert.equal(omitted.length,16)
  assert.equal(missingOutdoorPoolIntervals.length,4)
  // Suppression switches only at cos² zeros so there are no hard light bands.
  for(const edge of missingOutdoorPoolIntervals.flat())
    assert.ok(((Math.cos((edge-OUTDOOR_LAMPS.anchor)*Math.PI*2/OUTDOOR_LAMPS.spacing)+1)*.5)**2<1e-12)
})

test('each portal uses both fixture types, without a pop at the portal or a slot handoff',()=>{
  for(const edge of TUNNEL){
    for(const s of [edge-.01,edge,edge+.01]){
      const lit=[...localLamps(s)].filter(([,lamp])=>lamp.gain>0)
      assert.ok(lit.some(([,lamp])=>lamp.inside) && lit.some(([,lamp])=>!lamp.inside))
      for(const [station,lamp] of lit)assert.ok(lampInstalled(station,lamp.inside))
    }
    // Includes the midpoints where one of the three slots changes fixture.
    for(let s=edge-65;s<=edge+65;s+=.25){
      const a=localLamps(s-.0001),b=localLamps(s+.0001)
      for(const station of new Set([...a.keys(),...b.keys()]))
        assert.ok(Math.abs((a.get(station)?.gain??0)-(b.get(station)?.gain??0))<.00005)
    }
  }
  for(const s of [1418,3318,5018])
    assert.equal(localLamps(s).get(s)?.gain??0,0)
})

test('regular rows retain the original three-lamp intensity profile, even across the lap seam',()=>{
  for(const [s,grid,inside] of [[1,OUTDOOR_LAMPS,false],[1300,OUTDOOR_LAMPS,false],[2311,TUNNEL_LAMPS,true]] as const){
    const index=(s-grid.anchor)/grid.spacing, nearest=Math.round(index)
    const local=localLamps(s)
    for(const i of [nearest-1,nearest,nearest+1]){
      const station=(grid.anchor+i*grid.spacing+LENGTH)%LENGTH
      const t=Math.min(1,Math.max(0,(Math.abs(i-index)-.85)/.65))
      const lamp=local.get(station)!
      assert.equal(lamp.inside,inside)
      assert.ok(Math.abs(lamp.gain-(1-t*t*(3-2*t)))<1e-12)
    }
  }
})

test('main branch crossing lamps survive the shared fixture row without restoring omitted masts',()=>{
  for(const crossing of CROSSINGS){
    const active=new Map<number,{bridge:boolean,gain:number}>()
    forEachLocalLamp(crossing,(_,station,_inside,gain,bridge)=>active.set(station,{bridge,gain}))
    assert.deepEqual(active.get(crossing),{bridge:true,gain:1})
    for(const [station,lamp] of active)if(lamp.gain>0 && !lamp.bridge)
      assert.ok(lampInstalled(station,false))
    for(let s=crossing-35;s<=crossing+35;s+=.25){
      const a=localLamps(s-.0001),b=localLamps(s+.0001)
      for(const station of new Set([...a.keys(),...b.keys()]))
        assert.ok(Math.abs((a.get(station)?.gain??0)-(b.get(station)?.gain??0))<.00005)
    }
  }
})

test('dynamic lamp slots suppress only tunnel spill across the entire lap',()=>{
  const slots=(s:number,visit:typeof forEachLocalLamp)=>{
    const row:{slot:number,station:number,inside:boolean,gain:number,bridge:boolean}[]=[]
    visit(s,(slot,station,inside,gain,bridge)=>row.push({slot,station,inside,gain,bridge}))
    return row
  }
  // A quarter-metre sweep covers every fixture, crossing, omitted mast and
  // both portals; keep the same slot and station even when its gain is zero.
  for(let s=0;s<LENGTH;s+=.25){
    const expected=slots(s,forEachLocalLamp)
      .map(lamp=>({...lamp,gain:lamp.inside?0:lamp.gain}))
    assert.deepEqual(slots(s,forEachLocalPointLamp),expected,'Incorrect dynamic row at station '+s)
  }
  for(const s of [0,LENGTH,-.01,1,...TUNNEL.flatMap(edge=>[edge-.001,edge,edge+.001])])
    assert.deepEqual(slots(s,forEachLocalPointLamp),slots(s+LENGTH,forEachLocalPointLamp))
})

test('all reused slots are explicitly cleared inside the tunnel and restored outside',()=>{
  const intensity=[0,0,0]
  const update=(s:number)=>{
    const visited:number[]=[]
    forEachLocalPointLamp(s,(slot,_station,_inside,gain)=>{
      visited.push(slot)
      intensity[slot]=gain
    })
    assert.deepEqual(visited,[0,1,2])
    return [...intensity]
  }
  const mid=(TUNNEL[0]+TUNNEL[1])/2
  const outside=[TUNNEL[0]-150,TUNNEL[1]+150]
  for(const from of outside){
    const to=outside.find(s=>s!==from)!
    const previous=update(from)
    assert.ok(previous.every(gain=>gain>0))
    assert.deepEqual(update(mid),[0,0,0])
    assert.ok(update(to).every(gain=>gain>0))
    assert.deepEqual(update(mid),[0,0,0])
    assert.deepEqual(update(from),previous)
  }
})
