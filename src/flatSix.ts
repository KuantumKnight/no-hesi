import * as T from 'three/webgpu'
import {dashboard} from './gauges.ts'
import {stopLens} from './lamps.ts'
import {exteriorPlateMaterial} from './bridgeShade.ts'

// Rig for n.brizitskaya's 911, transformed to local metres by scripts/flat-six.mjs.
export function flatSix(player:T.Group){
  const screens=dashboard(4)
  const mirror=new T.MeshBasicMaterial({fog:false,color:0xd4dde6})
  const wheels=['FL','FR','RL','RR'].map(side=>player.getObjectByName('Wheel_'+side)!)
  const calipers=['FL','FR'].map(side=>player.getObjectByName('Brake_'+side)!)
  const steering=player.getObjectByName('Steering_Wheel')!
  steering.position.y+=.014
  // Centre instrument sits just ahead of the original unlit analog tachometer.
  const gauge=new T.Mesh(new T.CircleGeometry(.055,64),screens.material)
  gauge.position.set(.34,.850,.431)
  gauge.rotation.set(.12,Math.PI,0)
  const tex=gauge.geometry.getAttribute('uv')
  for(let i=0;i<tex.count;i++)tex.setXY(i,tex.getX(i)*.5,.25+(1-tex.getY(i))*.5)
  player.add(gauge)
  const stopMap=stopLens(1)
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
          uv.setXY(i,.502+(.259-pos.getX(i))*.952,.253+(.603-pos.getY(i))*1.04)
        }
        g.setAttribute('uv',uv)
        mesh.material=exteriorPlateMaterial(screens.material)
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
            if(nav)uv.setXY(j,.004+Math.min(1,(.122-x)/.303)*.992,.002+(.847-y)/.094*.246)
            else uv.setXY(j,(.56-x)/.44,.75+(.912-y)/.124*.25)
          }
        }
        g.setIndex(keep)
        g.setAttribute('uv',uv)
        mesh.position.z=-.002
        mesh.material=screens.material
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
  const radii=[.336,.336,.354,.354]
  const eye=new T.Vector3(.34,1.076,-.286)
  function setBrake(brake:number){
    const power=brake>.02 ? 3.4 : 0
    center.emissiveIntensity=power*1.55
    side.emissiveIntensity=power/side.opacity
  }
  return {player,eye,screens,mirror,paint,windows:[glass],setBrake,steering,wheels,calipers,radii}
}
