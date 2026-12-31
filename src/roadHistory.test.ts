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
  const {data,width,height}=historyMap()
  assert(width<=8192 && height===ROUTES.length+1 && data.length===width*height*4)
  for(const [i,{from,to,entry,rejoin}] of ROUTES.entries()){
    for(const [s,parent] of [[from+5,entry],[to-5,rejoin]]){
      const split=fork(s,i+1)!
      assert(split.offset<17 && split.parent===parent)
      assert.equal(surfaceAt(s,i+1),surfaceAt(s,parent))
      const offset=(route:number)=>4*(width*route+Math.floor(s/CELL))
      assert.deepEqual(data.slice(offset(i+1),offset(i+1)+4),data.slice(offset(parent),offset(parent)+4))
    }
  }
})
