import {specs} from './dynamics.ts'
import {firingHz} from './recordings.ts'
import banks from './engineBanks.json' with {type:'json'}
import type {Player} from './types.ts'

const bound=(x:number)=>Math.min(1,Math.max(0,x))
// What sets each car apart once its own recording is playing. Whistle is the
// compressor tone in Hz at full boost and its level.
export interface Voice {
  level:number // overall
  body:number // low shelf in dB
  bite:number // presence in dB
  whistle:[number,number]
  valve:number // blow-off loudness
  flutter:number // stu-tu-tu-tu when the throttle shuts on boost
  crack:number // ignition cut on an upshift
  pops:number // overrun bangs a second
  whine:number // straight-cut gears
}
export const voices:Record<string,Voice>={
  // GTS race exhaust, strengthened box and loud overrun.
  wing:{level:1.1,body:1.5,bite:3,whistle:[11800,.2],valve:.3,flutter:0,crack:1,pops:9,whine:.35},
  // Standard S58: two small turbos you mostly feel.
  competition:{level:1,body:2.5,bite:0,whistle:[12600,.1],valve:.2,flutter:0,crack:.65,pops:4,whine:0},
  // No turbo. Rotaries spit rather than crackle.
  rx8:{level:1,body:0,bite:3.5,whistle:[0,0],valve:0,flutter:0,crack:0,pops:1.3,whine:.12},
  // One big turbo and a stiff valve, so the boost comes back through it. 10.6 kHz is measured from the dyno recording.
  supra:{level:1,body:3,bite:1,whistle:[10600,1],valve:.7,flutter:1,crack:.8,pops:6.5,whine:0},
  // Twin variable turbines behind the axle.
  '911':{level:1.05,body:1,bite:1.5,whistle:[11200,.24],valve:.4,flutter:0,crack:.6,pops:2.2,whine:.06}
}

