import {test} from 'node:test'
import assert from 'node:assert/strict'
import {newCar} from './dynamics.ts'
import {RecordingPreview,availableBanks,firingHz,weights} from './recordings.ts'

const settle=()=>new Promise<void>(done=>setImmediate(done))
const bank=()=>Response.json([100,200,350].map(hz=>({hz,pcm:'AAAAAA=='})))
function setup(){
  const param=()=>({value:0,setTargetAtTime(v:number){this.value=v}})
  const rates:ReturnType<typeof param>[]=[],levels:ReturnType<typeof param>[]=[]
  let starts=0,stops=0
  const clock={
    currentTime:0,
    createBuffer(){return {getChannelData(){return new Float32Array(2)}}},
    createBiquadFilter(){return {frequency:param(),Q:param(),connect(){}}},
    createBufferSource(){
      const playbackRate=param()
      rates.push(playbackRate)
      return {
        loop:false,playbackRate,
        connect(next:AudioNode){return next},disconnect(){},
        start(){assert(this.loop);starts++},stop(){stops++}
      }
    },
    createGain(){
      const gain=param()
      levels.push(gain)
      return {gain,connect(){},disconnect(){}}
    }
  }
  const preview=new RecordingPreview(clock as unknown as AudioContext,{} as AudioNode)
  return {clock,preview,rates,levels,starts:()=>starts,stops:()=>stops}
}

test('exhaust follows firing order, fades between adjacent tones and extrapolates at the ends',()=>{
  const bands=[100,200,350].map(hz=>({hz}))
  assert.equal(firingHz('rx8',6000),200)
  assert.equal(firingHz('911',6000),300)
  assert.deepEqual(weights(bands,30),[1,0,0])
  assert.deepEqual(weights(bands,150),[.5,.5,0])
  assert.deepEqual(weights(bands,275),[0,.5,.5])
  assert.deepEqual(weights(bands,400),[0,0,1])
})

test('sustained revs never restart loops and each shift changes load only once',async t=>{
  t.mock.method(globalThis,'fetch',async()=>bank())
  const {preview,rates,levels,clock,starts,stops}=setup()
  const p=newCar(0,0,0,2).pose
  const level=()=>levels.reduce((sum,x)=>sum+x.value,0)
  preview.update(p)
  await settle()
  preview.update(p)
  assert.equal(preview.current(),'rx8')
  p.throttle=1
  p.rpm=9000
  preview.update(p)
  assert(rates.every(x=>x.value===1.5))
  const full=level()
  clock.currentTime=3
  preview.update(p)
  assert.equal(level(),full)
  p.gear=2
  p.rpm=6000
  preview.update(p)
  const cut=level()
  assert(cut<full*.65)
  assert(rates.every(x=>x.value===1))
  clock.currentTime+=.3
  preview.update(p)
  assert(level()>cut)
  p.throttle=0
  preview.update(p)
  const coast=level()
  p.gear=1
  preview.update(p)
  assert(level()>coast)
  clock.currentTime+=.3
  preview.update(p)
  assert.equal(level(),coast)
  assert.equal(starts(),3)
  p.resetTick=1
  preview.update(p)
  assert.equal(preview.current(),null)
  assert.equal(stops(),3)
  await settle()
  preview.update(p)
  assert.equal(starts(),6)
  preview.reset()
  assert.equal(stops(),6)
})

test('late BMW bank cannot follow a swap and a missing Supra bank retries',async t=>{
  let resolve!:(r:Response)=>void
  const first=new Promise<Response>(done=>resolve=done)
  let pulls=0
  t.mock.method(globalThis,'fetch',async(url:string)=>{
    if(url.includes('competition'))return first
    if(++pulls===1)return new Response(null,{status:404})
    return bank()
  })
  const {preview,starts,clock}=setup()
  const p=newCar(0,0,20,1).pose
  preview.update(p)
  p.model=3
  preview.update(p)
  resolve(bank())
  await settle()
  preview.update(p)
  assert.equal(starts(),0)
  clock.currentTime=5.1
  preview.update(p)
  await settle()
  preview.update(p)
  assert.equal(preview.current(),'supra')
  assert.equal(pulls,2)
  assert.equal(starts(),3)
})


test('the local catalog offers only configured cars and falls back when unavailable',async t=>{
  const request=t.mock.method(globalThis,'fetch',async()=>Response.json(['rx8','unknown']))
  assert.deepEqual([...await availableBanks()],['wing','rx8'])
  request.mock.mockImplementation(async()=>new Response(null,{status:404}))
  assert.deepEqual([...await availableBanks()],['wing'])
  request.mock.mockImplementation(async()=>{throw Error('offline')})
  assert.deepEqual([...await availableBanks()],['wing'])
})
