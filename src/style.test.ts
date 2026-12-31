import test from 'node:test'
import assert from 'node:assert/strict'
import {addRun,createStyle,MAX_COMBO,readRecords,jolt,RAZOR} from './style.ts'
import {newCar} from './dynamics.ts'
import {fork,LENGTH,ROUTES} from './road.ts'
import type {Frame,TrafficPose} from './types.ts'

const other=(id:number,s:number,d:number,speed=25):TrafficPose=>({id,s,d,speed,model:0,yaw:0,brake:0,highSpeed:false,signal:0,signalTicks:0})
const frame=(tick:number,s:number,traffic:TrafficPose[],impact=0,speed=50,d=7.3):Frame=>
  ({tick,player:{...newCar(s,d,speed).pose,impact},traffic})
// Move past one car over two frames and return what was awarded.
function pass(style:ReturnType<typeof createStyle>,tick:number,id:number,d:number,at=1000,speed=50){
  style.update(frame(tick,at-3,[other(id,at,d)],0,speed))
  return style.update(frame(tick+12,(at+2)%LENGTH,[other(id,at,d)],0,speed)).events
}

test('tighter passes are worth more and build the combo, ordinary ones only sustain it',()=>{
  const style=createStyle(),combo=()=>style.combo
  assert.equal(pass(style,100,1,11)[0].kind,'pass')
  assert.equal(combo(),1)
  const close=pass(style,200,2,10.1)[0],razor=pass(style,300,3,4.9)[0]
  assert.equal(close.kind,'close')
  assert.equal(razor.kind,'razor')
  assert.deepEqual([close.side,razor.side],[1,-1])
  assert(razor.points>close.points*2)
  assert.equal(combo(),3)
  pass(style,800,4,11)
  assert.equal(combo(),3)
  style.update(frame(800+12+120*5+2,1100,[]))
  assert.equal(combo(),1)
  assert(style.score>0)
})

test('slipping between two cars counts as threading',()=>{
  const style=createStyle(),cars=[other(1,1000,10.4),other(2,1002,4.3)]
  style.update(frame(10,995,cars))
  style.update(frame(22,1001,cars))
  assert.equal(style.update(frame(34,1006,cars)).events[0].kind,'thread')
})

test('cars on another road are never passed, even when the roads meet again',()=>{
  const {from,to}=ROUTES[0],apartAt=(from+to)/2
  for(const [mine,theirs] of [[0,1],[1,0]])for(const highSpeed of [false,true]){
    const style=createStyle()
    const at=(tick:number,s:number,ds:number)=>{
      const f=frame(tick,s,[{...other(1,s+ds,7.3),route:theirs,highSpeed}])
      f.player.route=mine
      return style.update(f)
    }
    at(10,apartAt,3)
    assert.equal(at(22,apartAt+5,-2).events.length,0)
    assert.equal(at(34,apartAt+5,3).lost,false)
    // Ahead before the merge and behind once back together: nobody was passed.
    assert.equal(at(46,to-30,-2).events.length,0)
  }
  // On shared pavement the real sideways distance counts across both roads.
  const style=createStyle(),s=from+Array.from({length:400},(_,i)=>i).find(i=>fork(from+i)!.offset>3)!
  const beside={...other(2,s,7.3),route:1}
  style.update(frame(10,s-3,[beside]))
  const [event]=style.update(frame(22,s+2,[beside])).events
  assert(event.gap>1 && event.side===1)
})

test('threads in one combo are worth more each time and start over when it lapses',()=>{
  const style=createStyle(),chains:number[]=[],value:number[]=[]
  const thread=(tick:number,s:number,id:number)=>{
    const cars=[other(id,s,11),other(id+1,s+2,3.6)]
    style.update(frame(tick,s-5,cars))
    style.update(frame(tick+12,s+1,cars))
    const e=style.update(frame(tick+24,s+6,cars)).events[0]
    chains.push(e.chain);value.push(e.points/e.combo)
  }
  thread(100,1000,1);thread(300,1100,3);thread(500,1200,5);thread(1400,1500,7)
  assert.deepEqual(chains,[1,2,3,1])
  assert(value[1]>value[0]*1.4 && value[2]>value[1]*1.2 && Math.abs(value[3]-value[0])<3)
})

test('no points for slow driving, oncoming cars, repeat passes or being overtaken',()=>{
  const style=createStyle()
  assert.equal(pass(style,10,1,10,1000,20).length,0)
  assert.equal(pass(style,40,2,-3.6).length,0)
  assert.equal(pass(style,70,3,10).length,1)
  assert.equal(pass(style,100,3,10).length,0)
  style.update(frame(200,1003,[other(9,1000,10,70)]))
  assert.equal(style.update(frame(212,1003,[other(9,1008,10,70)])).events.length,0)
})

test('a contact ends the run once, a reset ends it too, and the seam does not matter',()=>{
  const style=createStyle()
  assert.equal(pass(style,10,1,10,LENGTH-1).length,1)
  const {score}=style
  const {ended}=style.update(frame(40,5,[],.6))
  assert.equal(ended!.score,score)
  assert.equal(style.score,0)
  assert.equal(style.update(frame(41,6,[],.58)).ended,null)
  pass(style,400,2,10)
  const reset=frame(500,3000,[])
  reset.player.resetTick=500
  assert(style.update(reset).ended)
})

test('the multiplier is capped and records survive missing or damaged storage',()=>{
  const style=createStyle()
  for(let i=0;i<16;i++)pass(style,100+i*60,i+1,10)
  assert.equal(style.combo,MAX_COMBO)
  for(const text of [null,'','null','{','[]','{"best":"9","combo":-4,"close":null}'])
    assert.deepEqual(readRecords(text),{best:0,combo:0,close:0})
  const records=readRecords('{"best":100,"combo":3,"close":7}')
  assert.equal(addRun(records,{score:90,combo:5,close:2}),false)
  assert.equal(addRun(records,{score:400,combo:2,close:1}),true)
  assert.deepEqual(records,{best:400,combo:5,close:10})
})

test('only razor-close passes jolt the camera, harder the closer they are',()=>{
  assert.equal(jolt(1.2),0)
  assert.equal(jolt(RAZOR),0)
  assert(jolt(.5)>0 && jolt(.1)>jolt(.4) && jolt(0)<=1.3)
})
