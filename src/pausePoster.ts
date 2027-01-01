import * as T from 'three/webgpu'
import {float,positionLocal,screenUV,texture,vec2,vec4,uniform} from 'three/tsl'
import type {Showcase} from './showcase.ts'
import {contactTexture} from './vehicleShadows.ts'

type Poster=NonNullable<Showcase['poster']>

// Loading the photo and type must never prevent a drive. Invalidate the
// cached print once, even if the driver opened the menu before decode.
let city:HTMLImageElement|undefined
let revision=0
export async function loadPosterPrint(){
  const photo=new Image()
  photo.src='/menu/city.webp'
  await Promise.allSettled([document.fonts.load('120px Anton'),photo.decode()])
  if(photo.naturalWidth)city=photo
  revision++
}

// The artwork and the #board hit targets use one 960 × 1080 half-frame.
// Only the outer livery bleeds to the edges of a different aspect ratio.
function paint(ctx:CanvasRenderingContext2D,{livery,selection,view}:Poster,aspect:number){
  const width=540*aspect
  const scale=Math.min(1,width/960)
  const origin=Math.max(0,(width-960)*.56)
  const ink='#090a0b',white='#f9f9f5'
  const rally=livery==='rally',rotary=livery==='rotary'
  const field=rally?'#0632ae':rotary?'#ff6515':white
  const stripe=rally?'#ffdb00':rotary?'#004733':'#f6260e'
  ctx.setTransform(ctx.canvas.width/width,0,0,ctx.canvas.height/1080,0,0)
  ctx.clearRect(0,0,width,1080)
  // Cut parallel edges around the car. The narrow pinstripe separates the
  // bright paint from the sky, even on a white car in full sun.
  function edge(inset:number,color:string){
    const path=new Path2D()
    path.moveTo(0,0)
    path.lineTo(origin+(590-inset)*scale,0)
    path.lineTo(width*.964-inset*scale,518)
    path.lineTo(origin+(346-inset)*scale,1080)
    path.lineTo(0,1080)
    path.closePath()
    ctx.fillStyle=color
    ctx.fill(path)
    return path
  }
  edge(0,ink)
  edge(24,white)
  edge(39,stripe)
  const print=edge(105,field)
  if(city){
    ctx.save()
    ctx.clip(print)
    ctx.globalCompositeOperation='luminosity'
    ctx.globalAlpha=rally || rotary ? .18 : .13
    const w=Math.max(width,1080*city.naturalWidth/city.naturalHeight)
    const h=w*city.naturalHeight/city.naturalWidth
    ctx.drawImage(city,(width-w)/2,(1080-h)*.64,w,h)
    ctx.restore()
  }

  ctx.translate(origin,540-540*scale)
  ctx.scale(scale,scale)
  ctx.lineJoin='round'
  const selected=Math.max(0,selection)
  const labels=[view==='launch'?'PLAY':'RESUME','CHANGE CAR','SETTINGS']
  for(const [i,label] of labels.entries()){
    const active=selected===i,primary=i===0
    const size=primary?170:102
    ctx.save()
    ctx.translate(48,[455,609,755][i])
    ctx.rotate(-4*Math.PI/180)
    ctx.transform(1,0,-.20,1,0,0)
    ctx.font=size+'px Anton, Impact, sans-serif'
    const x=active?(primary?76:65):0
    if(active){
      // A solid face behind the outline holds up on light and dark roads.
      ctx.save()
      ctx.translate(-size*.048,size*.077)
      ctx.lineWidth=size*.16
      ctx.strokeStyle=ctx.fillStyle=rally?white:stripe
      ctx.strokeText(label,x,0)
      ctx.fillText(label,x,0)
      ctx.restore()
      ctx.strokeStyle=ink
      ctx.lineWidth=size*.115
      ctx.strokeText(label,x,0)
      ctx.fillStyle=rally?stripe:white
    }else{
      ctx.strokeStyle=field
      ctx.lineWidth=6
      ctx.strokeText(label,x,0)
      ctx.fillStyle=rally?white:rotary?stripe:ink
    }
    ctx.fillText(label,x,0)
    ctx.restore()
    if(active){
      ctx.save()
      ctx.translate(48,[372,561,707][i])
      const size=primary?1:.78
      ctx.scale(size,size)
      const pointer=new Path2D('M0 -44L73 0L0 44Z')
      ctx.lineWidth=16
      ctx.strokeStyle=ink
      ctx.stroke(pointer)
      ctx.fillStyle=stripe
      ctx.fill(pointer)
      ctx.fillStyle=rotary?white:ink
      ctx.beginPath()
      ctx.arc(22,0,12,0,Math.PI*2)
      ctx.fill()
      ctx.restore()
    }
  }
}

