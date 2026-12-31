import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync,statSync} from 'node:fs'
import vm from 'node:vm'
import {spin,loadOf,surge,voices} from './engineVoice.ts'
import {firingHz} from './recordings.ts'
import {advance,newCar,specs} from './dynamics.ts'
import {road} from './road.ts'
import banks from './engineBanks.json' with {type:'json'}

test('every car has its own recorded bank covering idle to the limiter, with credits',()=>{
  const credits=JSON.parse(readFileSync('assets/engine-sounds.json','utf8')) as {cars:string[],license:string,author:string,url:string}[]
  for(const {id,limit} of specs){
    const bank=(banks as unknown as Record<string,{low:number,high:number}>)[id]
    assert(existsSync(`public/sound/engines/${id}.mp3`) && statSync(`public/sound/engines/${id}.mp3`).size<330000)
    assert(bank.low<=firingHz(id,850)*1.02 && bank.high>=firingHz(id,limit)*.99,id)
    assert(voices[id])
    assert(credits.some(c=>c.cars.includes(id)))
  }
  for(const c of credits)assert(/^(CC0|CC BY) /.test(c.license+' ') && c.author && c.url.startsWith('https://'))
  assert.equal(voices.rx8.whistle[1],0)
  assert(voices.supra.whistle[1]>=4*voices['911'].whistle[1])
})

// Run the real worklet against a bank whose rows are plain firing pulses.
function engine(){
  let Voice:any
  const rate=48000
  vm.runInNewContext(readFileSync('public/sound/engine-worklet.js','utf8'),{sampleRate:rate,Math,
    AudioWorkletProcessor:class{port={}},registerProcessor:(_:string,c:unknown)=>{Voice=c}})
  const {cycle,keep,rows}=banks.layout,pcm=new Float32Array(cycle*keep*rows*2+2)
  for(let i=0;i<pcm.length;i++)pcm[i]=Math.sin(2*Math.PI*6*i/cycle)
  const v=new Voice()
  v.port.onmessage({data:{low:40,high:380,cycle,keep,rows,pcm}})
  return (hz:number,seconds:number)=>{
    const all:number[]=[]
    for(let i=0;i<seconds*rate/128;i++){
      const out=new Float32Array(128)
      v.process([],[[out]],{hz:[hz],load:[1],lift:[0]})
      all.push(...out)
    }
    return all
  }
}
test('the voice sounds at exactly the firing frequency and never clicks or drops out',()=>{
  const play=engine()
  play(60,.5)
  for(const hz of [45,120,250,372]){
    play(hz,.2)
    const x=play(hz,1)
    let rises=0,jump=0,low=9
    for(let i=1;i<x.length;i++){if(x[i-1]<0 && x[i]>=0)rises++;jump=Math.max(jump,Math.abs(x[i]-x[i-1]))}
    for(let i=0;i<x.length-2400;i+=2400)low=Math.min(low,Math.max(...x.slice(i,i+2400)))
    assert(Math.abs(rises-hz)<=Math.max(2,hz*.012),hz+' Hz played as '+rises)
    assert(jump<2*Math.PI*hz/48000*1.15,'click')
    assert(low>.93,'dropout')
  }
})

test('the turbine spools with boost, holds through a gear change and runs down slowly',()=>{
  const flat={...road(0),curvature:0,grade:0,bank:0,wet:0},car=newCar(0,7.3,14,3),limit=specs[3].limit
  let n=.17,least=9,shifts=0,gear=car.pose.gear
  for(let i=0;i<120*9;i++){
    advance(car,{steer:0,throttle:1,brake:0,handbrake:false,analog:true},flat)
    n=spin(n,car.pose.boost!,car.pose.rpm,limit,1/120)
    if(car.pose.gear!==gear){shifts++;gear=car.pose.gear}
    if(i>240)least=Math.min(least,n)
  }
  assert(shifts>=3 && least>.9,'fell to '+least)
  for(let i=0;i<120;i++)n=spin(n,0,3000,limit,1/120)
  assert(n>.6 && n<.9)
  assert(loadOf(1,1)<.25 && loadOf(1,0)===1)
})

test('the Supra flutters in quick pairs, then slower beats, sliding down like the real one',()=>{
  const steady=()=>.5,full=surge(1,steady),soft=surge(.5,steady)
  assert.equal(full.length,13)
  assert(full.at(-1)!.at>.78 && full.at(-1)!.at<.86)
  const gaps=full.slice(1).map((b,i)=>b.at-full[i].at)
  // stu-tu, stu-tu, stu-tu
  for(const i of [0,2,4])assert(gaps[i]<.05 && gaps[i+1]>gaps[i]*1.6)
  assert(gaps.slice(6).every(g=>g>.06 && g<.1))
  for(let i=1;i<full.length;i++)assert(full[i].pitch<full[i-1].pitch)
  assert(full[0].pitch>1500 && full.at(-1)!.pitch<430)
  // Less boost is shorter and starts deeper.
  assert(soft.length<full.length && soft[0].pitch<full[0].pitch*.6 && soft[0].at===0)
  assert(surge(0,steady).length>=3)
  assert.deepEqual(Object.keys(voices).filter(id=>voices[id].flutter>0),['supra'])
})
