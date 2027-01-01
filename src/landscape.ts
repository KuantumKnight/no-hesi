import * as T from 'three/webgpu'
import {Fn,If,attribute,cameraPosition,dFdx,dFdy,exp,float,int,max,mix,mrt,normalize,positionPrevious,positionWorld,smoothstep,step,texture,transformNormalToView,uniform,varying,vec2,vec3,vec4} from 'three/tsl'
import {SUNS,type Sky} from './suns.ts'
import {bayWidth,localStops,LENGTH,road,ROUTES,TUNNEL} from './road.ts'
import {rainfall} from './weather.ts'
import {createOutcrops} from './outcrops.ts'
import {streetField,streetIllumination} from './streetLight.ts'

// Matches scripts/terrain.py. Columns run west to east and rows south to north,
// while world X points west.
export const GRID=2048,CELL=7
const EAST=200,NORTH=600,LOW=-60,HIGH=1500
const column=(x:number)=>(-x-EAST)/CELL+GRID/2-.5, row=(z:number)=>(z-NORTH)/CELL+GRID/2-.5

export interface Terrain {
  heights:Float32Array
  height(x:number,z:number):number
  ground:Uint8ClampedArray // snow, forest, rock, 255 away from any road
  extra:Uint8ClampedArray // urban, moisture, beach, unused
  light:Uint8ClampedArray // sky, day sun, sunset sun, unused
  block(x:number,z:number):void // stop plants growing here
  sample(data:Uint8ClampedArray,channel:number,x:number,z:number):number
  maps:{ground:T.Texture,light:T.Texture,extra:T.Texture,shape:T.DataTexture,height:T.DataTexture,streets:T.DataTexture}
}

async function pixels(url:string){
  const response=await fetch(url)
  if(!response.ok)throw Error('Map file unavailable: '+url)
  const bitmap=await createImageBitmap(await response.blob(),{colorSpaceConversion:'none'})
  const c=new OffscreenCanvas(bitmap.width,bitmap.height).getContext('2d',{willReadFrequently:true})!
  c.drawImage(bitmap,0,0)
  bitmap.close()
  const image=c.getImageData(0,0,c.canvas.width,c.canvas.height)
  // Free the staging surface before other map layers finish decoding.
  c.canvas.width=0
  return image
}
function plain(image:ImageData){
  const map=new T.DataTexture(new Uint8Array(image.data.buffer),image.width,image.height)
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.anisotropy=4
  map.needsUpdate=true
  return map
}

