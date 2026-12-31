import * as T from 'three/webgpu'
import {fadeLength,foliage,LEAD,plantPatch,plantBatches,type plantView,visiblePlants} from './foliage.ts'
import shapes from './understory.json' with {type:'json'}
import type {Terrain} from './landscape.ts'
import {bayWidth,isLocal,LENGTH,localStops,road,ROUTES,TUNNEL} from './road.ts'

export function coastalOpening(x:number,y:number,z:number){
  const coast=T.MathUtils.smoothstep(x,4610,4890)*(1-T.MathUtils.smoothstep(y,50,58))
  return coast*T.MathUtils.smoothstep(Math.cos(z*.0098+.5),.31,.86)
}

// Wind-pruned headlands and views over the city, alternating with sheltered
// stands. Paint soft-edged corridors along the actual road normals once, so
// streaming a grove never has to project individual plants onto the spline.
function sightlines(){
  const masks=new Uint8Array(1024*1024)
  const grid=(n:number)=>Math.round(n/16)+512
  const opening=(route:number,from:number,to:number,side:number,reach:number)=>{
    const radius=reach/32
    for(let s=from;s<=to;s+=24){
      const p=road(s,(route?8:0)+side*reach*.43,route)
      const i=grid(p.x),j=grid(p.z)
      const r=radius*(.95+.075*Math.sin(s*.049))
      for(let b=-Math.floor(r);b<=r;b++)for(let a=-Math.floor(r);a<=r;a++){
        const k=i+a+(j+b)*1024
        const shade=1-T.MathUtils.smoothstep((a*a+b*b)/(r*r),.33,1)
        masks[k]=Math.max(masks[k],Math.round(shade*255))
      }
    }
  }
  // Pacific headlands, then the island's outer face and lighthouse road.
  for(const [from,to] of [[-235,460],[730,1240],[1510,2530],[2820,3430]])opening(0,from,to,1,192)
  opening(4,1520,3230,1,200)
  opening(1,5850,6530,1,220)
  opening(1,7000,8400,1,280)
  opening(1,8800,9630,1,208)
  opening(9,6310,7710,1,242)
  opening(9,6680,7100,-1,86)
  // River valley, south-facing cliff, Alpine saddle and north shore.
  opening(7,21020,21980,1,220)
  // Keep the rock gallery's light wells open and crowns out of its rafters.
  opening(8,24650,24880,-1,66)
  opening(8,24650,24880,1,66)
  opening(0,22320,23760,-1,230)
  opening(0,24030,25370,-1,265)
  opening(3,22880,23330,-1,170)
  opening(3,24000,25180,-1,275)
  opening(3,24320,24640,1,124)
  opening(0,27240,27800,-1,140)
  opening(0,28400,29120,-1,144)
  return (x:number,y:number,z:number)=>{
    const gap=(masks[grid(x)+grid(z)*1024]??0)/255
    return gap===1?1:Math.max(gap,coastalOpening(x,y,z))
  }
}

// Include the alternate roads. A verge on one alignment may sit on top of
// another road near a merge. Each sparse grid bucket stores nearby samples.
let clearance:ReturnType<typeof buildRoadExclusion>|undefined
export function roadExclusion(){
  return clearance??=buildRoadExclusion()
}
function buildRoadExclusion(){
  const cells=new Map<number,number[]>()
  const key=(x:number,z:number)=>Math.floor(x/32)+Math.floor(z/32)*1024
  const protect=(p:{x:number,z:number},radius:number)=>{
    const center=key(p.x,p.z)
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const id=center+i+j*1024
      let bucket=cells.get(id)
      if(!bucket)cells.set(id,bucket=[])
      bucket.push(p.x,p.z,radius)
    }
  }
  for(const [route,{from,to}] of [{from:0,to:LENGTH},...ROUTES].entries()){
    // Quay streets cover as much as four metres per mainline station.
    const stride=isLocal(route)?2:4
    for(let s=from;s<to;s+=stride){
      if(!route && s>TUNNEL[0]+38 && s<TUNNEL[1]-38)continue
      const extra=bayWidth(s,route)*.5
      protect(road(s,route?8.2+extra:0,route),route?9.7+extra:17.8)
    }
  }
  for(const {s,route} of localStops)if(route!==12){
    const at=s+12/road(s,8,route).scale
    for(let d=-4;d>=-48;d-=4)protect(road(at,d,route),11.5)
  }
  const blocked=(x:number,z:number,radius:number)=>{
    const samples=cells.get(key(x,z))
    if(!samples)return false
    for(let i=0;i<samples.length;i+=3){
      const dx=x-samples[i],dz=z-samples[i+1],r=samples[i+2]+radius
      if(dx*dx+dz*dz<r*r)return true
    }
    return false
  }
  return Object.assign(blocked,{opening:sightlines()})
}

const span=144
export function brushRange(economy:boolean){
  const margin=span*.71+fadeLength.understory/2,near=42+margin,reach=(economy?210:325)+margin
  // Inverse smoothstep distributes the individual fades like the old patch counts.
  return {reach,end:(rank:number)=>near+(reach-near)*(.5-Math.sin(Math.asin(2*rank-1)/3))}
}

