import {clamp,specs} from './dynamics.ts'
import {lit} from './signals.ts'
import type {Readings} from './telemetry.ts'
import type {Player} from './types.ts'

// The instruments of the five cars. Layouts follow the artwork in each car
// model, checked against makers' material: Porsche's press photo of the 992
// cluster, Mazda's RX-8 owner's manual and Toyota's description of the Supra.
const white='#f4f7fa',grey='#9aa6b2',dim='#46505b',red='#ff2d2a',black='#04060a',amber='#ffb52e',green='#38e06a'
const rad=Math.PI/180
export const kmh=(p:Player)=>Math.abs(p.speed)*3.6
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

type Point=readonly [number,number]
// A printed scale that bends freely. Each point is one numbered graduation.
export function curve(points:readonly Point[],step:number){
  const at=(v:number):Point=>{
    const t=clamp(v/step,0,points.length-1),i=Math.min(points.length-2,Math.floor(t)),f=t-i
    const p=(k:number)=>points[clamp(k,0,points.length-1)],a=p(i-1),b=p(i),c=p(i+1),d=p(i+2)
    const spline=(k:0|1)=>.5*(2*b[k]+(c[k]-a[k])*f+(2*a[k]-5*b[k]+4*c[k]-d[k])*f*f+(3*b[k]-a[k]-3*c[k]+d[k])*f*f*f)
    return [spline(0),spline(1)]
  }
  return {at,normal(v:number):Point{
    const e=step*.04,a=at(v-e),b=at(v+e),l=Math.hypot(b[0]-a[0],b[1]-a[1])||1
    return [-(b[1]-a[1])/l,(b[0]-a[0])/l]
  }}
}

export const BMW='DashBMW',SUPRA='DashSupra',PORSCHE='DashPorsche'
// Size of each car's cluster artwork, in drawing units.
export const FACES:readonly Point[]=[[1400,540],[1400,560],[1400,560],[1287,554],[1400,480]]
interface Style {font?:string,weight?:number,align?:CanvasTextAlign,lean?:number}
export type Face=(p:Player,r:Readings)=>void

