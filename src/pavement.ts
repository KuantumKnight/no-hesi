import * as T from 'three/webgpu'
import { abs, attribute, clamp, color, cos, float, fract, max, min, mix, normalMap, positionWorld, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import {BlockLoader} from './blocks.ts'
import { CROSSINGS, TUNNEL } from './road.ts'
import { missingOutdoorPoolIntervals, OUTDOOR_LAMPS, TUNNEL_LAMPS } from './roadLights.ts'
import { headlightBasis } from './headlights.ts'

export async function pavement(compressed=false) {
  const loader = new T.TextureLoader()
  const blocks=compressed?new BlockLoader():null
  const [asphalt, normal, roughness, concrete, formwork] = await Promise.all([
    'asphalt_track_diff', 'asphalt_track_nor_gl', 'asphalt_track_rough', 'concrete_diff', 'concrete_nor_gl'
  ].map(async id=>{
    const original=()=>loader.loadAsync('/surface/'+id+'_2k.jpg')
    const map=blocks?await blocks.loadAsync('/surface/bc/'+id+'_2k.dds').catch(original):await original()
    map.wrapT=map.wrapS=T.RepeatWrapping
    map.anisotropy=8
    if(id.endsWith('diff')) map.colorSpace=T.SRGBColorSpace
    return map
  }))
  const [coarse,cavities,aggregate,patchMap]=await Promise.all(
    ['Asphalt031','Asphalt033','Concrete049','Road012A'].map(async (id,i)=>{
      const map=await loader.loadAsync('/surface/'+id+'.webp')
      map.wrapT=map.wrapS=T.RepeatWrapping
      map.anisotropy=4
      if(i===0||i===2)map.colorSpace=T.SRGBColorSpace
      return map
    }))
  const bridgeMaterial=new T.MeshStandardMaterial({map:aggregate,roughness:.88,color:0xb0b9c5})
  const barrier = new T.MeshStandardMaterial({ map: concrete, normalMap: formwork, roughness:.81, color:0xadaead, normalScale:new T.Vector2(.45,.45), side:T.DoubleSide })
  const mat = new T.MeshStandardNodeMaterial()
  mat.envMapIntensity=.08
  const d = uv().x, s = uv().y
  const u = vec2(d,s).mul(.194)
  const base = texture(asphalt,u).rgb
  const grain = texture(roughness,u).r
  const patches = texture(roughness,vec2(d.mul(.116),s.mul(.037))).r
  const rider = uniform(new T.Vector4()), beam = uniform(0)
  const wet = attribute('wet','float')
  const marks = abs(d)
  const dash = min(abs(marks.sub(5.45)),abs(marks.sub(9.15)))
  const edge = abs(marks.sub(12.85))
  const shoulder = abs(marks.sub(1.75))
  const groove = abs(fract(marks.div(3.7).add(.027)).sub(.5))
  const polish = smoothstep(.09,.20,groove).mul(smoothstep(.355,.23,groove))
  const aa = max(float(.012),marks.fwidth().mul(.58))
  const line = (x:typeof edge) => smoothstep(float(.08).add(aa),float(.08).sub(aa),x)
  const broken = line(dash).mul(smoothstep(.34,.29,fract(s.div(12.5))))
  // The maintenance verge narrows beneath the bridges and at each portal.
  const window = (a:number,b:number)=>smoothstep(a-1,a,s).mul(smoothstep(b+1,b,s))
  const workZone = max(max(window(450,660),window(1950,2100)),max(window(2720,2800),window(3220,3370)))
  const hatchPhase = s.add(marks.mul(1.27)).div(4)
  const filter = clamp(hatchPhase.fwidth(),.005,.38)
  const hatch = smoothstep(filter.add(.06),float(.06).sub(filter),abs(fract(hatchPhase).sub(.5)))
    .mul(workZone).mul(smoothstep(12.87,12.94,marks)).mul(smoothstep(15.29,15.19,marks))
  const white = max(max(broken,line(edge)),hatch)
  const amber = line(shoulder)
  const stripe = max(white,amber).mul(smoothstep(.24,.76,grain.add(.22)))
  const paint = mix(color(0xe3e2d5),color(0xffb63f),amber)
  const joint = smoothstep(.036,.012,abs(fract(s.div(50)).sub(.5)).mul(50))
  const mottled = base.mul(vec3(1.12,1.27,1.45)).mul(patches.mul(.68).add(.68))
  let shade:typeof edge = float(0)
  for(const bridge of CROSSINGS)shade=max(shade,smoothstep(12,5,abs(s.sub(bridge))))
  const verge=smoothstep(12.96,13,marks).add(smoothstep(1.65,1.6,marks))
  const aggregateShade=texture(cavities,vec2(d,s).mul(.4)).r
  const pale=texture(coarse,vec2(d,s).mul(.23)).rgb.mul(.43)
  const fines=aggregateShade.mul(.43).add(.645)
  const tarmac = mix(mottled.mul(fines),pale,verge.mul(.7)).mul(float(1).sub(polish.mul(.17))).mul(float(1).sub(joint.mul(.7)))
    .mul(float(1).sub(shade.mul(.18)))
  mat.colorNode=mix(tarmac,paint,stripe.mul(.8))
  const residual=texture(patchMap,vec2(d.mul(.27),s.mul(.14))).r.sub(.71)
  const water = clamp(wet.add(patches.sub(.5).mul(.94)).sub(polish.mul(.13))
    .sub(residual.mul(1.23)).sub(verge.mul(.2)),0,1)
  mat.roughnessNode=clamp(float(.72).sub(water.mul(.68)).add(grain.sub(.5).mul(.29)).add(stripe.mul(.07)).add(shade.mul(.19)),.16,.86)
  mat.normalNode=normalMap(texture(normal,u),vec2(.82).mul(float(1).sub(water.mul(.8))))
  // Project onto the car's horizontal axes in world metres. Unlike road
  // station/lateral coordinates these do not curve with the road.
  const offset = positionWorld.xz.sub(rider.xy)
  const forward = offset.dot(rider.zw)
  const side = abs(offset.dot(vec2(rider.w.negate(),rider.z)))
  const low = smoothstep(2.2,7,forward).mul(smoothstep(68,12,forward))
    .mul(smoothstep(1,.13,side.div(max(1,forward.mul(.21).add(1.65)))))
  // A headlight flash throws a longer, narrower pool down the lane.
  const high = smoothstep(6,20,forward).mul(smoothstep(150,40,forward))
    .mul(smoothstep(1,.2,side.div(max(1,forward.mul(.05).add(2.2))))).mul(beam)
  const under = smoothstep(TUNNEL[0],TUNNEL[0]+15,s).mul(smoothstep(TUNNEL[1],TUNNEL[1]-15,s))
  let hot = cos(s.sub(OUTDOOR_LAMPS.anchor).mul(Math.PI*2/OUTDOOR_LAMPS.spacing)).mul(.5).add(.5).pow(2)
  for(const [from,to] of missingOutdoorPoolIntervals)
    hot=hot.mul(float(1).sub(step(from,s).mul(step(s,to))))
  const strip = cos(s.sub(TUNNEL_LAMPS.anchor).mul(Math.PI*2/TUNNEL_LAMPS.spacing)).mul(.35).add(.65)
  const fixture = min(abs(marks.sub(3.6)),abs(marks.sub(12.6)))
  const cross = smoothstep(5.8,.1,fixture).mul(.47).add(.53)
  const lamp = mix(hot.mul(smoothstep(17,3,marks)),strip.mul(cross),under)
  const pool = vec3(1,.695,.403).mul(lamp).mul(mix(.29,.92,under))
  const bounce = mix(tarmac.mul(1.1),paint.mul(.82),stripe)
  mat.emissiveNode=bounce.mul(pool.add(vec3(.84,.923,1).mul(low.mul(mix(1.18,1.93,under)).add(high.mul(2.6)))))
  // Wall panel baking needs a drawable image. Only its baked output is uploaded.
  const panel=concrete instanceof T.CompressedTexture?await loader.loadAsync('/surface/concrete_diff_2k.jpg'):concrete
  return { mat,barrier,bridgeMaterial,panel, update:(vehicle: T.Matrix4,flash=false) => {
    rider.value.set(...headlightBasis(vehicle.elements))
    beam.value=flash?1:0
  } }
}
