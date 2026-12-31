import * as T from 'three/webgpu'
import { Fn, If, abs, attribute, cameraPosition, clamp, color, cos, float, fract, max, min, mix, normalMap, normalWorld, positionWorld, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl'
import {BlockLoader} from './blocks.ts'
import { OUTDOOR_LAMPS, TUNNEL_LAMPS } from './roadLights.ts'
import { mountainShade, type Terrain } from './landscape.ts'
import { rainfall, ripples } from './weather.ts'
import { headlightBasis } from './headlights.ts'

export async function pavement(terrain:Terrain,compressed=false) {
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
  const bridgeMaterial=new T.MeshStandardMaterial({map:aggregate,roughness:.88,color:0xc6c6c0})
  const barrier=new T.MeshStandardMaterial({map:concrete,normalMap:formwork,roughness:.81,color:0xc9c8c2,normalScale:new T.Vector2(.45,.45),side:T.DoubleSide})
  const shade=mountainShade(terrain)
  const shaded=Fn(([live]:[T.Node<'float'>])=>float(live).mul(shade.sun))
  // Road profiles carry metres along each concrete pour in uv.x * 5.
  // Hard normals keep the sloped faces distinct from the narrow top cap.
  const divider=new T.MeshStandardNodeMaterial({side:T.DoubleSide,flatShading:true})
  const panelAt=uv().x.mul(5),panelHeight=uv().y.mul(5)
  const jointDist=abs(fract(panelAt.div(4.8).add(.5)).sub(.5)).mul(4.8)
  const form=texture(concrete,vec2(panelAt.div(4.8),panelHeight.div(3.2))).rgb.mul(.48)
    .add(texture(aggregate,vec2(panelHeight.div(5.7),panelAt.div(7.1))).rgb.mul(.32)).add(.085)
  const runoff=texture(patchMap,vec2(panelAt.mul(.31),panelHeight.mul(.06))).r
  const seam=smoothstep(.025,.004,jointDist).mul(smoothstep(.16,.02,panelAt.fwidth()))
  const stain=smoothstep(.45,0,panelHeight).mul(.33).add(smoothstep(.73,.57,runoff).mul(.15))
  const concreteTone=form.mul(vec3(.81,.815,.8)).mul(stain.oneMinus())
  divider.colorNode=concreteTone.mul(seam.mul(.72).oneMinus())
  divider.normalNode=normalMap(texture(formwork,uv()),vec2(.29))
  divider.roughnessNode=runoff.mul(.25).add(.64)
  divider.receivedShadowNode=shaded as unknown as typeof divider.receivedShadowNode
  const mat=new T.MeshStandardNodeMaterial()
  const d=uv().x,s=uv().y,u=vec2(d,s).mul(.194)
  const scan=texture(asphalt,u).rgb,base=mix(vec3(scan.dot(vec3(.3,.55,.15))),scan,.25),grain=texture(roughness,u).r
  const patches=texture(roughness,vec2(d.mul(.116),s.mul(.037))).r
  const rider=uniform(new T.Vector4()),beam=uniform(0),night=uniform(0),dampness=uniform(0)
  // wet: standing water, then snow. place: shared exit pavement, tunnel, overpass.
  const surface=attribute('wet','vec2'),place=attribute('place','vec3')
  const marks=abs(d)
  const dash=min(abs(marks.sub(5.45)),abs(marks.sub(9.15)))
  const edge=abs(marks.sub(12.85)),shoulder=abs(marks.sub(1.75))
  // Traffic wears longitudinal paths about 82 cm either side of each
  // lane centre. A slow lateral drift avoids ruler-straight rubber stripes.
  const wander=texture(patchMap,vec2(s.mul(.007),d.mul(.025))).r.sub(.71)
  const lane=abs(fract(marks.sub(1.75).add(wander.mul(1.3)).div(3.7)).sub(.5))
  const wheel=abs(lane.mul(3.7).sub(.82))
  const travelled=smoothstep(1.76,2.2,marks).mul(smoothstep(12.85,12.45,marks))
  const rubber=texture(patchMap,vec2(d.mul(1.82),s.mul(.027))).r
  const polish=smoothstep(.65,.06,wheel).mul(travelled)
  const track=polish.mul(smoothstep(.81,.58,rubber).mul(.7).add(.53))
  // Integrate paint over the pixel footprint in road metres. A distant stripe
  // narrower than a pixel can cover at most its own width divided by that pixel.
  const across=d.fwidth().max(.024).reciprocal(),depth=s.fwidth().max(.024),along=depth.reciprocal()
  const line=(x:T.Node<'float'>,width=.16,scale=across)=>
    float(width*.5).sub(x).mul(scale).add(.5).min(scale.mul(width)).clamp()
  // Integral of a repeating dash, with its mean removed to stay continuous
  // across the wrap. Beyond one whole period only the mean coverage remains.
  const dashes=(period:number,duty:number)=>{
    const phase=fract(s.div(period)),half=depth.mul(.5/period).min(.5)
    const integral=(at:T.Node<'float'>)=>{
      const t=fract(at)
      return t.min(duty).sub(t.mul(duty))
    }
    return integral(phase.add(half)).sub(integral(phase.sub(half))).mul(period).mul(along).add(duty).clamp()
  }
  const broken=line(dash).mul(dashes(12.5,.315))
  // Beside an exit the solid edge opens into short, close dashes.
  const open=mix(float(1),dashes(5,.53),step(.5,place.x).mul(step(0,d)))
  const white=max(broken,line(edge).mul(open)),amber=line(shoulder)
  const chips=texture(cavities,vec2(d.mul(1.6),s.mul(.88))).r
  const stripe=max(white,amber).mul(smoothstep(.36,.69,chips)).mul(smoothstep(.53,.76,rubber).mul(.36).add(.64))
  const paint=mix(color(0xf5ab22),color(0xe9e8dd),step(3.6,marks))
  const joint=line(abs(fract(s.div(50)).sub(.5)).mul(50),.048,along)
  // Sealed cracks and older repairs, darker than the sun-bleached surface.
  const fault=abs(fract(d.mul(.227).add(wander.mul(.84)).add(chips.sub(.8).mul(.045))).sub(.5)).mul(4.4)
  const seal=line(fault,.063).mul(smoothstep(.698,.756,texture(patchMap,vec2(d.mul(.12),s.mul(.023))).r))
  const bleach=texture(patchMap,vec2(d.mul(.13),s.mul(.043))).r.sub(.71)
  const mottled=base.mul(vec3(3.85,3.88,3.94)).mul(bleach.mul(1.75).add(1))
  const verge=smoothstep(12.96,13,marks).add(smoothstep(1.65,1.6,marks))
  const aggregateShade=texture(cavities,vec2(d,s).mul(.4)).r
  const pale=texture(coarse,vec2(d,s).mul(.23)).rgb.mul(.95)
  const fines=aggregateShade.mul(.43).add(.645)
  const dust=smoothstep(12.2,15.35,marks).add(smoothstep(2.5,1,marks))
  const tarmac=mix(mottled.mul(fines),pale,verge.mul(.35).add(dust.mul(.3)))
    .mul(track.mul(.32).oneMinus()).mul(joint.mul(.7).oneMinus()).mul(seal.mul(.64).oneMinus())
  // A recessed rumble strip along the outside shoulder and reflective
  // pavement markers in the gaps between broken lane lines.
  const rumble=smoothstep(.23,.16,abs(marks.sub(13.29))).mul(smoothstep(.13,.036,depth))
    .mul(smoothstep(.1,.049,abs(fract(s.div(.32)).sub(.5)).mul(.32))).mul(open)
  const stud=smoothstep(.087,.054,dash).mul(smoothstep(.095,.048,abs(fract(s.div(12.5)).sub(.68)).mul(12.5)))
    .mul(smoothstep(.28,.09,depth))
  const residual=texture(patchMap,vec2(d.mul(.27),s.mul(.14))).r.sub(.71)
  const falling=rainfall.mul(place.y.oneMinus()).mul(surface.y.oneMinus())
  const damp=max(surface.x,dampness.mul(place.y.oneMinus())).max(falling.mul(.8))
  const water=clamp(damp.add(patches.sub(.824).mul(3.1)).add(.19).sub(polish.mul(.14)).sub(residual.mul(2.4)).sub(verge.mul(.24)),0,1).mul(smoothstep(.035,.32,damp))
  // Traffic clears two tracks per lane. Snow packs between them and drifts in
  // from the shoulders, thicker where the wind leaves it.
  const drift=bleach.mul(1.46).add(residual.mul(.94)).add(grain.sub(.83).mul(.6))
  const outer=smoothstep(12.4,15.2,marks).add(smoothstep(2.3,.9,marks))
  const cover=smoothstep(.33,.74,surface.y.mul(outer.mul(1.05).add(.17).sub(track.mul(.23)).add(drift)))
  const snowy=vec3(.86,.9,.96).mul(aggregateShade.mul(.29).add(.73))
  const asphaltColor=tarmac.mul(rumble.mul(.53).oneMinus()).mul(water.mul(.38).oneMinus())
  mat.colorNode=mix(mix(asphaltColor,paint,stripe.mul(.78).max(stud)),snowy,cover)
  mat.roughnessNode=mix(clamp(float(.78).sub(water.mul(.68)).add(grain.sub(.83).mul(1.3)).sub(track.mul(.15)).sub(seal.mul(.24)),.1,.95),float(.6),cover)
  // Skip both procedural wave fields on dry, covered and distant pavement.
  const rings=Fn(()=>{
    const result=vec2(0).toVar()
    const strength=falling.mul(smoothstep(34,8,positionWorld.distance(cameraPosition))).toVar()
    If(strength.greaterThan(0),()=>{result.assign(ripples(vec2(d,s)).mul(strength))})
    return result.mul(water.mul(.75).add(.12))
  })()
  mat.normalNode=normalMap(texture(normal,u).rgb.add(vec3(rings.mul(.6),0)),vec2(.82).mul(float(1).sub(water.mul(.8))))
  mat.envMapIntensity=.8
  mat.receivedShadowNode=shaded as unknown as typeof mat.receivedShadowNode
  // Headlights and lamp pools matter after dark and inside the tunnel.
  const offset=positionWorld.xz.sub(rider.xy),forward=offset.dot(rider.zw)
  const side=abs(offset.dot(vec2(rider.w.negate(),rider.z)))
  const low=smoothstep(2.2,7,forward).mul(smoothstep(68,12,forward)).mul(smoothstep(1,.13,side.div(max(1,forward.mul(.21).add(1.65)))))
  const high=smoothstep(6,20,forward).mul(smoothstep(150,40,forward))
    .mul(smoothstep(1,.2,side.div(max(1,forward.mul(.05).add(2.2))))).mul(beam)
  const under=place.y,dark=max(under,night)
  const hot=cos(s.sub(OUTDOOR_LAMPS.anchor).mul(Math.PI*2/OUTDOOR_LAMPS.spacing)).mul(.5).add(.5).pow(2)
  const strip=cos(s.sub(TUNNEL_LAMPS.anchor).mul(Math.PI*2/TUNNEL_LAMPS.spacing)).mul(.35).add(.65)
  const fixture=min(abs(marks.sub(3.6)),abs(marks.sub(12.6))),cross=smoothstep(5.8,.1,fixture).mul(.47).add(.53)
  const lamp=mix(hot.mul(smoothstep(17,3,marks)).mul(place.z.oneMinus()).mul(night),strip.mul(cross),under)
  const pool=vec3(1,.74,.46).mul(lamp).mul(mix(.34,.92,under))
  const bounce=mix(mix(tarmac.mul(.8),paint.mul(.72),stripe),snowy.mul(.7),cover)
  mat.emissiveNode=bounce.mul(pool.add(vec3(.84,.923,1).mul(low.mul(mix(1.18,1.93,under)).add(high.mul(2.6))).mul(dark.mul(.94).add(.06))))
    .add(vec3(.9,.94,1).mul(stud).mul(low.add(high)).mul(dark).mul(3.2))
  const snow=new T.MeshStandardNodeMaterial({side:T.DoubleSide})
  const flakes=texture(roughness,positionWorld.xz.mul(.37)).r,grit=texture(cavities,positionWorld.xz.mul(.6)).r
  snow.colorNode=vec3(.87,.915,.985).mul(flakes.mul(.2).add(.84)).mul(mix(float(1),grit,smoothstep(.05,-.3,normalWorld.y.sub(.75)).mul(.35)))
  snow.roughnessNode=flakes.mul(.3).add(.45)
  snow.normalNode=normalMap(texture(normal,positionWorld.xz.mul(.21)),vec2(.9))
  snow.receivedShadowNode=shaded as unknown as typeof snow.receivedShadowNode
  // Wall panel baking needs a drawable image. Only its baked output is uploaded.
  const panel=concrete instanceof T.CompressedTexture?await loader.loadAsync('/surface/concrete_diff_2k.jpg'):concrete
  const lamps:T.MeshStandardMaterial[]=[],signs:T.MeshBasicNodeMaterial[]=[]
  let power=0
  return {mat,barrier,divider,bridgeMaterial,panel,snow,lamps,signs,get night(){return power},
    setNight(value:number,wetness:number){
      power=night.value=value
      dampness.value=wetness
      for(const lens of lamps)lens.emissiveIntensity=value*8
      for(const sign of signs)sign.color.setScalar(value>.6?.62:value>.1?.7:1)
    },
    update(vehicle:T.Matrix4,flash=false){
      rider.value.set(...headlightBasis(vehicle.elements))
      beam.value=flash?1:0
    }}
}
