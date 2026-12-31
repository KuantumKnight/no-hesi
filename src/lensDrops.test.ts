import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MOST,stepDrops,type Drop} from './lensDrops.ts'

function run(rain:number,spray:number,speed:number,seconds=60){
  let seed=7,landed=0,busiest=0
  const random=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296,drops:Drop[]=[]
  for(let i=0;i<seconds*60;i++){
    const before=drops.length?drops[drops.length-1]:null
    stepDrops(drops,rain,spray,speed,16/9,1/60,random)
    const newest=drops[drops.length-1]
    if(newest && newest!==before && newest.age===0){
      landed++
      assert((newest.x/(16/9)/.5)**2+((newest.y+.05)/.5)**2>1,'The middle of the picture stays clear')
    }
    busiest=Math.max(busiest,drops.length)
  }
  return {rate:landed/seconds,busiest,drops}
}

test('drops land on the outside lens now and then, more in a storm and in spray',()=>{
  assert.equal(run(0,0,40).rate,0)
  const light=run(.4,0,40).rate,storm=run(1,0,40).rate,behind=run(1,1,40)
  assert(light>.15 && light<1,String(light))
  assert(storm>light*2 && storm<4,String(storm))
  assert(behind.rate>storm*2 && behind.busiest<=MOST)
})

test('running drops leave the picture outwards at speed and downwards at rest, then dry',()=>{
  const start=():Drop=>({x:1,y:.6,size:.03,age:0,life:2,run:.3,seed:.5,tail:0,angle:0})
  const fast=[start()],still=[start()]
  for(let i=0;i<60;i++){stepDrops(fast,0,0,50,1.78,1/60);stepDrops(still,0,0,0,1.78,1/60)}
  assert(fast[0].x>1.1 && fast[0].y>.6 && fast[0].tail>0)
  assert(still[0].x===1 && still[0].y<.6)
  for(let i=0;i<120;i++)stepDrops(still,0,0,0,1.78,1/60)
  assert.equal(still.length,0)
})