// Match the side labels' cubic-bezier(.16,.78,.2,1) for each camera.
function reveal(progress:number){
  if(progress>=1)return 1
  if(progress<=0)return 0
  let lo=0,hi=1
  for(let i=0;i<12;i++){
    const t=(lo+hi)/2
    if(t*(.48+t*(-.36+.88*t))<progress)lo=t
    else hi=t
  }
  return hi*(2.34+hi*(-1.68+.34*hi))
}

export function createPausePoster(renderer:T.WebGPURenderer){
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d')!
  const art=new T.CanvasTexture(canvas)
  art.generateMipmaps=false
  art.minFilter=T.LinearFilter
  const paper=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,map:art})
  const slide=uniform(new T.Vector2())
  paper.vertexNode=vec4(positionLocal.xy.add(slide),float(renderer.reversedDepthBuffer?0:1),1)
  // Match the renderer's resolved, single-sample output. Rendering a regular
  // MSAA scene here would reload an unrelated multisample attachment.
  const poster=new T.QuadMesh(paper)
  poster.geometry=new T.PlaneGeometry(1,2)
  poster.frustumCulled=false
  // Continue the road's contact shadow onto the stripes beneath the splitter.
  const shadow=new T.MeshBasicNodeMaterial({color:0,transparent:true,depthWrite:false})
  const paperUV=vec2(screenUV.x.mul(2).sub(slide.x).sub(.5),screenUV.y.oneMinus().sub(slide.y.mul(.5)))
  shadow.opacityNode=texture(contactTexture()).a.mul(texture(art,paperUV).a)
    .mul(paperUV.y.greaterThan(0).and(paperUV.y.lessThan(1)).select(1,0))
  const patch=new T.Mesh(new T.PlaneGeometry(3.2,6.5).rotateX(-Math.PI/2),shadow)
  patch.matrixAutoUpdate=patch.matrixWorldAutoUpdate=false
  patch.renderOrder=1
  poster.add(patch)
  // Borrow the player's buffers and live matrices. Render only depth over
  // the finished road, then draw the paper at the far plane. No readback,
  // duplicate model, second color texture or changes to the driving passes.
  const depth=new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide})
  const proxies=new Map<T.Mesh,T.Mesh>()
  let previous:T.Group|undefined
  let key=''
  return (player:T.Group,camera:T.PerspectiveCamera,design:Poster)=>{
    const width=Math.min(2048,Math.round(renderer.domElement.width/2))
    const height=Math.min(2160,renderer.domElement.height)
    const id=[design.livery,design.view==='launch',design.selection,width,height,camera.aspect,revision].join('-')
    if(id!==key){
      if(canvas.width!==width || canvas.height!==height){
        art.dispose()
        canvas.width=width
        canvas.height=height
      }
      paint(ctx,design,camera.aspect)
      art.needsUpdate=true
      key=id
    }
    // The plate follows the lens out of the cabin, drops in with the chase
    // camera or rises from below the fender on the hood move.
    const amount=1-reveal(design.reveal)
    const lift=design.view==='chase'?.64:design.view==='hood'?-.53:0
    slide.value.set(-.5-amount,lift*amount)
    patch.matrixWorld=player.matrixWorld
    if(previous!==player){
      for(const proxy of proxies.values())poster.remove(proxy)
      proxies.clear()
      previous=player
    }
    for(const child of proxies.values())child.visible=false
    player.traverseVisible(node=>{
      if(!(node instanceof T.Mesh) || node instanceof T.InstancedMesh || !node.layers.test(camera.layers))return
      let shell=proxies.get(node)
      if(!shell){
        shell=new T.Mesh(node.geometry,depth)
        shell.matrixAutoUpdate=shell.matrixWorldAutoUpdate=false
        shell.matrixWorld=node.matrixWorld
        proxies.set(node,shell)
        poster.add(shell)
      }
      shell.visible=true
    })
    // Render directly over the resolved screen. Its colors are already in
    // display space and the poster must not go through ACES or bloom.
    const {autoClearColor,toneMapping,outputColorSpace}=renderer
    renderer.autoClearColor=false
    renderer.toneMapping=T.NoToneMapping
    renderer.outputColorSpace=T.LinearSRGBColorSpace
    try {renderer.render(poster,camera)}
    finally {
      renderer.autoClearColor=autoClearColor
      renderer.toneMapping=toneMapping
      renderer.outputColorSpace=outputColorSpace
    }
  }
}
