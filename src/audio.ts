import type {Frame} from './types.ts'
import {specs,tireScreech} from './dynamics.ts'
import {apart,distance,TUNNEL} from './road.ts'
import {RecordingPreview} from './recordings.ts'
import {createEngine} from './engineVoice.ts'
import {ambience,type Surroundings} from './ambience.ts'

const bound=(x:number)=>Math.min(1,Math.max(0,x))
const fade=(param:AudioParam,v:number,t:number,smoothing=.038)=>param.setTargetAtTime(v,t,smoothing)
const rpm=[500,2500,6500]
// Backup for browsers without audio worklets: one shared set of recordings,
// revoiced by model. Each layer is RMS-normalized by loop().
const mixes=[
  {pitch:.97, cabin:4550, engine:.093, exhaust:.137, coast:.041, lift:.053},
  {pitch:1, cabin:3280, engine:.081, exhaust:.111, coast:.038, lift:.028},
  {pitch:1.17, cabin:5650, engine:.115, exhaust:.084, coast:.050, lift:.019},
  {pitch:.91, cabin:4240, engine:.073, exhaust:.153, coast:.032, lift:.061},
  {pitch:1, cabin:4850, engine:.115, exhaust:.11, coast:.046, lift:.035}
]

// Overlap the ends in PCM, after decoding. Compressed files have encoder padding.
function loop(ctx:AudioContext,src:AudioBuffer,start=.07,stop=src.duration-.07){
  const n=Math.floor((stop-start)*src.sampleRate)
  const x=Math.floor(.064*src.sampleRate)
  const buffer=ctx.createBuffer(src.numberOfChannels,n-x,src.sampleRate)
  let sum=0
  for(let c=0;c<src.numberOfChannels;c++){
    const a=src.getChannelData(c).subarray(Math.floor(start*src.sampleRate))
    const dst=buffer.getChannelData(c)
    dst.set(a.subarray(x,n))
    for(let i=0;i<x;i++){
      const theta=Math.PI*.5*i/x
      const j=dst.length-x+i
      dst[j]=dst[j]*Math.cos(theta)+a[i]*Math.sin(theta)
    }
    for(let i=0;i<dst.length;i++)sum+=dst[i]*dst[i]
  }
  const scale=1/Math.max(.0005,Math.sqrt(sum/(buffer.length*buffer.numberOfChannels)))
  return {buffer,scale}
}

