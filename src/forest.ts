import * as T from 'three/webgpu'
import {fadeLength,foliage,LEAD,plantPatch,plantBatches,plantView,visiblePlants} from './foliage.ts'
import type {Terrain} from './landscape.ts'
import type {Sky} from './suns.ts'
import {coastalOpening,roadExclusion,understory} from './understory.ts'
import shapes from './trees.json' with {type:'json'}
import {CROSSINGS,road} from './road.ts'

// Each tree keeps one of eight photographed silhouettes for the whole drive.
const CHUNK=640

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
  // The urban ground mask excludes the freeway cutting. Plant broadleaves
  // explicitly on the two sidewalks, leaving the crossing decks clear.
  const streets:{x:number,z:number,size:number,turn:number}[]=[]
  for(let s=CROSSINGS[0]-715;s<CROSSINGS.at(-1)!+710;s+=13)for(const side of [-1,1]){
    if(CROSSINGS.some(at=>Math.abs(s-at)<16) || random(s,side,1)<.21)continue
    const {x,z}=road(s,side*(24+random(s,side,2)*2))
    streets.push({x,z,size:.73+random(s,side,3)*.52,turn:random(s,side,4)})
  }
  function plant(ci:number,cj:number) {
    const trees:number[]=[],looks:number[]=[],widths:number[]=[],id=ci*7919+cj*104729
    let low=Infinity,high=0
    function add(x:number,y:number,z:number,species:number,size:number,turn:number,snow:number,tint:number){
      const shape=shapes[species],scale=species===2?size*2.6:size
      const height=shape.height*scale
      trees.push(x,y-height*(species===2?.12:.255),z,height)
      widths.push(shape.half*scale*(1.035+tint*.24))
      looks.push(turn,species,snow,tint)
      low=Math.min(low,y);high=Math.max(high,y)
    }
    for(const k of order){
      const i=k%n,j=Math.floor(k/n)
      const x=(ci+(i+random(k,id,1))/n)*CHUNK,z=(cj+(j+random(k,id,2))/n)*CHUNK
      const density=terrain.sample(terrain.ground,1,x,z)
      if(density<.045 || random(k,id,3)>density*1.17)continue
      const y=terrain.height(x,z),snow=terrain.sample(terrain.ground,0,x,z)
      // A compressed ground mask alone can leave stray trunks on the pavement.
      if(y<3 || blocked(x,z,0))continue
      // Share age and species among neighbouring trees. Valleys carry
      // mature stands, with younger spruce above the snow line.
      const grove=random(Math.floor(x/56),Math.floor(z/56),11)
      const leafy=y<100 && random(k,id,4)<(grove<.19?.69:.095)
      const age=random(k,id,5),heightScale=1-Math.min(.49,Math.max(0,y-240)/700)
      const size=(leafy?.78+age*.68:.75+age*.84+grove*.4)*heightScale
      // On the headlands the treeline dips at the mouths of gullies.
      const gap=coastalOpening(x,y,z)
      add(x,y-.62,z,leafy?2:random(k,id,7)<.61?0:1,size*(1-gap*.78),random(k,id,6),snow,random(k,id,8)*.76+grove*.24)
    }
    for(const {x,z,size,turn} of streets){
      if(Math.floor(x/CHUNK)!==ci || Math.floor(z/CHUNK)!==cj)continue
      add(x,20.1,z,2,size,turn,0,.4+turn*.6)
    }
    const patch=trees.length?plantPatch(trees,looks,widths,new T.Sphere(
      new T.Vector3((ci+.5)*CHUNK,(low+high)/2+12,(cj+.5)*CHUNK),Math.hypot(CHUNK*.71+15,(high-low)/2+24)),end):null
    return {patch,x:(ci+.5)*CHUNK,z:(cj+.5)*CHUNK}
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
      const patch=chunk.patch
      if(!patch || d>=reach+LEAD)continue
      patch.count=visiblePlants(patch,d)
      patch.casts=d<140
      batch.patches.push(patch)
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
  return {update,select,setSky(sky:Sky){canopy.setSky(sky);brush.setSky(sky)}}
}
