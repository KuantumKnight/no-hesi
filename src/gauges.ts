import * as THREE from 'three/webgpu'
import {dFdx,dFdy,texture,uv} from 'three/tsl'
import { BRIDGES, districtName, LENGTH, road, ROUTES } from './road.ts'
import { BMW, FACES, instruments, PORSCHE, SUPRA } from './instruments.ts'
import { createTelemetry } from './telemetry.ts'
import type { Player } from './types.ts'

// Free fonts close to the carmakers' own, which are not licensed for this.
export async function loadDashFonts() {
  const faces=[[BMW,'dash-saira','normal'],[SUPRA,'dash-exo2-italic','normal'],[PORSCHE,'dash-inter','normal']]
  await Promise.allSettled(faces.map(async([family,file,style])=>{
    const face=new FontFace(family,`url(/fonts/${file}.woff2)`,{weight:'100 900',style})
    document.fonts.add(await face.load())
  }))
}

// Shape of each centre screen: width over height, as fitted in the model.
const SCREENS=[2.76,3.44,7.2,2.24,3.22]
const FAMILY=[BMW,BMW,'Barlow',SUPRA,PORSCHE]
// Map colors and frame in each maker's manner.
const looks=[
  {land:'#0d1216',water:'#17405c',casing:'#3b4650',road:'#c8d0d8',route:'#3f9cff',car:'#ff3b2f',text:'#eef2f6',accent:'#e23a2c'},
  {land:'#0d1216',water:'#17405c',casing:'#3b4650',road:'#c8d0d8',route:'#3f9cff',car:'#ff3b2f',text:'#eef2f6',accent:'#e23a2c'},
  {land:'#160703',water:'#160703',casing:'#160703',road:'#160703',route:'#ff7a24',car:'#ff7a24',text:'#ff8a2e',accent:'#ff7a24'},
  {land:'#101317',water:'#1a3c55',casing:'#39424c',road:'#c4ccd4',route:'#ff7038',car:'#ff4a22',text:'#f0f2f4',accent:'#ff5a28'},
  {land:'#101214',water:'#1b3a4e',casing:'#363c42',road:'#b9c0c7',route:'#36b0ff',car:'#f4f6f8',text:'#f4f6f8',accent:'#d5001c'}
]

function surface(width:number,height:number,scale:number,mips:boolean) {
  const canvas=document.createElement('canvas')
  canvas.width=Math.round(width*scale)
  canvas.height=Math.round(height*scale)
  const c=canvas.getContext('2d',{alpha:false})!
  c.scale(scale,scale)
  const map=new THREE.CanvasTexture(canvas)
  map.colorSpace=THREE.SRGBColorSpace
  map.flipY=false
  map.generateMipmaps=mips
  map.magFilter=THREE.LinearFilter
  map.minFilter=mips?THREE.LinearMipmapLinearFilter:THREE.LinearFilter
  map.anisotropy=mips?8:1
  const material=new THREE.MeshBasicNodeMaterial({map,toneMapped:false,fog:false})
  if(!mips){
    // An economy gauge can be four texels across a single screen pixel.
    // Filter printed details and needles in screen space without rebuilding
    // the mip pyramid on every canvas upload. The kernel rotates with the dial.
    const at=uv(),dx=dFdx(at),dy=dFdy(at)
    const a=dx.mul(.375).add(dy.mul(.125)),b=dy.mul(.375).sub(dx.mul(.125))
    const panel=texture(map)
    const pair=(delta:THREE.Node<'vec2'>)=>panel.sample(at.add(delta)).add(panel.sample(at.sub(delta)))
    material.colorNode=pair(a).add(pair(b)).mul(.25)
  }
  return {canvas,c,map,material}
}

