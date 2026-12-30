import {clamp, specs} from './dynamics.ts'
import type {Player} from './types.ts'

const white='#f7fbff', silver='#abbaca', red='#ff352c', black='#06090e', ice='#59e4ff'
const rad=Math.PI/180
export const kmh=(p:Player)=>Math.abs(p.speed)*3.6
const speedText=(p:Player)=>String(Math.round(kmh(p)))
export const gearText=(p:Player,drive=true)=>p.gear<0?'R':p.gear===0?'N':(drive?'D':'')+p.gear

// The automatic box upshifts at limit - 300 under full throttle. Light
// the last pair just before that point, even on the rotary's longer scale.
export function shiftStage(p:Player){
  const {limit,GEARS}=specs[p.model]
  if(p.gear<1 || p.gear===GEARS.length-1)return 0
  return clamp(Math.floor((p.rpm-(limit-2000))/400)+1,0,5)
}

// Angles increase clockwise from 3 o'clock. The moving hand and printed
// graduations share one calibration, including counter-clockwise scales.
export function scale(start:number,end:number,max:number) {
  return (value:number)=>(start+(end-start)*clamp(value/max,0,1))*rad
}

// Draw permanent markings into the dashboard atlas once at load. Each car
// returns a painter for just the illuminated indicators and moving parts.
export function instruments(c:CanvasRenderingContext2D,model:number) {
  const spec=specs[model]
  const {limit}=spec
  function text(value:string,x:number,y:number,size:number,color=white,weight=600) {
    c.fillStyle=color
    c.font=weight+' '+size+'px "Segoe UI", sans-serif'
    c.textAlign='center'
    c.textBaseline='middle'
    c.fillText(value,x,y)
  }
  function rect(x:number,y:number,w:number,h:number,color:string) {
    c.fillStyle=color
    c.fillRect(x,y,w,h)
  }
  function dot(x:number,y:number,r:number,fill:string|CanvasGradient) {
    c.beginPath()
    c.arc(x,y,r,0,2*Math.PI)
    c.fillStyle=fill
    c.fill()
  }
  function arc(x:number,y:number,r:number,a:number,b:number,width:number,color:string) {
    c.beginPath()
    c.arc(x,y,r,a,b,b<a)
    c.strokeStyle=color
    c.lineWidth=width
    c.stroke()
  }
  function ring(x:number,y:number,r:number,width:number,color:string) {
    arc(x,y,r,0,2*Math.PI,width,color)
  }
  function bezel(x:number,y:number,r:number) {
    const metal=c.createLinearGradient(x,y-r,x,y+r)
    metal.addColorStop(0,'#e1e3e3')
    metal.addColorStop(.45,'#515c67')
    metal.addColorStop(1,'#b2b8c0')
    dot(x,y,r,metal)
    dot(x,y,r-3,'#10141b')
    ring(x,y,r-6,1,'#737b80')
  }
  function ticks(x:number,y:number,r:number,angle:(v:number)=>number,
                 count:number,step:number,size:number,redline=Infinity) {
    for(let i=0;i<=count*5;i++){
      const v=i*step/5,a=angle(v),major=i%5===0
      const color=v>=redline?red:major?white:silver
      c.save()
      c.translate(x,y)
      c.rotate(a)
      rect(r, -1, major?-r*.14:-r*.062, major?3:1.6, color)
      c.restore()
      if(major)text(String(step===1000?v/1000:v),x+r*.72*Math.cos(a),y+r*.72*Math.sin(a),size,color)
    }
  }
  function hand(x:number,y:number,r:number,a:number,color=red) {
    c.save()
    c.translate(x,y)
    c.rotate(a)
    c.beginPath()
    c.moveTo(-r*.17,-4)
    c.lineTo(r,-1.4)
    c.lineTo(r,1.4)
    c.lineTo(-r*.17,4)
    c.fillStyle=color
    c.fill()
    rect(0,-1,r,1.5,'#ffd2a2')
    dot(0,0,10,'#32383f')
    dot(0,0,7,black)
    c.restore()
  }
  function mBadge(x:number,y:number){
    c.save()
    c.translate(x,y)
    c.transform(1,0,-.4,1,0,0)
    for(const [i,color] of ['#51bcff','#354ec6',red].entries())rect(-24+i*7,-8,6,16,color)
    text('M4',12,-1,20,white,800)
    c.restore()
  }
  function wide(height:number){
    c.translate(0,384)
    c.scale(1,128/height)
  }

  function wing(){
    wide(180)
    const speed=scale(145,395,330),tach=scale(145,395,8000)
    bezel(89,90,86)
    bezel(423,90,86)
    ticks(89,90,77,speed,11,30,11)
    ticks(423,90,77,tach,8,1000,15,limit)
    arc(423,90,78,tach(limit),tach(8000),6,red)
    text('km/h',89,127,13)
    text('1/min × 1000',423,126,11)
    mBadge(423,145)
    // Keep the gear above the original BMW wheel hub when the spokes turn.
    text('km/h',232,116,20,silver)
    return (p:Player)=>{
      hand(89,90,77,speed(kmh(p)))
      hand(423,90,77,tach(p.rpm))
      text(speedText(p),256,65,76)
      text(gearText(p,false),292,115,35,'#ffcb54')
      const stage=shiftStage(p)
      for(let i=0;i<5;i++){
        const color=i>=stage?'#303740':i<2?'#5eff9c':i<4?'#ffc33d':red
        dot(193+14*i,16,5.5,color)
        dot(319-14*i,16,5.5,color)
      }
    }
  }

  function competition(){
    wide(164)
    // Mirrored open scales on the G82 display. The right pointer travels
    // anticlockwise, from idle at the bottom toward the red band at the top.
    const speed=scale(144,264,320),tach=scale(36,-84,8000)
    for(const [x,angle,max] of [[131,speed,320],[381,tach,8000]] as const){
      arc(x,100,98,angle(0),angle(max),3,silver)
      arc(x,100,92,angle(0),angle(max),5,'#50232c')
    }
    arc(381,100,92,tach(limit),tach(8000),8,red)
    ticks(131,100,87,speed,4,80,15)
    ticks(381,100,87,tach,8,1000,14,limit)
    mBadge(256,18)
    text('km/h',212,119,20,silver)
    text('× 1000',376,123,14,silver)
    for(const side of [-1,1]){
      rect(256+side*114,145,side*88,2,'#ad383a')
      rect(256+side*114,149,side*63,1,'#486786')
    }
    text('COMPETITION',256,145,15,red,700)
    return (p:Player)=>{
      for(const [x,angle,v] of [[131,speed,kmh(p)],[381,tach,p.rpm]] as const){
        arc(x,100,92,angle(0),angle(v),6,red)
        c.save()
        c.translate(x,100)
        c.rotate(angle(v))
        rect(78,-2,22,5,white)
        c.restore()
      }
      text(speedText(p),212,70,72)
      const stage=shiftStage(p)
      text(gearText(p),323,78,40,stage===5?red:white)
      for(let i=0;i<stage;i++)rect(297+11*i,46,9,5,i<3?'#ffd330':red)
    }
  }

  function rotary(){
    rect(256,128,256,104,'#162b62')
    rect(0,0,512,128,'#160505')
    text('RX-8',83,64,60,'#ff5d39')
    c.translate(128,256)
    const tach=scale(157,383,10000)
    bezel(0,0,127)
    arc(0,0,114,tach(limit),tach(10000),11,red)
    ticks(0,0,110,tach,10,1000,19,limit)
    text('×1000 r/min',0,-42,14,silver)
    return (p:Player)=>{
      hand(0,0,110,tach(p.rpm))
      rect(-59,23,118,73,black)
      text(speedText(p),0,49,58,white,700)
      text('km/h',0,86,19,white)
      // Blue transmission window in the right pod, separate from the red
      // information strip above the centre vents.
      c.setTransform(1,0,0,1,0,0)
      text(gearText(p),384,179,96)
      rect(164,0,348,128,'#160505')
      text(Math.round(p.rpm/10)*10+' RPM',318,64,62,'#ff5d39')
    }
  }

  function supra(){
    wide(202)
    // The factory markings end at 7. Keep a short unnumbered overrun
    // sector to show the full 7,400 rpm tune and the limiter overshoot.
    const tach=scale(163,308,limit+100)
    const x=254,y=134
    arc(x,y,88,tach(0),tach(limit),5,'#823335')
    arc(x,y,94,tach(7000),tach(limit+100),15,red)
    for(let i=0;i<=35;i++){
      const a=tach(i*200)
      c.save()
      c.translate(x,y)
      c.rotate(a)
      rect(91,-1,i%5===0?16:6,2,white)
      c.restore()
      if(i%5===0)text(String(i/5),x+118*Math.cos(a),y+118*Math.sin(a),22)
    }
    text('km/h',78,97,19)
    text('× 1000 r/min',406,62,16,silver)
    rect(306,83,151,2,'#b3b4b6')
    rect(339,96,29,28,'#292d32')
    rect(368,96,29,28,red)
    text('G',354,109,24,white,800)
    text('R',382,109,24,white,800)
    text('SUPRA',369,143,18,white,700)
    text('BRK',77,174,13,silver)
    text('ACC',448,174,13,silver)
    return (p:Player)=>{
      arc(x,y,78,tach(0),tach(p.rpm),12,red)
      arc(x,y,88,tach(p.rpm)-.023,tach(p.rpm)+.023,34,white)
      text(speedText(p),78,60,64,white,700)
      if(p.gear>0)text('D',x-35,132,24,silver)
      const stage=shiftStage(p)
      text(gearText(p,false),x,128,54,stage===5?red:white)
      for(let i=0;i<stage;i++)rect(210+18*i,167,14,6,i<3?'#ff8d31':red)
      for(let i=0;i<7;i++){
        rect(47+i*3,158-i*5,41,3,p.brake*7>i?red:'#53606c')
        rect(424+i*3,158-i*5,41,3,p.throttle*7>i?white:'#53606c')
      }
    }
  }

  function porsche(){
    const tach=scale(147,393,8000)
    const x=128,y=256
    ring(x,y,122,4,silver)
    ring(x,y,100,40,'#164186')
    ring(x,y,74,2,silver)
    arc(x,y,119,tach(limit),tach(8000),7,red)
    for(let i=0;i<=8;i++){
      const a=tach(i*1000)
      text(String(i),x+99*Math.cos(a),y+99*Math.sin(a),23)
    }
    text('km/h',x,y+19,21)
    // The two curved side displays use the bottom strip of the atlas.
    const left=141,right=371,cy=455
    for(const cx of [left,right]){
      arc(cx,cy,49,125*rad,415*rad,2,silver)
      arc(cx,cy,46,125*rad,415*rad,1,'#667789')
    }
    for(const r of [16,32])ring(left,cy,r,1,'#3a4758')
    rect(left-37,cy,74,1,silver)
    rect(left,cy-37,1,74,silver)
    text('G',left,cy+39,12)
    text('Power',right,cy-26,12)
    const curve=new Path2D()
    const power=spec.torque.map((nm,i)=>nm*i)
    const peak=Math.max(...power)
    for(const [i,v] of power.entries())curve.lineTo(right-36+i*9,cy+18-36*v/peak)
    c.strokeStyle=white
    c.lineWidth=2
    c.stroke(curve)
    text('0  2  4  6  8',right,cy+30,11)
    return (p:Player)=>{
      // The dial's digital centre masks the inner end of the needle.
      c.save()
      c.translate(x,y)
      c.rotate(tach(p.rpm))
      rect(74,-5,48,10,'#162033')
      rect(74,-3,48,6,white)
      c.restore()
      text(speedText(p),x,y-22,66)
      text(gearText(p),x,y+54,30)
      // Pitch and roll are damped responses to tyre forces in dynamics.ts.
      const gx=p.pitch/spec.pitchGain/9.81,gy=p.roll/spec.rollGain/9.81
      const units=32/Math.max(1,Math.hypot(gx,gy))
      dot(left-gy*units,cy-gx*units,5,ice)
      const rpm=clamp(p.rpm,0,limit+100)/1000,i=Math.floor(rpm)
      const load=(power[i]+(power[i+1]-power[i])*(rpm-i))*p.throttle/peak
      dot(right-36+9*rpm,cy+18-36*load,5,ice)
    }
  }

  c.save()
  const paint=[wing,competition,rotary,supra,porsche][model]()
  const transform=c.getTransform()
  c.restore()
  return (p:Player)=>{
    c.save()
    c.setTransform(transform)
    paint(p)
    c.restore()
  }
}