export async function loadTerrain():Promise<Terrain> {
  const [packed,ground,light,extra]=await Promise.all([
    fetch('/map/height.bin').then(async r=>{
      if(!r.ok)throw Error('Map heights unavailable')
      const bytes=new Uint8Array(await r.arrayBuffer())
      // Some hosts decode gzip themselves. Look at the data, not the name.
      if(bytes[0]!==0x1f || bytes[1]!==0x8b)return bytes
      return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
    }),pixels('/map/ground.webp'),pixels('/map/light.webp'),pixels('/map/extra.webp')
  ])
  const heights=new Float32Array(GRID*GRID),count=GRID*GRID
  for(let j=0,i=0;j<GRID;j++)for(let k=0,sum=0;k<GRID;k++,i++){
    sum=(sum+packed[i]+(packed[count+i]<<8))&65535
    heights[i]=LOW+sum/65535*(HIGH-LOW)
  }
  // The original height map curls up again offshore. Cut a continuous berth
  // through that lip so the ships float outside the new quay wall.
  for(let j=Math.floor(row(-1960));j<=Math.ceil(row(-1875));j++)
    for(let i=Math.floor(column(-580));i<=Math.ceil(column(-3800));i++){
      const k=j*GRID+i
      heights[k]=Math.min(heights[k],j>row(-1912)?4.2:-4)
    }
  // Trim hillsides that would poke through the road between two grid points,
  // and mark the corridor so that no plant grows through a deck.
  for(let i=3;i<count*4;i+=4)ground.data[i]=255
  function clear(s:number,d:number,route:number,away:number){
    const p=road(s,d,route),k=Math.round(row(p.z))*GRID+Math.round(column(p.x))
    if(!(k>=0 && k<count))return
    const slope=Math.max(0,away-18.5)*.32+(route===8?Math.max(0,away-30)*1.45:0)
    heights[k]=Math.min(heights[k],p.y-1.15+slope)
    if(away<21)ground.data[k*4+3]=0
  }
  for(let s=0;s<LENGTH;s+=5)if(s<TUNNEL[0]-4 || s>TUNNEL[1]+4)for(let d=-24;d<=24;d+=4)clear(s,d,0,Math.abs(d))
  for(const [i,a] of ROUTES.entries()){
    const route=i+1,stops=localStops.filter(q=>q.route===route && route!==12)
    // Sample in physical metres so the steepest relief and the stretches
    // where several metres pass per station cannot leak through the deck.
    for(let s=a.from;s<=a.to;){
      const p=road(s,8,route),bay=bayWidth(s,route)
      const apron=stops.some(q=>Math.abs((s-q.s)*p.scale-12)<23)?50:0
      const verge=route===8?72:0
      for(let d=-28-apron-verge;d<=44+bay+verge;d+=4)
        clear(s,d,route,Math.max(0,-d-apron,d-16-bay)+6)
      s+=Math.min(4,3.5/p.scale)
    }
  }
  // Normals in red and green, height near the waterline in blue.
  const shape=new Uint8Array(count*4)
  for(let j=0,i=0;j<GRID;j++)for(let k=0;k<GRID;k++,i++){
    const e=heights[i+(k<GRID-1?1:0)]-heights[i-(k?1:0)],n=heights[i+(j<GRID-1?GRID:0)]-heights[i-(j?GRID:0)]
    const l=1/Math.hypot(e,n,2*CELL)
    shape[i*4]=(e*l*.5+.5)*255 // world X points west, so the slope keeps its sign
    shape[i*4+1]=(-n*l*.5+.5)*255
    shape[i*4+2]=Math.max(0,Math.min(255,(heights[i]+24)*8.5))
    shape[i*4+3]=255
  }
  const relief=new T.DataTexture(shape,GRID,GRID)
  relief.generateMipmaps=true
  relief.minFilter=T.LinearMipmapLinearFilter
  relief.magFilter=T.LinearFilter
  relief.anisotropy=4
  relief.needsUpdate=true
  const height=new T.DataTexture(heights,GRID,GRID,T.RedFormat,T.FloatType)
  height.needsUpdate=true
  function at(x:number,z:number){
    const c=Math.max(0,Math.min(GRID-1.001,column(x))),r=Math.max(0,Math.min(GRID-1.001,row(z)))
    const i=Math.floor(c),j=Math.floor(r),u=c-i,v=r-j,k=j*GRID+i
    return (heights[k]*(1-u)+heights[k+1]*u)*(1-v)+(heights[k+GRID]*(1-u)+heights[k+GRID+1]*u)*v
  }
  function sample(data:Uint8ClampedArray,channel:number,x:number,z:number){
    const i=Math.round(Math.max(0,Math.min(GRID-1,column(x)))),j=Math.round(Math.max(0,Math.min(GRID-1,row(z))))
    return data[(j*GRID+i)*4+channel]/255
  }
  const block=(x:number,z:number)=>{ground.data[(Math.round(row(z))*GRID+Math.round(column(x)))*4+3]=0}
  return {heights,height:at,sample,block,ground:ground.data,extra:extra.data,light:light.data,
    maps:{ground:plain(ground),light:plain(light),extra:plain(extra),shape:relief,height,streets:streetField()}}
}