// The dashboard clip is applied after stroking. Keep the original samples but
// submit only nearby stretches, including other routes that cross this one.
function navigation() {
  function line(from:number,to:number,step:number,branch=0){
    const points:number[]=[]
    for(let s=from;s<=to;s+=step){
      const {x,z}=road(s,branch?8:0,branch)
      points.push(x,z)
    }
    return new Float64Array(points)
  }
  const bridges=BRIDGES.map(b=>line(b.from,b.to,20))
  const branches=ROUTES.map((r,i)=>line(r.from,r.to,15,i+1))
  // Include one more segment after the seam to preserve the round join at 0.
  const loop=[line(0,LENGTH+15,15)]
  let x=Infinity,z=Infinity
  function nearby(lines:Float64Array[]){
    const path=new Path2D()
    for(const points of lines){
      let drawing=false
      for(let i=0;i<points.length;i+=2){
        const a=points[i],b=points[i+1]
        // Furthest corner 837 m, half the water stroke 210 m, 100 m
        // of travel between rebuilds, and at most 20 m per segment.
        if(Math.abs(a-x)>1200 || Math.abs(b-z)>1200){drawing=false;continue}
        if(drawing)path.lineTo(a,b)
        else path.moveTo(a,b)
        drawing=true
      }
    }
    return path
  }
  let paths:{quays:Path2D,streets:Path2D,route:Path2D}
  return (px:number,pz:number)=>{
    if(Math.abs(px-x)>100 || Math.abs(pz-z)>100){
      x=px;z=pz
      paths={quays:nearby(bridges),streets:nearby(branches),route:nearby(loop)}
    }
    return paths
  }
}
let mapAt:ReturnType<typeof navigation>|undefined

