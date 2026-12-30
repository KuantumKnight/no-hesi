import * as T from 'three/webgpu'
import type { CarPose } from './types.ts'

// Rear plate mounting positions on the traffic meshes, in metres.
// The front of each body is +Z. The upper and lower edges have different rake.
const mounts=[
  [.8285,-2.6327,.7356,-2.5776],
  [.8360,-2.0962,.7465,-2.0357],
  [.9449,-2.5079,.8371,-2.5149],
  [.6722,-2.3682,.5647,-2.3578],
  [.834,-2.211,.730,-2.181],
  [.518,-2.256,.420,-2.246],
  [.585,-2.282,.485,-2.29]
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
  for(let id=0;id<512;id++){
    const u=(id%16)*128,v=(id>>4)*32
    c.fillStyle='#193d76'
    c.fillRect(u,v,13,32)
    c.fillStyle='#111721'
    const prefix=['PM','NN','GS','VX','PT','SE','HG'][id%7]
    c.fillText(prefix+' '+String(1051+id*341%8903),u+71,v+17,102)
  }
  const map=new T.CanvasTexture(atlas)
  map.colorSpace=T.SRGBColorSpace
  const geometry=new T.BufferGeometry(), point=new T.Vector3()
  const vertex=new T.BufferAttribute(new Float32Array(64*4*3),3).setUsage(T.DynamicDrawUsage)
  const uv=new T.BufferAttribute(new Float32Array(64*4*2),2).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',vertex)
  geometry.setAttribute('uv',uv)
  const indices=[]
  for(let i=0;i<256;i+=4)indices.push(i,i+1,i+2,i+2,i+1,i+3)
  geometry.setIndex(indices)
  const plates=new T.Mesh(geometry,new T.MeshBasicMaterial({map,side:T.DoubleSide,color:0xabaeb3}))
  plates.frustumCulled=false
  scene.add(plates)
  let count=0
  return {
    add(car:CarPose,matrix:T.Matrix4){
      if(count>=64)return
      const [y,z,b,f]=mounts[car.model]
      for(let i=0;i<4;i++){
        const right=i%2,top=i<2
        point.set(right?-.258:.258,top?y:b,(top?z:f)-.005).applyMatrix4(matrix)
        const index=count*4+i
        vertex.setXYZ(index,point.x,point.y,point.z)
        uv.setXY(index,((car.id%16)+.02+.96*right)/16,1-((car.id>>4)+(top?.04:.96))/32)
      }
      count++
    },
    flush(){
      geometry.setDrawRange(0,count*6)
      plates.visible=count>0
      if(count)for(const attr of [vertex,uv]){
        attr.clearUpdateRanges()
        attr.addUpdateRange(0,count*4*attr.itemSize)
        attr.needsUpdate=true
      }
      count=0
    }
  }
}
