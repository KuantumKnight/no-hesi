import * as T from 'three/webgpu'
import {attribute,materialColor} from 'three/tsl'
import type { CarPose, TrafficPose } from './types.ts'
import {paintRegistration,registration} from './registrations.ts'
import {metalPlate} from './plateMetal.ts'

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
  [.852,-2.253,.716,-2.290,.435],
  [.866,-2.250,.729,-2.260,.404],
  [.580,-2.207,.428,-2.235,.403],
  [.585,-2.074,.444,-2.097,.430],
  [.606,-2.219,.498,-2.227,.526]
]

export function mountedPlate(id:number,model:number){
  const [top,z,bottom,f,width,x=0]=(id?mounts:playerMounts)[model]
  const style=id?'champagne':model===0||model===3?'silver':'standard'
  const number=registration(id,model,id!==0)
  const rake=Math.atan2(z-f,top-bottom)
  const mesh=metalPlate(number,style,width*1000,Math.hypot(top-bottom,z-f)*1000,
    style!=='silver'?undefined:model===0?[133,79,30,rake]:[114,89,28,rake])
  mesh.position.set(x,(top+bottom)*.5,(z+f)*.5-(id?.002:0))
  mesh.rotation.set(-rake,Math.PI,0,'YXZ')
  mesh.material.userData.exteriorPlate=true
  mesh.updateMatrix()
  return mesh
}

export function createPlates(scene:T.Scene) {
  const atlas=document.createElement('canvas')
  atlas.width=2048;atlas.height=1024
  const c=atlas.getContext('2d')!
  for(let slot=0;slot<480;slot++){
    paintRegistration(c,(slot%16)*128,(slot>>4)*32,128,32,registration(slot+1,0))
  }
  // The last two rows hold cargo markings in the same draw.
  c.textAlign='center'
  c.textBaseline='middle'
  // The van has a taller recess. A header and sill keep the serial at a
  // similar height to the other traffic without a second registration map.
  c.fillStyle='#154584'
  c.fillRect(0,960,512,64)
  c.fillStyle='#eabd59'
  c.fillRect(18,989,52,6)
  c.fillRect(442,989,52,6)
  c.fillStyle='#fffdf1'
  c.font='bold 40px Arial'
  c.fillText('PORT MERIDIAN',256,995,348)
  c.fillStyle='#153b72'
  c.fillRect(1216,960,64,64)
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
  // Brushed edge stock for the civilian plate returns.
  c.fillStyle='#707278'
  c.fillRect(1152,960,64,64)
  const map=new T.CanvasTexture(atlas)
  map.colorSpace=T.SRGBColorSpace
  const batch=createPlateBatch(scene,map)
  // Stamping a single plate involves several extrusions, canvas shadows
  // and a texture upload. Fit the small roster before driving starts.
  const racers=new Map<number,ReturnType<typeof mountedPlate>>()
  function fit(id:number,model:number){
    const key=id*mounts.length+model
    let mesh=racers.get(key)
    if(!mesh){
      mesh=mountedPlate(id,model)
      mesh.matrixAutoUpdate=mesh.visible=false
      racers.set(key,mesh)
      scene.add(mesh)
    }
    return mesh
  }
  return {
    fit,
    begin(warming=false){
      for(const mesh of racers.values()){
        mesh.visible=warming
        mesh.frustumCulled=!warming
        if(warming){
          // Trigger both camera variants without displaying parked plates.
          mesh.matrix.makeScale(0,0,0)
          mesh.matrixWorldNeedsUpdate=true
        }
      }
    },
    add(car:TrafficPose,matrix:T.Matrix4,gain:number){
      if(!car.highSpeed)return batch.add(car,matrix,gain)
      const mesh=fit(car.id,car.model)
      mesh.visible=true
      mesh.material.color.setScalar(gain)
      mesh.matrix.compose(mesh.position,mesh.quaternion,mesh.scale).premultiply(matrix)
      mesh.matrixWorldNeedsUpdate=true
    },
    flush:batch.flush
  }
}

export function createPlateBatch(scene:T.Scene,map:T.Texture){
  const geometry=new T.BufferGeometry(), point=new T.Vector3()
  const capacity=384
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
  const material=new T.MeshStandardNodeMaterial({map,side:T.DoubleSide,vertexColors:true,
    metalness:.31,roughness:.43,flatShading:true})
  material.emissiveNode=materialColor.rgb.mul(attribute('color','vec3')).mul(.20)
  const plates=new T.Mesh(geometry,material)
  plates.name='Traffic registrations'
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
  const edge=[0,1,3,2,0]
  return {
    add(car:CarPose,matrix:T.Matrix4,gain:number){
      const van=car.model===3
      if(count+(van?7:5)>capacity)return
      const mount=mounts[car.model]
      const first=count
      const [y,z,b,f,width,offset=0]=mount
      const slot=(car.id-1)%480
      const header=van?.034:0,sill=van?.013:0
      const slope=van?(z-f)/(y-b):0
      for(let i=0;i<4;i++){
        const right=i%2,top=i<2
        const inset=top?-header:sill
        point.set(offset+(.5-right)*width,(top?y:b)+inset,(top?z:f)-.008+slope*inset).applyMatrix4(matrix)
        const index=count*4+i
        vertex.setXYZ(index,point.x,point.y,point.z)
        uv.setXY(index,((slot%16)+.02+.96*right)/16,1-((slot>>4)+(top?.04:.96))/32)
      }
      count++
      // Four folded edges turn the face back towards its mount. Keep the
      // narrow returns and all body markings in the same draw as the face.
      for(let e=0;e<4;e++){
        for(let i=0;i<4;i++){
          const corner=edge[e+i%2],top=corner<2,back=i>=2
          const x=offset+(.5-corner%2)*(width+(back?.004:0))
          point.set(x,(top?y:b)+(back?(top?.002:-.002):0),(top?z:f)-(back?.003:.008))
          point.applyMatrix4(matrix)
          const j=count*4+i
          vertex.setXYZ(j,point.x,point.y,point.z)
          uv.setXY(j,1184/2048,32/1024)
        }
        count++
      }
      if(van){
        marking(matrix,4,504,offset,y-header/2,z-.008-slope*header/2,width,header,slope)
        marking(matrix,1232,32,offset,b+sill/2,f-.008+slope*sill/2,width,sill,slope)
        // Split cargo doors have a changing rake above the waistline.
        marking(matrix,1110,20,0,.93,-2.755,.007,.61,.01)
        marking(matrix,1110,20,0,1.39,-2.722,.007,.31,.156)
        marking(matrix,1110,20,0,1.715,-2.639,.007,.34,.347)
        if(car.id%3!==0){
          marking(matrix,516,280,.39,1.157,-2.74,.425,.1,.059)
          for(const side of [-1,1])marking(matrix,516,280,.95,1.38,-.485,.916,.212,-.157,side)
        }
      }else if(car.model===4){
        marking(matrix,805,278,0,.834,-3.298,1.46,.044,.14)
        if(car.id%2===0)for(const side of [-1,1]){
          marking(matrix,516,280,1.209,2.18,-.86,2.76,.63,0,side)
        }
      }
      // One gain for every quad belonging to this car, including truck stickers.
      tones.fill(gain,first*12,count*12)
    },
    flush(warming=false){
      // Compile the empty batch with a degenerate quad. A zero-index draw
      // produces a WebGPU warning and may skip the pipeline on some backends.
      if(warming && !count){
        vertex.array.fill(0,0,12)
        count=1
      }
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