// Stream small patches independently of the mature forest. The tree layer
// reaches the skyline, but no individual blades are drawn a kilometre away.
export async function understory(scene:T.Object3D,terrain:Terrain,economy:boolean,blocked:ReturnType<typeof roadExclusion>,view:ReturnType<typeof plantView>){
  const {mat,setSky}=await foliage(terrain,'understory',shapes.length,view)
  const batch=plantBatches(scene,mat)
  const {reach,end}=brushRange(economy)
  function plant(i:number,j:number){
    let seed=(Math.imul(i,78197)^Math.imul(j,26183)^12379)>>>0
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    const trees:number[]=[],looks:number[]=[],widths:number[]=[]
    let low=Infinity,high=-Infinity
    const count=economy?860:1560
    for(let k=0;k<count;k++){
      const x=(i+rand())*span,z=(j+rand())*span
      const y=terrain.height(x,z)
      if(y<2.6 || y>615 || terrain.sample(terrain.extra,0,x,z)>.45)continue
      const stone=terrain.sample(terrain.ground,2,x,z),forest=terrain.sample(terrain.ground,1,x,z)
      if(stone>.92 || rand()>.5+forest*.45)continue
      const snow=terrain.sample(terrain.ground,0,x,z)
      const gap=blocked.opening(x,y,z)
      const stand=rand()<(.16+.45*forest)*(1-gap*.94)
      if(!stand && snow>.6)continue
      const species=stand?(rand()<.53?0:1):rand()<.34*(1-gap)?2:rand()<.32?3:rand()<.58?4:5
      const young=species===2
      const height=stand?(4+rand()**1.7*(forest*23+7))*(1-Math.max(0,y-260)*.0013)*(1-.93*gap)
        :young?1.6+rand()*3.3:species===3?.64+rand()*.88:.44+rand()*.54
      // Young open-grown firs spread low. Give the taller ones competing
      // for light in a stand a narrower crown.
      const spread=stand?.86-.31*T.MathUtils.smoothstep(height,7,24):1
      const width=height*shapes[species].half/shapes[species].height*spread
      if(blocked(x,z,width+1.6))continue
      const bunch=stand?1:young?2:3
      for(let n=0;n<bunch;n++){
        const dx=n?(rand()-.5)*2.2:0,dz=n?(rand()-.5)*2.2:0
        const base=terrain.height(x+dx,z+dz),scale=n?.57+rand()*.52:1
        trees.push(x+dx,base-.095*height-.12,z+dz,height*scale)
        looks.push(rand(),species,snow,rand())
        widths.push(width*scale)
        low=Math.min(low,base);high=Math.max(high,base)
      }
    }
    // Small grasses and ferns grow on verges below mature tree clearance.
    for(let k=0;k<(economy?1400:3600);k++){
      const x=(i+rand())*span,z=(j+rand())*span
      if(!blocked(x,z,11) || blocked(x,z,1.9))continue
      const y=terrain.height(x,z)
      if(y<3 || y>290 || terrain.sample(terrain.extra,0,x,z)>.32 || terrain.sample(terrain.ground,2,x,z)>.77)continue
      const species=rand()<.62?4:5
      for(let n=0;n<4;n++){
        const a=x+rand()*1.5-.75,b=z+rand()*1.5-.75,h=.36+rand()*.66
        trees.push(a,terrain.height(a,b)-.1,b,h)
        widths.push(h*shapes[species].half/shapes[species].height)
        looks.push(rand(),species,0,rand())
      }
      low=Math.min(low,y);high=Math.max(high,y)
    }
    if(!trees.length)return null
    const bounds=new T.Sphere(new T.Vector3((i+.5)*span,(low+high)/2+12,(j+.5)*span),Math.hypot(span*.72+11,(high-low)/2+22))
    return plantPatch(trees,looks,widths,bounds,end)
  }
  const patches=new Map<number,ReturnType<typeof plant>>()
  function update(x:number,z:number,jump:boolean){
    batch.patches.length=0
    const a=Math.floor(x/span),b=Math.floor(z/span),limit=Math.ceil((reach+LEAD)/span)+1
    const wanted:number[][]=[]
    for(let i=a-limit;i<=a+limit;i++)for(let j=b-limit;j<=b+limit;j++){
      const d=Math.hypot((i+.5)*span-x,(j+.5)*span-z)
      if(d<reach+span*.71+LEAD && !patches.has(i+j*1024))wanted.push([i,j,d])
    }
    if(!jump)wanted.sort((u,v)=>u[2]-v[2])
    for(const [i,j] of jump?wanted:wanted.slice(0,1))patches.set(i+j*1024,plant(i,j))
    for(const [key,patch] of patches){
      const j=Math.round(key/1024),i=key-1024*j
      const d=Math.hypot((i+.5)*span-x,(j+.5)*span-z)-span*.71
      if(d>reach+span)patches.delete(key)
      else if(patch && d<reach+LEAD){
        patch.casts=d<115
        patch.count=visiblePlants(patch,d)
        batch.patches.push(patch)
      }
    }
    return !jump && wanted.length>1
  }
  return {update,setSky,select:batch.select}
}