// Which baked sun shadow applies, shared by everything that stands outdoors.
export const sunMix=uniform(new T.Vector2(1,0))
export const sunDirection=uniform(new T.Vector3(...SUNS.day))
// Clouds drift over the land. Their shadows share one small tiling noise map.
export const cloudTime=uniform(0),cloudShade=uniform(.6)
const clouds=(()=>{
  const n=256,data=new Uint8Array(n*n*4),value=(x:number,y:number,k:number)=>{
    const h=Math.sin((x%k)*127.1+(y%k)*311.7+k*17.3)*43758.5453
    return h-Math.floor(h)
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let sum=0,weight=0
    for(let k=5,a=1;k<=80;k*=2,a*=.52){
      const u=x/n*k,v=y/n*k,i=Math.floor(u),j=Math.floor(v),f=(u-i)**2*(3-2*(u-i)),g=(v-j)**2*(3-2*(v-j))
      sum+=a*((value(i,j,k)*(1-f)+value(i+1,j,k)*f)*(1-g)+(value(i,j+1,k)*(1-f)+value(i+1,j+1,k)*f)*g)
      weight+=a
    }
    const c=Math.max(0,Math.min(1,(sum/weight-.5)*5.5+.12))
    data.fill(c*255,(y*n+x)*4,(y*n+x)*4+4)
  }
  const map=new T.DataTexture(data,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true;map.needsUpdate=true
  return map
})()
export function setSun(sky:Sky,rain=0){
  sunMix.value.set(sky==='day'?1:0,sky==='sunset'?1:0)
  sunDirection.value.set(...SUNS[sky])
  cloudShade.value=(sky==='day'?.62:sky==='sunset'?.4:0)*(1-rain)
}
const world=positionWorld.xz
export const mapUV=(p:typeof world)=>vec2(p.x.negate().sub(EAST),p.y.sub(NORTH)).div(CELL*GRID).add(.5)
// Distant mountains shade whole valleys, far outside the live shadow map.
export function mountainShade(terrain:Terrain,street=false){
  const baked=texture(terrain.maps.light,mapUV(world))
  const sun=mix(float(1),baked.g.mul(sunMix.x).add(baked.b.mul(sunMix.y)),sunMix.x.add(sunMix.y))
  // Slide along the sun's rays, so peaks and valleys share one cloud.
  const under=world.sub(sunDirection.xz.div(sunDirection.y.max(.2)).mul(positionWorld.y))
  const cloud=texture(clouds,under.div(5200).add(vec2(cloudTime.mul(.0016),cloudTime.mul(.0007)))).r
  const light=sun.mul(cloud.mul(cloudShade).oneMinus())
  const city=street?streetIllumination(terrain.maps.streets,sunDirection,sunMix):null
  return {sun:city?light.mul(city.sun):light,sky:baked.r,ambient:city?.ambient??float(1)}
}

export async function layers(url:string,color:boolean){
  const image=await pixels(url),size=image.width
  const map=new T.DataArrayTexture(new Uint8Array(image.data.buffer),size,size,image.height/size)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.anisotropy=color?8:4
  if(color)map.colorSpace=T.SRGBColorSpace
  map.needsUpdate=true
  return map
}

// The downtown street grid, shared with the buildings: block size and turn.
export const STREETS={x:98,z:78,cos:Math.cos(.14),sin:Math.sin(.14)}
// Quadtree over the height map. A single instanced draw per pass reads
// heights on the GPU for the 32 by 32 patch at each visible node.
const PATCH=32
export async function createLandscape(scene:T.Object3D,terrain:Terrain,economy:boolean){
  const [colors,details]=await Promise.all([layers('/map/ground-color.webp',true),layers('/map/ground-detail.webp',false)])
  const geometry=new T.InstancedBufferGeometry(),grid:number[]=[],index:number[]=[],span=PATCH+3
  for(let j=-1;j<=PATCH+1;j++)for(let i=-1;i<=PATCH+1;i++)
    grid.push(Math.max(0,Math.min(PATCH,i)),Math.max(0,Math.min(PATCH,j)),i<0||j<0||i>PATCH||j>PATCH?1:0)
  for(let j=0;j<span-1;j++)for(let i=0;i<span-1;i++){
    const a=j*span+i
    index.push(a,a+1,a+span,a+1,a+span+1,a+span)
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(grid,3))
  geometry.setIndex(index)
  const nodes=new T.InstancedBufferAttribute(new Float32Array(512*3),3)
  geometry.setAttribute('node',nodes)
  geometry.instanceCount=0

  const material=new T.MeshStandardNodeMaterial()
  // A height field cannot overhang a road. Hide the rising ground inside
  // each portal until it clears the concrete liner, preserving the ridge.
  const outsidePortal=(s:number,dir:number)=>{
    const p=road(s)
    const offset=world.sub(vec2(p.x,p.z))
    const along=offset.dot(vec2(Math.sin(p.yaw),Math.cos(p.yaw))).mul(dir)
    const lateral=offset.dot(vec2(-Math.cos(p.yaw),Math.sin(p.yaw))).abs()
    return along.lessThan(-1).or(along.greaterThan(36))
      .or(lateral.greaterThan(16.6)).or(positionWorld.y.greaterThan(p.y+10))
  }
  const portalMask=outsidePortal(TUNNEL[0],1).and(outsidePortal(TUNNEL[1],-1))
  if(!economy)material.maskNode=portalMask
  const node=attribute('node','vec3'),cell=node.xy.add(attribute('position','vec3').xy.mul(node.z)).min(GRID-1)
  const lift=texture(terrain.maps.height,cell.add(.5).div(GRID)).level(int(0)).r
  const skirt=attribute('position','vec3').z.mul(node.z).mul(5)
  material.positionNode=Fn(()=>{
    const p=vec3(cell.x.sub(GRID/2-.5).mul(CELL).add(EAST).negate(),lift.sub(skirt),cell.y.sub(GRID/2-.5).mul(CELL).add(NORTH)).toVar()
    // This vertex belongs to a static mountain. The original patch index
    // is not a world position and would produce false TAA motion vectors.
    positionPrevious.assign(p)
    return p
  })()

  const at=mapUV(world),classes=texture(terrain.maps.ground,at),extra=texture(terrain.maps.extra,at)
  const slope=texture(terrain.maps.shape,at).rg.mul(2).sub(1)
  const up=slope.dot(slope).oneMinus().max(.02).sqrt(),flat=vec3(slope.x,up,slope.y)
  const range=varying(positionWorld.distance(cameraPosition))
  const far=smoothstep(60,420,range)
  // Each layer mixes a close and a wide tiling, which hides the repetition.
  const pick=(map:T.DataArrayTexture,uv:T.Node<'vec2'>,layer:number)=>texture(map,uv).depth(int(layer))
  // Most fragments lie outside the snow, sand or exposed rock bands. Skip
  // the entire pair of anisotropic lookups when its blend weight is zero.
  // Compute UV gradients before branching so edge pixels keep their mip.
  const both=(map:T.DataArrayTexture,layer:number,near:number,wide:number,weight?:T.Node<'float'>)=>{
    const a=vec2(world.div(near)),b=vec2(world.yx.div(wide)),blend=far.mul(.7).add(.18)
    if(!economy || !weight)return mix(pick(map,a,layer),pick(map,b,layer),blend)
    return Fn(()=>{
      const ax=dFdx(a).toVar(),ay=dFdy(a).toVar(),bx=dFdx(b).toVar(),by=dFdy(b).toVar()
      const result=vec4(0).toVar()
      If(weight.greaterThan(0),()=>{
        result.assign(mix(pick(map,a,layer).grad(ax,ay),pick(map,b,layer).grad(bx,by),blend))
      })
      return result
    })()
  }
  const rockUV=(size:number)=>{
    // Project onto the steeper side so strata run level across a cliff.
    const side=smoothstep(.35,.65,slope.x.abs().div(slope.x.abs().add(slope.y.abs()).add(.001)))
    return {a:vec2(positionWorld.x.div(size),positionWorld.y.div(size)),b:vec2(positionWorld.z.div(size),positionWorld.y.div(size)),side}
  }
  const cliff=(map:T.DataArrayTexture,weight:T.Node<'float'>)=>{
    const n=rockUV(9),w=rockUV(47)
    if(economy)return Fn(()=>{
      const ax=dFdx(n.a).toVar(),ay=dFdy(n.a).toVar(),bx=dFdx(n.b).toVar(),by=dFdy(n.b).toVar()
      const result=vec4(0).toVar()
      If(weight.greaterThan(0),()=>{
        const scale=9/47
        const close=mix(pick(map,n.a,2).grad(ax,ay),pick(map,n.b,2).grad(bx,by),n.side)
        const wide=mix(pick(map,w.a,2).grad(ax.mul(scale),ay.mul(scale)),pick(map,w.b,2).grad(bx.mul(scale),by.mul(scale)),w.side)
        result.assign(mix(close,wide,far.mul(.65).add(.2)))
      })
      return result
    })()
    const close=mix(pick(map,n.a,2),pick(map,n.b,2),n.side)
    return mix(close,mix(pick(map,w.a,2),pick(map,w.b,2),w.side),far.mul(.65).add(.2))
  }
  const broad=pick(details,vec2(world.div(260)),3).b
  // Meadows drift between fresh green and sun-dried straw.
  const dry=smoothstep(.35,.75,pick(details,vec2(world.yx.div(610)),1).b.add(broad.sub(.5).mul(.6)))
  const grass=both(colors,0,5,61).rgb.mul(mix(vec3(.42,.84,.24),vec3(.8,.98,.4),dry)).mul(broad.mul(.6).add(.75))
  const floor=both(colors,1,4,37,classes.g).rgb.mul(vec3(.72,.82,.6))
  const sand=both(colors,5,5,40,extra.b).rgb
  const steep=smoothstep(.86,.62,up),bare=max(classes.b,steep)
  // Pull the scanned sandstone towards the grey granite of this coast.
  const rock=smoothstep(.25,.72,bare.add(broad.sub(.5).mul(.5)))
  const granite=smoothstep(.9,.7,up)
  const scree=both(colors,3,8,66,max(rock,extra.r)).rgb.mul(.92)
  const scanned=mix(scree,cliff(colors,granite).rgb,granite)
  const stone=mix(vec3(scanned.dot(vec3(.3,.55,.15))),scanned,.3).mul(vec3(1.22,1.2,1.2))
  const canopy=smoothstep(.14,.89,classes.g)
  let ground=mix(grass,floor,classes.g.mul(.86)).mul(mix(vec3(1),vec3(.34,.44,.33),canopy))
  ground=mix(ground,stone,rock)
  ground=mix(ground,sand,extra.b)
  // City ground: the street grid, with lanes, kerb lines and crossings.
  const e=world.x.negate().sub(300),n=world.y.add(300)
  const block=vec2(e.mul(STREETS.cos).add(n.mul(STREETS.sin)).div(STREETS.x),n.mul(STREETS.cos).sub(e.mul(STREETS.sin)).div(STREETS.z))
  const across=block.fract().sub(.5).mul(vec2(STREETS.x,STREETS.z)),da=across.x.abs(),db=across.y.abs()
  const wide=max(block.fwidth().x.mul(STREETS.x),block.fwidth().y.mul(STREETS.z)),blur=smoothstep(2.6,.7,wide)
  const line=(x:T.Node<'float'>,at:number,half:number)=>smoothstep(float(half).add(wide),float(half),x.sub(at).abs()).mul(float(half).div(wide.mul(.55).add(half)))
  const street=(x:T.Node<'float'>,y:T.Node<'float'>)=>{
    const clear=step(12.6,y),dash=step(.55,y.div(7).fract())
    const white=line(x,3.7,.07).mul(dash).add(line(x,5.35,.05).mul(step(.94,y.div(6.4).fract()).max(.0))).mul(clear)
      .add(step(8.4,y).mul(step(y,11.2)).mul(step(x,7)).mul(step(.5,x.div(1.15).add(.25).fract())))
      .add(step(11.9,y).mul(step(y,12.4)).mul(step(x,5.2)))
    return {white:white.mul(step(x,7.4)),amber:line(x,.16,.055).mul(clear)}
  }
  const district=smoothstep(.85,.95,extra.r).mul(step(-1130,world.y))
  // Do not carry the background street grid down a cutting. Preserve the
  // scanned rock on cliffs and seed the shallower banks with ground cover.
  const bank=smoothstep(.006,.029,slope.dot(slope)).mul(district)
  const s1=street(da,db),s2=street(db,da),gridded=district.mul(blur).mul(classes.a)
  const tar=vec3(.088,.089,.092).mul(broad.mul(.5).add(.75)).mul(pick(colors,vec2(world.div(5)),5).g.mul(.8).add(.6))
  const paved=mix(mix(tar,vec3(.5,.5,.48),s1.white.add(s2.white).min(1).mul(gridded).mul(.8)),vec3(.5,.33,.05),s1.amber.add(s2.amber).min(1).mul(gridded).mul(.8))
  // Sawn concrete paving outside the side-street kerbs. Filter the joints
  // with the same derivatives as the linework at grazing angles.
  const tiles=across.div(vec2(1.45,2.9)).fract().sub(.5).abs()
  const joint=tiles.x.max(tiles.y)
  const seam=smoothstep(float(.49).sub(wide.mul(.3)),.5,joint).mul(smoothstep(.6,.02,wide))
  const stonework=smoothstep(7.08,7.39,da.min(db)).max(classes.a.oneMinus()).mul(district)
  const pavers=tar.mul(vec3(2.07,2.04,1.94)).mul(seam.mul(.52).oneMinus())
  const pavement=mix(paved,pavers,stonework)
  const turf=grass.mul(vec3(.71,.9,.83)).mul(broad.mul(.84).add(.72))
  const bankCover=mix(turf,stone,smoothstep(.92,.66,up))
  ground=mix(ground,mix(pavement,bankCover,bank),extra.r.mul(steep.oneMinus()))
  // Street lamps stand in the same places on every block.
  const spot=(x:T.Node<'float'>,y:T.Node<'float'>,far:number)=>exp(x.sub(7).mul(x.sub(7)).add(y.sub(far).mul(y.sub(far))).div(-70))
  const lamps=uniform(0),pools=spot(da,db,19).add(spot(db,da,25)).mul(district).mul(bank.oneMinus()).mul(classes.a)
  material.emissiveNode=paved.add(.02).mul(vec3(1,.7,.42)).mul(pools).mul(lamps)
  // Snow settles in the hollows first and slides off steep faces.
  const hollow=pick(details,vec2(world.div(11)),2).b
  const snow=smoothstep(.32,.62,classes.r.add(hollow.sub(.55).mul(.55)).sub(steep.mul(.5)))
  const relief=both(details,4,6,44,snow)
  const white=both(colors,4,6,44,snow).rgb.mul(1.25).min(1).mul(vec3(.93,.965,1.02))
  const wet=extra.g.mul(.55).max(rainfall.mul(mix(float(.3),float(.62),extra.r)).mul(snow.oneMinus()))
  material.colorNode=mix(ground.mul(wet.oneMinus()),white,snow)
  const crags=smoothstep(.35,.7,bare)
  const bump=mix(mix(both(details,0,7,58),cliff(details,crags),crags),relief,snow)
  material.roughnessNode=mix(bump.b.mul(.35).add(.62),float(.52),snow).sub(wet.mul(.5)).clamp(.2,1)
  const tilt=bump.rg.mul(2).sub(1).mul(economy?.6:mix(float(1),float(.55),far))
  // Rotate the detail into the slope well enough for a height field.
  material.normalNode=transformNormalToView(normalize(vec3(flat.x.sub(tilt.x),flat.y,flat.z.add(tilt.y))))
  const shade=mountainShade(terrain,true)
  const selectOutcrops=createOutcrops(scene,terrain,colors,details,shade)
  material.aoNode=shade.sky.mul(.75).add(.25).mul(shade.ambient)
  material.receivedShadowNode=Fn(([live]:[T.Node<'float'>])=>float(live).mul(shade.sun)) as unknown as typeof material.receivedShadowNode
  material.envMapIntensity=.9
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.receiveShadow=true
  mesh.renderOrder=1
  mesh.matrixAutoUpdate=false
  scene.add(mesh)

  // On integrated graphics the material can shade several mountain slopes
  // behind the nearest one. Resolve visibility with the same patch vertices
  // and portal cuts first, before sampling the ground and cliff textures.
  const depth=economy?new T.Mesh(geometry,new T.MeshBasicNodeMaterial({
    colorWrite:false,fog:false
  })):null
  if(depth){
    depth.material.positionNode=material.positionNode
    depth.material.maskNode=portalMask
    depth.material.colorNode=vec4(0,0,0,1)
    depth.frustumCulled=depth.matrixAutoUpdate=false
    depth.renderOrder=0
    scene.add(depth)
    material.depthFunc=T.EqualDepth
    material.depthWrite=false
  }

  // Height bounds per node, from the finest patches up.
  const LEVELS=Math.log2(GRID/PATCH)+1
  const bounds=Array.from({length:LEVELS},(_,l)=>new Float32Array((GRID/PATCH>>l)**2*2))
  for(let l=0;l<LEVELS;l++){
    const n=GRID/PATCH>>l
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      let lo=Infinity,hi=-Infinity
      if(!l)for(let y=0;y<=PATCH;y+=2)for(let x=0;x<=PATCH;x+=2){
        const h=terrain.heights[Math.min(GRID-1,j*PATCH+y)*GRID+Math.min(GRID-1,i*PATCH+x)]
        lo=Math.min(lo,h);hi=Math.max(hi,h)
      }else for(const [x,y] of [[0,0],[1,0],[0,1],[1,1]]){
        const k=((j*2+y)*n*2+i*2+x)*2
        lo=Math.min(lo,bounds[l-1][k]);hi=Math.max(hi,bounds[l-1][k+1])
      }
      bounds[l].set([lo,hi],(j*n+i)*2)
    }
  }
  const frustum=new T.Frustum(),matrix=new T.Matrix4(),box=new T.Box3(),eye=new T.Vector3()
  let detail=0
  let count=0,changed=false
  function visit(level:number,i:number,j:number,limit:number){
    const n=GRID/PATCH>>level,size=PATCH<<level,k=(j*n+i)*2,m=size*CELL
    const west=(i*size-GRID/2+.5)*CELL+EAST,south=(j*size-GRID/2+.5)*CELL+NORTH
    box.min.set(-west-m,bounds[level][k],south)
    box.max.set(-west,bounds[level][k+1],south+m)
    if(box.max.y<-14)return // sea floor too deep to see
    const range=box.distanceToPoint(eye)
    if(range>limit || !frustum.intersectsBox(box))return
    if(level && range<m*detail){
      // Visit the nearest quadrant first so early depth tests also work
      // within the instanced draw. Keep the original order on dedicated GPUs.
      const nearX=economy && eye.x<-west-m*.5?1:0
      const nearY=economy && eye.z>south+m*.5?1:0
      for(let y=0;y<2;y++)for(let x=0;x<2;x++)visit(level-1,i*2+(x^nearX),j*2+(y^nearY),limit)
      return
    }
    if(count===nodes.count)return
    const x=i*size,y=j*size,step=1<<level
    if(nodes.getX(count)!==x || nodes.getY(count)!==y || nodes.getZ(count)!==step){
      changed=true
      nodes.setXYZ(count,x,y,step)
    }
    count++
  }
  function select(camera:T.PerspectiveCamera,mirror=false){
    // vehicles.prepare has already updated this camera for the current pass.
    detail=mirror?1.1:economy?2.05:2.85
    eye.setFromMatrixPosition(camera.matrixWorld)
    selectOutcrops(eye)
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(matrix,camera.coordinateSystem,camera.reversedDepth)
    count=0
    changed=false
    visit(LEVELS-1,0,0,camera.far)
    const grew=count>geometry.instanceCount
    geometry.instanceCount=count
    mesh.visible=count>0
    if(depth)depth.visible=mesh.visible
    if(count && (changed || grew)){
      // A mirror, cockpit and garage can all select tiles before the GPU
      // consumes an update. The CPU's unchanged prefix can still contain
      // mirror tiles on the GPU. Send all active triples on a change.
      nodes.clearUpdateRanges()
      nodes.addUpdateRange(0,count*3)
      nodes.needsUpdate=true
    }
    return frustum
  }
  return {select,mesh,setNight(power:number){lamps.value=power*2.3},colors,details,get patches(){return count}}
}
export const quiet=mrt({normalRough:vec4(0)})
// For rain, snow and mist: leave the motion of whatever is behind them alone.
export const ghost=mrt({normalRough:vec4(0),velocity:vec4(0)})

// Ground height on the GPU, blended between the four nearest grid points.
export function heightNode(terrain:Terrain,at:T.Node<'vec2'>){
  const grid=mapUV(at as typeof world).mul(GRID).sub(.5),base=grid.floor(),f=grid.sub(base)
  const h=(x:number,y:number)=>texture(terrain.maps.height,base.add(vec2(x+.5,y+.5)).div(GRID)).level(int(0)).r
  return mix(mix(h(0,0),h(1,0),f.x),mix(h(0,1),h(1,1),f.x),f.y)
}