async function mixer(ctx:AudioContext) {
  const bus=ctx.createGain()
  const volume=ctx.createGain()
  const compressor=ctx.createDynamicsCompressor()
  compressor.threshold.value=-10
  compressor.ratio.value=5
  compressor.knee.value=7
  const cabin=ctx.createBiquadFilter()
  cabin.type='lowpass'
  cabin.Q.value=-2
  const tunnel=ctx.createConvolver()
  const reverb=ctx.createGain()
  reverb.gain.value=0
  const shared=ctx.createGain(),environment=ctx.createGain()
  const shelf=ctx.createBiquadFilter()
  shelf.type='highshelf'
  shelf.frequency.value=3900
  shelf.gain.value=0
  environment.connect(bus)
  bus.connect(cabin).connect(shelf).connect(shared).connect(compressor).connect(volume).connect(ctx.destination)
  bus.connect(tunnel).connect(reverb).connect(cabin)
  const bands=['engine','exhaust','coast','lift']
  const recorded=await createEngine(ctx,bus,shared).catch(()=>null)
  const names=[...(recorded?[]:bands.flatMap(name=>rpm.map(v=>name+'-'+v))),'road','wind','skid','pass','tunnel']
  // Trim and normalise each sample as its decoder finishes. A slow network
  // should not batch the entire bank's PCM work onto one driving frame.
  const sounds=new Map<string,ReturnType<typeof loop>>()
  await Promise.allSettled(names.map(async name=>{
    const response=await fetch('/sound/'+name+'.mp3')
    if(!response.ok)throw Error('Audio unavailable: '+name)
    const a=await ctx.decodeAudioData(await response.arrayBuffer())
    if(name==='tunnel')tunnel.buffer=a
    else sounds.set(name,name==='wind'?loop(ctx,a,10,40):name==='skid'?loop(ctx,a,.1,1.6):name==='pass'?loop(ctx,a,2.48,3.38):loop(ctx,a))
  }))
  function voice(name:string,pan=false,output:AudioNode=environment) {
    const audio=sounds.get(name)
    if(!audio)return ()=>{}
    const source=ctx.createBufferSource()
    const level=ctx.createGain()
    const stereo=pan?ctx.createStereoPanner():null
    source.buffer=audio.buffer
    source.loop=true
    level.gain.value=0
    source.connect(level)
    if(stereo)level.connect(stereo).connect(output)
    else level.connect(output)
    source.start()
    return (gain:number,pitch:number,side=0)=>{
      const t=ctx.currentTime
      fade(source.playbackRate,Math.min(2.05,Math.max(.48,pitch)),t,.022)
      fade(level.gain,Math.max(0,gain)*audio.scale,t)
      if(stereo)fade(stereo.pan,side,t)
    }
  }
  const engine=bands.map(b=>rpm.map(v=>voice(b+'-'+v,false,bus)))
  const wind=voice('wind'),road=voice('road'),tyres=voice('skid')
  const passing=Array.from({length:5},(_,i)=>({id:-1,play:voice(i%2?'road':'pass',true)}))
  const recordings=new RecordingPreview(ctx,compressor),around=ambience(ctx,environment)
  let lastHit=0,lastTime=-1,lastS=0
  // A short, low thud, shared by contacts and the axles crossing a joint.
  function thud(at:number,gain:number,cutoff:number,length:number){
    const buffer=sounds.get('skid')?.buffer
    if(!buffer)return
    const hit=ctx.createBufferSource(),g=ctx.createGain(),filter=ctx.createBiquadFilter()
    hit.buffer=buffer
    filter.type='lowpass';filter.frequency.value=cutoff
    hit.playbackRate.value=.31
    g.gain.setValueAtTime(gain,at)
    g.gain.exponentialRampToValueAtTime(.001,at+length)
    hit.connect(filter).connect(g).connect(environment)
    hit.start(at,.05,length+.01)
  }
  // A quick rush of air on the passing side with a soft bell. The bell climbs a
  // pentatonic scale with the combo, so a long chain sounds like one.
  const scale=[0,2,4,7,9,12,14,16,19,21]
  function accent(side:number,strength:number,combo:number,chain=0){
    const t=ctx.currentTime,air=sounds.get('pass')
    if(air){
      const source=ctx.createBufferSource(),level=ctx.createGain(),pan=ctx.createStereoPanner()
      source.buffer=air.buffer
      source.playbackRate.setValueAtTime(1.7,t)
      source.playbackRate.exponentialRampToValueAtTime(.9,t+.32)
      pan.pan.value=side*.8
      level.gain.setValueAtTime(.0001,t)
      level.gain.linearRampToValueAtTime(.16*strength*air.scale,t+.05)
      level.gain.exponentialRampToValueAtTime(.0001,t+.36)
      source.connect(level).connect(pan).connect(compressor)
      source.start(t,0,.4)
    }
    const pitch=523.25*2**(scale[Math.min(scale.length,Math.max(1,combo))-1]/12)
    // Threading lands with a drop in the chest and a rising chord.
    if(chain){
      const drop=ctx.createOscillator(),level=ctx.createGain()
      drop.frequency.setValueAtTime(118,t)
      drop.frequency.exponentialRampToValueAtTime(41,t+.24)
      level.gain.setValueAtTime(.0001,t)
      level.gain.linearRampToValueAtTime(Math.min(.3,.17+.03*chain),t+.012)
      level.gain.exponentialRampToValueAtTime(.0001,t+.42)
      drop.connect(level).connect(compressor)
      drop.start(t)
      drop.stop(t+.44)
    }
    for(const [ratio,gain,late] of [[1,.05,0],[2.01,.016,0],...(chain?[[1.5,.036,.07],[2,.036,.14]]:[])]){
      const tone=ctx.createOscillator(),level=ctx.createGain(),t=ctx.currentTime+late
      tone.frequency.value=pitch*ratio
      level.gain.setValueAtTime(.0001,t)
      level.gain.linearRampToValueAtTime(gain*(.6+.4*strength),t+.008)
      level.gain.exponentialRampToValueAtTime(.0001,t+.34)
      tone.connect(level).connect(compressor)
      tone.start(t)
      tone.stop(t+.36)
    }
  }
  // The relay click of an indicator, a little higher on than off.
  function tick(on:boolean){
    const t=ctx.currentTime,tone=ctx.createOscillator(),level=ctx.createGain()
    tone.type='square'
    tone.frequency.setValueAtTime(on?1850:1380,t)
    tone.frequency.exponentialRampToValueAtTime(on?700:520,t+.012)
    level.gain.setValueAtTime(.022,t)
    level.gain.exponentialRampToValueAtTime(.0001,t+.022)
    tone.connect(level).connect(compressor)
    tone.start(t)
    tone.stop(t+.03)
  }
  return {volume,recordings,engine:recorded,accent,tick,update(frame:Frame,inside:boolean,preview:boolean,place?:Surroundings) {
    const p=frame.player,t=ctx.currentTime
    if(t-lastTime<.012)return
    const dt=Math.min(.1,Math.max(0,t-lastTime))
    lastTime=t
    const wing=preview && specs[p.model].id==='wing'
    if(preview && !wing)recordings.update(p)
    const privateBank=preview && !wing && recordings.current()!==null
    // Fade the entire normal mix, including the tunnel tail, for A/B swaps.
    fade(shared.gain,privateBank?0:1,t,.004)
    fade(environment.gain,wing||privateBank?0:1,t,.004)
    fade(shelf.gain,wing?-8:0,t,.006)
    if(privateBank){
      lastHit=p.impact
      return
    }
    const kmh=Math.abs(p.speed)*3.6
    const timbre=mixes[p.model]
    fade(cabin.frequency,inside?timbre.cabin:15800,t)
    // The same echo answers, more faintly, from the walls of the downtown trench.
    fade(reverb.gain,wing?0:Math.max(.17*(place?.echo??0),.65*bound(p.route?0:Math.min(p.s-TUNNEL[0]+5,TUNNEL[1]+5-p.s)/13)),t,wing?.004:.12)
    const gas=bound(.12+.88*p.throttle), rev=bound(p.rpm/specs[p.model].limit)
    const levels=[timbre.engine*gas,timbre.exhaust*(inside ? .67 : 1)*gas,timbre.coast*(1-gas),timbre.lift*(1-gas)]
    const zone=p.rpm<2500?0:1
    const a=bound(Math.log(p.rpm/rpm[zone])/Math.log(rpm[zone+1]/rpm[zone]))
    if(recorded)recorded.update(p,dt,inside)
    else for(let i=0;i<4;i++)for(let j=0;j<3;j++){
      const mix=j===zone?Math.cos(a*Math.PI/2):j===zone+1?Math.sin(a*Math.PI/2):0
      engine[i][j](levels[i]*mix*(.68+.66*rev),p.rpm*timbre.pitch/rpm[j])
    }
    if(place && !wing)around(place,Math.abs(p.speed),inside,dt)
    if(wing){lastHit=p.impact;return}
    wind((1-.4*(p.draft??0))*.045*bound(kmh/205)**1.6,.77+.003*kmh)
    road(.025*bound(kmh/86)*(1-.45*(place?.snow??0)),.6+.004*kmh)
    // Tires hiss on water and only scrape on snow.
    tyres(.062*tireScreech(p.speed,p.slip)*(1-.55*(place?.rain??0))*(1-.9*(place?.snow??0)),.86+.16*p.slip)
    const cars=[]
    for(const car of frame.traffic){
      const z=distance(car.s,p.s)
      if(Math.abs(z)>=39)continue
      const x=apart(p.s,p,car), squared=x*x+z*z // endless on another road
      if(squared>=39*39)continue
      const v=p.speed-car.speed*Math.cos(car.yaw)
      const gain=(car.highSpeed ? .073 : .05)*bound(Math.abs(v)/22)/(1+squared/36)
      const pitch=(car.highSpeed?1.13:.91)+.05*(car.id%4)
      cars.push({id:car.id,x,z,range:Math.sqrt(squared),gain,v,pitch})
    }
    cars.sort((a,b)=>b.gain-a.gain)
    if(cars.length>passing.length)cars.length=passing.length
    for(const channel of passing)if(!cars.some(c=>c.id===channel.id))channel.id=-1
    for(const c of cars){
      const channel=passing.find(v=>v.id===c.id)??passing.find(v=>v.id===-1)!
      channel.id=c.id
      const approach=c.v*c.z/Math.max(1,c.range)
      channel.play(c.gain,c.pitch*343/(343-approach),Math.tanh(c.x/3))
    }
    for(const ch of passing)if(ch.id===-1)ch.play(0,1)
    if(p.impact>lastHit+.1)thud(t,p.impact*1.8,450,.38)
    lastHit=p.impact
  }}
}

