import {CELL,GRID,STREETS,type Terrain} from './landscape.ts'
import {LENGTH,parkingBays,road,ROUTES,STARTS,TUNNEL} from './road.ts'

// North-up relief from the same elevations and land cover as the drivable
// world. Built lazily, once, and never sampled in the driving render loop.
function reliefMap({heights:h,extra,ground}:Terrain){
  const map=document.createElement('canvas')
  map.width=map.height=GRID
  const ctx=map.getContext('2d')!,pixels=ctx.createImageData(GRID,GRID)
  for(let j=1;j<GRID-1;j++)for(let i=1;i<GRID-1;i++){
    const k=j*GRID+i,b=((GRID-j-1)*GRID+i)*4,z=h[k]
    const east=h[k+1]-h[k-1],north=h[k+GRID]-h[k-GRID]
    const light=(east-north)/Math.sqrt(196+east*east+north*north)
    const snow=Math.min(1,Math.max(0,(z-230)/400))
    const urban=extra[k*4]/255,grove=ground[k*4+1]/255
    const contour=Math.floor(z/40)!==Math.floor(h[k+1]/40) || Math.floor(z/40)!==Math.floor(h[k+GRID]/40)
    let streets=0
    if(urban>.4){
      const x=(i+.5-GRID/2)*CELL-100,n=(j+.5-GRID/2)*CELL+900
      const a=(x*STREETS.cos+n*STREETS.sin)/STREETS.x
      const b=(n*STREETS.cos-x*STREETS.sin)/STREETS.z
      if(Math.abs(a-Math.round(a))>.39 || Math.abs(b-Math.round(b))>.39)streets=13
    }
    const shade=light*27+snow*59+urban*(9+streets)+(contour?7:0)
    const surf=Math.max(0,1+z/25)
    pixels.data[b]=z<.1?11+surf*12:53+shade-grove*11
    pixels.data[b+1]=z<.1?14+surf*16:55+shade-grove*9
    pixels.data[b+2]=z<.1?20+surf*21:59+shade-grove*7
    pixels.data[b+3]=255
  }
  ctx.putImageData(pixels,0,0)
  return map
}

