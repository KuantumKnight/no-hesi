import test from 'node:test'
import assert from 'node:assert/strict'
import {newCar} from './dynamics.ts'
import {createHud} from './hud.ts'
import type {TrafficPose} from './types.ts'

function drive(best:number){
  const messages:string[]=[]
  let message='',saved=''
  const call={classList:new SetList(),set textContent(text:string){if(text)messages.push(text);message=text}}
  const root={dataset:{},classList:new SetList(),querySelector:(name:string)=>name==='p'?call:{style:{}}}
  const scope=globalThis as {document?:unknown},original=scope.document
  scope.document={querySelector:(name:string)=>name==='#style'?root:{}}
  try{
    const hud=createHud(()=>JSON.stringify({best}),text=>saved=text)
    const player=newCar(1000,7.3,50).pose
    let tick=0
    function step(s:number,traffic:TrafficPose[]=[],impact=0){
      tick+=12
      hud.update({tick,player:{...player,s,impact},traffic},tick*1000/120)
    }
    return {
      hud,messages,get message(){return message},get records(){return JSON.parse(saved)},
      pass(d=11){
        const car={id:tick,s:1000,d,speed:25,model:0,yaw:0,brake:0,highSpeed:false,signal:0,signalTicks:0}
        step(997,[car])
        step(1002,[car])
      },
      pause(){hud.setVisible(false);hud.checkpoint();hud.setVisible(true)},
      coast(){for(let i=0;i<19;i++)step(1010+i*5)},
      crash(){step(1003,[],.6)}
    }
  }finally{
    if(original===undefined)delete scope.document
    else scope.document=original
  }
}

class SetList extends Set<string>{
  remove(name:string){this.delete(name)}
  toggle(name:string,on:boolean){if(on)this.add(name);else this.delete(name)}
}

test('a first run never competes against its own pause checkpoints',()=>{
  const d=drive(0)
  d.pass(10.1)
  d.pause()
  d.pause()
  d.pass(10.1)
  d.crash()
  assert.equal(d.records.close,2)
  assert.deepEqual(d.messages.filter(m=>/best/i.test(m)),[])
})

test('a best fires once, clears on pause, and re-arms only after the run ends',()=>{
  const d=drive(20)
  d.pass()
  assert.equal(d.hud.summary.score,20)
  assert.equal(d.message,'')
  d.pause()
  d.pass()
  assert.equal(d.message,'Personal best!')
  d.pause()
  assert.equal(d.message,'')
  d.pass()
  d.pause()
  d.crash()
  assert.equal(d.records.best,60)
  assert.deepEqual(d.messages,['Personal best!','Run 60'])
  for(let i=0;i<3;i++)d.pass()
  assert.equal(d.messages.length,2)
  d.pass()
  assert.deepEqual(d.messages,['Personal best!','Run 60','Personal best!'])
})

test('an expired record stays gone while later passes continue to score',()=>{
  const d=drive(10)
  d.pass()
  d.coast()
  assert.equal(d.message,'')
  d.pass()
  d.pass()
  assert.deepEqual(d.messages,['Personal best!'])
  assert.equal(d.hud.summary.score,60)
  d.pass(10.1)
  assert.match(d.message,/^Close pass/)
})
