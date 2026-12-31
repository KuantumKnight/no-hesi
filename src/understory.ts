import * as T from 'three/webgpu'
import {fadeLength,foliage,LEAD,plantPatch,plantBatches,type plantView,visiblePlants} from './foliage.ts'
import shapes from './understory.json' with {type:'json'}
import type {Terrain} from './landscape.ts'
import {LENGTH,road,ROUTES,TUNNEL} from './road.ts'

export function coastalOpening(x:number,y:number,z:number){
  const coast=T.MathUtils.smoothstep(x,4610,4890)*(1-T.MathUtils.smoothstep(y,50,58))
  return coast*T.MathUtils.smoothstep(Math.cos(z*.0098+.5),.31,.86)
}

// Include the alternate roads. A verge on one alignment may sit on top of
// another road near a merge. Each sparse grid bucket stores nearby samples.
export function roadExclusion(){
  const cells=new Map<number,number[]>()
  const key=(x:number,z:number)=>Math.floor(x/32)+Math.floor(z/32)*1024
  for(const [route,{from,to}] of [{from:0,to:LENGTH},...ROUTES].entries()){
    for(let s=from;s<to;s+=4){
      if(!route && s>TUNNEL[0]+38 && s<TUNNEL[1]-38)continue
      const p=road(s,route?8.2:0,route),center=key(p.x,p.z)
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        const id=center+i+j*1024
        let bucket=cells.get(id)
        if(!bucket)cells.set(id,bucket=[])
        bucket.push(p.x,p.z,route?9.7:17.8)
      }
    }
  }
  return (x:number,z:number,radius:number)=>{
    const samples=cells.get(key(x,z))
    if(!samples)return false
    for(let i=0;i<samples.length;i+=3){
      const dx=x-samples[i],dz=z-samples[i+1],r=samples[i+2]+radius
      if(dx*dx+dz*dz<r*r)return true
    }
    return false
  }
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
      const stand=rand()<.16+.45*forest
      if(!stand && snow>.6)continue
      const species=stand?(rand()<.53?0:1):rand()<.34?2:rand()<.32?3:rand()<.58?4:5
      const young=species===2
      const height=stand?(4+rand()**1.7*(forest*23+7))*(1-Math.max(0,y-260)*.0013)*(1-.78*coastalOpening(x,y,z))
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