export function dashboard(model:number,economy=false) {
  const [W,H]=FACES[model],face=surface(W,H,economy?.62:1,!economy)
  const NW=1024,NH=Math.round(NW/SCREENS[model]),screen=surface(NW,NH,economy?.6:1,!economy)
  const look=looks[model],c=screen.c,telemetry=createTelemetry(model)
  function label(t:string,x:number,y:number,size:number,fill=look.text,align:CanvasTextAlign='center',weight=600) {
    c.font=`${weight} ${size}px ${FAMILY[model]}, "Segoe UI", sans-serif`
    c.fillStyle=fill
    c.textAlign=align
    c.textBaseline='middle'
    c.fillText(t,x,y)
  }

  // `zoom` is pixels per metre. The car sits at x, y in the clipped area.
  function chart(t:CanvasRenderingContext2D,p:Player,area:readonly [number,number,number,number],x:number,y:number,zoom:number,thin=1) {
    const here=road(p.s,p.d,p.route),sin=Math.sin(here.yaw),cos=Math.cos(here.yaw)
    const {quays,streets,route}=(mapAt??=navigation())(here.x,here.z)
    t.save()
    t.beginPath();t.rect(...area);t.clip()
    t.save()
    t.translate(x,y);t.scale(zoom,zoom)
    t.transform(-cos,-sin,sin,-cos,0,0)
    t.translate(-here.x,-here.z)
    t.lineJoin='round'
    const stroke=(path:Path2D,color:string,size:number)=>{t.strokeStyle=color;t.lineWidth=size*thin/zoom;t.stroke(path)}
    t.strokeStyle=look.water;t.lineWidth=420;t.stroke(quays)
    stroke(streets,look.casing,15);stroke(streets,look.road,6)
    stroke(route,look.casing,21);stroke(route,look.route,11)
    t.restore()
    t.translate(x,y);t.rotate(-p.yaw);t.scale(thin*1.1,thin*1.1)
    t.beginPath();t.moveTo(0,-24);t.lineTo(17,17);t.lineTo(0,8);t.lineTo(-17,17);t.closePath()
    t.fillStyle=look.car;t.fill()
    t.strokeStyle='#ffffff';t.lineWidth=2.5;t.stroke()
    t.restore()
  }
  const ink=(color:string,x:number,y:number,w:number,h:number)=>{c.fillStyle=color;c.fillRect(x,y,w,h)}
  function shield(x:number,y:number,s:number){
    c.fillStyle='#1f4f97';c.beginPath();c.roundRect(x,y,s*2,s*1.15,s*.2);c.fill()
    label('33',x+s,y+s*.6,s*.86,'#fff')
  }
  // Distance to the next exit, for the route guidance panels.
  function next(p:Player):[string,number] {
    if(p.route)return [ROUTES[p.route-1].name,Math.max(0,ROUTES[p.route-1].to-p.s)]
    const ahead=ROUTES.map(r=>[r.name,(r.from-p.s+LENGTH)%LENGTH] as [string,number]).sort((a,b)=>a[1]-b[1])[0]
    return ahead
  }
  const far=(m:number)=>m>=1000?(m/1000).toFixed(1)+' km':Math.round(m/50)*50+' m'
  let temperature=20,clock='',range=0
  const degrees=()=>(temperature>=0?'+':'')+temperature.toFixed(1)+' °C'

  // BMW: a status line, a red tab for the open menu and the split map.
  function idrive(p:Player) {
    const rail=model===1?118:0,panel=NW-270
    ink('#07090b',0,0,NW,NH)
    ink(look.land,rail,46,panel-rail,NH-46)
    chart(c,p,[rail,46,panel-rail,NH-46],(rail+panel)/2,NH*.72,.62)
    ink('#07090b',0,0,NW,46);ink('#31383f',rail,45,NW-rail,1.5)
    label(clock,NW-24,24,25,look.text,'right')
    label(districtName(p.s,p.route),rail+72,24,25,look.text,'left')
    c.strokeStyle=look.text;c.lineWidth=2.6;c.beginPath();c.moveTo(rail+22,26);c.lineTo(rail+37,13);c.lineTo(rail+52,26);c.moveTo(rail+27,23);c.lineTo(rail+27,35);c.lineTo(rail+47,35);c.lineTo(rail+47,23);c.stroke()
    if(rail)for(const [i,t] of ['MEDIA','COM','NAV','CAR','APPS'].entries()){
      const h=NH/5
      ink(i===2?look.accent:'#15191d',0,i*h+1,rail-8,h-2)
      label(t,(rail-8)/2,i*h+h/2,22,i===2?'#fff':'#c5ccd3')
    }
    shield(rail+20,62,27)
    ink('#0d1013',panel,46,NW-panel,NH-46);ink(look.accent,panel,46,3,NH-46)
    const [name,m]=next(p),k=(NH-46)/324
    label(p.route?'Rejoin main road':'Next exit',panel+24,46+44*k,21,'#9aa5b0','left',500)
    label(name,panel+24,46+90*k,29,look.text,'left')
    label(far(m),panel+24,46+142*k,38,look.text,'left')
    ink('#2b3239',panel+24,46+190*k,222,1.5)
    label('Outside',panel+24,46+226*k,21,'#9aa5b0','left',500);label(degrees(),NW-24,46+226*k,24,look.text,'right')
    label('Range',panel+24,46+272*k,21,'#9aa5b0','left',500);label(range+' km',NW-24,46+272*k,24,look.text,'right')
  }
  // Supra: BMW's hardware in Toyota's dress, with an orange focus line.
  function toyota(p:Player) {
    ink('#0a0c0e',0,0,NW,NH)
    ink(look.land,0,60,NW,NH-128)
    chart(c,p,[0,60,NW,NH-128],NW*.5,NH*.68,.72)
    ink('#0a0c0e',0,0,NW,60);ink(look.accent,0,58,NW,3)
    label('Map',30,31,31,look.text,'left');label(districtName(p.s,p.route),NW/2,31,31);label(clock,NW-28,31,31,look.text,'right')
    ink('#0a0c0eee',0,NH-68,NW,68)
    const [name,m]=next(p)
    label((p.route?'Rejoin: ':'Exit: ')+name,30,NH-33,30,look.text,'left');label(far(m),NW-28,NH-33,33,look.accent,'right')
    shield(28,80,34)
  }
  // Porsche Communication Management: a slim icon column and a quiet map.
  function pcm(p:Player) {
    ink('#0b0c0d',0,0,NW,NH)
    ink(look.land,92,0,NW-92,NH)
    chart(c,p,[92,0,NW-92,NH],560,NH*.7,.62)
    ink('#0b0c0d',0,0,92,NH)
    for(let i=0;i<5;i++){
      const y=NH*(i+.5)/5,on=i===1
      if(on)ink(look.accent,0,y-22,5,44)
      c.strokeStyle=on?'#fff':'#8b9198';c.lineWidth=3;c.beginPath()
      if(i===0){c.moveTo(32,y+12);c.lineTo(32,y-4);c.lineTo(46,y-15);c.lineTo(60,y-4);c.lineTo(60,y+12);c.closePath()}
      else if(i===1){c.moveTo(46,y-16);c.lineTo(60,y+14);c.lineTo(46,y+7);c.lineTo(32,y+14);c.closePath()}
      else if(i===2){c.arc(40,y+9,6,0,7);c.moveTo(46,y+9);c.lineTo(46,y-14);c.lineTo(59,y-10)}
      else if(i===3){c.arc(46,y,14,.8,2.4);c.moveTo(34,y-10);c.lineTo(40,y-14);c.moveTo(52,y+14);c.lineTo(59,y+8)}
      else{c.moveTo(30,y+6);c.lineTo(34,y-8);c.lineTo(58,y-8);c.lineTo(62,y+6);c.closePath()}
      c.stroke()
    }
    const [name,m]=next(p)
    c.fillStyle='#17191cf0';c.beginPath();c.roundRect(116,22,330,112,14);c.fill()
    label(far(m),140,58,38,look.text,'left',700);label((p.route?'Rejoin · ':'Exit · ')+name,140,104,23,'#c3c8cd','left',500)
    c.fillStyle='#17191cf0';c.beginPath();c.roundRect(NW-250,22,226,50,12);c.fill()
    label(clock+'   '+degrees(),NW-137,48,24)
    label(districtName(p.s,p.route),NW-24,NH-58,24,'#c3c8cd','right',500)
    shield(116,NH-56,30)
  }
  // RX-8: the orange dot-matrix strip above the audio unit.
  const dots=c.createPattern((()=>{const t=document.createElement('canvas');t.width=t.height=4;const q=t.getContext('2d')!;q.fillStyle='#160703';q.fillRect(0,3,4,1);q.fillRect(3,0,1,4);return t})(),'repeat')!
  function strip() {
    ink(look.land,0,0,NW,NH)
    label('CD1',34,NH*.32,42,look.text,'left',700);label('TR 03',150,NH*.32,42,look.text,'left',700)
    label('A/C  AUTO 21°',34,NH*.74,40,look.text,'left',700)
    label(clock,NW*.66,NH*.5,92,look.text,'center',700)
    label('OUT',NW-34,NH*.3,34,look.text,'right',700);label(Math.round(temperature)+'°C',NW-34,NH*.7,50,look.text,'right',700)
    c.fillStyle=dots;c.fillRect(0,0,NW,NH)
  }
  const centre=[idrive,idrive,strip,toyota,pcm][model]

  // Printed artwork is cached. Only hands, figures and lit bands are redrawn.
  face.c.fillStyle='#04060a'
  face.c.fillRect(0,0,W,H)
  const paint=instruments(face.c,model),printed=document.createElement('canvas')
  printed.width=face.canvas.width;printed.height=face.canvas.height
  printed.getContext('2d',{alpha:false})!.drawImage(face.canvas,0,0)
  const dialPeriod=1/(economy?22:30),mapPeriod=model===2?.5:1/12
  let previous=-Infinity,lastPosition=-Infinity,lastGear=0,lastSpeed=0,lastRpm=0
  let lastFrame=-Infinity,nextMap=0,lastRoute=0
  function update(p:Player,time:number) {
    // Paused inspections can change speed at the same station and tick.
    const replaced=time===previous && (p.speed!==lastSpeed || p.rpm!==lastRpm)
    const moved=Math.abs(lastPosition-p.s),jump=replaced || time<lastFrame || moved>=9 || lastRoute!==(p.route??0)
    const dialDue=jump || moved>=5 || p.gear!==lastGear || time-previous>=dialPeriod
    // Give the two canvas uploads separate deadlines. If both would fall on
    // the next frame, draw the map one frame early and keep its usual phase.
    const next=time+Math.min(1/30,time-lastFrame)
    const chartDue=jump || time>=nextMap || (!dialDue && next>=nextMap && next-previous>=dialPeriod)
    lastFrame=time
    if(dialDue){
      lastPosition=p.s
      lastGear=p.gear
      lastSpeed=p.speed
      lastRpm=p.rpm
      previous=time
      const r=telemetry(p,time,road(p.s,0,p.route).snow)
      face.c.save()
      face.c.setTransform(1,0,0,1,0,0)
      face.c.drawImage(printed,0,0)
      face.c.restore()
      // The M4 Competition carries its map between the two scales.
      if(model===1)chart(face.c,p,[510,116,390,312],682,372,.5,.8)
      paint(p,r)
      face.map.needsUpdate=true
      temperature=r.outside;clock=r.clock;range=r.range
    }
    if(chartDue){
      centre(p)
      screen.map.needsUpdate=true
      nextMap=(jump || time-nextMap>=mapPeriod?time:nextMap)+mapPeriod
      lastRoute=p.route??0
    }
    return dialDue || chartDue
  }
  return {cluster:face.material,centre:screen.material,update,
    show(on:boolean){face.material.visible=screen.material.visible=on}}
}
