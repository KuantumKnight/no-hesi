// Plays a car's recorded engine at any speed. A bank holds rows of real engine
// cycles, slowest first, under load and then off the throttle. Every cycle has
// the same length, so reading them faster or slower sets the pitch exactly.
class EngineVoice extends AudioWorkletProcessor {
  static get parameterDescriptors(){return [
    {name:'hz',defaultValue:42,minValue:10,maxValue:500,automationRate:'k-rate'},
    {name:'load',defaultValue:0,minValue:0,maxValue:4,automationRate:'k-rate'},
    {name:'lift',defaultValue:0,minValue:0,maxValue:4,automationRate:'k-rate'}
  ]}
  constructor(){
    super()
    this.bank=null;this.phase=0;this.hz=42;this.load=this.lift=0;this.seed=7;this.wobble=0
    // Two overlapping grains, each two cycles long. Both start on a whole
    // cycle, so they stay in step and the blend never cancels.
    this.grains=[{at:-1,cycle:1},{at:0,cycle:3}];this.turn=0
    this.port.onmessage=({data})=>{this.bank=data}
  }
  random(){this.seed=Math.imul(this.seed^this.seed>>>15,0x2c1b3c6d)+0x9e3779b9|0;return (this.seed>>>0)/4294967296}
  process(_,[[out]],{hz,load,lift}){
    const b=this.bank
    if(!b)return true
    const n=out.length,{pcm,cycle,keep,rows}=b,half=rows*keep*cycle
    // No engine turns over perfectly evenly, least of all at idle.
    this.wobble+=(this.random()-.5)*.004-this.wobble*.03
    const goal=hz[0]*(1+this.wobble*Math.min(1,60/hz[0])),dh=(goal-this.hz)/n
    const dl=(load[0]-this.load)/n,dc=(lift[0]-this.lift)/n
    const at=Math.min(rows-1.001,Math.max(0,Math.log(Math.max(1,goal)/b.low)/Math.log(b.high/b.low)*(rows-1)))
    const row=Math.floor(at),mix=at-row,r0=row*keep*cycle,r1=r0+keep*cycle
    for(let i=0;i<n;i++){
      this.hz+=dh;this.load+=dl;this.lift+=dc
      this.phase+=this.hz/6/sampleRate
      const newest=this.grains[this.turn]
      if(this.phase-newest.at>=1){
        const next=this.grains[this.turn^=1]
        next.at=newest.at+1
        // Any other stretch of the same revs, so no loop is ever heard.
        next.cycle=1+(newest.cycle-1+1+Math.floor(this.random()*(keep-4)))%(keep-3)
      }
      let sum=0
      for(const g of this.grains){
        const x=this.phase-g.at,w=.5-.5*Math.cos(Math.PI*x),q=(g.cycle+x)*cycle,j=Math.floor(q),u=q-j
        const read=o=>pcm[o+j]+(pcm[o+j+1]-pcm[o+j])*u
        let v=0
        if(this.load>1e-4)v+=this.load*(read(r0)*(1-mix)+read(r1)*mix)
        if(this.lift>1e-4)v+=this.lift*(read(half+r0)*(1-mix)+read(half+r1)*mix)
        sum+=v*w
      }
      out[i]=sum
    }
    if(this.phase>4096){this.phase-=4096;for(const g of this.grains)g.at-=4096}
    return true
  }
}
registerProcessor('engine-voice',EngineVoice)