// The turbine speeds up with boost and, as in the recording, takes seconds to
// run down again after the throttle shuts.
export function spin(now:number,boost:number,rpm:number,limit:number,dt:number){
  const goal=.17+.12*rpm/limit+.71*boost
  return now+(goal-now)*(1-Math.exp(-dt/(goal>now?.16:3.1)))
}
// Compressor surge, the "stu-tu, stu-tu, stu-tu-tu-tu". Air stalls, falls back
// through the wheel and catches again. Gaps, pitch and loudness are measured
// from a Supra: quick pairs at first, then slower single beats, as the slug of
// air slides from 1.6 kHz down to 400 Hz.
const BEATS=[43,73,41,74,36,82,74,87,68,96,66,80,0],PITCH=[1600,1250,1200,1000,780,740,680,570,530,500,440,425,410]
const LEVEL=[1,.88,.98,.8,.95,.76,.84,.74,.7,.6,.46,.36,.24]
export interface Beat {at:number,pitch:number,level:number}
// Less boost joins further down the slide, so it is shorter and deeper.
export function surge(pressure:number,random=Math.random):Beat[]{
  const beats:Beat[]=[],first=Math.round((1-bound(pressure))*9)
  for(let i=first,at=0;i<BEATS.length;i++){
    beats.push({at,pitch:PITCH[i]*(1+(random()-.5)*.05),level:LEVEL[i]*(.93+.14*random())})
    at+=BEATS[i]/1000*(.97+.06*random())
  }
  return beats
}
const hissOf=new WeakMap<BaseAudioContext,AudioBuffer>()
function hissFor(ctx:BaseAudioContext){
  let buffer=hissOf.get(ctx)
  if(!buffer){
    buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate)
    const noise=buffer.getChannelData(0)
    for(let i=0,h=1;i<noise.length;i++){h=Math.imul(h,1664525)+1013904223|0;noise[i]=(h>>>0)/2147483648-1}
    hissOf.set(ctx,buffer)
  }
  return buffer
}
// Schedules one flutter into out and returns when it ends.
export function playSurge(ctx:BaseAudioContext,out:AudioNode,at:number,beats:Beat[],gain:number,chirp:number){
  // The wheel yelps once as the flow lets go.
  if(chirp){
    const osc=ctx.createOscillator(),env=ctx.createGain()
    osc.frequency.setValueAtTime(8700,at);osc.frequency.exponentialRampToValueAtTime(8250,at+.075)
    env.gain.setValueAtTime(.0001,at)
    env.gain.exponentialRampToValueAtTime(gain*chirp,at+.008)
    env.gain.setValueAtTime(gain*chirp,at+.04)
    env.gain.exponentialRampToValueAtTime(.0001,at+.085)
    osc.connect(env).connect(out);osc.start(at);osc.stop(at+.09)
    at+=.06
  }
  const end=at+beats.at(-1)!.at+.09
  const air=ctx.createBufferSource(),top=ctx.createBiquadFilter(),mid=ctx.createBiquadFilter(),slug=ctx.createBiquadFilter()
  const topGain=ctx.createGain(),midGain=ctx.createGain(),slugGain=ctx.createGain(),wave=ctx.createGain(),note=ctx.createOscillator(),noteGain=ctx.createGain()
  air.buffer=hissFor(ctx);air.loop=true
  top.type='bandpass';top.frequency.value=7600;top.Q.value=.9;topGain.gain.value=.62
  mid.type='bandpass';mid.frequency.value=2700;mid.Q.value=.7;midGain.gain.value=.5
  slug.type='bandpass';slug.Q.value=3.2;slugGain.gain.value=3.2
  note.type='triangle';noteGain.gain.value=.3
  wave.gain.setValueAtTime(.0001,at)
  slug.frequency.setValueAtTime(beats[0].pitch,at);note.frequency.setValueAtTime(beats[0].pitch,at)
  for(const [i,{at:after,pitch,level}] of beats.entries()){
    const t=at+after,gap=(beats[i+1]?.at??after+.09)-after,v=gain*level
    // A hard "t", then a "u" that sinks until the next one lands.
    wave.gain.linearRampToValueAtTime(v,t+.007)
    wave.gain.setValueAtTime(v,t+.007+gap*.16)
    wave.gain.exponentialRampToValueAtTime(Math.max(.0001,v*(beats[i+1]?.2:.002)),t+gap*.9)
    for(const f of [slug.frequency,note.frequency]){
      f.setValueAtTime(pitch*1.12,t);f.exponentialRampToValueAtTime(pitch*.84,t+gap*.88)
    }
  }
  air.connect(top).connect(topGain).connect(wave)
  air.connect(mid).connect(midGain).connect(wave)
  air.connect(slug).connect(slugGain).connect(wave)
  note.connect(noteGain).connect(wave)
  wave.connect(out)
  air.start(at,Math.random()*.8);air.stop(end+.02)
  note.start(at);note.stop(end+.02)
  return end
}
export const loadOf=(throttle:number,shifting:number)=>bound(throttle)*(1-.82*bound(shifting))

type Bank={low:number,high:number,cycle:number,keep:number,rows:number,pcm:Float32Array}

