import {distance,LENGTH,road,ROUTES,STARTS} from './road.ts'

type Height=(x:number,z:number)=>number

// Render the relief once from the same elevation samples the car sees. World X
// increases westward. Use a foreshortened north axis for the wide map panel.
const width=1000,height=535
const xScale=.078,zScale=.047
function project(s:number,route:number){
  const p=road(s,0,route)
  return [500-p.x*xScale,282-p.z*zScale]
}
function relief(elevation:Height) {
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  const ctx=canvas.getContext('2d')!
  const image=ctx.createImageData(width,height)
  const row=new Float32Array(width)
  for(let y=0,i=0;y<height;y++){
    let prev=0
    for(let x=0;x<width;x++){
      const h=elevation((500-x)/xScale,(282-y)/zScale)
      const slope=(h-row[x])*.6+(h-prev)*1.25
      const level=h>0?Math.min(90,18+h*.06+slope):0
      const line=x%64===0||y%64===0?8:0
      image.data[i++]=10+level*.72+line
      image.data[i++]=39+level*1.37+line
      image.data[i++]=62+level*1.4+line
      image.data[i++]=255
      row[x]=prev=h
    }
  }
  ctx.putImageData(image,0,0)
  return canvas
}

export function nearestStart(s:number,route=0){
  let best=Infinity,index=0
  STARTS.forEach((start,i)=>{
    const gap=Math.abs(distance(s,start.s))+(start.route===route?0:LENGTH)
    if(gap<best){best=gap;index=i}
  })
  return index
}

export function createMap(elevation:Height){
  const atlas=document.querySelector<HTMLElement>('#overview')!
  const dest=document.querySelector<HTMLSelectElement>('#destination')!
  const map=relief(elevation)
  atlas.append(map)
  const paths=[{from:0,to:LENGTH},...ROUTES].map(({from,to},route)=>{
    const path=new Path2D()
    for(let s=from;s<to;s+=22){
      const [x,y]=project(s,route)
      path.lineTo(x,y)
    }
    const [x,y]=project(to,route)
    path.lineTo(x,y)
    return path
  })
  function routes(ctx:CanvasRenderingContext2D,weight:number){
    ctx.lineJoin=ctx.lineCap='round'
    for(const [i,path] of paths.entries()){
      ctx.strokeStyle='#081724'
      ctx.lineWidth=weight*1.9
      ctx.stroke(path)
      ctx.strokeStyle=i?'#60ffb8':'#e4fbff'
      ctx.lineWidth=weight
      ctx.stroke(path)
    }
  }
  routes(map.getContext('2d')!,5)

  const cursor=document.createElement('i')
  cursor.title='Current location'
  atlas.append(cursor)
  const markers=STARTS.map(({name,s,route},i)=>{
    const [x,y]=project(s,route)
    const dot=document.createElement('button')
    dot.style.left=x/width*100+'%'
    dot.style.top=y/height*100+'%'
    dot.title=name
    dot.setAttribute('aria-label',name)
    dot.onclick=()=>choose(i)
    dest.add(new Option(name,String(i)))
    atlas.append(dot)
    return dot
  })
  function choose(index:number){
    dest.selectedIndex=index
    markers.forEach((marker,i)=>marker.setAttribute('aria-pressed',String(i===index)))
  }
  dest.onchange=()=>choose(dest.selectedIndex)
  function locate(s:number,route=0){
    const [x,y]=project(s,route)
    cursor.style.left=x/width*100+'%'
    cursor.style.top=y/height*100+'%'
    choose(nearestStart(s,route))
  }
  return {locate}
}
