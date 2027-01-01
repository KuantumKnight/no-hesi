import * as T from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {abs,attribute,cameraPosition,cos,exp,float,floor,Fn,fract,hash,int,max,min,mix,normalGeometry,normalize,positionGeometry,positionWorld,pow,reflect,select,sin,smoothstep,step,texture,transformNormalToView,uniform,varying,vec2,vec3} from 'three/tsl'
import {bakeParts} from './mergeParts.ts'
import {CELL,GRID,layers,mountainShade,type Terrain} from './landscape.ts'
import {wholeCar} from './life.ts'
import {buildingOcclusion,parkedCars} from './cityVisibility.ts'
import type {cityShadows} from './cityVisibility.ts'
import {metroClearance,plazaSites,streetGrade} from './metroClearance.ts'
import {arcade,metroDetails,plazaFurniture} from './metroDetails.ts'
import {districtRoofs,metroSkyline} from './metroSkyline.ts'
import {bridgeDetails} from './metroBridge.ts'
import {bayOffset,berths,containerGeometry,hoists,portStructures,QUAY} from './metroHarbor.ts'
import {BRIDGES,LENGTH,road,ROUTES} from './road.ts'

// Metro Center, the port, the bayside town and everything standing on the
// shore. Buildings are unit boxes with their facades drawn in the shader, so
// thousands of them cost a handful of draws.
const seeded=(seed:number)=>()=>(seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296
const enum Style {Glass,Bands,Brick,Balcony,Plain,Shed,Walk}

// A single prefiltered ink mask for lettering above the local shops. Keep
// generous margins so that the lower mips can blend without bleeding.
const shopNames=[
  'QUAY COFFEE','Vela Optics','NORTH  POST','Meridian  Books',
  'COVE  CYCLES','Isla Bakery','MARKET  33','Forma Studio',
  'THE  PRINT  ROOM','Rocha  Dental','MARINE  SUPPLY','West  End  Deli',
  'HOTEL  PACIFIC','Mare  Bistro','CITY  PHARMACY','Port  Flowers'
]
function shopSigns(){
  const sheet=document.createElement('canvas')
  sheet.width=512
  sheet.height=shopNames.length*64
  const ink=sheet.getContext('2d')!
  ink.fillStyle='#000'
  ink.fillRect(0,0,sheet.width,sheet.height)
  ink.textBaseline='middle'
  ink.textAlign='center'
  ink.fillStyle='#fff'
  shopNames.forEach((name,i)=>{
    ink.font=i%2?'bold 41px Georgia, serif':'bold 34px Arial, sans-serif'
    ink.fillText(name,256,i*64+34,422)
  })
  const map=new T.CanvasTexture(sheet)
  map.flipY=false
  map.anisotropy=4
  return map
}

function facades(terrain:Terrain,night:T.Node<'float'>,skins:T.DataArrayTexture,relief:T.DataArrayTexture,economy:boolean,roofs:ReturnType<typeof districtRoofs>){
  const mat=new T.MeshStandardNodeMaterial()
  const size=varying(attribute('size','vec4')),info=varying(attribute('info','vec4')) // turn in size.w; style, seed, tint, brightness
  // Interpolated instance attributes can land just below an integer. Keep the
  // ground-floor flag between codes so a glass lobby never flickers per pixel.
  const p=positionGeometry.mul(size.xyz),n=normalGeometry,seed=info.y,grounded=step(99.5,info.x),style=floor(info.x.add(.5)).mod(100)
  const sideways=step(.5,abs(n.x)),top=step(.5,n.y),facing=n.x.add(n.z).sign()
  const across=mix(p.x,p.z,sideways),u=across.add(100),v=p.y.add(size.y.mul(.5))
  const is=(k:Style)=>step(abs(style.sub(k)),.4)
  const glass=is(Style.Glass),bands=is(Style.Bands),brick=is(Style.Brick),balcony=is(Style.Balcony),plain=is(Style.Plain),shed=is(Style.Shed),walk=is(Style.Walk)
  const blank=plain.add(shed).add(walk).min(1),hall=float(4.5)
  // Shops and lobbies fill the street floor of anything standing on the ground.
  const shop=grounded.mul(step(v,hall)).mul(blank.oneMinus())
  // Fit complete bays between the corners and complete floors below the
  // parapet. Cutting the top row in half gave every tower a castellated roof.
  const pitch=mix(glass.mul(1.6).add(bands.mul(5.2)).add(brick.mul(2.7)).add(balcony.mul(4.2)).add(blank.mul(9)),float(5.4),shop)
  const storey=glass.mul(3.9).add(bands.mul(3.8)).add(brick.mul(3.5)).add(balcony.mul(3.1)).add(blank.mul(7))
  const span=mix(size.x,size.z,sideways),lip=step(9,size.y).mul(.92)
  const fit=(length:T.Node<'float'>,aim:T.Node<'float'>)=>length.div(floor(length.div(aim).add(.5)).max(1))
  const wide=fit(span,pitch),available=size.y.sub(lip).sub(grounded.mul(hall)).max(1)
  const tall=mix(fit(available,storey),hall,shop)
  const rise=v.sub(grounded.mul(hall).mul(shop.oneMinus()))
  const module=vec2(wide,tall),cell=vec2(across.add(span.mul(.5)),rise).div(module),id=floor(cell),f=fract(cell)
  const inset=mix(glass.mul(.035).add(bands.mul(.03)).add(brick.mul(.24)).add(balcony.mul(.12)),float(.05),shop)
  const low=mix(glass.mul(.12).add(bands.mul(.34)).add(brick.mul(.24)).add(balcony.mul(.1)),float(.09),shop)
  const high=mix(glass.mul(.985).add(bands.mul(.92)).add(brick.mul(.82)).add(balcony.mul(.86)),float(.7),shop)
  const soft=cell.fwidth().mul(.8).add(.004)
  const opening=(q:T.Node<'vec2'>)=>smoothstep(inset.sub(soft.x),inset.add(soft.x),q.x).mul(smoothstep(inset.sub(soft.x),inset.add(soft.x),q.x.oneMinus()))
    .mul(smoothstep(low.sub(soft.y),low.add(soft.y),q.y)).mul(smoothstep(high.add(soft.y),high.sub(soft.y),q.y))
  // Far away the grid melts into its average instead of shimmering.
  const blur=smoothstep(.35,1.1,max(soft.x,soft.y)),share=float(1).sub(inset.mul(2)).mul(high.sub(low))
  // A parapet hides the roof edge, so no window touches the top.
  const crown=step(size.y.sub(lip),v).mul(step(9,size.y)),solid=top.oneMinus().mul(blank.oneMinus()).mul(crown.oneMinus())
  const front=opening(f)
  // Look along the view ray in the plane of the wall: across, up and inwards.
  const c=cos(size.w),s=sin(size.w),ray=normalize(positionWorld.sub(cameraPosition))
  const local=vec3(ray.x.mul(c).sub(ray.z.mul(s)),ray.y,ray.x.mul(s).add(ray.z.mul(c)))
  const go=vec3(mix(local.x,local.z,sideways),local.y,max(local.dot(n).negate(),.09))
  // Panes sit back from the wall, which leaves a visible reveal around them.
  const recess=mix(glass.mul(.05).add(bands.mul(.16)).add(brick.mul(.24)).add(balcony.mul(.9)),float(.35),shop)
  const inner=f.add(go.xy.div(go.z).mul(recess).div(module)),seen=opening(inner)
  const near=blur.oneMinus()
  // Thin powder-coated mullions divide ribbon windows and storefronts.
  // Filter each strip in metres and fade it into the pane as it goes subpixel.
  const stripe=(dist:T.Node<'float'>,pixel:T.Node<'float'>,half:number)=>
    smoothstep(pixel.add(half),float(half).sub(pixel),abs(dist)).mul(float(half).div(pixel.max(half)))
  const widthPx=soft.x.mul(wide),heightPx=soft.y.mul(tall)
  const split=step(.5,bands.add(balcony).add(shop))
  const mullion=stripe(fract(inner.x.mul(3)).sub(.5).mul(wide.div(3)),widthPx,.048).mul(split)
  const transom=stripe(inner.y.sub(high.sub(.17)).mul(tall),heightPx,.045).mul(max(shop,brick))
  const bars=max(mullion,transom).mul(near).mul(front).mul(seen).mul(solid)
  const window=mix(front.mul(seen),share,blur).mul(solid).sub(bars).max(0),reveal=front.mul(seen.oneMinus()).mul(near).mul(solid)
  const dice=hash(id.x.add(id.y.mul(131)).add(seed.mul(977)).add(sideways.mul(17)).add(step(0,facing).mul(51)).add(shop.mul(7000)))
  const pickOne=(k:number)=>fract(dice.mul(k))
  // Rooms behind the glass: follow the ray to the first wall, floor or ceiling.
  const at=inner.mul(module),deep=mix(float(4.2),float(7),shop)
  const tx=go.x.greaterThan(0).select(wide.sub(at.x),at.x).div(go.x.abs().max(.001)),ty=go.y.greaterThan(0).select(tall.sub(at.y),at.y).div(go.y.abs().max(.001)),tz=deep.div(go.z)
  const t=min(min(tx.abs(),ty.abs()),tz),hit=vec3(at.add(go.xy.mul(t)),go.z.mul(t))
  const floorHit=step(ty.abs(),min(tx.abs(),tz)),ceiling=floorHit.mul(step(0,go.y))
  const paper=mix(vec3(.62,.56,.47),mix(vec3(.45,.52,.56),vec3(.66,.6,.55),pickOne(3.7)),pickOne(9.1))
  // Furniture and shelves as dark blocks against the back wall.
  // On a side wall hit.x is constant. Use depth there to avoid quantising
  // floating point roundoff at the edges of the room into noisy silhouettes.
  const along=mix(hit.x,hit.z,step(tx.abs(),tz)),shelf=hash(id.x.mul(3).add(floor(along.mul(1.1))).add(seed.mul(311)))
  const things=smoothstep(.08,-.08,hit.y.sub(tall.mul(shelf.mul(.34).add(.19)))).mul(floorHit.oneMinus())
  const room=mix(mix(paper,vec3(.27,.2,.15),floorHit.mul(ceiling.oneMinus())),vec3(.7,.7,.68),ceiling).mul(things.mul(.62).oneMinus()).mul(exp(hit.z.mul(-.2))).mul(.62)
  // One lease spans several bays. Let blinds line up across the office
  // with smaller variation at each desk, unlike the apartments.
  const suite=hash(floor(id.x.mul(.2)).add(id.y.mul(23)).add(sideways.mul(251)).add(seed.mul(997)))
  const office=glass.add(bands)
  const closure=mix(pickOne(5.3),suite.mul(.74).add(dice.mul(.26)),office)
  const end=high.sub(closure.mul(1.53).sub(.78).max(0).mul(high.sub(low)))
  const blind=smoothstep(end.sub(soft.y),end.add(soft.y),inner.y).mul(shop.oneMinus())
  // The compact preset uses a flat curtain color in place of rooms.
  const inside=mix(economy?paper.mul(.4):room,paper.mul(.83),blind)
  // Scanned materials, one per style.
  const layer=select(blank.lessThan(.5),select(brick.greaterThan(.5),float(0),select(balcony.greaterThan(.5),float(1),float(2))),select(shed.greaterThan(.5),float(3),select(walk.greaterThan(.5),float(4),float(2))))
  const tile=mix(mix(vec2(u,v),vec2(p.x,p.z),top).div(select(walk.greaterThan(.5),float(3.2),select(brick.greaterThan(.5),float(1.9),float(3.6)))),vec2(u,v).div(3),shed.mul(top.oneMinus()))
  const skin=texture(skins,tile).depth(layer.toInt()).rgb,bumps=texture(relief,tile).depth(layer.toInt())
  const grey=skin.dot(vec3(.3,.59,.11))
  const paint=mix(mix(vec3(.57,.53,.455),vec3(.32,.37,.4),info.z),vec3(.47,.32,.23),step(.72,fract(info.z.mul(7.3))).mul(balcony))
  const steelPaint=mix(vec3(.5,.5,.47),mix(vec3(.13,.2,.27),vec3(.3,.12,.08),step(.75,info.z)),step(.5,info.z))
  const brickTone=skin.mul(mix(vec3(1.05,.92,.84),vec3(1.55,1.4,1.2),info.z))
  let wall=mix(paint.mul(grey.div(.3).mul(.75).add(.25)),brickTone,brick)
  wall=mix(wall,mix(vec3(.1,.13,.15),vec3(.24,.28,.3),info.z),glass)
  wall=mix(wall,steelPaint.mul(grey.div(.09).mul(.6).add(.34).min(1.25)),shed)
  wall=mix(wall,vec3(.33,.325,.31).mul(grey.div(.16).mul(.8).add(.2)),walk)
  // Sills, floor lines and a stone crown, then rain streaks and street dirt.
  const sill=smoothstep(low.sub(.055),low.sub(.05),f.y).mul(step(f.y,low)).mul(step(inset.sub(.03),f.x)).mul(step(f.x,inset.oneMinus().add(.03))).mul(brick.add(balcony).min(1)).mul(near)
  const cornice=smoothstep(.18,.08,size.y.sub(v)).mul(crown)
  wall=mix(wall,vec3(.41,.395,.36),sill.max(crown.mul(blank.oneMinus()).mul(.36)))
  const joint=stripe(f.y.sub(.065).mul(tall),heightPx,.056).mul(solid).mul(shop.oneMinus()).mul(near)
  const grime=joint.mul(.42).add(cornice.mul(.48)).oneMinus()
  const streaks=texture(skins,vec2(u.div(7.3).add(seed),v.div(64))).depth(int(1)).g.sub(.35).mul(1.1).clamp(-.18,.12)
  wall=wall.mul(info.w).mul(grime).mul(smoothstep(0,7,v).mul(.24).add(.76)).mul(streaks.add(1))
  // Sheds: roller doors along the base, a dado stripe and rust at the seams.
  const bay=u.div(9),door=step(.3,fract(bay)).mul(step(fract(bay),.72)).mul(step(v,4.6)).mul(step(.55,hash(floor(bay).add(seed.mul(313))))).mul(shed).mul(top.oneMinus())
  const slats=smoothstep(.0,.25,fract(v.mul(3.2))).mul(.25).add(.75)
  wall=mix(wall,mix(vec3(.4,.41,.4),vec3(.12,.17,.2),step(.6,fract(seed.mul(5.7)))).mul(slats),door)
  wall=mix(wall,vec3(.07,.08,.09),shed.mul(step(size.y.sub(1.3),v)).mul(.75).add(shed.mul(step(v,.5)).mul(.5)).mul(top.oneMinus()))
  wall=wall.mul(mix(float(1),smoothstep(0,.012,abs(fract(u.div(6)).sub(.5))).mul(.3).add(.7),shed))
  // A rooftop enclosure has metal louvres below its flashing. Keep the
  // overall tonal difference once individual blades become sub-pixel.
  const plant=plain.mul(grounded.oneMinus()).mul(step(1.5,span)).mul(top.oneMinus())
  const blades=step(.34,v).mul(step(v,size.y.sub(.32)))
  const posts=stripe(fract(u.div(2.6)).sub(.5).mul(2.6),widthPx,.094)
  const slotted=blades.mul(posts.oneMinus()).mul(mix(slats,float(.91),smoothstep(.02,.17,heightPx)))
  wall=mix(wall,vec3(.205,.226,.236).mul(slotted.mul(.73).oneMinus()),plant)
  // A lit fascia over every shop.
  const board=shop.mul(step(.74,f.y)).mul(step(f.y,.93)).mul(solid)
  const brand=mix(mix(vec3(.165,.05,.031),vec3(.026,.054,.078),step(.4,pickOne(2.3))),
    mix(vec3(.024,.071,.058),vec3(.113,.095,.071),step(.4,pickOne(6.7))),step(.4,pickOne(4.9)))
  const readRight=step(0,n.z.sub(n.x)),row=floor(dice.mul(shopNames.length))
  const letterUV=vec2(mix(f.x.oneMinus(),f.x,readRight),row.add(float(.93).sub(f.y).div(.19)).div(shopNames.length))
  const letters=economy?float(0):texture(shopSigns(),letterUV).r.mul(smoothstep(.12,.018,soft.y)).mul(board)
  wall=mix(wall,brand,board).add(vec3(.71,.66,.56).mul(letters))
  const gravel=grey.div(.2).mul(.3).add(.7),roof=mix(vec3(.33,.325,.31),vec3(.19,.195,.2),step(.6,fract(seed.mul(9.7)))).mul(info.w).mul(gravel)
  const tint=mix(vec3(.108,.169,.19),vec3(.225,.324,.377),info.z)
  const average=mix(vec3(.085,.11,.13),tint.mul(.68),glass)
  const pane=mix(mix(inside.mul(.38),tint.mul(dice.mul(.36).add(.5)),glass.mul(.53)),average,blur)
  // Project a reflected ray across the street into the actual city height
  // field. The HDR sky supplies specular lighting above neighbouring roofs.
  const bounced=reflect(ray,vec3(n.x.mul(c).add(n.z.mul(s)),n.y,n.z.mul(c).sub(n.x.mul(s))))
  const opposite=positionWorld.add(bounced.mul(float(65).div(go.z.max(.46))))
  const neighbour=roofs.sample(opposite)
  const skyline=smoothstep(-4,5,opposite.y.sub(neighbour.x.mul(510)))
  const floorBand=smoothstep(.08,.19,fract(opposite.y.div(3.7))).mul(near)
  const mirror=mix(vec3(.049,.068,.084).mul(neighbour.y.add(.4)).mul(floorBand.mul(.45).add(.55)),
    vec3(.195,.305,.407).mul(bounced.y.mul(.45).add(.8)),skyline)
  const coating=near.mul(closure.sub(.5)).mul(.45).add(.88)
  const glazing=(economy?pane:mix(pane,mirror,glass.mul(.24).add(.32).mul(near))).mul(coating)
  const surface=mix(mix(wall.mul(reveal.mul(.56).oneMinus()),glazing,window),vec3(.028,.036,.042),bars)
  mat.colorNode=mix(surface,mix(roof,wall,walk),top)
  const fresnel=pow(go.z.oneMinus().max(0),4)
  mat.metalnessNode=window.mul(mix(fresnel.mul(.51).add(.17),float(.58),glass))
  mat.roughnessNode=mix(mix(bumps.b.mul(.3).add(.62),float(.5),shed.add(plant)),blur.mul(.18).add(.105).add(blind.mul(.11)),window)
  // No two panes sit perfectly flat, which breaks reflections up by floor.
  const wobble=vec3(dice.sub(.5),hash(id.y.add(seed.mul(31))).sub(.5).mul(.6),pickOne(7.3).sub(.5)).mul(window.mul(.045)).mul(near)
  const dent=bumps.rg.mul(2).sub(1).mul(window.oneMinus()).mul(economy?.5:.9).mul(smoothstep(260,60,positionWorld.distance(cameraPosition)))
  const tangent=mix(vec3(dent.x,dent.y,0),vec3(0,dent.y,dent.x),sideways),bent=normalize(mix(n.add(tangent),n.add(vec3(dent.x,0,dent.y)),top))
  mat.normalNode=transformNormalToView(normalize(vec3(bent.x.mul(c).add(bent.z.mul(s)),bent.y,bent.z.mul(c).sub(bent.x.mul(s))).add(wobble)))
  // Office tenants occupy neighbouring bays. Average brightness and colour
  // together as the whole suite shrinks below a pixel.
  const tenant=mix(dice,suite,glass)
  const lit=max(step(tenant,glass.mul(.16).add(.26)).mul(step(.18,pickOne(13.7))),shop.mul(step(.2,dice))),warm=mix(vec3(1,.72,.42),vec3(.75,.88,1),step(.7,fract(tenant.mul(5.1))))
  const shine=mix(warm.mul(inside).mul(1.8).mul(lit).mul(pickOne(41).mul(1.27).add(.23)),vec3(.107,.091,.078),blur)
  mat.emissiveNode=shine.mul(window).mul(night).mul(shop.mul(.45).oneMinus())
    .add(vec3(1,.83,.58).mul(letters).mul(night).mul(2.6))
    .add(warm.mul(inside).mul(window).mul(shop).mul(night.oneMinus()).mul(.22))
    .add(brand.mul(board).mul(night).mul(.85))
    .add(wall.mul(vec3(1,.7,.42)).mul(exp(v.mul(-.22))).mul(grounded).mul(night)
      .mul(blank.oneMinus().max(walk.mul(.17))).mul(window.oneMinus()).mul(.42))
  const shade=mountainShade(terrain)
  mat.receivedShadowNode=Fn(([live]:[T.Node<'float'>])=>float(live).mul(shade.sun)) as unknown as typeof mat.receivedShadowNode
  const skyAccess=economy?float(1):mix(float(1),skyline.mul(.43).add(.57),window)
  mat.aoNode=mix(smoothstep(-1,18,v).mul(.51).add(.49),float(1),top).mul(reveal.mul(.45).oneMinus()).mul(skyAccess)
  mat.envMapIntensity=1.05
  return mat
}

// Clapboard cottages: sash windows with white frames, a front door, tiled roofs.
function cottages(terrain:Terrain,night:T.Node<'float'>,skins:T.DataArrayTexture,relief:T.DataArrayTexture){
  const home=varying(attribute('home','vec4')),shade=mountainShade(terrain),shed=step(1.5,home.w)
  const lit=Fn(([live]:[T.Node<'float'>])=>float(live).mul(shade.sun))
  const wallMaterial=new T.MeshStandardNodeMaterial({roughness:.82})
  const p=positionGeometry.mul(home.xyz),n=normalGeometry,sideways=step(.5,abs(n.x)),width=mix(home.x,home.z,sideways)
  const u=mix(p.x,p.z,sideways).add(width.mul(.5)),v=p.y.sub(.7),front=step(.5,n.z),upright=step(abs(n.y),.5)
  const across=floor(width.div(2.5)).max(1),cell=vec2(u.div(width).mul(across),v.div(2.75)),id=floor(cell),f=fract(cell).sub(.5).abs(),w=width.div(across)
  const x=f.x.mul(w),y=f.y.mul(2.75),blur=cell.fwidth().length().mul(1.5).add(.02)
  const fits=step(id.y.add(.95).mul(2.75),home.y.sub(.7)).mul(step(0,v))
  const middle=id.x.sub(floor(across.mul(.5))).abs().lessThan(.5).select(float(1),float(0)),door=front.mul(middle).mul(step(v,2.75)).mul(shed.oneMinus())
  const box=(a:number,b:number)=>smoothstep(blur.add(a),float(a).sub(blur.mul(.2)),x).mul(smoothstep(blur.add(b),float(b).sub(blur.mul(.2)),y))
  const frame=box(.62,.86).mul(fits).mul(upright).mul(door.oneMinus()).mul(shed.oneMinus()),glass=box(.52,.76).mul(frame).mul(smoothstep(.0,.03,x.sub(.02)).mul(smoothstep(0,.03,y.sub(.02))).mul(.55).add(.45))
  const leaf=step(x,.5).mul(step(v,2.1)).mul(step(.02,v)).mul(door).mul(upright)
  const roller=shed.mul(front).mul(step(u.sub(width.mul(.5)).abs(),1.45)).mul(step(v,2)).mul(upright)
  const dice=hash(id.x.mul(7).add(id.y.mul(31)).add(home.w.mul(977)).add(sideways.mul(13)).add(front.mul(5)))
  const board=fract(p.y.div(.17)),lap=smoothstep(0,.12,board).mul(.3).add(.7)
  const siding=T.TSL.materialColor.mul(lap).mul(smoothstep(-.4,1.6,v).mul(.25).add(.75))
  const doors=mix(vec3(.24,.05,.045),mix(vec3(.05,.12,.17),vec3(.09,.16,.09),step(.6,home.w)),step(.33,home.w))
  let paint:T.Node<'vec3'>=mix(siding,vec3(.8,.79,.75),frame)
  paint=mix(paint,vec3(.09,.11,.12).add(dice.mul(.05)),glass)
  paint=mix(mix(paint,doors,leaf),vec3(.66,.66,.63).mul(smoothstep(0,.2,fract(v.mul(2))).mul(.25).add(.75)),roller)
  wallMaterial.colorNode=mix(paint,vec3(.3,.29,.27),step(v,0).mul(upright))
  wallMaterial.roughnessNode=mix(float(.82),float(.08),glass)
  wallMaterial.emissiveNode=vec3(1,.68,.36).mul(glass).mul(step(dice,.5)).mul(night).mul(1.3)
  wallMaterial.receivedShadowNode=lit as unknown as typeof wallMaterial.receivedShadowNode
  const roofMaterial=new T.MeshStandardNodeMaterial({roughness:.8,side:T.DoubleSide}),along=attribute('along','vec2')
  const tile=vec2(along.x.mul(home.z),along.y.mul(home.y).mul(1.5)).div(1.7),skin=texture(skins,tile).depth(int(5)).rgb,bump=texture(relief,tile).depth(int(5))
  roofMaterial.colorNode=T.TSL.materialColor.mul(skin.dot(vec3(.3,.59,.11)).mul(3.4).add(.35))
  roofMaterial.roughnessNode=bump.b.mul(.3).add(.6)
  roofMaterial.receivedShadowNode=lit as unknown as typeof roofMaterial.receivedShadowNode
  return {wallMaterial,roofMaterial}
}

export async function createCity(scene:T.Object3D,terrain:Terrain,economy:boolean,casters:ReturnType<typeof cityShadows>){
  const loader=new GLTFLoader()
  const [crane,ship,light,rocks]=await Promise.all(['quay-crane','container-ship','lighthouse','rocks'].map(id=>loader.loadAsync('/map/'+id+'.glb')))
  const [skins,relief,steel]=await Promise.all([layers('/map/wall-color.webp',true),layers('/map/wall-detail.webp',false),
    new T.TextureLoader().loadAsync('/port/container_side_diff_1k.jpg')])
  steel.colorSpace=T.SRGBColorSpace
  const night=uniform(0),clock=uniform(0),rand=seeded(77)
  const clearance=metroClearance(),trim=metroDetails()
  bridgeDetails(trim)

  interface Box {x:number,y:number,z:number,w:number,h:number,l:number,turn:number,style:Style,tint:number,glow:number}
  const boxes:Box[]=[]
  const put=(x:number,y:number,z:number,w:number,h:number,l:number,turn:number,style:Style,tint=rand(),glow=.82+rand()*.36)=>
    boxes.push({x,y:y+h/2,z,w,h,l,turn,style,tint,glow})
  const TURN=.14,cos=Math.cos(TURN),sin=Math.sin(TURN)
  const roofMap=districtRoofs(),skyline=metroSkyline(trim,TURN,roofMap)
  // A horizontal lot needs a skirt at its downhill edge. Check the whole
  // perimeter, including the midsides that may straddle a road cutting.
  function bottom(x:number,z:number,w:number,l:number){
    let low=terrain.height(x,z)
    for(const side of [-1,1])for(let k=-4;k<=4;k++){
      const a=w*side*.5,b=l*k/8,c=w*k/8,d=l*side*.5
      low=Math.min(low,terrain.height(x+a*cos+b*sin,z-a*sin+b*cos),
        terrain.height(x+c*cos+d*sin,z-c*sin+d*cos))
    }
    return low-.15
  }
  function tower(x:number,y:number,z:number,w:number,l:number,h:number,room:number,maxW:number,maxL:number,foot:number){
    const tint=rand(),glow=.85+rand()*.3,kind=h>95?(rand()<.72?Style.Glass:Style.Bands):h>42?[Style.Glass,Style.Bands,Style.Balcony,Style.Balcony][Math.floor(rand()*4)]:[Style.Brick,Style.Brick,Style.Bands,Style.Balcony][Math.floor(rand()*4)]
    // Respect split parcels as well as the clearance envelope at street level.
    const pw=Math.min(w*1.28,58,maxW),pl=Math.min(l*1.28,50,maxL)
    const podium=h>42&&room>Math.hypot(pw,pl)/2+3?7+rand()*7:0
    if(foot<y)put(x,foot,z,podium?pw:w,y-foot,podium?pl:l,TURN,Style.Plain,.55,.86)
    if(podium)put(x,y,z,pw,podium,pl,TURN,rand()<.5?Style.Bands:Style.Glass,tint,glow)
    if(room<(economy?60:97))arcade(trim,x,y,z,TURN,podium?pw:w,podium?pl:l,podium||Math.min(h,17),tint)
    const steps=h>110 && rand()<.6?2+Math.floor(rand()*2):1
    let base=podium,sw=w,sl=l
    for(let k=0;k<steps;k++){
      const part=k===steps-1?h-base:h*(.5+.12*k)-base
      put(x,y+base,z,sw,part,sl,TURN,kind,tint,glow)
      base+=part;sw*=.8;sl*=.82
    }
    // Plant rooms, lift housings and the odd mast.
    const plantHeight=3+rand()*5
    put(x,y+h,z,sw*.55,plantHeight,sl*.5,TURN,Style.Plain,tint,.7)
    // The roof shrinks at every setback. Locate the service aisle relative
    // to the last occupied floor, with the mast seated on its lift housing.
    for(let k=0;k<3;k++){
      const a=sw*(.425+.048*rand())*(tint>.5?1:-1),b=sl*((k-1)*.35+.04*(rand()-.5))
      put(x+a*cos+b*sin,y+h,z-a*sin+b*cos,Math.min(2.4+rand()*3,sw*.24),1.4+rand()*1.6,
        Math.min(2.4+rand()*3,sl*.29),TURN,Style.Plain,.5,.95)
    }
    if(h>130)put(x,y+h+plantHeight,z,.66,18+rand()*22,.66,TURN,Style.Plain,.5,.8)
  }
  const kerbs:Box[]=[],GX=98,GZ=78
  for(let i=-10;i<72;i++)for(let j=-26;j<34;j++){
    const a=i*GX,b=j*GZ,e=300+a*cos-b*sin,n=-300+a*sin+b*cos,x=-e,z=n
    if(terrain.sample(terrain.extra,0,x,z)<.9 || n<-1150 || terrain.height(x,z)<14)continue
    const y=terrain.height(x,z),core=Math.exp(-(((e-2350)/1050)**2+((n+80)/640)**2)),park=Math.sin(i*1.7)*Math.cos(j*2.3+i)>.86 && core<.5
    const room=clearance(x,z),low=bottom(x,z,GX-15,GZ-15)
    if(low<0)continue // do not overhang the coastline
    if(room>53)kerbs.push({x,y:(y+.22+low)/2,z,w:GX-15,h:y+.22-low,l:GZ-15,turn:TURN,style:Style.Walk,tint:.2,glow:1})
    if(room>49&&skyline.place(i,j,x,y,z)){
      put(x,y,z,68,11,51,TURN,Style.Bands)
      arcade(trim,x,y,z,TURN,68,51,11,.75)
      continue
    }
    if(park)continue
    // Where the road clips the full sidewalk, support only the building.
    const foot=room<=53&&low<y-.36?low:y
    const industry=e>4350,split=core>.45 && rand()<.6?1:industry?1:2
    for(let q=0;q<split;q++)for(let r=0;r<(split===2?2:1);r++){
      const lx=(GX-24)/split,lz=(GZ-24)/(split===2?2:1),ox=(q-(split-1)/2)*(lx+3),oz=split===2?(r-.5)*(lz+3):0
      const bx=x-(ox*cos-oz*sin),bz=z+(ox*sin+oz*cos),room=clearance(bx,bz)
      const w=lx*(.72+.26*rand()),l=lz*(.72+.26*rand())
      if(room<Math.hypot(w,l)/2+5)continue
      if(industry){
        const h=7+rand()*8
        if(foot<y)put(bx,foot,bz,w,y-foot,l,TURN,Style.Plain,.55,.86)
        put(bx,y,bz,w,h,l,TURN,rand()<.75?Style.Shed:Style.Bands,rand(),.9+rand()*.2)
        put(bx,y+h,bz,w*.7,1.6,3,TURN,Style.Plain,.5,1.1)
        continue
      }
      const h=core>.45?38+core*150*(.45+rand()**1.5*.95):core>.12?16+rand()*52*core*2.2+rand()*14:8+rand()*13
      tower(bx,y,bz,Math.min(w,core>.45?44:60),Math.min(l,core>.45?40:46),h,room,lx,lz,foot)
    }
  }
  // Transit sheds between the elevated road and the container stacks.
  for(let e=620;e<3950;e+=92)for(const n of [-1470,-1585,-1700]){
    const x=-e,l=n===-1700?38:62
    if(clearance(x,n)<Math.hypot(76,l)/2+4)continue
    const h=9+rand()*6,tint=rand(),glow=.85+rand()*.3
    put(x,4.2,n,76,h,l,0,Style.Shed,tint,glow)
    for(let k=-1;k<2;k++)put(x+k*23,4.2+h,n,5,1.5,l*.8,0,Style.Plain,.5,1)
  }
  for(const b of boxes)if(b.h>5)
    roofMap.add(b.x,b.z,b.w,b.l,b.turn,b.y+b.h*.5,b.tint)
  const material=facades(terrain,night,skins,relief,economy,roofMap),unit=new T.BoxGeometry()
  const occluded=buildingOcclusion(boxes)
  const facadesInView:T.InstancedMesh[]=[]
  const parking:ReturnType<typeof parkedCars>[]=[]
  function field(list:Box[],casts:boolean){
    const cells=new Map<string,Box[]>()
    for(const b of list){
      const key=Math.floor(b.x/1300)+','+Math.floor(b.z/1300)
      if(!cells.has(key))cells.set(key,[])
      cells.get(key)!.push(b)
    }
    const o=new T.Object3D()
    for(const items of cells.values()){
      const g=unit.clone(),mesh=new T.InstancedMesh(g,material,items.length),size=new Float32Array(items.length*4),info=new Float32Array(items.length*4)
      for(const [i,b] of items.entries()){
        o.position.set(b.x,b.y,b.z);o.rotation.y=b.turn;o.scale.set(b.w,b.h,b.l);o.updateMatrix()
        mesh.setMatrixAt(i,o.matrix)
        size.set([b.w,b.h,b.l,b.turn],i*4)
        info.set([b.style+(b.y-b.h/2-terrain.height(b.x,b.z)<1.5?100:0),rand(),b.tint,b.glow],i*4)
      }
      g.setAttribute('size',new T.InstancedBufferAttribute(size,4))
      g.setAttribute('info',new T.InstancedBufferAttribute(info,4))
      if(casts)casters.add(mesh)
      mesh.receiveShadow=true
      mesh.renderOrder=1
      mesh.computeBoundingSphere()
      // Casters have separate depth batches. Off-camera buildings do not
      // need to be submitted to either of the two colour passes.
      if(economy){
        mesh.computeBoundingBox()
        facadesInView.push(mesh)
      }
      scene.add(mesh)
    }
  }
  field(boxes,true)
  field(kerbs,false)
  const warmSkyline=skyline.finish(scene,night)

  // Small things vanish well before the haze would hide them.
  const nearby:[T.InstancedMesh,number][]=[]
  // Models placed by position, turn and size.
  type Spot=[number,number,number,number,number?,T.Quaternion?] // x y z turn size slope
  const placed=new T.Object3D()
  function transform([x,y,z,turn,size=1,slope]:Spot){
    placed.position.set(x,y,z);placed.rotation.set(0,turn,0);placed.scale.setScalar(size)
    if(slope)placed.quaternion.premultiply(slope)
    placed.updateMatrix()
    return placed.matrix
  }
  function models(root:T.Object3D,spots:Spot[],split=1e9,reach=0,casts=true){
    const cells=new Map<string,Spot[]>()
    for(const s of spots){
      const key=Math.floor(s[0]/split)+','+Math.floor(s[2]/split)
      if(!cells.has(key))cells.set(key,[])
      cells.get(key)!.push(s)
    }
    for(const {geometry,material:mat} of bakeParts(root))for(const items of cells.values()){
      const mesh=new T.InstancedMesh(geometry,mat,items.length)
      items.forEach((s,i)=>mesh.setMatrixAt(i,transform(s)))
      mesh.castShadow=casts
      mesh.receiveShadow=true
      mesh.renderOrder=1
      mesh.computeBoundingSphere()
      scene.add(mesh)
      if(reach)nearby.push([mesh,reach])
    }
  }
  const {ships,cranes}=berths(clearance)
  portStructures(trim,clearance,cranes,ships)
  const warmHoists=hoists(scene,crane.scene,cranes,clock,steel)
  const wheelhouse=(ship.scene.getObjectByName('windows') as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>).material
  wheelhouse.emissive.setHex(0xffdfac)
  wheelhouse.emissiveIntensity=0
  models(crane.scene,cranes)
  models(ship.scene,ships)
  models(light.scene,[[4985,terrain.height(4985,-3900)-.6,-3900,2.2]])

  // Containers on the quay and aboard, tank farms and moving boats.
  const colors=[0x9c3324,0x1f5674,0xcf6a28,0x2f6b5d,0xb9bdb6,0x2b3c5e,0x8f2f3b,0xd8b13a],stack:[number,number,number,number,number][]=[]
  for(let e=520;e<3950;e+=15){
    if(e%150<18)continue
    for(let k=0;k<6;k++){
      const n=QUAY+62+k*7+(k>2?18:0),x=-e
      if(clearance(x,n)<9)continue
      const h=1+Math.floor(rand()*4.4)
      for(let y=0;y<h;y++)stack.push([x,4.5+y*2.6,n,0,Math.floor(rand()*8)])
    }
  }
  // More stacks and trailers under and beside the harbour viaduct.
  for(let e=640;e<3900;e+=14.5)for(let n=-1300;n>-1450;n-=8){
    const x=-e
    if(terrain.height(x,n)>7 || clearance(x,n)<8 || e%116<22 || rand()<.35)continue
    const h=1+Math.floor(rand()*3)
    for(let y=0;y<h;y++)stack.push([x,4.5+y*2.6,n,0,Math.floor(rand()*8)])
  }
  for(const [x,,z,turn] of ships)for(let bay=0;bay<9;bay++)for(let c=0;c<9;c++){
    const along=bayOffset(bay,turn)
    const h=c===4&&cranes.some(([cx])=>cx===x+along)?6:3+Math.floor(rand()*4)
    for(let y=0;y<h;y++)stack.push([x+along,12+y*2.6,z+(c-4)*2.62,0,Math.floor(rand()*8)])
  }
  const container=containerGeometry(),finish=new T.MeshStandardMaterial({map:steel,roughness:.62,metalness:.15})
  const o=new T.Object3D(),tint=new T.Color()
  // Avoid sending the full four-kilometre terminal down the pipeline when
  // driving between stacks. The original shadow batching remains shared.
  const yards=new Map<number,typeof stack>()
  for(const row of stack){
    const cell=Math.floor(-row[0]/620)*2+Number(row[2]<-1600)
    if(!yards.has(cell))yards.set(cell,[])
    yards.get(cell)!.push(row)
  }
  let boxMesh:T.InstancedMesh|undefined
  for(const stacks of yards.values()){
    const mesh=new T.InstancedMesh(container,finish,stacks.length)
    stacks.forEach(([x,y,z,turn,c],i)=>{
      o.position.set(x,y+1.28,z);o.rotation.set(0,turn,0);o.scale.setScalar(1);o.updateMatrix()
      mesh.setMatrixAt(i,o.matrix)
      mesh.setColorAt(i,tint.setHex(colors[c]).multiplyScalar(1.7))
    })
    mesh.receiveShadow=true
    mesh.computeBoundingSphere()
    casters.add(mesh)
    scene.add(mesh)
    boxMesh??=mesh
  }
  const white=new T.MeshStandardMaterial({color:0xdadbd6,roughness:.55}),tank=new T.CylinderGeometry(17,17,14,40)
  const tanks=new T.InstancedMesh(tank,white,12)
  tanks.count=0
  for(let i=0;i<12;i++){
    const e=4250+(i%4)*46,n=-1690+Math.floor(i/4)*48
    if(clearance(-e,n)<20)continue
    o.position.set(-e,terrain.height(-e,n)+7,n);o.updateMatrix()
    tanks.setMatrixAt(tanks.count++,o.matrix)
  }
  tanks.castShadow=tanks.receiveShadow=true
  scene.add(tanks)

  // Bayside town: gabled houses facing the water.
  const wallShape=new T.BoxGeometry(1,1,1).translate(0,.5,0),roofShape=new T.BufferGeometry()
  const q=[[-.56,1,-.56],[.56,1,-.56],[.56,1,.56],[-.56,1,.56],[0,1.62,-.56],[0,1.62,.56]]
  const faces=[[0,4,1],[2,5,3],[3,5,4],[3,4,0],[1,4,5],[1,5,2]]
  roofShape.setAttribute('position',new T.Float32BufferAttribute(faces.flat().flatMap(i=>q[i]),3))
  roofShape.computeVertexNormals()
  roofShape.setAttribute('uv',new T.Float32BufferAttribute(faces.flat().flatMap(i=>[(q[i][2]+.56)*4,(q[i][1]-1)*4]),2))
  roofShape.setAttribute('along',new T.Float32BufferAttribute(faces.flat().flatMap(i=>[(q[i][2]+.56)/1.12,q[i][1]-1]),2))
  const homes:number[][]=[]
  for(let i=0;i<4200 && homes.length<(economy?320:620);i++){
    const e=-3300+rand()*2500,n=130+rand()*1000,x=-e,y=terrain.height(x,n)
    if(y<5 || y>120 || Math.abs(terrain.height(x+8,n)-y)>2.6 || Math.abs(terrain.height(x,n+8)-y)>2.6 || clearance(x,n)<16)continue
    if(homes.some(h=>Math.hypot(h[0]-x,h[2]-n)<21))continue
    homes.push([x,y-.7,n,Math.round(rand()*4)*Math.PI/2+.2+rand()*.2,7+rand()*4,4.4+rand()*2.6,9+rand()*5])
  }
  // Villages along the open road, each house facing the traffic.
  for(let route=0;route<=ROUTES.length;route++){
    if(route===2)continue
    const from=route?ROUTES[route-1].from:0,to=route?ROUTES[route-1].to:LENGTH
    for(let s=from+200;s<to-200;s+=economy?31:23)for(const side of [-1,1]){
      const village=Math.sin(s*.0031+side*1.3+route*2)+Math.sin(s*.0087+side)*.6
      if(rand()>village*.55)continue
      const p=road(s,(route?8.2:0)+side*(40+rand()**1.5*70),route),y=terrain.height(p.x,p.z),land=(data:Uint8ClampedArray,k:number)=>terrain.sample(data,k,p.x,p.z)
      if(y<3.5 || y>150 || y>p.y+12 || y<p.y-24 || land(terrain.extra,0)>.1 || land(terrain.extra,2)>.3 || land(terrain.ground,0)>.35 || land(terrain.ground,2)>.5 || clearance(p.x,p.z)<21)continue
      if(Math.max(...[[8,0],[-8,0],[0,8],[0,-8]].map(([a,b])=>Math.abs(terrain.height(p.x+a,p.z+b)-y)))>2.2 || homes.some(h=>Math.hypot(h[0]-p.x,h[2]-p.z)<24))continue
      // Open the view between the house and the road: a mown front garden.
      const kerb=road(s,(route?8.2:0)+side*24,route),far=Math.hypot(kerb.x-p.x,kerb.z-p.z)
      for(let t=0;t<far;t+=5)for(const w of [-10,-5,0,5,10]){
        const u=t/far,nx=(kerb.z-p.z)/far,nz=(p.x-kerb.x)/far
        terrain.block(p.x+(kerb.x-p.x)*u+nx*w,p.z+(kerb.z-p.z)*u+nz*w)
      }
      homes.push([p.x,y-.7,p.z,p.yaw+side*Math.PI/2+(rand()-.5)*.35,8.5+rand()*4,rand()<.55?6.3:3.7,7+rand()*3])
    }
  }
  // Keep trees and tall grass out of the buildings and front gardens.
  for(const [x,,z] of homes)for(let a=-10;a<=10;a+=5)for(let b=-10;b<=10;b+=5)if(a*a+b*b<=125)terrain.block(x+a,z+b)
  terrain.maps.ground.needsUpdate=true
  const extent=new T.InstancedBufferAttribute(new Float32Array(homes.flatMap(([,,,,w,h,l])=>[w,h,l,rand()])),4)
  wallShape.setAttribute('home',extent)
  roofShape.setAttribute('home',extent)
  const {wallMaterial,roofMaterial}=cottages(terrain,night,skins,relief)
  const walls=new T.InstancedMesh(wallShape,wallMaterial,homes.length),roofs=new T.InstancedMesh(roofShape,roofMaterial,homes.length)
  // A brick chimney on most, a lower garage or extension on some.
  const stacks:T.Matrix4[]=[],wings:number[][]=[]
  for(const [x,y,z,turn,w,h,l] of homes){
    const cx=Math.cos(turn),sx=Math.sin(turn),near=(a:number,b:number)=>[x+a*cx+b*sx,z-a*sx+b*cx]
    if(rand()<.75){
      const [px,pz]=near(w*.24,l*.2)
      o.position.set(px,y+h*1.45,pz);o.rotation.set(0,turn,0);o.scale.set(.75,h*.5,.6);o.updateMatrix()
      stacks.push(o.matrix.clone())
    }
    if(rand()<.55){const [px,pz]=near(w*.5+2,l*.12);wings.push([px,y,pz,turn,4.2,2.9,l*.62])}
  }
  const chimneys=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color:0x6b4437,roughness:.9}),stacks.length)
  stacks.forEach((matrix,i)=>chimneys.setMatrixAt(i,matrix))
  const sheds=new T.InstancedMesh(wallShape.clone(),wallMaterial,wings.length)
  sheds.geometry.setAttribute('home',new T.InstancedBufferAttribute(new Float32Array(wings.flatMap(([,,,,w,h,l])=>[w,h,l,2])),4))
  wings.forEach(([x,y,z,turn,w,h,l],i)=>{
    o.position.set(x,y,z);o.rotation.set(0,turn,0);o.scale.set(w,h,l);o.updateMatrix()
    sheds.setMatrixAt(i,o.matrix)
    sheds.setColorAt(i,tint.setHex([0xe8e2d4,0xc7d0d2,0xd9cdb8][i%3]))
  })
  for(const mesh of [chimneys,sheds]){mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh)}
  homes.forEach(([x,y,z,turn,w,h,l],i)=>{
    o.position.set(x,y,z);o.rotation.set(0,turn,0);o.scale.set(w,h,l);o.updateMatrix()
    walls.setMatrixAt(i,o.matrix);roofs.setMatrixAt(i,o.matrix)
    walls.setColorAt(i,tint.setHex([0xe8e2d4,0xd9cdb8,0xc7d0d2,0xe3d3c0,0xb9584a][i%5]))
    roofs.setColorAt(i,tint.setHex([0x5a4a44,0x7a4a3a,0x4a5058,0x6a5a50][i%4]))
  })
  for(const mesh of [walls,roofs]){mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh)}

  // Scanned rocks along the waterline and below steep ground.
  const boulders:Spot[]=[],slabs:Spot[]=[]
  for(let i=0;i<90000 && boulders.length+slabs.length<(economy?1400:3200);i++){
    const x=6400-rand()*12600,z=-5100+rand()*9400,y=terrain.height(x,z)
    const beachy=y>-1.6 && y<3.2,steep=!beachy && y>8 && y<420 && Math.abs(terrain.height(x+7,z)-y)+Math.abs(terrain.height(x,z+7)-y)>6.2 && rand()<.12
    if(!beachy && !steep || terrain.sample(terrain.extra,0,x,z)>.2 || clearance(x,z)<4)continue
    const slab=beachy && rand()>=.5
    const turn=rand()*6.28,size=rand()
    if(beachy)(slab?slabs:boulders).push([x,y-.5,z,turn,1.4+size*2.6])
    else{
      // Seat the compact scan in the slope. Flat shoreline slabs would
      // overhang the cut by their full width when placed horizontally.
      const normal=new T.Vector3(terrain.height(x-4,z)-terrain.height(x+4,z),8,
        terrain.height(x,z-4)-terrain.height(x,z+4)).normalize()
      const slope=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),normal)
      const scale=Math.min(1.6+size*3.2,clearance(x,z)/3.2)
      boulders.push([x,y-.45*scale,z,turn,scale,slope])
    }
  }
  // Trace the north shore of Rocha from the strait. Cluster the larger
  // scanned outcrops on headlands, leaving sheltered coves between them.
  const reef=seeded(419)
  for(const headland of [3900,4050,4460,4590,4710]){
    for(let i=-3;i<=3;i++){
      const x=headland+18*i+reef()*8
      let z=-1200
      while(z>-2600 && terrain.height(x,z)<1)z-=6
      if(z<=-2600)continue
      z+=reef()*14-8
      const size=(13+reef()*9)*(1-.16*Math.abs(i))
      // The scan extends just over 2 m from the pivot on each axis.
      if(clearance(x,z)<size*3.1+8)continue
      const y=terrain.height(x,z)
      if(y< -size*.55 || y>9)continue
      boulders.push([x,y-size*.22,z,reef()*Math.PI*2,size])
    }
  }
  // Keep full scans in the shadow volume. Beyond it, select by angular size
  // so the large island headlands retain their silhouette from the bridge.
  const rockBatches=[boulders,slabs].map((spots,k)=>{
    const root=rocks.scene.getObjectByName(k?'coast_land_rocks_04':'coast_rocks_05')!
    const [{geometry,material}]=bakeParts(root)
    geometry.computeBoundingSphere()
    const radius=geometry.boundingSphere!.radius
    const levels=[geometry,...(root.userData.detail as number[][]).map(indices=>{
      const reduced=new T.BufferGeometry()
      for(const [key,value] of Object.entries(geometry.attributes))reduced.setAttribute(key,value)
      return reduced.setIndex(indices)
    })].map((g,i)=>{
      const mesh=new T.InstancedMesh(g,material,spots.length)
      mesh.count=0
      mesh.castShadow=i===0
      mesh.frustumCulled=false
      mesh.receiveShadow=true
      mesh.renderOrder=1
      scene.add(mesh)
      return mesh
    })
    const matrices=spots.map(s=>transform(s).clone())
    const bounds=matrices.map(m=>geometry.boundingSphere!.clone().applyMatrix4(m))
    const groups=levels.map(mesh=>({mesh,candidates:[] as number[],slots:new Int32Array(spots.length).fill(-1)}))
    function update(eye:T.Vector3){
      for(const group of groups)group.candidates.length=0
      for(let i=0;i<spots.length;i++){
        const [x,y,z,,size=1]=spots[i],r=radius*size
        const d2=(x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2
        if(d2>(r*670)**2)continue
        groups[d2<Math.max(196,r*34)**2?0:d2<(r*125)**2?1:2].candidates.push(i)
      }
    }
    function select(frustum:T.Frustum){
      for(const {mesh,candidates,slots} of groups){
        // Keep every shadow caster. The main camera and mirrors need different distant rocks.
        let count=0,first=slots.length
        for(const i of candidates){
          if(!mesh.castShadow && !frustum.intersectsSphere(bounds[i]))continue
          if(slots[count]!==i){
            if(count<first)first=count
            mesh.setMatrixAt(count,matrices[i])
            slots[count]=i
          }
          count++
        }
        mesh.count=count
        mesh.visible=count>0
        if(first===slots.length)continue
        mesh.instanceMatrix.clearUpdateRanges()
        mesh.instanceMatrix.addUpdateRange(first*16,(count-first)*16)
        mesh.instanceMatrix.needsUpdate=true
      }
    }
    return {update,select}
  })
  const rockEye=new T.Vector3(Infinity,0,0)

  const hull=new T.BufferGeometry(),hp=[[-1.6,0,-5],[1.6,0,-5],[1.7,0,1.5],[0,0,6.4],[-1.7,0,1.5],[-1.7,1.3,-5],[1.7,1.3,-5],[1.9,1.4,1.5],[0,1.9,7.4],[-1.9,1.4,1.5]]
  const hf=[[0,5,6],[0,6,1],[1,6,7],[1,7,2],[2,7,8],[2,8,3],[3,8,9],[3,9,4],[4,9,5],[4,5,0],[5,9,7],[5,7,6],[9,8,7]]
  const cabin=new T.BoxGeometry(2.3,1.7,3.6).translate(0,2.2,-1.2).toNonIndexed(),cp=[...cabin.getAttribute('position').array]
  hull.setAttribute('position',new T.Float32BufferAttribute([...hf.flat().flatMap(i=>hp[i]),...cp],3))
  hull.computeVertexNormals()
  const BOATS=16,boats=new T.InstancedMesh(hull,new T.MeshStandardMaterial({color:0xf0f0ea,roughness:.4,side:T.DoubleSide}),BOATS)
  const trail=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2).translate(0,0,-.5),foam=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false})
  const w=positionGeometry.x.abs().mul(2),back=positionGeometry.z.negate()
  foam.colorNode=vec3(.9,.95,.97).mul(night.mul(.85).oneMinus())
  foam.opacityNode=smoothstep(1,.7,w).mul(smoothstep(back.mul(.75),back.mul(.95).add(.02),w).max(smoothstep(.35,0,back))).mul(smoothstep(1,.1,back)).mul(.7)
  const wakes=new T.InstancedMesh(trail,foam,BOATS)
  boats.frustumCulled=wakes.frustumCulled=false
  wakes.renderOrder=3
  scene.add(boats,wakes)
  // Gulls wheel above the bridges and the shore. The shader flies them.
  const flocks:[number,number,number][]=[...BRIDGES.flatMap(b=>[.12,.5,.85].map(k=>{const p=road(b.from+(b.to-b.from)*k,30);return [p.x,p.y+13,p.z] as [number,number,number]})),
    ...[200,900,1900,7000,28400,29300].map(s=>{const p=road(s,48);return [p.x,p.y+14,p.z] as [number,number,number]}),...ships.slice(0,4).map(s=>[s[0],44,s[2]+30] as [number,number,number])]
  const bird=new T.InstancedBufferGeometry(),count=flocks.length*9,place=new Float32Array(count*4)
  bird.setAttribute('position',new T.Float32BufferAttribute([-.72,0,-.1, -.34,0,.13, 0,0,.12, 0,0,.12, 0,0,-.14, -.36,0,-.1, -.34,0,.13, -.36,0,-.1, 0,0,.12,
    -.72,0,-.1, -.36,0,-.1, -.34,0,.13, .72,0,-.1, .34,0,.13, 0,0,.12, 0,0,.12, 0,0,-.14, .36,0,-.1, .34,0,.13, .36,0,-.1, 0,0,.12, .72,0,-.1, .36,0,-.1, .34,0,.13,
    -.05,-.03,.34, .05,-.03,.34, 0,.02,-.36],3))
  for(let i=0;i<count;i++)place.set([...flocks[Math.floor(i/9)],rand()*100+1],i*4)
  bird.setAttribute('flock',new T.InstancedBufferAttribute(place,4))
  bird.instanceCount=count
  const spot=attribute('flock','vec4'),own=spot.w,reach=fract(own.mul(3.7)).mul(26).add(9)
  const angle=clock.mul(fract(own.mul(5.1)).mul(.25).add(.28)).add(own),beat=T.TSL.sin(clock.mul(7).add(own.mul(9))).mul(smoothstep(-.2,.5,T.TSL.sin(clock.mul(.6).add(own)))).mul(.5).add(.12)
  const wing=positionGeometry,turnC=T.TSL.cos(angle),turnS=T.TSL.sin(angle),body=new T.MeshStandardNodeMaterial({side:T.DoubleSide,roughness:.9})
  const flat=vec3(wing.x.mul(1.15),wing.y.add(wing.x.abs().mul(beat)).add(wing.x.mul(-.35)),wing.z.mul(1.15))
  body.positionNode=spot.xyz.add(vec3(turnC.mul(reach),T.TSL.sin(clock.mul(.5).add(own.mul(2))).mul(2.4).add(fract(own.mul(7.7)).mul(7)),turnS.mul(reach)))
    .add(vec3(flat.x.mul(turnC).sub(flat.z.mul(turnS)),flat.y,flat.x.mul(turnS).add(flat.z.mul(turnC))))
  body.colorNode=mix(vec3(.82,.83,.84),vec3(.13,.14,.15),smoothstep(.5,.66,varying(wing.x.abs())))
  body.normalNode=transformNormalToView(vec3(0,1,0))
  const gulls=new T.Mesh(bird,body)
  gulls.frustumCulled=false
  gulls.layers.set(3)
  scene.add(gulls)

  // Street lamps, matched to the pools of light painted on the ground.
  const masts:Spot[]=[]
  for(let i=-3;i<62;i++)for(let j=-24;j<30;j++)for(const [a,b,turn] of [
    [(i+.5)*GX+8,j*GZ+20,Math.PI],[(i+.5)*GX-8,j*GZ-20,0],[i*GX+24,(j+.5)*GZ+8,Math.PI/2],[i*GX-24,(j+.5)*GZ-8,-Math.PI/2]] as const){
    const x=-(300+a*cos-b*sin),z=-300+a*sin+b*cos,room=clearance(x,z)
    if(z<-1100 || terrain.sample(terrain.extra,0,x,z)<.95 || room<7 || room>(economy?110:155))continue
    const y=plazaHeight(x,z)
    if(y>=14 && streetGrade(plazaHeight,x,z)<.095)masts.push([x,y,z,turn+TURN+Math.PI])
  }
  const iron=new T.MeshStandardNodeMaterial({roughness:.5,metalness:.4}),mast=new T.Group(),glowing=iron
  const head=step(.5,varying(positionGeometry.x)).mul(step(varying(positionGeometry.y),7.58)).mul(step(1.15,varying(positionGeometry.x)))
  iron.colorNode=mix(vec3(.022,.026,.03),vec3(.48,.45,.38),head)
  iron.emissiveNode=vec3(1,.66,.36).mul(night.mul(26)).mul(head)
  mast.add(new T.Mesh(new T.CylinderGeometry(.07,.11,7.6,6).translate(0,3.8,0),iron),new T.Mesh(new T.BoxGeometry(1.7,.08,.08).translate(.8,7.55,0),iron),new T.Mesh(new T.BoxGeometry(.8,.13,.36).translate(1.6,7.5,0),glowing))
  models(mast,masts,600,economy?260:520,false)
  // Align the plinths to the actual two terrain triangles per cell. Bilinear
  // interpolation misses raised corners on the steep sides of the cutting.
  function plazaHeight(x:number,z:number){
    const col=(-x-200)/CELL+GRID*.5-.5,row=(z-600)/CELL+GRID*.5-.5
    const i=Math.floor(col),j=Math.floor(row),u=col-i,v=row-j,k=j*GRID+i
    const h=terrain.heights,b=h[k+1],c=h[k+GRID]
    return u+v<=1?h[k]*(1-u-v)+b*u+c*v:h[k+GRID+1]*(u+v-1)+b*(1-v)+c*(1-u)
  }
  const sites=plazaSites(plazaHeight,clearance,[...boxes,...kerbs],masts)
  const plantings=plazaFurniture(trim,sites,economy)
  // Separate the avenue cutting from the streets above it with groups of
  // broadleaves on the steeper banks. Leave sight lines at intersections.
  for(let s=13685;s<15085;s+=6/road(s,8,10).scale)for(const side of [-1,1]){
    const phase=Math.sin(s*.19+side)
    const {x,z}=road(s,8.2+side*(26+4*phase),10)
    const grade=streetGrade(plazaHeight,x,z)
    if(grade<.13 || grade>.69 || clearance(x,z)<6 || sites.some(p=>(x-p.x)**2+(z-p.z)**2<56))continue
    if(masts.some(([a,,b])=>(a-x)**2+(b-z)**2<23))continue
    plantings.push({x,z,y:plazaHeight(x,z)-.3,size:.39+.13*phase})
  }

  // Cars left along the kerbs, close enough to a fast road to be seen.
  function park(horizon:T.Object3D,kinds:number[]){
    const spots=kinds.map(()=>[] as [number,number,number,number][])
    for(let i=-3;i<62;i++)for(let j=-24;j<30;j++)for(const along of [0,1])for(const side of [-1,1])for(let q=0;q<(along?11:8);q++){
      if(rand()<.42)continue
      const gap=along?6.6:6.7,t=(q-(along?5:3.5))*gap+(rand()-.5)*.7
      // Streets run between the blocks, half a block from every centre.
      const a=along?i*GX+t:(i+.5)*GX+side*6.35,b=along?(j+.5)*GZ+side*6.35:j*GZ+t
      const x=-(300+a*cos-b*sin),z=-300+a*sin+b*cos
      if(z<-1100 || terrain.sample(terrain.extra,0,x,z)<.95)continue
      const room=clearance(x,z),y=plazaHeight(x,z)
      if(room<20 || room>(economy?55:150) || y<14 || streetGrade(plazaHeight,x,z)>.036)continue
      const heading=(along?Math.PI/2:0)+TURN+(side>0?Math.PI:0)
      spots[Math.floor(rand()*kinds.length)].push([x,y+.03,z,heading])
    }
    const coach=new T.MeshStandardNodeMaterial({roughness:.33}),finish=varying(attribute('limb','vec4')),trimmed=step(.5,finish.w),lens=step(1.5,finish.w)
    coach.colorNode=mix(mix(T.TSL.materialColor,finish.xyz,trimmed),vec3(.3,.13,.11),lens)
    coach.metalnessNode=lens.oneMinus().mul(.33)
    const shades=[0xd8d9d8,0xb9bdc0,0x1b1d20,0x3a3f45,0x6b7075,0x22334d,0x6d1c1a,0xe6e4dc,0x2d4438,0x8b7b62]
    kinds.forEach((kind,k)=>{
      const cells=new Map<string,typeof spots[0]>()
      for(const p of spots[k]){
        const key=Math.floor(p[0]/420)+','+Math.floor(p[2]/420)
        if(!cells.has(key))cells.set(key,[])
        cells.get(key)!.push(p)
      }
      const shape=wholeCar(horizon,kind)
      if(shape)for(const items of cells.values()){
        const mesh=new T.InstancedMesh(shape,coach,items.length)
        items.forEach(([x,y,z,turn],i)=>{
          o.position.set(x,y,z);o.rotation.set(0,turn,0);o.scale.setScalar(1);o.updateMatrix()
          mesh.setMatrixAt(i,o.matrix)
          mesh.setColorAt(i,tint.setHex(shades[Math.abs(Math.floor(x*7+z*13))%shades.length]))
        })
        mesh.receiveShadow=true
        mesh.castShadow=!economy
        mesh.computeBoundingSphere()
        parking.push(parkedCars(mesh,occluded))
        scene.add(mesh)
        nearby.push([mesh,economy?120:380])
      }
    })
  }
  const warmTrim=trim.finish(scene,night,nearby,economy)
  const routes=Array.from({length:BOATS},(_,i)=>({e:[-2300,-3000,1200,-6300,2800,-600][i%6]+rand()*700,n:[-1150,-900,-3300,-600,-3000,-3400][i%6]-rand()*500,r:180+rand()*260,v:(4+rand()*7)*(i%2?1:-1),p:rand()*6}))
  return {
    park,clearance,roofs:roofMap,plantings,
    select(frustum:T.Frustum,volume:T.Sphere,temporal:boolean,eye:T.Vector3){
      for(const mesh of facadesInView)mesh.visible=frustum.intersectsBox(mesh.boundingBox!)
      for(const batch of rockBatches)batch.select(frustum)
      for(const select of parking)select(frustum,volume,temporal,eye)
    },
    setNight(power:number){night.value=power;wheelhouse.emissiveIntensity=power*.85},
    // Compile both the main and mirror variants before the first city sightline.
    setWarming(on:boolean){
      warmSkyline(on)
      warmTrim(on)
      warmHoists(on)
      if(boxMesh)boxMesh.frustumCulled=!on
      walls.frustumCulled=roofs.frustumCulled=sheds.frustumCulled=chimneys.frustumCulled=!on
    },
    update(t:number,eye:T.Vector3){
      if(rockEye.distanceToSquared(eye)>12*12){
        rockEye.copy(eye)
        for(const batch of rockBatches)batch.update(eye)
      }
      clock.value=t%3600
      for(const [mesh,reach] of nearby){
        const {center,radius}=mesh.boundingSphere!
        mesh.visible=(center.x-eye.x)**2+(center.z-eye.z)**2<(radius+reach)**2
      }
      routes.forEach(({e,n,r,v,p},i)=>{
        const a=p+v*t/r,x=-(e+Math.cos(a)*r*1.6),z=n+Math.sin(a)*r,dx=Math.sin(a)*1.6*Math.sign(v),dz=Math.cos(a)*Math.sign(v)
        // Stay off land: a boat that would run aground waits below the surface.
        const wet=terrain.height(x,z)<-2.5
        o.position.set(x,wet?.05+Math.sin(t*1.3+i)*.12:-20,z)
        o.rotation.set(-.04-Math.abs(v)*.004,Math.atan2(dx,dz),Math.sin(t+i)*.03)
        o.scale.setScalar(1.25);o.updateMatrix()
        boats.setMatrixAt(i,o.matrix)
        o.position.y=wet?.12:-20
        o.rotation.set(0,Math.atan2(dx,dz),0);o.scale.set(9+Math.abs(v),1,Math.abs(v)*13);o.updateMatrix()
        wakes.setMatrixAt(i,o.matrix)
      })
      boats.instanceMatrix.needsUpdate=wakes.instanceMatrix.needsUpdate=true
    }}
}
