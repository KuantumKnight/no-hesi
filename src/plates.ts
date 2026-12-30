import * as T from 'three/webgpu'
import type { CarPose } from './types.ts'

// Plate recesses on the optimized bodies. Top y/z, bottom y/z and width
// in metres. Rake follows the local surface of each rear fascia.
const mounts=[
  [.834,-2.184,.730,-2.206,.516],
  [.518,-2.34,.420,-2.367,.504],
  [.836,-2.091,.728,-2.119,.444],
  [1.037,-2.706,.902,-2.717,.282,-.338],
  [.988,-3.255,.868,-3.271,.472],
  [.680,-2.046,.576,-2.067,.5],
  [.840,-2.061,.736,-2.082,.516],
  [.604,-2.124,.5,-2.127,.516],
  [.688,-2.073,.584,-2.097,.516],
  [.674,-2.310,.564,-2.311,.404],
  [.772,-2.136,.668,-2.162,.516]
]
const playerMounts=[
  [.852,-2.252,.716,-2.289,.302],
  [.862,-2.246,.732,-2.256,.272],
  [.572,-2.208,.436,-2.233,.291],
  [.585,-2.074,.45,-2.096,.296]
]
export function createPlates(scene:T.Scene) {
  const atlas=document.createElement('canvas')
  atlas.width=2048;atlas.height=1024
  const c=atlas.getContext('2d')!
  c.fillStyle='#e0e1dc'
  c.fillRect(0,0,atlas.width,atlas.height)
  c.font='bold 23px Arial'
  c.textAlign='center'
  c.textBaseline='middle'
  // Reserve the last two rows for US-format custom player plates.
  for(let id=0;id<480;id++){
    const u=(id%16)*128,v=(id>>4)*32
    c.fillStyle='#193d76'
    c.fillRect(u,v,13,32)
    c.fillStyle='#111721'
    const prefix=['PM','NN','GS','VX','PT','SE','HG'][id%7]
    c.fillText(prefix+' '+String(1051+id*341%8903),u+71,v+17,102)
  }
  for(const [i,label] of ['G82 VLT','M4 COMP','RENESIS','VFS90R'].entries()){
    const x=64+i*128
    c.fillStyle='#15223a'
    c.fillRect(x-64,960,128,64)
    c.fillStyle=i%2?'#eeeeea':'#f4c879'
    c.font='bold 10px Arial'
    c.fillText('PORT MERIDIAN',x,971)
    c.font='bold 34px Arial'
    c.fillText(label,x,1000,110)
  }
  // Reuse the spare end of the player plate row for the port operator's
  // vehicle markings. Padding keeps atlas neighbours out of the small mips.
  c.fillStyle='#152331'
  c.fillRect(512,960,288,64)
  c.fillStyle='#d2682f'
  c.fillRect(523,970,11,44)
  c.fillRect(540,970,5,44)
  c.fillStyle='#ebece6'
  c.font='italic bold 44px Arial'
  c.fillText('SEAWAY',668,994,216)
  c.fillStyle='#852018'
  c.fillRect(800,960,288,64)
  c.fillStyle='#ded8c9'
  for(let x=804;x<1084;x+=40)c.fillRect(x,960,20,64)
  c.fillStyle='#15191d'
  c.fillRect(1088,960,64,64)
  const map=new T.CanvasTexture(atlas)
  map.colorSpace=T.SRGBColorSpace
  return createPlateBatch(scene,map)
}

export function createPlateBatch(scene:T.Scene,map:T.Texture){
  const geometry=new T.BufferGeometry(), point=new T.Vector3()
  const capacity=128
  const vertex=new T.BufferAttribute(new Float32Array(capacity*4*3),3).setUsage(T.DynamicDrawUsage)
  const uv=new T.BufferAttribute(new Float32Array(capacity*4*2),2).setUsage(T.DynamicDrawUsage)
  const tones=new Float32Array(capacity*4*3)
  const color=new T.BufferAttribute(tones,3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('color',color)
  geometry.setAttribute('position',vertex)
  geometry.setAttribute('uv',uv)
  const indices=[]
  for(let i=0;i<capacity*4;i+=4)indices.push(i,i+1,i+2,i+2,i+1,i+3)
  geometry.setIndex(indices)
  const plates=new T.Mesh(geometry,new T.MeshBasicMaterial({map,side:T.DoubleSide,color:0xabaeb3,vertexColors:true}))
  plates.frustumCulled=false
  scene.add(plates)
  let count=0
  // Stickers share the plate draw. On side panels the width runs along Z.
  function marking(matrix:T.Matrix4,u:number,w:number,x:number,y:number,z:number,width:number,height:number,slope=0,side=0){
    if(count>=capacity)return
    for(let i=0;i<4;i++){
      const right=i%2,top=i<2,dx=(.5-right)*width,dy=(top?.5:-.5)*height
      if(side)point.set(side*(x+slope*dy),y+dy,z+side*dx)
      else point.set(x+dx,y+dy,z+slope*dy)
      point.applyMatrix4(matrix)
      const j=count*4+i
      vertex.setXYZ(j,point.x,point.y,point.z)
      uv.setXY(j,(u+w*right)/2048,(top?60:4)/1024)
    }
    count++
  }
  return {
    add(car:CarPose,matrix:T.Matrix4,gain:number){
      if(count>=capacity)return
      const player=car.id===0
      const mount=(player?playerMounts:mounts)[car.model]
      if(!mount)return // The 911 already uses its own screen atlas.
      const first=count
      const [y,z,b,f,width,offset=0]=mount
      const slot=player?480+car.model:car.id%480
      for(let i=0;i<4;i++){
        const right=i%2,top=i<2
        point.set(offset+(.5-right)*width,top?y:b,(top?z:f)-.005).applyMatrix4(matrix)
        const index=count*4+i
        vertex.setXYZ(index,point.x,point.y,point.z)
        uv.setXY(index,((slot%16)+.02+.96*right)/16,1-((slot>>4)+(top?.04:.96)*(player?2:1))/32)
      }
      count++
      if(!player && car.model===3){
        // Split cargo doors have a changing rake above the waistline.
        marking(matrix,1110,20,0,.93,-2.755,.007,.61,.01)
        marking(matrix,1110,20,0,1.39,-2.722,.007,.31,.156)
        marking(matrix,1110,20,0,1.715,-2.639,.007,.34,.347)
        if(car.id%3!==0){
          marking(matrix,516,280,.39,1.157,-2.74,.425,.1,.059)
          for(const side of [-1,1])marking(matrix,516,280,.95,1.38,-.485,.916,.212,-.157,side)
        }
      }else if(!player && car.model===4){
        marking(matrix,805,278,0,.834,-3.298,1.46,.044,.14)
        if(car.id%2===0)for(const side of [-1,1]){
          marking(matrix,516,280,1.209,2.18,-.86,2.76,.63,0,side)
        }
      }
      // One gain for every quad belonging to this car, including truck stickers.
      tones.fill(gain,first*12,count*12)
    },
    flush(){
      geometry.setDrawRange(0,count*6)
      plates.visible=count>0
      if(count)for(const attr of [vertex,uv,color]){
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,count*4*attr.itemSize)
        attr.needsUpdate=true
      }
      count=0
    }
  }
}
