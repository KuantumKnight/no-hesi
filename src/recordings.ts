import {clamp,specs} from './dynamics.ts'
import type {Player} from './types.ts'

// Only the local preview advertises installed banks. The normal game never
// probes for recordings. Wing uses the game's existing audio with a shelf.
export async function availableBanks(){
  const ids=new Set(['wing'])
  try{
    const response=await fetch('/__audition/catalog',{method:'POST',cache:'no-store',signal:AbortSignal.timeout(2000)})
    if(response.ok){
      const installed:unknown=await response.json()
      if(Array.isArray(installed))for(const {id} of specs)if(installed.includes(id))ids.add(id)
    }
  }catch{/* A static preview still supports the filtered Winged M4. */}
  return ids
}

type Encoded={hz:number,pcm:string}
type Band={hz:number,buffer:AudioBuffer}
type Voice={hz:number,source:AudioBufferSourceNode,level:GainNode}

// Source anchors are acoustic estimates. Each prepared grain has been
// resampled to the same 200 Hz firing order and aligned to the same phase.
export function firingHz(id:string,rpm:number){
  return rpm*(id==='rx8'?2:3)/60
}

export function weights(bands:{hz:number}[],hz:number){
  const upper=bands.findIndex(b=>b.hz>=hz)
  if(upper<=0)return bands.map((_,i)=>Number(i===(upper===0?0:bands.length-1)))
  const low=bands[upper-1].hz
  const x=(hz-low)/(bands[upper].hz-low)
  // The carrier is coherent, so equal-power fades would boost it mid-blend.
  return bands.map((_,i)=>i===upper?x:i===upper-1?1-x:0)
}

export class RecordingPreview {
  private cache=new Map<string,Promise<Band[]>>()
  private voices:Voice[]=[]
  private model=-1
  private generation=0
  private resetTick?:number
  private gear=0
  private shiftAt=-Infinity
  private up=false
  private retry=0
  private ctx:AudioContext
  private filter:BiquadFilterNode
  constructor(ctx:AudioContext,bus:AudioNode){
    this.ctx=ctx
    this.filter=ctx.createBiquadFilter()
    this.filter.type='lowpass'
    this.filter.Q.value=-3
    this.filter.connect(bus)
  }

  private load(id:string){
    let result=this.cache.get(id)
    if(!result){
      result=fetch('/__audition/'+id,{method:'POST',cache:'no-store',signal:AbortSignal.timeout(5000)})
        .then(async response=>{
          if(!response.ok)throw Error('Unavailable exhaust')
          const bands:Encoded[]=await response.json()
          if(!bands.length)throw Error('Empty bank')
          return bands.map(({hz,pcm})=>{
            const bytes=Uint8Array.from(atob(pcm),c=>c.charCodeAt(0))
            const samples=new DataView(bytes.buffer)
            const buffer=this.ctx.createBuffer(1,bytes.length/2,48000)
            const out=buffer.getChannelData(0)
            for(let i=0;i<out.length;i++)out[i]=samples.getInt16(i*2,true)/32768
            return {hz,buffer}
          })
        })
        .catch(error=>{this.cache.delete(id);throw error})
      this.cache.set(id,result)
    }
    return result
  }

  private prepare(id:string){
    const generation=this.generation,ctx=this.ctx
    this.retry=Infinity
    this.load(id).then(bands=>{
      if(generation!==this.generation)return
      // Start together on the next update with the latest engine speed.
      this.voices=bands.map(({hz,buffer})=>{
        const source=ctx.createBufferSource(),level=ctx.createGain()
        source.buffer=buffer
        source.loop=true
        source.connect(level).connect(this.filter)
        level.gain.value=0
        source.onended=()=>{source.disconnect();level.disconnect()}
        return {hz,source,level}
      })
      this.started=false
    }).catch(()=>{
      if(generation===this.generation)this.retry=ctx.currentTime+5
    })
  }

  private started=false
  reset(){
    const t=this.ctx.currentTime
    for(const {source,level} of this.voices){
      if(this.started){
        level.gain.setTargetAtTime(0,t,.005)
        source.stop(t+.035)
      }else{
        source.disconnect()
        level.disconnect()
      }
    }
    this.voices=[]
    this.started=false
    this.generation++
    this.model=-1
    this.gear=0
    this.shiftAt=-Infinity
    this.retry=0
  }

  update(p:Player){
    const {id,shiftTime,limit}=specs[p.model]
    if(this.model!==p.model || this.resetTick!==p.resetTick){
      this.reset()
      this.model=p.model
      this.resetTick=p.resetTick
    }
    const t=this.ctx.currentTime
    if(t>=this.retry)this.prepare(id)
    if(p.gear>0 && this.gear>0 && this.gear!==p.gear){
      this.shiftAt=t
      this.up=p.gear>this.gear
    }
    this.gear=p.gear
    if(!this.voices.length)return
    // The drivetrain already models rev matching. Only modulate load during
    // the torque cut, never add a second pitch ramp or recorded shift sound.
    const transient=clamp(1-(t-this.shiftAt)/shiftTime,0,1)
    const load=clamp(p.throttle+(this.up?-.74*p.throttle:.34)*transient,0,1)
    const gain=(.34+.82*load)*(.81+.24*p.rpm/limit)
    const hz=firingHz(id,p.rpm)
    const blend=weights(this.voices,hz)
    this.filter.frequency.setTargetAtTime(1100+1850*load+500*p.rpm/limit,t,.023)
    this.voices.forEach(({source,level},i)=>{
      if(!this.started){
        source.playbackRate.value=hz/200
        source.start(t)
      }else source.playbackRate.setTargetAtTime(hz/200,t,.012)
      level.gain.setTargetAtTime(gain*blend[i],t,.016)
    })
    this.started=true
  }
  current(){return this.started?specs[this.model].id:null}
}