const all=[{from:0,to:LENGTH,length:LENGTH,name:'Route 33',local:false},...ROUTES]
const starts=STARTS.map(({s,route,name},i)=>{
  const p=road(s,7.3,route)
  return {i,route,s,name,x:-p.x,z:p.z,height:Math.round(p.y),parking:parkingBays.some(b=>b.name===name)}
})
const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T
type Position={s:number,d:number,yaw:number,route?:number}
export function createAtlas(terrain:Terrain,choose:(index:number)=>void,driver:()=>Position|undefined,destination:()=>number){
  const dialog=get<HTMLDialogElement>('atlas'),canvas=get<HTMLCanvasElement>('relief')
  const ctx=canvas.getContext('2d')!,list=get('startList'),open=get<HTMLButtonElement>('openMap')
  const zoom=get('mapZoom')
  let current=0,close=false,relief:HTMLCanvasElement|undefined
  const roads:Path2D[]=[]
  const buttons:HTMLButtonElement[]=[]
  const order:number[]=[]
  const dots:{x:number,y:number}[]=[]
  function path(from:number,to:number,route:number){
    const p=new Path2D()
    for(let s=from;s<to;s+=8){
      const q=road(s,route?8:0,route)
      p.lineTo(-q.x,-q.z)
    }
    const q=road(to,route?8:0,route)
    p.lineTo(-q.x,-q.z)
    return p
  }
  function draw(){
    if(!dialog.open)return
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w || !h)return
    const resolution=Math.min(2,Math.max(1.5,devicePixelRatio))
    canvas.width=w*resolution;canvas.height=h*resolution
    const selected=starts[current],scale=Math.min(w/13200,(h-35)/11300)*(close?3.6:1)
    const centreX=close?selected.x:-280,centreZ=close?selected.z:510
    const x=w*.5-centreX*scale,y=(h-31)*.5+centreZ*scale
    ctx.setTransform(resolution,0,0,resolution,0,0)
    ctx.fillStyle='#0b0e14';ctx.fillRect(0,0,w,h)
    ctx.save()
    ctx.translate(x,y);ctx.scale(scale,scale)
    relief??=reliefMap(terrain)
    const span=GRID*CELL
    ctx.drawImage(relief,200-span/2,-600-span/2,span,span)
    ctx.strokeStyle='#c1ebff0c';ctx.lineWidth=1/scale
    for(let k=-16000;k<=16000;k+=1000){
      ctx.beginPath();ctx.moveTo(-16000,k);ctx.lineTo(16000,k)
      ctx.moveTo(k,-16000);ctx.lineTo(k,16000);ctx.stroke()
    }
    const stroke=(path:Path2D,width:number,color:string)=>{
      ctx.lineWidth=width/scale;ctx.strokeStyle=color;ctx.stroke(path)
    }
    ctx.lineJoin=ctx.lineCap='round'
    if(!roads.length)all.forEach(({from,to},i)=>roads.push(path(from,to,i)))
    const size=Math.min(1,w/630)
    const paint=(i:number)=>{
      const active=selected.route===i,r=all[i]
      const width=(active?4.7:i===0?3.3:2.7)*size
      stroke(roads[i],width+2.6*size,'#090a0b')
      stroke(roads[i],width,r.local?'#f7b447':i?'#fc341a':'#faf9f8')
    }
    roads.forEach((_,i)=>{if(i!==selected.route)paint(i)})
    paint(selected.route)
    ctx.setLineDash([5/scale,6/scale])
    stroke(path(...TUNNEL,0),3*size,'#354455')
    ctx.setLineDash([])
    ctx.restore()
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round'
    ctx.font=Math.max(11,16*size)+'px Title, sans-serif'
    for(const [name,e,n] of [
      ['NORTH COAST',-4210,4650],['ALPINE PASS',665,3720],['RIVERSIDE',3650,2170],
      ['METRO CENTER',2450,90],['ROCHA STRAIT',-35,-2540],['ISLA DE LA ROCHA',-3320,-2780],
      ['WEST COAST',-4020,1200],['CONTAINER PORT',2580,-2670]
    ] as const){
      if(w<500 && (name==='WEST COAST' || name==='ISLA DE LA ROCHA' || name==='ROCHA STRAIT' || name==='NORTH COAST'))continue
      const u=x+e*scale,v=y-n*scale
      ctx.strokeStyle='#0d1c25b0';ctx.lineWidth=4;ctx.strokeText(name,u,v)
      ctx.fillStyle='#d6d7d9';ctx.fillText(name,u,v)
    }
    for(const pt of starts){
      const u=x+pt.x*scale,v=y-pt.z*scale
      dots[pt.i]={x:u,y:v}
      ctx.beginPath()
      const r=Math.max(3,5*size)
      if(pt.parking)ctx.rect(u-r,v-r,r*2,r*2)
      else ctx.arc(u,v,r,0,Math.PI*2)
      ctx.fillStyle=pt.parking?'#224566':'#0a0b0c';ctx.fill()
      ctx.lineWidth=1.8;ctx.strokeStyle=pt.parking?'#7dc9ee':'#faf9f8';ctx.stroke()
    }
    const car=driver()
    if(car){
      const p=road(car.s,car.d,car.route)
      ctx.save();ctx.translate(x-p.x*scale,y-p.z*scale);ctx.rotate(-p.yaw-car.yaw)
      ctx.fillStyle='#7ce9ff';ctx.strokeStyle='#082134';ctx.lineWidth=3
      ctx.beginPath();ctx.moveTo(0,-13);ctx.lineTo(9,10);ctx.lineTo(0,5);ctx.lineTo(-9,10)
      ctx.closePath();ctx.stroke();ctx.fill();ctx.restore()
    }
    const {x:u,y:v}=dots[current]
    ctx.beginPath();ctx.arc(u,v,9,0,Math.PI*2);ctx.fillStyle='#fc210b';ctx.fill()
    ctx.strokeStyle='#fff';ctx.lineWidth=2.8;ctx.stroke()
    ctx.font='18px Title, sans-serif'
    const name=selected.name.toUpperCase()
    const width=ctx.measureText(name).width+32
    const left=Math.min(w-width-5,Math.max(5,u-width*.5)),top=v>58 && !(v<115 && (u<112 || u>w-112))?v-52:v+20
    ctx.save()
    ctx.transform(1,0,-.21,1,left+4,top)
    ctx.fillStyle='#fc210b';ctx.fillRect(-3,3,width,31)
    ctx.fillStyle='#090a0b';ctx.fillRect(0,0,width,31)
    ctx.fillStyle='#fff';ctx.fillText(name,width/2,16)
    ctx.restore()
    ctx.fillStyle='#fff'
    ctx.font='bold 13px Barlow,sans-serif';ctx.fillText('N',27,21)
    ctx.beginPath();ctx.moveTo(27,31);ctx.lineTo(33,51);ctx.lineTo(27,47);ctx.lineTo(21,51);ctx.fill()
  }
  function select(i:number,reveal=false){
    buttons[current]?.setAttribute('aria-pressed','false')
    current=i
    const pt=starts[i],r=all[pt.route]
    buttons[i].setAttribute('aria-pressed','true')
    if(reveal)buttons[i].scrollIntoView({block:'nearest'})
    get('startName').textContent=pt.name
    const type=pt.parking?'Parked on '+r.name:r.local?'Local street':pt.route?'Connector':'Route 33'
    get('startDetail').textContent=type+'  ·  '+pt.height+(pt.parking?' m':' m elevation')
    draw()
  }
  const groups=['Highways','Local streets','Pull-offs']
  groups.forEach((title,index)=>{
    const heading=document.createElement('h3');heading.textContent=title;list.append(heading)
    for(const pt of starts){
      const r=all[pt.route]
      if((pt.parking?2:r.local?1:0)!==index)continue
      const b=document.createElement('button'),distance=document.createElement('span')
      b.type='button';b.textContent=pt.name;b.setAttribute('aria-pressed','false')
      distance.textContent=pt.parking?pt.height+' m':pt.route?(r.length/1000).toFixed(1)+' km':'RT 33'
      b.append(distance)
      b.onclick=()=>select(pt.i)
      order.push(pt.i)
      buttons[pt.i]=b;list.append(b)
    }
  })
  canvas.onclick=e=>{
    let best=23,id=-1
    dots.forEach(({x,y},i)=>{
      const d=Math.hypot(x-e.offsetX,y-e.offsetY)
      if(d<best){id=i;best=d}
    })
    if(id>=0)select(id,true)
  }
  function toggle(){
    close=!close
    zoom.textContent=close?'Show region':'Zoom in'
    zoom.setAttribute('aria-pressed',String(close))
    draw()
  }
  zoom.onclick=toggle
  get('closeMap').onclick=()=>dialog.close()
  get('applyStart').onclick=()=>{dialog.close();choose(current)}
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
  new ResizeObserver(draw).observe(canvas)
  // The destination list moves below the map on portrait screens.
  new ResizeObserver(()=>{
    if(dialog.open)buttons[current].scrollIntoView({block:'center'})
  }).observe(list)
  open.disabled=false
  open.onclick=()=>{
    if(close)toggle()
    dialog.showModal()
    select(destination())
    get('closeMap').focus()
  }
  function gamepad(down:number){
    if(down & (1<<1)){dialog.close();return}
    if(down & 1){get('applyStart').click();return}
    if(down & (1<<3))toggle()
    const step=Number(!!(down & (1<<13)))-Number(!!(down & (1<<12)))
    if(step){
      select(order[(order.indexOf(current)+step+order.length)%order.length],true)
      buttons[current].focus({preventScroll:true})
    }
  }
  return {dialog,gamepad}
}
