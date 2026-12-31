import {BRIDGES,CROSSINGS,road,TUNNEL} from './road.ts'
import {wipers} from './wipers.ts'
import type {Player} from './types.ts'

// How much of each surrounding the driver should hear, 0 to 1.
export interface Surroundings {rain:number,shore:number,city:number,echo:number,bridge:number,snow:number,country:number,night:number}
interface Land {height(x:number,z:number):number,extra:Uint8ClampedArray,sample(data:Uint8ClampedArray,channel:number,x:number,z:number):number}
const soft=(t:number)=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)}

export function surroundings(p:Pick<Player,'s'|'d'|'route'>,land:Land,rain:number,night:boolean):Surroundings {
  const at=road(p.s,p.d,p.route),route=p.route??0
  // Search outwards for water. Height above it matters as much as distance.
  let water=900
  for(const range of [25,60,110,180,280])if(water>range)for(let k=0;k<8;k++){
    const a=k*Math.PI/4
    if(land.height(at.x+Math.cos(a)*range,at.z+Math.sin(a)*range)<.3){water=range;break}
  }
  const bridge=route?0:Math.max(0,...BRIDGES.map(b=>soft((p.s-b.from)/80)*soft((b.to-p.s)/80)))
  const under=route?0:soft((p.s-TUNNEL[0]+12)/24)*soft((TUNNEL[1]+12-p.s)/24),open=1-under
  const trench=route?0:soft((p.s-CROSSINGS[0]+230)/90)*soft((CROSSINGS.at(-1)!+230-p.s)/90)
  const city=land.sample(land.extra,0,at.x,at.z)*open
  const shore=soft(1.25-Math.hypot(water,(at.y-3)*1.6)/300)*open
  return {rain:rain*open*(1-at.snow),shore,city,echo:trench,bridge,snow:at.snow,country:(1-city)*(1-at.snow)*(1-bridge)*open,night:Number(night)}
}

// Everything here is synthesized from noise and tones, so it adds no downloads.
export function ambience(ctx:AudioContext,output:AudioNode){
  const noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate),data=noise.getChannelData(0)
  let seed=99
  for(let i=0;i<data.length;i++){seed=Math.imul(seed,1664525)+1013904223|0;data[i]=seed/2147483648}
  function bed(type:BiquadFilterType,frequency:number,q=.7,rate=1){
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),level=ctx.createGain()
    source.buffer=noise;source.loop=true;source.playbackRate.value=rate
    filter.type=type;filter.frequency.value=frequency;filter.Q.value=q
    level.gain.value=0
    source.connect(filter).connect(level).connect(output)
    source.start(0,Math.random()*3)
    return {level,filter,set(gain:number,smooth=.25){level.gain.setTargetAtTime(gain,ctx.currentTime,smooth)}}
  }
  const rain=bed('highpass',1400),patter=bed('bandpass',420,.8,.7),hiss=bed('bandpass',2600,.6)
  const surf=bed('lowpass',620),swell=bed('bandpass',240,.5,.6),gust=bed('bandpass',310,1.1,.8),town=bed('lowpass',210,.7,.5),crunch=bed('bandpass',1150,.9)
  const crickets=ctx.createOscillator(),chirp=ctx.createOscillator(),gate=ctx.createGain(),insects=ctx.createGain()
  crickets.frequency.value=4350;chirp.type='square';chirp.frequency.value=17;gate.gain.value=0;insects.gain.value=0
  chirp.connect(gate.gain);crickets.connect(gate).connect(insects).connect(output)
  crickets.start();chirp.start()
  const pick=(a:number,b:number)=>a+Math.random()*(b-a)
  function gull(gain:number){
    const t=ctx.currentTime,pan=ctx.createStereoPanner(),band=ctx.createBiquadFilter()
    pan.pan.value=pick(-.8,.8)
    band.type='bandpass';band.frequency.value=2100;band.Q.value=1.3
    band.connect(pan).connect(output)
    const calls=1+Math.floor(Math.random()*4),pitch=pick(.88,1.15)
    for(let i=0;i<calls;i++){
      const tone=ctx.createOscillator(),level=ctx.createGain(),at=t+i*pick(.3,.36),long=i?pick(.17,.24):pick(.3,.42)
      tone.type='sawtooth'
      tone.frequency.setValueAtTime(880*pitch,at)
      tone.frequency.exponentialRampToValueAtTime(1480*pitch,at+long*.3)
      tone.frequency.exponentialRampToValueAtTime(980*pitch,at+long)
      level.gain.setValueAtTime(.0001,at)
      level.gain.linearRampToValueAtTime(gain*pick(.7,1),at+.04)
      level.gain.exponentialRampToValueAtTime(.0001,at+long)
      tone.connect(level).connect(band)
      tone.start(at);tone.stop(at+long+.02)
    }
  }
  // Something short made of noise: thunder, or a wiper reaching its stop.
  function burst(frequency:number,gain:number,attack:number,length:number){
    const t=ctx.currentTime,source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),level=ctx.createGain()
    source.buffer=noise;source.loop=true;source.playbackRate.value=.5
    filter.type='lowpass';filter.frequency.setValueAtTime(frequency,t);filter.frequency.exponentialRampToValueAtTime(frequency*.4,t+length)
    level.gain.setValueAtTime(.0001,t);level.gain.linearRampToValueAtTime(gain,t+attack);level.gain.exponentialRampToValueAtTime(.0001,t+length)
    source.connect(filter).connect(level).connect(output)
    source.start(t,Math.random()*3);source.stop(t+length+.05)
  }
  let cry=2,thunder=9,turned=0
  return function update(a:Surroundings,speed:number,inside:boolean,dt:number){
    const fast=Math.min(1,speed/50),t=ctx.currentTime
    rain.set(a.rain*(inside?.012:.03));patter.set(a.rain*(inside?.09+.05*fast:.03));hiss.set(a.rain*fast*.05)
    // Waves arrive in sets, one slow beat over another.
    const beat=.55+.3*Math.sin(t*.62)+.15*Math.sin(t*.37+1)
    surf.set(a.shore*.075*beat*(1-.45*fast),.4);swell.set(a.shore*.09*(1.1-beat)*(1-.45*fast),.4)
    gust.set((a.bridge*.13+a.snow*.05)*(.35+.65*fast)*(1+.45*Math.sin(t*1.3)*Math.sin(t*.31)),.2)
    town.set(a.city*.11);crunch.set(a.snow*fast*.045)
    insects.gain.setTargetAtTime(a.night*a.country*(1-a.rain)*.0035*(1-.7*fast),t,.5)
    cry-=dt*(a.shore>.15 && !a.night?1:0)
    if(cry<0){cry=pick(2.5,8);gull(.028*a.shore*(1-.5*fast)*(1-.6*a.rain))}
    thunder-=dt*Number(a.rain>.85)
    if(thunder<0){thunder=pick(22,55);burst(pick(120,240),pick(.12,.3),pick(.15,.9),pick(3,5.5))}
    // A soft thump as the blades turn round, and a drier rub in light rain.
    if(wipers.beats!==turned){
      turned=wipers.beats
      if(inside)burst(wipers.mode==='high'?430:360,wipers.mode==='interval'?.028:.036,.04,wipers.mode==='high'?.15:.2)
    }
  }
}
