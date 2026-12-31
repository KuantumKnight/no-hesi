import test from 'node:test'
import assert from 'node:assert/strict'
import {CELL,historyMap,surfaceAt} from './roadHistory.ts'
import {BRIDGES,CROSSINGS,fork,LENGTH,ROUTES,station,TUNNEL} from './road.ts'

test('the road is resurfaced in long, distinct stretches that never repeat',()=>{
  const runs:{length:number,age:number}[]=[]
  let last=surfaceAt(0),from=0
  for(let s=CELL;s<LENGTH;s+=CELL){
    const now=surfaceAt(s+1)
    if(now===last)continue
    runs.push({length:s-from,age:last.age});from=s;last=now
  }
  assert(runs.length>35 && runs.length<120,runs.length+' stretches')
  assert(runs.every(r=>r.length<=1040))
  const seen=new Set(runs.map(r=>r.length+':'+r.age.toFixed(3)))
  assert(seen.size>runs.length*.95)
})
test('bridges, downtown and the tunnel are concrete, and exits match the road they leave',()=>{
  for(const {from,to} of BRIDGES)assert(surfaceAt((from+to)/2).groove===1)
  assert(surfaceAt(CROSSINGS[2]).concrete===1 && surfaceAt(TUNNEL[0]+400).concrete===1)
  assert(surfaceAt(station('cliff')+600).concrete===0)
  for(const [i,{from,to}] of ROUTES.entries())for(const s of [from+5,to-5]){
    assert(fork(s)!.offset<17)
    assert.equal(surfaceAt(s,i+1),surfaceAt(s))
  }
  const {data,width,height}=historyMap()
  assert(width<=8192 && data.length===width*height*4)
})