export class DriveAudio {
  private ctx?: AudioContext
  private mix?:Awaited<ReturnType<typeof mixer>>
  private preparing?:Promise<void>
  private selected?:number
  private level=.72
  private preview=false
  setPreview(enabled:boolean){
    this.mix?.recordings.reset()
    this.preview=enabled
  }
  currentClip(){return this.mix?.recordings.current()??null}
  preloadEngine(model:number){
    this.selected=model
    this.mix?.engine?.preload(model)
  }
  private setup(ctx:AudioContext){
    return mixer(ctx).then(mix=>{
      this.mix=mix
      if(this.selected!==undefined)mix.engine?.preload(this.selected)
      this.setVolume(this.level)
    }).catch(error=>{
      this.preparing=undefined
      throw error
    })
  }
  async prepare(){
    if(this.ctx)return this.preparing
    const ctx=this.ctx=new AudioContext({latencyHint:'interactive'})
    // Open the output device during loading. Explicitly suspend even when
    // browser autoplay policy already keeps the context silent.
    await ctx.suspend()
    return this.preparing??=this.setup(ctx)
  }
  async start(){
    const ctx=this.ctx??=new AudioContext({latencyHint:'interactive'})
    // Resume in the original click/key event even if decoding is unfinished.
    await Promise.all([ctx.resume(),this.preparing??=this.setup(ctx)])
  }
  setVolume(value:number){
    this.level=value
    this.mix?.volume.gain.setTargetAtTime(value,this.ctx!.currentTime,.025)
  }
  pause(){void this.ctx?.suspend()}
  capture(){
    if(!this.ctx||!this.mix)throw new Error('Audio is not ready')
    const output=this.ctx.createMediaStreamDestination()
    this.mix.volume.connect(output)
    return output.stream.getAudioTracks()[0]
  }
  update(frame:Frame,cockpit:boolean,place?:Surroundings){this.mix?.update(frame,cockpit,this.preview,place)}
  accent(side:number,strength:number,combo:number,chain=0){this.mix?.accent(side,strength,combo,chain)}
  tick(on:boolean){this.mix?.tick(on)}
  // Which engine is sounding, for the checks.
  engine(){return this.mix?.engine?{ready:this.mix.engine.ready,turbine:this.mix.engine.turbine}:null}
  state(){return this.mix?this.ctx?.state:'loading'}
}