export async function createEngine(ctx:AudioContext,bus:AudioNode,cabinBypass:AudioNode){
  await ctx.audioWorklet.addModule('/sound/engine-worklet.js')
  const {layout}=banks,cache=new Map<string,Promise<Bank>>()
  const load=(id:string)=>{
    let bank=cache.get(id)
    if(!bank){
      bank=fetch('/sound/engines/'+id+'.mp3').then(async r=>{
        if(!r.ok)throw Error('Engine unavailable: '+id)
        const audio=await ctx.decodeAudioData(await r.arrayBuffer()),need=layout.cycle*layout.keep*layout.rows*2+2
        const pcm=new Float32Array(need),scale=1/.19
        pcm.set(audio.getChannelData(0).subarray(0,need))
        for(let i=0;i<pcm.length;i++)pcm[i]*=scale
        return {...(banks as unknown as Record<string,{low:number,high:number}>)[id],...layout,pcm}
      })
      bank.catch(()=>cache.delete(id))
      cache.set(id,bank)
    }
    return bank
  }
  const node=new AudioWorkletNode(ctx,'engine-voice',{numberOfInputs:0,outputChannelCount:[1]})
  const param=(name:string)=>node.parameters.get(name)!
  const body=ctx.createBiquadFilter(),bite=ctx.createBiquadFilter(),level=ctx.createGain()
  body.type='lowshelf';body.frequency.value=170
  bite.type='peaking';bite.frequency.value=2600;bite.Q.value=.7
  level.gain.value=0
  node.connect(body).connect(bite).connect(level).connect(bus)

  const hiss=hissFor(ctx)
  // The whistle carries over the cabin's sound deadening, so it skips the filter.
  const tone=(ratio:number,share:number)=>{
    const osc=ctx.createOscillator(),gain=ctx.createGain()
    gain.gain.value=0
    osc.connect(gain).connect(cabinBypass)
    osc.start()
    return {osc,gain,ratio,share}
  }
  const tones=[tone(1,1),tone(.5,.55)],rush=ctx.createBufferSource(),rushBand=ctx.createBiquadFilter(),rushGain=ctx.createGain()
  rush.buffer=hiss;rush.loop=true
  rushBand.type='bandpass';rushBand.Q.value=2.2;rushGain.gain.value=0
  rush.connect(rushBand).connect(rushGain).connect(cabinBypass)
  rush.start()
  const gears=ctx.createOscillator(),gearGain=ctx.createGain()
  gears.type='triangle';gearGain.gain.value=0
  gears.connect(gearGain).connect(cabinBypass)
  gears.start()

  // One short burst of filtered noise. Everything that bangs or breathes is one.
  function burst(at:number,length:number,gain:number,from:number,to:number,q:number,type:BiquadFilterType,out:AudioNode){
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),env=ctx.createGain()
    source.buffer=hiss
    filter.type=type;filter.Q.value=q
    filter.frequency.setValueAtTime(from,at)
    filter.frequency.exponentialRampToValueAtTime(to,at+length)
    env.gain.setValueAtTime(.0001,at)
    env.gain.linearRampToValueAtTime(gain,at+Math.min(.006,length*.15))
    env.gain.exponentialRampToValueAtTime(.0001,at+length+.03)
    source.connect(filter).connect(env).connect(out)
    source.start(at,Math.random()*1.5,length+.05)
  }
  const pop=(at:number,strength:number)=>{
    burst(at,.05+.05*strength,.5*strength,1500+900*Math.random(),260,.8,'lowpass',bus)
    burst(at,.012,.3*strength,3800,1500,.7,'bandpass',bus)
  }

  let surging:GainNode|null=null,surgeEnd=0
  function flutter(at:number,beats:Beat[],gain:number,chirp:number){
    const out=ctx.createGain()
    out.connect(cabinBypass)
    surging=out
    return surgeEnd=playSurge(ctx,out,at,beats,gain,chirp)
  }

  let model=-1,ready=false,turbine=.17,gear=0,shiftAt=-9,up=false,wide=0,liftAt=-9,liftRpm=0,liftBoost=0,nextPop=0,resetTick:number|undefined
  function update(p:Player,dt:number,inside:boolean){
    const t=ctx.currentTime,{id,limit,shiftTime}=specs[p.model],voice=voices[id]
    if(model!==p.model){
      model=p.model;ready=false
      level.gain.setTargetAtTime(0,t,.02)
      const wanted=model
      load(id).then(bank=>{
        if(model!==wanted)return
        node.port.postMessage(bank)
        body.gain.value=voice.body;bite.gain.value=voice.bite
        ready=true
      }).catch(()=>{if(model===wanted)model=-1})
      gear=p.gear;turbine=.17;shiftAt=liftAt=-9
    }
    if(resetTick!==p.resetTick){resetTick=p.resetTick;gear=p.gear;shiftAt=liftAt=-9}
    if(!ready)return
    const rev=bound(p.rpm/limit),boost=p.boost??0
    if(p.gear!==gear){
      if(p.gear>0 && gear>0){
        up=p.gear>gear;shiftAt=t
        // An upshift under power cuts the spark: a crack, then the next gear.
        if(up && voice.crack && p.throttle>.45 && rev>.45)pop(t+.012,voice.crack*(.45+.55*rev))
        if(up && voice.flutter>.5 && boost>.6)flutter(t+.015,surge(1).slice(2,5).map((b,_,all)=>({...b,at:b.at-all[0].at})),.2*voice.flutter*boost,0)
      }
      gear=p.gear
    }
    const shifting=up?bound(1-(t-shiftAt)/shiftTime):0,pedal=loadOf(p.throttle,shifting)
    param('hz').setTargetAtTime(firingHz(id,p.rpm),t,.012)
    // Loudness follows both revs and throttle. Off the pedal the other bank,
    // recorded on the overrun, takes over.
    const loud=.055+.155*rev**1.15
    param('load').setTargetAtTime(loud*Math.sqrt(pedal)*(.62+.38*pedal),t,.022)
    param('lift').setTargetAtTime(loud*.62*Math.sqrt(1-pedal),t,.03)
    level.gain.setTargetAtTime(voice.level,t,.05)

    turbine=spin(turbine,boost,p.rpm,limit,dt)
    const [pitch,gain]=voice.whistle,air=Math.max(0,(turbine-.2)/.8)
    for(const {osc,gain:g,ratio,share} of tones){
      osc.frequency.setTargetAtTime(Math.max(30,pitch*turbine*ratio),t,.02)
      g.gain.setTargetAtTime(gain*share*.045*air**1.6*(inside?.8:1)*(.35+.65*boost),t,.03)
    }
    rushBand.frequency.setTargetAtTime(Math.max(200,pitch*turbine*.62),t,.03)
    rushGain.gain.setTargetAtTime(gain*.11*boost*air*(inside?.7:1),t,.04)
    // Mesh frequency of a roughly 27-tooth gear on the output shaft.
    gears.frequency.setTargetAtTime(Math.max(20,Math.abs(p.speed)*13.5),t,.02)
    gearGain.gain.setTargetAtTime(voice.whine*.014*bound(Math.abs(p.speed)/45)*(.4+.6*pedal),t,.05)

    // Back on the pedal, the throttle opens and the surge stops at once.
    if(surging && (p.throttle>.5 && t>shiftAt+.25 || t>surgeEnd)){
      surging.gain.setTargetAtTime(0,t,.012)
      surging=null
    }
    if(p.throttle>.35)wide=Math.max(p.throttle,wide-dt*2)
    if(wide>.55 && p.throttle<.2){
      liftAt=t;liftRpm=rev;liftBoost=boost;wide=0;nextPop=t+.09
      const pressure=Math.max(boost,air*.8)
      if(voice.valve && pressure>.35){
        // The valve only gets the last of the pressure once the surge is over.
        const vent=voice.flutter>.5?flutter(t+.012,surge(pressure),.34*voice.flutter*(.55+.45*pressure),.3*pressure):t+.015
        if(voice.flutter<=.5)burst(vent,.18+.2*voice.valve,.13*voice.valve*pressure,6400,4300,1.3,'bandpass',cabinBypass)
      }
    }
    // Unburnt fuel lights in the pipe for a second or two after a hard run.
    const since=t-liftAt
    if(voice.pops && since<1.9 && p.throttle<.2 && rev>.38 && liftRpm>.5 && t>=nextPop){
      const heat=(1-since/1.9)*liftRpm*(.7+.3*liftBoost)
      pop(t+.004,(.35+.65*Math.random())*heat*(id==='rx8'?1.15:.8))
      nextPop=t-Math.log(1-Math.random()*.98)/(voice.pops*heat+.3)
    }
  }
  return {update,node,preload:(m:number)=>{void load(specs[m].id).catch(()=>{})},get ready(){return ready},get turbine(){return turbine}}
}
