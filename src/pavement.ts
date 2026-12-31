import * as T from 'three/webgpu'
import { Fn, If, abs, attribute, cameraPosition, clamp, color, cos, dFdx, dFdy, floor, float, fract, int, ivec2, materialColor, max, min, mix, normalMap, normalWorld, positionWorld, sin, smoothstep, step, texture, textureLoad, uniform, uv, vec2, vec3 } from 'three/tsl'
import {CELL,historyMap} from './roadHistory.ts'
import {BlockLoader} from './blocks.ts'
import { OUTDOOR_LAMPS, TUNNEL_LAMPS } from './roadLights.ts'
import { mountainShade, type Terrain } from './landscape.ts'
import { rainfall, ripples } from './weather.ts'
import { headlightBasis } from './headlights.ts'

// Repeatable random numbers for a numbered patch, slab or panel.
const dice=(a:T.Node<'float'>,b:T.Node<'float'>|number)=>fract(sin(a.mul(12.9898).add((typeof b==='number'?float(b):b).mul(78.233))).mul(43758.5453))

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
  const shade=mountainShade(terrain,true)
  const shaded=Fn(([live]:[T.Node<'float'>])=>float(live).mul(shade.sun))
  // Retaining walls and the tunnel liner carry sweep UVs in 5 m units.
  // The piers, caps and lintels are scaled boxes with unit UVs. Project
  // those faces in metres, so even a 40 m pier keeps the same aggregate.
  const barrier=new T.MeshStandardNodeMaterial({color:0xc9c8c2,side:T.DoubleSide})
  const top=step(.7,abs(normalWorld.y)),end=step(abs(normalWorld.x),abs(normalWorld.z))
  const face=vec2(mix(positionWorld.z,positionWorld.x,max(top,end)),mix(positionWorld.y,positionWorld.z,top))
  const pour=mix(face,uv().mul(5),step(1.5,uv().x))
  const size=pour.fwidth().max(.003),panelUV=pour.div(vec2(4.8,3.2))
  const board=texture(concrete,panelUV).rgb.mul(.59).add(texture(aggregate,pour.yx.div(7.3)).rgb.mul(.41))
  const flow=texture(patchMap,pour.mul(vec2(.47,.045))).r
  // Recessed shutter ties, cold joints and a darker wash below each seam.
  // Narrow details fade to their mean before they can flicker at speed.
  const tie=abs(fract(panelUV.mul(4)).sub(.5)).mul(vec2(1.2,.8)).length()
  const hole=smoothstep(.043,.017,tie).mul(smoothstep(.11,.025,max(size.x,size.y)))
  const gap=abs(fract(panelUV.add(.5)).sub(.5)).mul(vec2(4.8,3.2))
  const groove=max(smoothstep(.018,.004,gap.x).mul(smoothstep(.13,.025,size.x)),
    smoothstep(.014,.003,gap.y).mul(smoothstep(.11,.02,size.y)))
  const run=smoothstep(.745,.61,flow).mul(smoothstep(.29,0,gap.x).mul(.28).add(.22))
  barrier.colorNode=board.mul(materialColor.rgb.mul(.53).add(.44)).mul(vec3(.93,.99,1.06))
    .mul(run.oneMinus()).mul(groove.mul(.58).oneMinus()).mul(hole.mul(.75).oneMinus())
  barrier.normalNode=normalMap(texture(formwork,panelUV),vec2(.48))
  barrier.roughnessNode=flow.mul(.42).add(.49).sub(rainfall.mul(.19))
  barrier.receivedShadowNode=shaded as unknown as typeof barrier.receivedShadowNode
  // Road profiles carry metres along each concrete pour in uv.x * 5.
  // Hard normals keep the sloped faces distinct from the narrow top cap.
  const divider=new T.MeshStandardNodeMaterial({side:T.DoubleSide,flatShading:true})
  const panelAt=uv().x.mul(5),panelHeight=uv().y.mul(5)
  const jointDist=abs(fract(panelAt.div(4.8).add(.5)).sub(.5)).mul(4.8)
  // Offset each pour's scans together. Keep the physical joint and grit
  // coordinates continuous on both faces of the median.
  const pourIndex=floor(panelAt.div(4.8).add(.5)).toVar(),cast=dice(pourIndex,1).toVar(),cast2=dice(pourIndex,2).toVar()
  const shutter=vec2(panelAt.div(4.8),panelHeight.div(3.2)).add(vec2(cast,cast2))
  const form=texture(concrete,shutter).rgb.mul(.65)
    .add(texture(aggregate,vec2(panelHeight.div(5.7),panelAt.div(7.1)).add(vec2(cast2,cast))).rgb.mul(.36)).add(.027)
  const runoff=texture(patchMap,vec2(panelAt.mul(.31).add(cast2.mul(5)),panelHeight.mul(.06).add(cast))).r
  const seam=smoothstep(.025,.004,jointDist).mul(smoothstep(.16,.02,panelAt.fwidth()))
  // The median profile wraps up one side and back down to the other foot
  // at 3.1 m. Both sides collect tyre spray and dark grit at road level.
  const foot=min(panelHeight,abs(panelHeight.sub(3.1)))
  const dirt=smoothstep(.78,.61,runoff)
  const stain=smoothstep(.58,.02,foot).mul(dirt.mul(.19).add(.26))
    .add(dirt.mul(smoothstep(.32,.01,jointDist).mul(.29).add(.12)))
  const concreteTone=form.mul(vec3(.88,.92,.99)).mul(stain.mul(cast.mul(.65).add(.68)).oneMinus()).mul(cast2.mul(.24).add(.88))
  divider.colorNode=concreteTone.mul(seam.mul(.72).oneMinus())
  divider.normalNode=normalMap(texture(formwork,shutter),vec2(.44))
  divider.roughnessNode=runoff.mul(.28).add(.61).sub(rainfall.mul(.23))
  divider.receivedShadowNode=shaded as unknown as typeof divider.receivedShadowNode
  const mat=new T.MeshStandardNodeMaterial()
  const d=uv().x,s=uv().y,u=vec2(d,s).mul(.194)
  // Slides the large stains by amounts that never line up again, so no
  // stretch of road shows the same marks twice.
  const stray=vec2(sin(s.mul(.00713)).mul(9.1).add(sin(s.mul(.0231).add(1.3)).mul(2.7)),
    sin(s.mul(.00391).add(d.mul(.004))).mul(41).add(sin(s.mul(.0117).add(2.1)).mul(13))).toVar()
  const D=d.add(stray.x),S=s.add(stray.y)
  // Close up, blend two shifted copies of each scan wherever a slow noise
  // says so. The 5 m tile no longer shows from above or along the lane.
  const blotch=texture(patchMap,vec2(D.mul(.031),S.mul(.029))).r.mul(11).toVar()
  const near=floor(blotch),slip=sin(vec2(near.mul(3.1),near.mul(7.3))),slip2=sin(vec2(near.add(1).mul(3.1),near.add(1).mul(7.3)))
  const across2=dFdx(u).toVar(),along2=dFdy(u).toVar(),swap=smoothstep(.25,.75,fract(blotch)).toVar()
  const scatter=(map:T.Texture)=>compressed?texture(map,u):
    mix(texture(map,u.add(slip)).grad(across2,along2),texture(map,u.add(slip2)).grad(across2,along2),swap)
  const scan=scatter(asphalt).rgb,base=mix(vec3(scan.dot(vec3(.3,.55,.15))),scan,.25),grain=scatter(roughness).r
  const patches=texture(patchMap,vec2(D.mul(.116),S.mul(.037))).r.sub(.705)
  const rider=uniform(new T.Vector4()),beam=uniform(0),night=uniform(0),dampness=uniform(0)
  // UV.y is distance on this road. History uses the network station in wet.z.
  // place: shoulder opening (+2 for counterflow), tunnel, overpass, route ID.
  const surface=attribute('wet','vec3'),place=attribute('place','vec4')
  // What this stretch is made of. See roadHistory.ts.
  const record=historyMap(),ledger=new T.DataTexture(record.data,record.width,record.height)
  ledger.needsUpdate=true
  const roadId=floor(place.w.add(.5)).toVar()
  const lookup=(at:T.Node<'float'>)=>textureLoad(ledger,ivec2(int(at.div(CELL).floor().clamp(0,record.width-1)),int(roadId)))
  const past=lookup(surface.z).toVar(),slabs=past.r,age=past.g,cracked=past.b,tined=past.a
  const marks=abs(d)
  const dash=min(abs(marks.sub(5.45)),abs(marks.sub(9.15)))
  const edge=abs(marks.sub(12.85)),shoulder=abs(marks.sub(1.75))
  // Traffic wears longitudinal paths about 82 cm either side of each
  // lane centre. A slow lateral drift avoids ruler-straight rubber stripes.
  const wander=texture(patchMap,vec2(S.mul(.007),D.mul(.025))).r.sub(.71)
  const lane=abs(fract(marks.sub(1.75).add(wander.mul(1.3)).div(3.7)).sub(.5))
  const wheel=abs(lane.mul(3.7).sub(.82))
  const travelled=smoothstep(1.76,2.2,marks).mul(smoothstep(12.85,12.45,marks))
  const rubber=texture(patchMap,vec2(d.mul(1.82),S.mul(.027))).r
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
  const local=step(1.5,place.x)
  const exit=step(.5,place.x.sub(local.mul(2))).mul(step(0,d))
  const open=mix(float(1),dashes(5,.53),exit)
  const white=max(broken,line(edge).mul(open)),amber=max(line(shoulder),line(abs(marks.sub(5.45)),.19).mul(local))
  const chips=texture(cavities,vec2(d.mul(1.6),s.mul(.88))).r
  // Abraded thermoplastic shows both the stone underneath and chips on
  // its edge. Fade the breakup as the dash narrows to a single pixel.
  const residual=texture(patchMap,vec2(D.mul(.27),S.mul(.14))).r.sub(.705)
  const marking=max(white,amber)
  const abrasion=smoothstep(.61,.805,chips.add(residual.mul(.81)))
    .mul(smoothstep(.58,.77,rubber).mul(.38).add(.62))
  const stripe=marking.mul(mix(float(.91),abrasion,smoothstep(.58,.09,depth)))
  const paint=mix(color(0xf5ab22),color(0xe9e8dd),step(local.mul(3).add(3.6),marks))
  // Short-range occlusion and the dirty contact strip under each kerb.
  // Leave the outer edge clean through ramps and parking bay openings.
  const kerb=min(abs(marks.sub(1)),abs(marks.sub(15.4)).add(exit))
  const contact=smoothstep(.72,.015,kerb).mul(.38).add(smoothstep(.15,.018,kerb).mul(.32))
  // A cut seam wherever the surface changes, and expansion joints on slabs.
  const other=lookup(surface.z.add(.09)),seamed=step(.02,abs(other.g.sub(age)).add(abs(other.r.sub(slabs))))
  const row=s.div(6.1),slabRow=floor(row).toVar(),lot=floor(marks.sub(1.75).div(3.7)).add(step(0,d).mul(9)).add(roadId.mul(31)).toVar()
  const slabTone=dice(slabRow,lot).toVar(),recast=step(.955,slabTone).mul(cracked)
  const crossJoint=line(abs(fract(row.add(.5)).sub(.5)).mul(6.1),.03,along)
  const sideJoint=line(abs(fract(marks.sub(1.75).div(3.7).add(.5)).sub(.5)).mul(3.7),.026)
  const deckJoint=line(abs(fract(s.div(61)).sub(.5)).mul(61),.42,along).mul(tined)
  const slabJoint=max(crossJoint,sideJoint).mul(slabs)
  const joint=max(slabJoint,max(seamed,deckJoint))
  // Sealed cracks and older repairs, darker than the sun-bleached surface.
  const fault=abs(fract(d.mul(.227).add(wander.mul(.84)).add(chips.sub(.8).mul(.045))).sub(.5)).mul(4.4)
  const ragged=chips.sub(.8).mul(.09).add(texture(patchMap,vec2(D.mul(.31),S.mul(.05))).r.sub(.71).mul(3.1)).toVar()
  const runs=line(fault,.063).mul(smoothstep(.69,.75,texture(patchMap,vec2(D.mul(.12),S.mul(.023))).r))
  // Cracks across the lanes, one at most every nine metres and each one placed
  // by chance. Poured tar follows the wandering break.
  const span=floor(s.div(9)).toVar(),odds=dice(span,roadId.add(3)).toVar(),reach=dice(span,roadId.add(5)).toVar()
  const breakAt=span.add(odds.mul(.7).add(.15)).mul(9).add(ragged).add(sin(d.mul(1.9).add(odds.mul(40))).mul(.16))
  const crosses=line(abs(s.sub(breakAt)),.075,along).mul(step(odds.mul(1.5),cracked))
    .mul(smoothstep(.2,0,abs(marks.sub(reach.mul(9).add(3))).sub(reach.mul(3).add(1.7))))
  const seal=max(runs,crosses).mul(slabs.oneMinus()).mul(cracked.mul(1.3).min(1))
  // Utility cuts and pothole repairs: squared off, edged in tar, never twice
  // the same size.
  const bay=floor(s.div(37)).toVar(),chance=dice(bay,lot.add(11)).toVar(),long=dice(bay,lot.add(17)).toVar(),wide=dice(bay,lot.add(23)).toVar()
  const patchS=abs(s.sub(bay.add(.5).mul(37)).sub(long.sub(.5).mul(15))).sub(long.mul(long).mul(6.5).add(.7))
  const laneAt=marks.sub(1.75).sub(floor(marks.sub(1.75).div(3.7)).mul(3.7)).sub(1.85)
  const patchD=abs(laneAt.sub(wide.sub(.5).mul(1.1))).sub(wide.mul(.75).add(.55))
  const patchEdge=max(patchS,patchD),mended=step(chance,cracked.mul(.42)).mul(slabs.oneMinus()).mul(step(1.75,marks)).mul(step(marks,12.85)).toVar()
  const repair=smoothstep(.03,-.03,patchEdge).mul(mended),tar=line(abs(patchEdge),.07,min(across,along)).mul(mended)
  // Somebody braked hard here. Twin black lines that drift, then fade.
  const scene=floor(s.div(143)).toVar(),fate=dice(scene,roadId.add(41)).toVar(),veer=dice(scene,roadId.add(47)).toVar()
  const sinceBrake=s.sub(scene.mul(143)).sub(fate.mul(70)),stop=veer.mul(34).add(16)
  const slide=marks.sub(3.6).sub(floor(fate.mul(97).fract().mul(3)).mul(3.7)).sub(veer.sub(.5).mul(sinceBrake.div(stop).pow(2)).mul(2.6))
  const burnt=smoothstep(.15,.09,abs(abs(slide).sub(.79))).mul(smoothstep(0,stop.mul(.55),sinceBrake)).mul(smoothstep(stop,stop.sub(1.6),sinceBrake))
    .mul(step(fate.mul(53).fract(),.62)).mul(grain.sub(.83).mul(2).add(.62)).clamp()
  const bleach=texture(patchMap,vec2(D.mul(.13),S.mul(.043))).r.sub(.71)
  // New binder is almost black. Sun and tires strip it back to pale stone.
  const fresh=repair.mul(chance.mul(5).fract().mul(.3).add(.55)),paved=dice(age.mul(255).add(lot),slabs.add(7)).toVar()
  // Lanes are laid one pass at a time and wear differently.
  const years=age.add(paved.sub(.5).mul(.24).mul(travelled)).clamp().mul(fresh.oneMinus())
  const mottled=base.mul(mix(vec3(1.5,1.55,1.68),vec3(7.6,7.42,7),years.pow(1.25))).mul(bleach.mul(years.mul(1.7).add(.7)).add(1))
  const verge=smoothstep(12.96,13,marks).add(smoothstep(1.65,1.6,marks))
  const aggregateShade=texture(cavities,vec2(d,s).mul(.4)).r
  // Each slab shows its own part of the scan, so its joints are real edges.
  const slabUv=vec2(d,s).mul(.23).add(vec2(slabTone.mul(7),slabTone.mul(3)).mul(slabs))
  const pale=texture(coarse,slabUv).grad(across2.mul(1.186),along2.mul(1.186)).rgb.mul(.95)
  const fines=aggregateShade.mul(.43).add(.645)
  const dust=smoothstep(12.2,15.35,marks).add(smoothstep(2.5,1,marks))
  const bitumen=mix(mottled.mul(fines),pale,verge.mul(.35).add(dust.mul(.3)).add(years.mul(.17)))
  // Tining: fine grooves across the deck, gone before they could shimmer.
  const tines=sin(s.mul(Math.PI*2/.052)).mul(.09).mul(smoothstep(.02,.007,depth)).mul(tined)
  const cement=pale.mul(mix(vec3(1.5,1.49,1.45),vec3(1.1,1.08,1.03),age)).mul(slabTone.mul(.2).add(.89)).mul(recast.mul(.24).add(1))
    .mul(bleach.mul(1.5).add(1)).mul(fines.mul(.4).add(.66)).mul(tines.add(1))
  const drips=smoothstep(.75,.1,abs(laneAt)).mul(travelled).mul(rubber.sub(.4)).mul(.16)
  const tarmac=mix(bitumen,cement,slabs)
    .mul(track.mul(mix(.17,.33,max(years,slabs))).oneMinus()).mul(drips.mul(slabs.mul(.6).add(years.mul(.4))).oneMinus())
    .mul(joint.mul(.7).oneMinus()).mul(max(seal,tar).mul(.68).oneMinus()).mul(burnt.mul(.62).oneMinus())
    .mul(contact.mul(.77).oneMinus())
  // A recessed rumble strip along the outside shoulder and reflective
  // pavement markers in the gaps between broken lane lines.
  const rumble=smoothstep(.23,.16,abs(marks.sub(13.29))).mul(smoothstep(.13,.036,depth))
    .mul(smoothstep(.1,.049,abs(fract(s.div(.32)).sub(.5)).mul(.32))).mul(open)
  const studDist=max(dash,abs(fract(s.div(12.5)).sub(.68)).mul(12.5))
  const stud=smoothstep(.087,.053,studDist).mul(smoothstep(.28,.09,depth))
  const socket=smoothstep(.117,.086,studDist).mul(smoothstep(.12,.04,depth))
  const falling=rainfall.mul(place.y.oneMinus()).mul(surface.y.oneMinus())
  const damp=max(surface.x,dampness.mul(place.y.oneMinus())).max(falling.mul(.8))
  // Leave just a damp sheen in fair weather. The low patches join into
  // larger sheets as the rain fills them.
  const pooling=smoothstep(.16,.76,damp)
  const water=clamp(damp.add(patches.mul(1.72)).add(pooling.mul(.19)).sub(polish.mul(.12))
    .sub(residual.mul(1.38)).sub(verge.mul(.18)),0,1).mul(smoothstep(.035,.32,damp))
  // Traffic clears two tracks per lane. Snow packs between them and drifts in
  // from the shoulders, thicker where the wind leaves it.
  const drift=bleach.mul(1.46).add(residual.mul(.94)).add(grain.sub(.83).mul(.6))
  const outer=smoothstep(12.4,15.2,marks).add(smoothstep(2.3,.9,marks))
  const cover=smoothstep(.33,.74,surface.y.mul(outer.mul(1.05).add(.17).sub(track.mul(.23)).add(drift)))
  const snowy=vec3(.86,.9,.96).mul(aggregateShade.mul(.29).add(.73))
  // Pale concrete hides white paint, so crews back it with black.
  const backing=max(line(dash,.36).mul(dashes(12.5,.36)),line(edge,.3).mul(open)).mul(slabs).mul(stripe.oneMinus())
  const asphaltColor=tarmac.mul(backing.mul(.6).oneMinus()).mul(rumble.mul(.53).oneMinus()).mul(water.mul(.38).oneMinus()).mul(socket.mul(.74).oneMinus())
  mat.colorNode=mix(mix(asphaltColor,paint,stripe.mul(.79).max(stud.mul(.67))),snowy,cover)
  mat.aoNode=contact.mul(.62).oneMinus().mul(shade.ambient)
  // Compacted wheel paths, bitumen repairs and paint polish differently.
  const dry=float(.755).add(grain.sub(.83).mul(1.3)).add(residual.mul(.68)).sub(track.mul(.183))
    .sub(max(seal,tar).mul(.23)).sub(fresh.add(burnt).mul(.1)).add(slabs.mul(.05))
  const rough=mix(dry,float(.51),stripe.max(stud))
  mat.roughnessNode=mix(clamp(rough.sub(water.mul(.64)),.1,.95),float(.6),cover)
  // Skip both procedural wave fields on dry, covered and distant pavement.
  const rings=Fn(()=>{
    const result=vec2(0).toVar()
    const strength=falling.mul(smoothstep(34,8,positionWorld.distance(cameraPosition))).toVar()
    If(strength.greaterThan(0),()=>{result.assign(ripples(vec2(d,s)).mul(strength))})
    return result.mul(water.mul(.75).add(.12))
  })()
  const relief=water.mul(.80).max(stripe.mul(.55)).max(polish.mul(.25))
  mat.normalNode=normalMap(scatter(normal).rgb.add(vec3(rings.mul(.6),0)),vec2(mix(float(.94),float(.42),slabs)).mul(relief.oneMinus()))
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
  const reflect=low.add(high).mul(dark).mul(cover.oneMinus())
  mat.emissiveNode=bounce.mul(pool.add(vec3(.84,.923,1).mul(low.mul(mix(1.18,1.93,under)).add(high.mul(2.6))).mul(dark.mul(.94).add(.06))))
    .add(vec3(.9,.94,1).mul(stud).mul(3.2).add(paint.mul(stripe).mul(.35).mul(water.mul(.65).oneMinus())).mul(reflect))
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
