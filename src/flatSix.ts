import * as T from 'three/webgpu'
import {dashboard,plateMaterial} from './gauges.ts'
import {analogDial} from './tachometer.ts'
import {stopLens} from './lamps.ts'
import type {Player} from './types.ts'

// Rig for n.brizitskaya's 911, transformed to local metres by scripts/flat-six.mjs.
export function flatSix(player:T.Group,economy=false){
  const screens=dashboard(4,economy),dial=analogDial(player)
  const mirror=new T.MeshBasicMaterial({fog:false,color:0xd4dde6})
  const wheels=['FL','FR','RL','RR'].map(side=>player.getObjectByName('Wheel_'+side)!)
  const calipers=['FL','FR'].map(side=>player.getObjectByName('Brake_'+side)!)
  const steering=player.getObjectByName('Steering_Wheel')!
  steering.position.y+=.014
  // The rev counter is the model's own. Its lower window shows speed and gear.
  const gauge=new T.Mesh(new T.PlaneGeometry(.044,.0176),screens.cluster),tex=gauge.geometry.getAttribute('uv')
  gauge.position.set(.34,.8325,.4795)
  gauge.rotation.set(dial.lean,Math.PI,0)
  for(let i=0;i<tex.count;i++)tex.setXY(i,600/1400+tex.getX(i)*200/1400,400/480+(1-tex.getY(i))*80/480)
  player.add(gauge)
  const stopMap=stopLens(1)
  let centre:T.Mesh|undefined,host:T.Object3D=player
  let glass!:T.MeshStandardMaterial,paint!:T.MeshStandardMaterial
  let side!:T.MeshStandardMaterial,center!:T.MeshStandardMaterial
  player.traverse(child=>{
    const mesh=child as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial|T.MeshBasicMaterial>
    if(!mesh.isMesh)return
    const mat=mesh.material as T.MeshStandardMaterial
    const g=mesh.geometry
    const pos=g.getAttribute('position')
    switch(mat.name){
      case 'windows':
        glass=mat
        mat.depthWrite=false
        mat.opacity=.47
        mat.color.set(0x343a40)
        mat.roughness=.065
        break
      case 'number_plate1':{
        const uv=new T.BufferAttribute(new Float32Array(pos.count*2),2)
        for(let i=0;i<pos.count;i++){
          uv.setXY(i,(.259-pos.getX(i))*1.904,.012+(.603-pos.getY(i))*8.875)
        }
        g.setAttribute('uv',uv)
        mesh.material=plateMaterial()
        break
      }
      case 'monitor':{
        // Discard the transparent protective sheets over the three mirrors.
        if(pos.count!==142){mesh.visible=false;break}
        const uv=new T.BufferAttribute(new Float32Array(pos.count*2),2)
        const idx=g.getIndex()!, keep:number[]=[]
        for(let i=0;i<idx.count;i+=3){
          const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2)
          if(pos.getY(a)>1)continue
          keep.push(a,b,c)
          const nav=(pos.getX(a)+pos.getX(b)+pos.getX(c))/3<.121
          for(const j of [a,b,c]){
            const x=pos.getX(j),y=pos.getY(j)
            uv.setXY(j,nav?Math.min(1,(.122-x)/.303):(.56-x)/.44,nav?(.847-y)/.094:(.912-y)/.124*400/480)
          }
        }
        g.setAttribute('uv',uv)
        const nav:number[]=[],side:number[]=[]
        for(let i=0;i<keep.length;i+=3)((pos.getX(keep[i])+pos.getX(keep[i+1])+pos.getX(keep[i+2]))/3<.121?nav:side).push(keep[i],keep[i+1],keep[i+2])
        const other=g.clone()
        other.setIndex(nav)
        g.setIndex(side)
        mesh.position.z=-.002
        mesh.material=screens.cluster
        centre=new T.Mesh(other,screens.centre)
        centre.position.copy(mesh.position)
        host=mesh.parent!
        break
      }
      case 'Mirror':{
        const uv=new T.BufferAttribute(new Float32Array(pos.count*2),2)
        for(let i=0;i<pos.count;i++){
          const x=pos.getX(i),y=pos.getY(i),s=Math.sign(x)
          if(y>1.05)uv.setXY(i,.5+x*2.9,.5-(y-1.14)*11.2)
          else uv.setXY(i,.5+s*.23+(x-s*.92)*1.37,.5-(y-.943)*4.8)
        }
        g.setAttribute('uv',uv)
        mesh.material=mirror
        break
      }
      case 'body_main':
        mat.metalness=.62
        mat.roughness=.225
        paint=mat
        break
      case 'red_light_main':
        // This continuous strip is a running light independent of the brakes.
        mat.emissive.set(0xff4427)
        mat.emissiveIntensity=2.35
        break
      case 'lights': case 'reflectors': {
        // The source shares materials with the front lamps, bumper reflectors
        // and dashboard buttons. Map only the rear stop lenses into the LED
        // mask, leaving their original glass, normal maps and UVs in place.
        const high=mat.name==='reflectors'
        const uv=new T.BufferAttribute(new Float32Array(pos.count*2),2)
        for(let i=0;i<pos.count;i++){
          const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
          if(high){
            if(y>.9 && z<-2)uv.setXY(i,.5+x/.48,.5+(y-.947+.074*x*x)/.036)
          }else if(z<-1.55 && y>.7 && y<.82){
            // Follow the lower lens as it wraps around the quarter panel.
            const a=Math.abs(x)
            const v=.5+(y-.732+.022*(a-.57))/.04
            uv.setXY(i,(a-.461+.4*(z+2.13))/.438,Math.min(1,v))
          }
        }
        g.setAttribute('uv1',uv)
        mat.emissiveMap=stopMap
        mat.emissive.set(0xffffff)
        mat.emissiveIntensity=0
        if(high)center=mat
        else side=mat
        break
      }
      case 'leather_int': case 'pl_leather_int': case 'leather_perforated':
        mat.envMapIntensity=.41
        mat.roughness=.63
        break
    }
  })
  if(centre)host.add(centre)
  const radii=[.336,.336,.354,.354]
  const eye=new T.Vector3(.34,1.076,-.286)
  function setBrake(brake:number){
    const power=brake>.02 ? 3.4 : 0
    center.emissiveIntensity=power*1.55
    side.emissiveIntensity=power/side.opacity
  }
  return {player,eye,screens:{...screens,update(p:Player,time:number){dial.update(p);return screens.update(p,time)}},mirror,paint,windows:[glass],setBrake,steering,wheels,calipers,radii}
}
