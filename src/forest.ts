import * as T from 'three/webgpu'
import {fadeLength,foliage,LEAD,plantPatch,plantBatches,plantView,splitGrove,visiblePlants} from './foliage.ts'
import {STREETS,type Terrain} from './landscape.ts'
import type {Sky} from './suns.ts'
import {roadExclusion,understory} from './understory.ts'
import shapes from './trees.json' with {type:'json'}
import {CROSSINGS,LENGTH,road,ROUTES} from './road.ts'
import {avenueTrees} from './metroClearance.ts'

// Each tree keeps one of eight photographed silhouettes for the whole drive.
const CHUNK=640,GROWN=[1,1,2.6,2.5,3]

// Invert the original thinning curve once at planting. Allow for the average
// distance from a tile edge to its trees, then stagger the last skyline trees.
export function treeRange(economy:boolean){
  const reach=economy?1900:3400,full=(economy?125:235)+CHUNK*.5+fadeLength.tree/2
  const spread=(economy?385:525)/1.5,skyline=economy?.043:.056
  return {reach,end:(rank:number)=>rank<skyline?reach-180*rank/skyline:
    Math.min(reach-180,full+spread*Math.sqrt(1/rank-1))}
}
const random=(a:number,b:number,c:number)=>{
  let h=Math.imul(a^0x9e3779b9,0x85ebca6b)^Math.imul(b+0x632be5ab,0xc2b2ae35)^Math.imul(c+7,0x27d4eb2f)
  h=Math.imul(h^h>>>15,0x2c1b3c6d);h=Math.imul(h^h>>>12,0x297a2d39)
  return ((h^h>>>15)>>>0)/4294967296
}
export async function createForest(scene:T.Object3D,terrain:Terrain,economy:boolean){
  const blocked=roadExclusion(),view=plantView(),previous=new T.Vector3(Infinity,0,0)
  const {reach,end}=treeRange(economy)
  const [canopy,brush]=await Promise.all([foliage(terrain,'tree',shapes.length,view),understory(scene,terrain,economy,blocked,view)])
  const batch=plantBatches(scene,canopy.mat)
  const chunks=new Map<number,ReturnType<typeof plant>>()
  // Reuse one Fisher-Yates permutation. Thinning any prefix keeps an even
  // spatial distribution without sorting thousands of points per chunk.
  const n=economy?94:127
  const order=Uint16Array.from({length:n*n},(_,i)=>i)
  for(let i=order.length-1;i>0;i--){
    const j=Math.floor(random(i,n,13)*(i+1)),v=order[i]
    order[i]=order[j];order[j]=v
  }
  // Hedges and groves along the open road, and trees along the city streets.
  type Extra=[number,number,number,number,number] // x z species size bush
  const extras=new Map<string,Extra[]>()
  function scatter(x:number,z:number,species:number,size:number,bush=0){
    const key=Math.floor(x/CHUNK)+','+Math.floor(z/CHUNK)
    if(!extras.has(key))extras.set(key,[])
    extras.get(key)!.push([x,z,species,size,bush])
  }
  const free=(x:number,z:number)=>terrain.sample(terrain.ground,3,x,z)>.5
  for(let route=0;route<=ROUTES.length;route++){
    const from=route?ROUTES[route-1].from:0,to=route?ROUTES[route-1].to:LENGTH
    for(let s=from;s<to;s+=5)for(const side of [-1,1]){
      const k=Math.round(s*2)+side,grove=Math.sin(s*.011+side*2+route)+Math.sin(s*.0043+side)+Math.sin(s*.029)*.5
      const bush=random(k,route,11)<.62,chance=bush?.2+grove*.2:.05+Math.max(0,grove)*.3
      if(random(k,route,12)>chance)continue
      const d=(route?8.2:0)+side*((route?16:24)+random(k,route,13)**1.6*(bush?26:60)),p=road(s,d,route),x=p.x,z=p.z,y=terrain.height(x,z)
      if(!free(x,z) || y<3 || terrain.sample(terrain.extra,0,x,z)>.25 || terrain.sample(terrain.extra,2,x,z)>.3 ||
        terrain.sample(terrain.ground,0,x,z)>.4 || terrain.sample(terrain.ground,2,x,z)>.55 || y>p.y+22)continue
      const species=2+Math.floor(random(k,route,14)*3)
      scatter(x,z,species,bush?.2+.2*random(k,route,15):.75+.55*random(k,route,15),bush?1:0)
    }
  }
  for(let i=8;i<37;i++)for(let j=-9;j<14;j++)for(let q=0;q<22;q++){
    const long=q<12,t=long?(q%6-2.5)*13:(q%5-2)*13,edge=(q%2?1:-1)
    const a=i*STREETS.x+(long?t:edge*(STREETS.x/2-9.6)),b=j*STREETS.z+(long?(q<6?1:-1)*(STREETS.z/2-9.6):t)
    const x=-(300+a*STREETS.cos-b*STREETS.sin),z=-300+a*STREETS.sin+b*STREETS.cos
    if(z<-1100 || terrain.sample(terrain.extra,0,x,z)<.9 || random(q,i,j)<.22 || terrain.height(x,z)<14)continue
    if([[0,0],[22,0],[-22,0],[0,22],[0,-22]].some(([u,v])=>!free(x+u,z+v)))continue
    scatter(x,z,2+(i*3+j*5&1),.55+random(q,i+99,j)*.35)
  }

  // The urban ground mask excludes the freeway cutting. Plant broadleaves
  // explicitly on the two sidewalks, leaving the crossing decks clear.
  const streets:{x:number,y:number,z:number,size:number,turn:number,species:number}[]=[]
  for(let s=CROSSINGS[0]-715;s<CROSSINGS.at(-1)!+710;s+=13)for(const side of [-1,1]){
    if(CROSSINGS.some(at=>Math.abs(s-at)<16) || random(s,side,1)<.21)continue
    const {x,z}=road(s,side*(24+random(s,side,2)*2))
    if(blocked(x,z,4))continue
    const turn=random(s,side,4)
    streets.push({x,y:20.1,z,size:.73+random(s,side,3)*.52,turn,species:2+Math.floor(turn*3)})
  }
  for(const {s,x,y,z} of avenueTrees()){
    // The island tree scan is rooted in the middle of all eight views.
    // The smaller broadleaf has a leaning trunk. Only its front and back
    // views stay inside a metre-wide bed as its card faces the camera.
    const turn=random(s,10,4),leaning=random(s,10,5)<.28
    streets.push({x,y,z,size:.39+random(s,10,3)*.14,
      turn:leaning?(turn<.5?0:.5):turn,species:leaning?2:3})
  }
  function plant(ci:number,cj:number) {
    const trees:number[]=[],looks:number[]=[],widths:number[]=[],id=ci*7919+cj*104729
    let low=Infinity,high=0
    function add(x:number,y:number,z:number,species:number,size:number,turn:number,snow:number,tint:number){
      const shape=shapes[species],scale=size*GROWN[species]
      const height=shape.height*scale
      trees.push(x,y-height*(species>=2?.12:.255),z,height)
      widths.push(shape.half*scale*(1.035+tint*.24))
      looks.push(turn,species,snow,tint)
      low=Math.min(low,y);high=Math.max(high,y)
    }
    for(const [k,[x,z,species,size,bush]] of (extras.get(ci+','+cj)??[]).entries()){
      if(blocked(x,z,bush?1:3))continue
      const y=terrain.height(x,z)
      const gap=blocked.opening(x,y,z)
      if(!bush && gap>.68)continue
      add(x,y,z,species,size*(1-gap*.76),random(k,ci,cj),terrain.sample(terrain.ground,0,x,z),random(k,cj,ci))
    }
    for(const k of order){
      const i=k%n,j=Math.floor(k/n)
      const x=(ci+(i+random(k,id,1))/n)*CHUNK,z=(cj+(j+random(k,id,2))/n)*CHUNK
      const density=terrain.sample(terrain.ground,1,x,z)
      if(density<.045 || random(k,id,3)>density*1.17)continue
      const y=terrain.height(x,z),snow=terrain.sample(terrain.ground,0,x,z)
      // A compressed ground mask alone can leave stray trunks on the pavement.
      if(y<3 || !free(x,z) || blocked(x,z,2.5))continue
      const gap=blocked.opening(x,y,z)
      if(gap>.6 && random(k,id,10)<gap)continue
      // Share age and species among neighbouring trees. Valleys carry
      // mature stands, with younger spruce above the snow line.
      const grove=random(Math.floor(x/56),Math.floor(z/56),11)
      const leafy=y<100 && random(k,id,4)<(grove<.19?.69:.095)
      const age=random(k,id,5),heightScale=1-Math.min(.49,Math.max(0,y-240)/700)
      const size=(leafy?.78+age*.68:.75+age*.84+grove*.4)*heightScale
      // On the headlands the treeline dips at the mouths of gullies.
      add(x,y-.62,z,leafy?2+Math.floor(random(k,id,9)*3):random(k,id,7)<.61?0:1,size*(1-gap*.78),random(k,id,6),snow,random(k,id,8)*.76+grove*.24)
    }
    for(const {x,y,z,size,turn,species} of streets){
      if(Math.floor(x/CHUNK)!==ci || Math.floor(z/CHUNK)!==cj)continue
      add(x,y,z,species,size,turn,0,.4+turn*.6)
    }
    const patch=trees.length?plantPatch(trees,looks,widths,new T.Sphere(
      new T.Vector3((ci+.5)*CHUNK,(low+high)/2+12,(cj+.5)*CHUNK),Math.hypot(CHUNK*.71+15,(high-low)/2+24)),end):null
    return {groves:patch?splitGrove(patch,ci*CHUNK,cj*CHUNK,CHUNK):[],x:(ci+.5)*CHUNK,z:(cj+.5)*CHUNK}
  }
  let lastX=Infinity,lastZ=Infinity,refresh=false,pending=true
  function update(x:number,z:number,jump=false){
    view.value.x=x;view.value.y=z
    refresh=false
    if(!pending && (x-lastX)**2+(z-lastZ)**2<9)return
    lastX=x;lastZ=z
    const pendingBrush=brush.update(x,z,jump)
    batch.patches.length=0
    const ci=Math.floor(x/CHUNK),cj=Math.floor(z/CHUNK),span=Math.ceil((reach+LEAD)/CHUNK)
    const wanted:[number,number,number][]=[]
    for(let j=cj-span;j<=cj+span;j++)for(let i=ci-span;i<=ci+span;i++){
      if(chunks.has(i+j*1024))continue
      const d=Math.hypot((i+.5)*CHUNK-x,(j+.5)*CHUNK-z)
      if(d<reach+CHUNK*.71+LEAD)wanted.push([d,i,j])
    }
    // Finish both layers on a location jump. During a drive only the leading edge streams.
    if(!jump)wanted.sort((a,b)=>a[0]-b[0])
    for(const [,i,j] of jump?wanted:wanted.slice(0,1))chunks.set(i+j*1024,plant(i,j))
    for(const [key,chunk] of chunks){
      const d=Math.hypot(Math.max(0,Math.abs(chunk.x-x)-CHUNK/2),Math.max(0,Math.abs(chunk.z-z)-CHUNK/2))
      if(d>reach+CHUNK*1.6){chunks.delete(key);continue}
      if(d>=reach+LEAD)continue
      for(const patch of chunk.groves){
        const {center,radius}=patch.bounds
        const nearest=Math.max(d,Math.sqrt((center.x-x)**2+(center.z-z)**2)-radius)
        patch.count=visiblePlants(patch,nearest)
        patch.casts=d<140 && nearest<230
        if(patch.count)batch.patches.push(patch)
      }
    }
    const streaming=(!jump && wanted.length>1) || pendingBrush
    refresh=jump || (pending && !streaming)
    pending=streaming
  }
  function select(camera:T.PerspectiveCamera,mirror=false){
    if(!mirror){
      if(previous.distanceToSquared(camera.position)>60*60)previous.copy(camera.position)
      view.value.z=previous.x;view.value.w=previous.z
      previous.copy(camera.position)
    }
    batch.select(camera,mirror,refresh)
    brush.select(camera,mirror,refresh)
  }
  // Called once after the final building footprints and lamps are known,
  // before the first streamed patches are assembled.
  function addPlantings(plants:readonly {x:number,y:number,z:number,size:number}[]){
    for(const {x,y,z,size} of plants)
      streets.push({x,y,z,size,turn:random(x,z,81),species:3})
  }
  return {update,select,addPlantings,setSky(sky:Sky,rain=0){canopy.setSky(sky,rain);brush.setSky(sky,rain)}}
}