// Draw the permanent markings once. The returned painter adds what moves.
export function instruments(c:CanvasRenderingContext2D,model:number):Face {
  const {limit}=specs[model]
  function text(value:string,x:number,y:number,size:number,color=white,{font=[BMW,BMW,'Barlow',SUPRA,PORSCHE][model],weight=500,align='center',lean=0}:Style={}) {
    c.save()
    c.translate(x,y)
    if(lean)c.transform(1,0,-lean,1,0,0)
    c.fillStyle=color
    c.font=`${weight} ${size}px ${font}, "Segoe UI", sans-serif`
    c.textAlign=align
    c.textBaseline='middle'
    c.fillText(value,0,0)
    c.restore()
  }
  function line(points:readonly Point[],width:number,color:string|CanvasGradient,close=false) {
    c.beginPath()
    for(const [i,[x,y]] of points.entries())if(i)c.lineTo(x,y);else c.moveTo(x,y)
    if(close)c.closePath()
    c.strokeStyle=color;c.lineWidth=width;c.lineJoin='round'
    c.stroke()
  }
  function shape(points:readonly Point[],color:string|CanvasGradient) {
    c.beginPath()
    for(const [i,[x,y]] of points.entries())if(i)c.lineTo(x,y);else c.moveTo(x,y)
    c.closePath()
    c.fillStyle=color
    c.fill()
  }
  function rect(x:number,y:number,w:number,h:number,color:string|CanvasGradient){c.fillStyle=color;c.fillRect(x,y,w,h)}
  function dot(x:number,y:number,r:number,fill:string|CanvasGradient){c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=fill;c.fill()}
  function arc(x:number,y:number,r:number,a:number,b:number,width:number,color:string|CanvasGradient){
    c.beginPath();c.arc(x,y,r,a,b,b<a);c.strokeStyle=color;c.lineWidth=width;c.stroke()
  }
  const polar=(x:number,y:number,r:number,a:number):Point=>[x+r*Math.cos(a),y+r*Math.sin(a)]
  function glow(color:string,size:number,draw:()=>void){c.save();c.shadowColor=color;c.shadowBlur=size;draw();c.restore()}

  // Telltales, drawn as simple outlines like the real lamps.
  function arrow(x:number,y:number,s:number,way:number,color:string){
    shape([[x+way*s,y],[x,y-s*.8],[x,y-s*.38],[x-way*s,y-s*.38],[x-way*s,y+s*.38],[x,y+s*.38],[x,y+s*.8]],color)
  }
  function headlamp(x:number,y:number,s:number,color:string,high=false){
    c.beginPath();c.arc(x+s*.1,y,s*.62,-Math.PI/2,Math.PI/2);c.closePath()
    c.strokeStyle=color;c.lineWidth=s*.16;c.stroke()
    for(const k of [-1,0,1])line([[x-s*.95,y+k*s*.42+(high?0:s*.14)],[x-s*.2,y+k*s*.42]],s*.15,color)
  }
  function pump(x:number,y:number,s:number,color:string){
    c.strokeStyle=color;c.lineWidth=s*.16
    c.strokeRect(x-s*.55,y-s*.7,s*.8,s*1.4)
    rect(x-s*.35,y-s*.5,s*.4,s*.38,color)
    line([[x+s*.25,y-s*.2],[x+s*.6,y-s*.2],[x+s*.6,y+s*.45],[x+s*.85,y+s*.45],[x+s*.85,y-s*.4],[x+s*.55,y-s*.72]],s*.14,color)
  }
  function thermo(x:number,y:number,s:number,color:string){
    line([[x,y-s*.8],[x,y+s*.35]],s*.2,color);dot(x,y+s*.35,s*.22,color)
    for(const k of [-.55,-.15])line([[x,y+k*s],[x+s*.35,y+k*s]],s*.12,color)
    line([[x-s*.7,y+s*.72],[x-s*.35,y+s*.6],[x,y+s*.72],[x+s*.35,y+s*.6],[x+s*.7,y+s*.72]],s*.12,color)
  }
  function lamps(p:Player,r:Readings,x:number,y:number,s:number,gap:number){
    if(r.lights)headlamp(x,y,s,green)
    if(p.flash)headlamp(x+gap,y,s,'#4d8dff',true)
  }
  function mBadge(x:number,y:number,s:number){
    c.save()
    c.translate(x,y);c.transform(1,0,-.32,1,0,0)
    for(const [i,color] of ['#4aa8e8','#2b3f9b','#e2231a'].entries())rect((-1.62+i*.24)*s,-.36*s,.21*s,.72*s,color)
    c.restore()
    text('M4',x+.28*s,y+.03*s,s,'#cfd5dc',{weight:800,lean:.25})
  }

  // Scale printed along a curve, with the lit band and bright marker inside it.
  function band(g:ReturnType<typeof curve>,to:number,side:number,depth:number,lead:string,tail:string){
    const steps=Math.max(2,Math.ceil(to*30/(g===undefined?1:band.max))),outer:Point[]=[],inner:Point[]=[]
    for(let i=0;i<=steps;i++){
      const v=to*i/steps,[x,y]=g.at(v),[nx,ny]=g.normal(v)
      outer.push([x+nx*side*3,y+ny*side*3]);inner.push([x+nx*side*depth,y+ny*side*depth])
    }
    const [ax,ay]=g.at(Math.max(0,to-band.max*.3)),[bx,by]=g.at(to),fill=c.createLinearGradient(ax,ay,bx,by)
    fill.addColorStop(0,tail);fill.addColorStop(1,lead)
    shape([...outer,...inner.reverse()],fill)
  }
  band.max=1
  function marker(g:ReturnType<typeof curve>,v:number,side:number,depth:number,color=red){
    const [x,y]=g.at(v),[nx,ny]=g.normal(v)
    glow(color,16,()=>line([[x-nx*side*4,y-ny*side*4],[x+nx*side*depth,y+ny*side*depth]],7,color))
  }
  function graduations(g:ReturnType<typeof curve>,max:number,major:number,minor:number,side:number,long:number,short:number){
    const path:Point[]=[]
    for(let i=0;i<=80;i++)path.push(g.at(max*i/80))
    glow('#9fc4ff55',10,()=>line(path,4,'#e8eef5'))
    for(let v=0;v<=max+.001;v+=minor){
      const big=Math.abs(v/major-Math.round(v/major))<.001,[x,y]=g.at(v),[nx,ny]=g.normal(v),l=big?long:short
      line([[x,y],[x+nx*side*l,y+ny*side*l]],big?4:2.5,big?white:grey)
    }
  }
  const small=(points:readonly Point[])=>curve(points,1/(points.length-1))
  // The curved fuel and oil pods either side of a BMW cluster.
  function pod(g:ReturnType<typeof curve>,value:number,side:number,depth:number){
    band.max=1
    band(g,value,side,depth,'#8b98a6cc','#26303c55')
    marker(g,value,side,depth)
  }
  function podScale(g:ReturnType<typeof curve>,side:number,hot:readonly [number,number,string]){
    const path=(a:number,b:number)=>Array.from({length:17},(_,i)=>g.at(a+(b-a)*i/16))
    line(path(0,1),3.5,'#cfd8e2')
    line(path(hot[0],hot[1]),7,hot[2])
    for(const v of [0,.5,1]){const [x,y]=g.at(v),[nx,ny]=g.normal(v);line([[x,y],[x+nx*side*12,y+ny*side*12]],3,white)}
  }

  // BMW M View: two rev brackets around a large gear and speed.
  function wing():Face {
    rect(0,0,1400,540,'#02030a')
    const L=curve([[446,430],[402,338],[372,246],[407,150],[476,66]],2000),R=curve([[918,430],[962,338],[992,246],[957,150],[888,66]],2000)
    const haze=c.createLinearGradient(0,60,0,440)
    haze.addColorStop(0,'#0b1024');haze.addColorStop(1,'#04060f')
    for(const s of [-1,1]){
      const f=(x:number)=>682+s*(682-x)
      const outline:Point[]=[[470,72],[300,82],[205,128],[122,206],[100,262],[118,322],[190,410],[232,424],[412,424]].map(([x,y])=>[f(x),y] as Point)
      shape(outline,haze)
      line(outline,3,'#303a52')
    }
    for(const [g,side] of [[L,1],[R,-1]] as const){
      const from=(d:number)=>Array.from({length:25},(_,i)=>{const v=8000*i/24,[x,y]=g.at(v),[nx,ny]=g.normal(v);return [x+nx*side*d,y+ny*side*d] as Point})
      shape([...from(0),...from(44).reverse()],'#141c33')
      const hot=(a:number,b:number,color:string)=>line(Array.from({length:9},(_,i)=>g.at(a+(b-a)*i/8)),9,color)
      graduations(g,8000,1000,500,side,20,11)
      hot(6700,limit,amber);hot(limit,8000,red)
      for(let k=0;k<=4;k++){const [x,y]=g.at(k*2000),[nx,ny]=g.normal(k*2000);text(String(k*2),x+nx*side*74,y+ny*side*74,34,white,{weight:600})}
    }
    mBadge(682,108,42)
    text('km/h',832,340,26,grey)
    text('1/min x1000',1000,444,20,dim)
    text('1.2 g',246,150,17,grey);text('0.6 g',246,182,17,grey)
    for(const r of [96,56])arc(238,256,r,0,Math.PI*2,2.5,'#39445c')
    line([[142,256],[334,256]],2,'#39445c');line([[238,160],[238,352]],2,'#39445c')
    // What M Mode has set up. All four at their sharpest.
    for(const [i,label] of ['ENGINE','CHASSIS','STEERING','BRAKE'].entries()){
      text(label,1034,196+i*44,19,'#dfe5ec',{align:'left',weight:600})
      for(let k=0;k<3;k++)rect(1034+k*50,211+i*44,44,4,k===2?'#d4213a':'#4a5364')
    }
    const fuel=small([[128,452],[86,410],[62,348],[74,300]]),oil=small([[1236,452],[1278,410],[1302,348],[1290,300]])
    podScale(fuel,1,[0,.14,red]);podScale(oil,-1,[.84,1,red])
    text('0',152,424,22);text('1/2',118,366,20);text('1',98,304,22)
    text('50',1206,424,21);text('100',1236,362,20);text('150',1252,300,20)
    pump(44,470,15,grey);thermo(1330,462,18,grey)
    return (p,r)=>{
      const rev=clamp(p.rpm,0,8000)
      band.max=8000
      for(const [g,side] of [[L,1],[R,-1]] as const){
        band(g,rev,side,44,rev>limit-300?'#ff3a24':'#e8323acc','#5a1424aa')
        marker(g,rev,side,48,'#ff5a48')
      }
      const stage=shiftStage(p),gear=gearText(p,false)
      text(gear,682,222,150,stage===5?red:white,{weight:700})
      line([[514,300],[850,300]],3,'#5d6875')
      text(String(r.speed),682,356,86,white,{weight:600})
      // Shift lights grow inwards from both ends and turn red together.
      for(let i=0;i<5;i++)for(const s of [-1,1])rect(682+s*(170-i*34)-13,30,26,14,i>=stage?'#1a2130':stage===5?red:i<2?green:amber)
      const {pitchGain,rollGain}=specs[p.model],gx=p.pitch/pitchGain/9.81,gy=p.roll/rollGain/9.81,u=96/1.2/Math.max(1,Math.hypot(gx,gy)/1.2)
      glow(red,12,()=>dot(238-gy*u,256-gx*u,9,red))
      pod(fuel,r.fuel,1,30);pod(oil,clamp((r.oil-50)/100,0,1),-1,30)
      pump(150,500,14,white);text(r.range+' km',176,501,30,white,{align:'left'})
      text(r.clock,360,501,30)
      text('4WD',888,501,24,white,{weight:700})
      text((r.outside>=0?'+':'')+r.outside.toFixed(1)+' °C',1140,501,30)
      const [l,rr]=lit(p.signal,p.signalTicks)
      if(l)arrow(560,196,24,-1,green)
      if(rr)arrow(804,196,24,1,green)
      lamps(p,r,470,501,20,56)
    }
  }

  // BMW Live Cockpit in its M4 dress: speed climbs one side of the glass and
  // engine speed the other, around a live map.
  function competition():Face {
    rect(0,0,1400,560,'#030508')
    const sy=.8
    const S=curve([[262,612],[185,598],[136,520],[98,428],[75,333],[103,255],[155,185],[215,128],[282,95],[355,75],[427,64],[500,56]].map(([x,y])=>[x,y*sy] as Point),30)
    const T=curve([[1126,612],[1215,582],[1283,456],[1322,323],[1264,212],[1176,125],[1077,78],[972,60],[864,50]].map(([x,y])=>[x,y*sy] as Point),1000)
    graduations(S,330,30,10,1,17,8)
    graduations(T,8000,1000,250,-1,20,9)
    line([[262,612*sy],[500,612*sy],[530,596*sy],[604,596*sy]],4,'#c9d2dc')
    line([[1126,612*sy],[862,612*sy],[834,596*sy],[762,596*sy]],4,'#c9d2dc')
    const hot=(a:number,b:number,color:string)=>line(Array.from({length:9},(_,i)=>{const v=a+(b-a)*i/8,[x,y]=T.at(v),[nx,ny]=T.normal(v);return [x-nx*9,y-ny*9] as Point}),9,color)
    hot(6700,limit,amber);hot(limit,8000,red)
    const labels:Point[]=[[313,556],[243,556],[197,491],[160,410],[138,330],[168,257],[217,201],[260,156],[315,131],[377,115],[438,108],[498,103]]
    for(const [i,[x,y]] of labels.entries())text(String(i*30),x+(i>1 && i<7?14:0),y*sy+(i>6?9:0),26,white,{weight:600})
    for(const [i,[x,y]] of ([[1070,558],[1158,540],[1210,433],[1240,325],[1200,234],[1130,164],[1046,122],[957,106],[864,100]] as Point[]).entries())text(String(i),x,y*sy,38,white,{weight:600})
    mBadge(682,82,36)
    text('km/h',330,474,18,dim);text('1/min x1000',1018,474,18,dim)
    thermo(944,190,15,white);text('°C',1078,190,20,grey)
    text('70',930,244,19);text('100',1012,244,19);text('130',1094,244,19)
    text('bar',1072,292,20,grey)
    c.strokeStyle=white;c.lineWidth=3;c.beginPath();c.arc(944,292,10,.4,5.6);c.lineTo(960,280);c.stroke()
    text('0.0',934,346,19);text('1.0',1014,346,19);text('2.0',1096,346,19)
    const fuel=small([[128,488],[78,474],[34,424],[18,388],[34,348]]),oil=small([[1270,488],[1322,474],[1368,424],[1382,388],[1366,348]])
    podScale(fuel,1,[0,.14,red]);podScale(oil,-1,[.86,1,red])
    text('0',116,460,24);text('1/2',80,418,22);text('1',56,362,24)
    text('50',1276,462,23);text('100',1316,418,23);text('150',1332,366,23)
    pump(24,474,12,grey)
    // The map shows between the scales, faded at its edges.
    const well=c.createRadialGradient(682,300,60,682,300,330)
    well.addColorStop(0,'#0b1418');well.addColorStop(1,'#030508')
    c.fillStyle=well;c.fillRect(390,110,540,366)
    return (p,r)=>{
      band.max=330;band(S,clamp(kmh(p),0,330),1,32,'#ff2a2acc','#5a0d12a0');marker(S,clamp(kmh(p),0,330),1,46)
      band.max=8000;band(T,clamp(p.rpm,0,8000),-1,36,'#ff2a2acc','#5a0d12a0');marker(T,clamp(p.rpm,0,8000),-1,50)
      text(String(r.speed),438,282,68,white,{weight:600,align:'right'});text('km/h',448,300,22,grey,{align:'left'})
      line([[206,320],[494,320]],4,'#6d7986')
      rect(936,218,Math.max(3,150*clamp((r.coolant-70)/60,0,1)),9,white);rect(936,227,150,2,grey);rect(1056,218,30,9,'#ff2d2a88')
      rect(936,316,Math.max(3,150*clamp(r.boost/2.2,0,1)),9,white);rect(936,325,150,2,grey)
      pod(fuel,r.fuel,1,26);pod(oil,clamp((r.oil-50)/100,0,1),-1,26)
      pump(116,526,13,white);text(r.range+' km',140,527,30,white,{align:'left'});text(r.clock,326,527,30)
      const stage=shiftStage(p)
      text(gearText(p),1050,526,42,stage===5?red:white,{weight:700})
      text((r.outside>=0?'+':'')+r.outside.toFixed(1)+' °C',1186,527,30)
      for(let i=0;i<5;i++)rect(560+i*50,14,40,11,i>=stage?'#151b24':stage===5?red:i<3?amber:'#ff7a2a')
      const [l,rr]=lit(p.signal,p.signalTicks)
      if(l)arrow(584,82,20,-1,green)
      if(rr)arrow(780,82,20,1,green)
      lamps(p,r,440,526,18,52)
    }
  }

  // Seven-segment digits, leaning like the ones in the RX-8.
  function digits(value:string,x:number,y:number,h:number,color:string){
    const w=h*.5,t=h*.115,map=['abcdef','bc','abged','abgcd','fgbc','afgcd','afgedc','abc','abcdefg','abcdfg']
    c.save();c.translate(x,y);c.transform(1,0,-.14,1,0,0);c.fillStyle=color
    let at=0
    for(const ch of [...value].reverse()){
      if(ch==='.'){at-=h*.1;c.fillRect(at-t*.2,h-t,t,t);at-=h*.06;continue}
      at-=w
      const bar=(px:number,py:number,horizontal:boolean)=>{const l=(horizontal?w:h/2)-t*.55
        c.beginPath();const q:Point[]=horizontal?[[0,0],[t*.5,-t*.5],[l-t*.5,-t*.5],[l,0],[l-t*.5,t*.5],[t*.5,t*.5]]:[[0,0],[t*.5,t*.5],[t*.5,l-t*.5],[0,l],[-t*.5,l-t*.5],[-t*.5,t*.5]]
        for(const [i,[a,b]] of q.entries())if(i)c.lineTo(px+a,py+b);else c.moveTo(px+a,py+b);c.fill()}
      const e=t*.28,on=map[+ch]??''
      if(on.includes('a'))bar(at+e,t*.5,true);if(on.includes('g'))bar(at+e,h/2,true);if(on.includes('d'))bar(at+e,h-t*.5,true)
      if(on.includes('f'))bar(at,t*.5+e,false);if(on.includes('b'))bar(at+w-t*.1,t*.5+e,false)
      if(on.includes('e'))bar(at,h/2+e,false);if(on.includes('c'))bar(at+w-t*.1,h/2+e,false)
      at-=h*.17
    }
    c.restore()
  }
  // RX-8: a big central rev counter with the speed in a window, small pods for
  // temperature and fuel. The dials are separate round faces on the model.
  function rotary():Face {
    const X=280,Y=280
    rect(0,0,1400,560,black)
    const knurl=(x:number,y:number,a:number,b:number)=>{for(let i=0;i<180;i++){const t=i*2*rad;line([polar(x,y,a,t),polar(x,y,b,t)],1.6,'#3a3d41')}}
    dot(X,Y,278,'#0b0c0d')
    arc(X,Y,251,0,Math.PI*2,48,'#c3c6c9')
    dot(X,Y,226,'#141516');knurl(X,Y,178,222);dot(X,Y,176,'#0d0e0f')
    const tach=scale(90,330,10000)
    for(let v=0;v<=10000;v+=250){const major=v%1000===0,a=tach(v);line([polar(X,Y,major?229:240,a),polar(X,Y,273,a)],major?9:5,'#fdfefe')}
    // Mazda's manual: a striped zone that sounds the beep, then the red zone.
    arc(X,Y,251,tach(9000)+.01,tach(10000),42,'#ff3b2a')
    for(let v=8500;v<9000;v+=70)arc(X,Y,251,tach(v),tach(v+34),42,'#ff3b2a')
    for(const [a,b] of [[5300,6700],[6950,8350],[8600,9500]])for(let v=a;v<b;v+=55)arc(X,Y,165,tach(v),tach(v+34),27,'#e23425')
    for(let k=1;k<=10;k++){const [x,y]=polar(X,Y,205,tach(k*1000));text(String(k),x,y,42,white,{weight:500})}
    text('x1000r/min',X+62,Y+247,22,'#4b4f53',{lean:.1})
    const window:Point[]=[[X+72,Y+18],[X+186,Y+18],[X+182,Y+118],[X+40,Y+118]]
    shape(window,'#0b1c5e')
    for(const cx of [770,1190]){dot(cx,280,206,'#0b0c0d');dot(cx,280,186,'#141516');knurl(cx,280,150,184);dot(cx,280,148,'#0d0e0f')}
    const temp=(v:number)=>(200+61*v)*rad,fuel=(v:number)=>(338-71*v)*rad
    for(let i=0;i<=20;i++){
      const v=i/20,big=i%10===0,a=temp(v),b=fuel(v)
      line([polar(770-37,274,150-(big?8:0),a),polar(770-37,274,168,a)],big?8:4,v>.96?red:white)
      line([polar(1190+69,272,150-(big?8:0),b),polar(1190+69,272,168,b)],big?8:4,white)
    }
    text('C',632,232,36);text('H',722,138,36);thermo(672,176,17,white)
    text('F',1236,138,36);text('E',1332,232,36);pump(1292,176,17,white);shape([[1262,176],[1274,169],[1274,183]],white)
    rect(1096,342,190,62,'#0b1c5e')
    const needle=(x:number,y:number,r:number,a:number,w:number)=>{
      c.save();c.translate(x,y);c.rotate(a);c.shadowColor='#ff3b2a';c.shadowBlur=9
      shape([[-r*.02,-w*.5],[r,-w*.18],[r,w*.18],[-r*.02,w*.5]],'#ff4a34');dot(0,0,w*.52,'#ff4a34');c.restore()
    }
    return (p,r)=>{
      digits(String(r.speed),X+172,Y+32,58,'#eef4ff')
      text('km/h',X+140,Y+106,20,'#dfe8ff',{lean:.12})
      text(gearText(p,false),X-4,Y+100,58,white,{weight:600})
      needle(X,Y,244,tach(p.rpm),17)
      needle(770-37,274,160,temp(clamp(.68*(r.coolant-40)/52,0,1)),12)
      needle(1190+69,272,160,fuel(r.fuel),12)
      text('TRIP',1126,360,19,white,{lean:.12});text('A',1122,386,19,white,{weight:700})
      digits((r.trip%1000).toFixed(1),1274,356,34,'#eef4ff')
      const [l,rr]=lit(p.signal,p.signalTicks)
      if(l)arrow(X-96,Y-64,20,-1,green)
      if(rr)arrow(X+96,Y-64,20,1,green)
      if(r.lights)headlamp(770,352,20,green)
      if(p.flash)headlamp(770,396,20,'#4d8dff',true)
    }
  }

  // GR Supra: rev counter and shift lights in the centre, speed on the left,
  // navigation and media on the right.
  function supra():Face {
    rect(0,0,1287,554,'#030305')
    const X=650,Y=269,tach=(v:number)=>(90+30*clamp(v,0,limit+100)/1000)*rad
    arc(X,Y,226,75*rad,318*rad,3,'#2b2c30')
    c.save();c.shadowColor='#ff3a10';c.shadowBlur=12
    arc(X,Y,147,86*rad,tach(limit+100),5,'#ff4a22');c.restore()
    for(let v=0;v<=7000;v+=500){const big=v%1000===0,a=tach(v);line([polar(X,Y,big?126:133,a),polar(X,Y,big?150:142,a)],big?8:4,white)
      if(big){const [x,y]=polar(X,Y,193,a);text(String(v/1000),x,y,46,white,{weight:700})}}
    text('x1000 rpm',X+66,Y+202,17,'#d6d9dd',{weight:600})
    line([[X+112,Y-106],[X+122,Y-100],[X+446,Y-100]],4,'#e9ecef')
    line([[X+32,Y+142],[X+78,Y+101],[X+436,Y+101]],4,'#e9ecef')
    text('km/h',366,298,25,'#d6d9dd',{weight:600})
    text('F',96,334,20);text('E',122,446,20,red);line([[108,342],[118,390],[132,436]],4,white);pump(92,392,13,white)
    text('H',1190,334,20,red);text('C',1164,446,20,'#4f8dff');line([[1178,342],[1168,390],[1154,436]],4,white);thermo(1192,390,14,white)
    return (p,r)=>{
      // The centre blocks fill with revs, then the outer pair calls the shift.
      const stage=shiftStage(p)
      for(let i=0;i<8;i++){
        const a=tach(i*925)+.02,b=tach((i+1)*925)-.02,on=p.rpm>i*925,outer=i===7 || i===6 && stage>=4
        const g=c.createRadialGradient(X,Y,50,X,Y,outer?136:90)
        g.addColorStop(0,'#c92405');g.addColorStop(1,stage===5?'#ffd23c':'#ff8a2a')
        c.beginPath();c.arc(X,Y,outer?136:90,a,b);c.arc(X,Y,52,b,a,true);c.closePath()
        c.fillStyle=on?g:'#241008';c.fill()
      }
      const a=tach(p.rpm)
      c.save();c.shadowColor='#ff3a10';c.shadowBlur=14
      line([polar(X,Y,54,a),polar(X,Y,141,a)],15,'#ff2a12');c.restore()
      line([polar(X,Y,64,a),polar(X,Y,141,a)],6,white)
      text(gearText(p,false),X,Y,68,stage===5?'#ffd23c':white,{weight:700})
      text(String(r.speed),326,274,88,white,{weight:700,align:'right'})
      text(r.clock+'   '+(r.outside>=0?'+':'')+Math.round(r.outside)+' °C',X+290,Y-126,27,'#e6e9ec')
      text('SPORT',X+116,Y+42,23,'#e6e9ec',{align:'left',weight:600})
      text('Range',X+230,Y-52,23,grey,{align:'left'});text(r.range+' km',X+432,Y-52,29,white,{align:'right'})
      text('Trip',X+230,Y-6,23,grey,{align:'left'});text(r.trip.toFixed(1)+' km',X+432,Y-6,29,white,{align:'right'})
      text('Boost',X+230,Y+40,23,grey,{align:'left'});text(r.boost.toFixed(1)+' bar',X+432,Y+40,29,white,{align:'right'})
      const bars=(v:number,x:number,way:number)=>{for(let i=0;i<7;i++){const y=444-i*17,s=way*(6-i)*4;line([[x-s,y],[x-s+way*76,y-3]],6,v*7>i?white:'#33383e')}}
      bars(r.fuel,160,1);bars(clamp((r.coolant-50)/75,0,1),1126,-1)
      const [l,rr]=lit(p.signal,p.signalTicks)
      if(l)arrow(150,90,26,-1,green)
      if(rr)arrow(1137,90,26,1,green)
      lamps(p,r,230,506,22,60)
    }
  }

  // Porsche 992: only the two side screens are drawn. Between them stands the
  // model's own rev counter, whose lower window shows the strip under y = 400.
  function porsche():Face {
    rect(0,0,1400,400,'#030405')
    const L:Point=[328,196],R:Point=[1072,196],speed=scale(150,390,330)
    const ring=([x,y]:Point,r:number)=>{arc(x,y,r,0,Math.PI*2,2.5,'#8d9196');arc(x,y,r-5,0,Math.PI*2,1.5,'#33373b')}
    ring(L,143);ring(R,143);ring([73,200],108);ring([1346,200],122)
    for(let v=0;v<=330;v+=10){const major=v%50===0,a=speed(v);line([polar(...L,major?120:127,a),polar(...L,136,a)],major?4:2.2,major?white:'#a8adb2')
      if(major && v){const [x,y]=polar(...L,97,a);text(String(v),x,y,24,white,{weight:600})}}
    {const [x,y]=polar(...L,99,speed(330));text('330',x,y,22,white,{weight:600})}
    text('km/h',L[0]+42,L[1]+96,16,grey)
    rect(0,400,1400,80,'#050607')
    text('Power',R[0],R[1]-84,20,grey)
    text('°C',1346,150,17,grey)
    return (p,r)=>{
      const a=speed(kmh(p))
      line([polar(...L,20,a),polar(...L,122,a)],6,white);dot(...L,7,white)
      text(r.trip.toFixed(1)+' km',L[0],352,22,white,{weight:600})
      text(Math.floor(r.odometer)+' km',L[0],377,22,white,{weight:600})
      text(r.clock,78,184,30,white,{weight:600});text(r.outside.toFixed(1)+' °C',78,220,24,white)
      // Boost and oil in the inner dial, framed by the red mode brackets.
      arc(...R,130,40*rad,75*rad,6,red);arc(...R,130,105*rad,140*rad,6,red)
      const sweep=scale(150,390,2)
      arc(...R,112,150*rad,390*rad,9,'#2a2e32');arc(...R,112,150*rad,sweep(r.boost),9,white)
      text(r.boost.toFixed(1),R[0],R[1]-22,58,white,{weight:600});text('bar',R[0],R[1]+18,20,grey)
      text('Oil '+Math.round(r.oil)+' °C',R[0],R[1]+62,24,white)
      text(p.throttle>.02 || p.rpm>4000?'SPORT':'NORMAL',R[0],366,23,white,{weight:700})
      const heat=scale(180,235,1),tank=scale(125,180,1)
      arc(1346,200,108,heat(0),heat(1),8,'#2a2e32');arc(1346,200,108,heat(0),heat(clamp((r.coolant-60)/70,0,1)),8,white)
      arc(1346,200,108,tank(0),tank(1),8,'#2a2e32');arc(1346,200,108,tank(0),tank(r.fuel),8,r.fuel<.2?amber:white)
      pump(1290,236,13,white);text(r.range+' km',1312,237,24,white,{align:'left',weight:600})
      if(r.lights)headlamp(196,374,17,green)
      if(p.flash)headlamp(150,374,17,'#4d8dff',true)
      // The rev counter's own window.
            text(String(r.speed),716,434,56,white,{align:'right',weight:600});text('km/h',690,470,17,grey)
      const stage=shiftStage(p)
      text(gearText(p,false),768,434,44,stage===5?amber:red,{weight:700})
    }
  }

  // The M4 Competition's housing hides the last few millimetres of its glass.
  const fit=()=>{if(model===1){c.translate(0,5);c.scale(1,.925)}}
  c.save();fit()
  const paint=[wing,competition,rotary,supra,porsche][model]()
  c.restore()
  return (p,r)=>{c.save();fit();paint(p,r);c.restore()}
}
