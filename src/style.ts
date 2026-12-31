import {specs} from './dynamics.ts'
import {apart,distance,isLocal} from './road.ts'
import {trafficModels} from './sim.ts'
import type {Frame} from './types.ts'

// Rewards clean, close passes. It only reads published frames, so replays and
// handling are the same with it on or off. Times are simulation seconds.
export const COMBO_SECONDS=5, MAX_COMBO=10
const MIN_SPEED=27, MIN_CLOSING=4, REARM=6

// Below this many metres between the two cars a pass is razor close.
export const RAZOR=.55
// The camera only jolts for those, harder the closer it was. Everything else
// is told by sound and score.
export const jolt=(gap:number)=>gap<RAZOR?.7+.6*(1-Math.max(0,gap)/RAZOR):0

// A car in the next lane, for slipping between two. Wide enough that the
// middle of the gap counts whatever you drive.
const BESIDE=2.3

export interface PassEvent {kind:'pass'|'close'|'razor'|'thread'|'rival',points:number,combo:number,side:number,gap:number,chain:number}
export interface RunEnd {score:number,combo:number,close:number}

export function createStyle(){
  const seen=new Map<number,{ds:number,scored:number}>()
  let score=0,combo=1,topCombo=1,close=0,expires=0,lastImpact=0,lastTick=-1
  let model=-1,resetTick:number|undefined,lastSide=0,lastClose=-10,chain=0
  function finish():RunEnd|null {
    const run=score>0?{score,combo:topCombo,close}:null
    score=close=0
    combo=topCombo=1
    lastSide=chain=0
    lastClose=-10
    return run
  }
  function update({tick,player:p,traffic}:Frame){
    const events:PassEvent[]=[]
    let ended:RunEnd|null=null,lost=false
    if(tick===lastTick)return {events,ended,lost}
    const t=tick/120
    const jumped=tick<lastTick || model!==p.model || resetTick!==p.resetTick
    const hit=p.impact>lastImpact+.06
    lastTick=tick
    lastImpact=p.impact
    model=p.model
    resetTick=p.resetTick
    if(jumped)seen.clear()
    if(jumped || hit)ended=finish()
    if(combo>1 && t>expires){combo=1;chain=0}
    // A trip through the streets cannot turn into a highway overtake on
    // rejoining. Preserve a clean run but discard its last crossing samples.
    if(isLocal(p.route)){
      if(seen.size)seen.clear()
      lastSide=chain=0
      return {events,ended,lost}
    }
    for(const a of traffic){
      if(a.d<0)continue
      const ds=distance(a.s,p.s)
      const old=seen.get(a.id)
      // Stations also match on roads that run far apart, such as an exit and
      // the loop beside it. Only cars on this pavement can be passed. Forget
      // where the others were, so rejoining never looks like a crossing.
      const across=apart(p.s,p,a)
      if(Math.abs(ds)>60 || !Number.isFinite(across) || isLocal(a.route)){
        if(old){old.ds=NaN;if(t-old.scored>REARM)seen.delete(a.id)}
        continue
      }
      if(!old){seen.set(a.id,{ds,scored:-REARM});continue}
      const crossed=old.ds>0 && ds<=0
      if(a.highSpeed && old.ds<0 && ds>=0 && p.speed>MIN_SPEED)lost=true
      old.ds=ds
      if(!crossed || hit || p.impact>.05 || p.speed<MIN_SPEED || p.speed-a.speed<(a.highSpeed?.5:MIN_CLOSING) || t-old.scored<REARM)continue
      old.scored=t
      const side=Math.sign(across)
      const gap=Math.abs(across)-specs[p.model].halfWidth-trafficModels[a.model].width*.5
      if(gap>3 && !a.highSpeed)continue
      const threaded=gap<BESIDE && lastSide===-side && t-lastClose<.7
      const kind=a.highSpeed?'rival':threaded?'thread':gap<RAZOR?'razor':gap<1.25?'close':'pass'
      if(gap<BESIDE){lastSide=side;lastClose=t}
      // Threads in one combo are worth more each time, up to three times over.
      if(kind==='thread')chain++
      if(kind!=='pass'){
        combo=Math.min(MAX_COMBO,combo+1)
        close++
      }
      // An ordinary overtake keeps a combo alive but does not build it.
      if(kind!=='pass' || combo>1)expires=t+COMBO_SECONDS
      topCombo=Math.max(topCombo,combo)
      const points=Math.round({pass:10,rival:250,close:50,razor:120,thread:200}[kind]*(p.speed*3.6/100)*combo*(kind==='thread'?Math.min(3,.5+chain*.5):1)/5)*5
      score+=points
      events.push({kind,points,combo,side,gap,chain:kind==='thread'?chain:0})
    }
    return {events,ended,lost}
  }
  return {update,finish,get run():RunEnd{return {score,combo:topCombo,close}},get score(){return score},get combo(){return combo},
    left(tick:number){return combo>1?Math.max(0,Math.min(1,(expires-tick/120)/COMBO_SECONDS)):0}}
}

export interface Records {best:number,combo:number,close:number}
export function readRecords(text:string|null):Records {
  const clean=(value:unknown)=>typeof value==='number' && Number.isFinite(value) && value>=0?Math.floor(value):0
  try{
    const saved=JSON.parse(text??'{}') as Partial<Records>|null
    return {best:clean(saved?.best),combo:clean(saved?.combo),close:clean(saved?.close)}
  }catch{return {best:0,combo:0,close:0}}
}
export function addRun(records:Records,run:RunEnd){
  const best=run.score>records.best
  records.best=Math.max(records.best,run.score)
  records.combo=Math.max(records.combo,run.combo)
  records.close+=run.close
  return best
}
