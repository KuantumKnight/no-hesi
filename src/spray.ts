import * as T from 'three/webgpu'
import {attribute,texture,varying,vec3} from 'three/tsl'
import {ghost} from './landscape.ts'
import type {CarPose} from './types.ts'

// Droplets leave the tire just above the contact patch. Model the short-lived
// wake in the car's local frame so it remains reproducible on camera cuts.
function sprayMap(){
  const canvas=document.createElement('canvas')
  const size=128
  canvas.width=canvas.height=size
  const c=canvas.getContext('2d')!
  const pixels=c.createImageData(size,size)
  let seed=227
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0) / 4294967296)
  const noise=Array.from({length:17*17},()=>rand())
  const blend=(a:number,b:number,t:number)=>a+(b-a)*t
  function sample(x:number,y:number){
    const i=Math.floor(y)*17+Math.floor(x)
    const t=x%1
    return blend(blend(noise[i],noise[i+1],t),blend(noise[i+17],noise[i+18],t),y%1)
  }
  for(let i=0;i<size*size;i++){
    const u=i%size/size,v=Math.floor(i/size)/size
    const density=.26+.42*sample(5*u,5*v)+.22*sample(16*u,16*v)+.1*rand()
    const r2=(u-.5)**2+(v-.5)**2
    const taper=Math.max(0,1-r2*4)
    pixels.data.set([255,255,255,Math.floor(255*taper*taper*density)],i*4)
  }
  c.putImageData(pixels,0,0)
  return new T.CanvasTexture(canvas)
}

// Mist shines only with the light that falls on it.
let daylight=1
export function setSprayLight(value:number){daylight=value}

export function createSpray(scene:T.Scene) {
  const map=sprayMap()
  const material=new T.MeshBasicNodeMaterial({
    depthWrite:false,transparent:true,side:T.DoubleSide,fog:false,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor
  })
  // Mist both adds light and hides what is behind it.
  const cloud=texture(map).a.mul(.3)
  material.colorNode=vec3(cloud)
  material.opacityNode=cloud.mul(varying(attribute('cover','float'))).min(1)
  material.forceSinglePass=true
  material.mrtNode=ghost
  const mist=new T.InstancedMesh(new T.PlaneGeometry(1,1),material,1500)
  mist.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const cover=new T.InstancedBufferAttribute(new Float32Array(1500),1)
  cover.setUsage(T.DynamicDrawUsage)
  mist.geometry.setAttribute('cover',cover)
  mist.frustumCulled=false
  scene.add(mist)
  const tint=new T.Color(), sprite=new T.Object3D()
  const matrix=new T.Matrix4()
  const toMirror=new T.Matrix4(), eye=new T.Vector3()
  mist.setColorAt(0,tint.setScalar(0))
  mist.count=0
  return {
    emit(car:CarPose,world:T.Matrix4,wet:number,range:number,time:number,
      rear?:{camera:T.Camera,wheels:readonly T.Object3D[]}){
      if(range>130 || wet<.28 || car.speed<8)return
      const speed=Math.min(70,car.speed)
      const amount=(wet-.28)**1.6*Math.min(1,(speed-8)/24)**1.35*(1-T.MathUtils.smoothstep(range,80,130))
      if(amount<.002)return
      // Vans and trucks push far more water into the air.
      const heavy=car.id!==0 && (car.model===3 || car.model===4)?1.55:1
      if(rear)toMirror.multiplyMatrices(rear.camera.matrixWorldInverse,world)
      for(const side of [-1,1]) {
        const hub=rear?.wheels[side>0?2:3].position
        for(let j=0;j<18 && mist.count<mist.instanceMatrix.count;j++){
          const phase=2.05*time+(car.id*17.41+side*1.833+j/18)
          const age=phase-Math.floor(phase)
          const t=age*.49*heavy
          const swirl=5.783*(Math.floor(phase)+j*7.43+car.id*1.735)
          const drift=Math.sin(swirl)
          const distance=speed*(t-.064*(1-Math.exp(-t/.064)))
          const x=(hub?.x??side*.79)+side*(.38+.27*drift)*age
          // Fine water leaves the tread low and flat, then hangs and billows.
          const y=.1+heavy*(1-Math.exp(-t*3.2))*(.62+.2*drift+speed*.0035)
          sprite.position.set(x,y,(hub?.z??-1.47)-distance)
          // The player's body is intentionally absent in the mirror pass.
          // Suppress near droplets as the rear camera would otherwise sit
          // inside their billboards; the rest of the wake remains visible.
          const clearance=rear?T.MathUtils.smoothstep(-eye.copy(sprite.position).applyMatrix4(toMirror).z,1.2,2.8):1
          if(clearance===0)continue
          sprite.rotation.set(-.17,.4*drift,.5*drift)
          const radius=(.3+1.5*Math.sqrt(age))*heavy
          sprite.scale.set(radius*1.45,radius*.95,1)
          sprite.updateMatrix()
          matrix.multiplyMatrices(world,sprite.matrix)
          const alpha=amount*1.4*heavy*(1-age)**1.5*Math.min(1,age*9)*clearance
          // The colour of the wet air itself, so a thick cloud ends up as haze.
          tint.setRGB(.66*daylight+.014+car.brake*.2,.7*daylight+.014,.74*daylight+.016).multiplyScalar(alpha)
          mist.setColorAt(mist.count,tint)
          cover.setX(mist.count,alpha)
          mist.setMatrixAt(mist.count++,matrix)
        }
      }
    },
    flush(){
      mist.visible=mist.count>0
      if(!mist.visible)return
      for(const buffer of [mist.instanceMatrix,mist.instanceColor!,cover]){
        buffer.clearUpdateRanges()
        buffer.addUpdateRange(0,mist.count*buffer.itemSize)
        buffer.needsUpdate=true
      }
    },
    clear(){mist.count=0}
  }
}
