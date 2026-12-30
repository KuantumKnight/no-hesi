import * as T from 'three/webgpu'
import {atan,attribute,cameraPosition,floor,Fn,fract,mix,normalize,positionGeometry,smoothstep,texture,transformNormalToView,uniform,varying,vec2,vec3} from 'three/tsl'
import {mountainShade,quiet,type Terrain} from './landscape.ts'
import shapes from './trees.json' with {type:'json'}

// Every tree is one upright card showing a photographed tree from the nearest
// of eight sides. Chunks are planted as the player approaches.
const CHUNK=896,SPACING=9.6
const random=(a:number,b:number,c:number)=>{
  let h=Math.imul(a^0x9e3779b9,0x85ebca6b)^Math.imul(b+0x632be5ab,0xc2b2ae35)^Math.imul(c+7,0x27d4eb2f)
  h=Math.imul(h^h>>>15,0x2c1b3c6d);h=Math.imul(h^h>>>12,0x297a2d39)
  return ((h^h>>>15)>>>0)/4294967296
}
export async function createForest(scene:T.Object3D,terrain:Terrain,economy:boolean){
  const loader=new T.TextureLoader()
  const [color,normal]=await Promise.all(['tree-color','tree-normal'].map(async id=>{
    const map=await loader.loadAsync('/map/'+id+'.webp')
    map.flipY=false
    map.anisotropy=4
    return map
  }))
  color.colorSpace=T.SRGBColorSpace
  const card=new Float32Array([-1,0,0, 1,0,0, 1,1,0, -1,1,0]),index=[0,1,2,0,2,3]
  const material=new T.MeshStandardNodeMaterial({side:T.DoubleSide,roughness:.86,alphaTest:.42})
  const tree=attribute('tree','vec4'),look=attribute('look','vec4') // turn, species, snow, tint
  const glow=uniform(.16)
  const base=tree.xyz,toCamera=normalize(cameraPosition.xz.sub(base.xz)).toVar()
  const right=vec3(toCamera.y,0,toCamera.x.negate())
  const half=look.y.lessThan(.5).select(shapes[0].half,look.y.lessThan(1.5).select(shapes[1].half,shapes[2].half*2.6))
  const tall=look.y.lessThan(.5).select(shapes[0].height,look.y.lessThan(1.5).select(shapes[1].height,shapes[2].height*2.6))
  // Sink the bare lower trunk into the ground, as in a dense stand.
  const sunk=look.y.lessThan(1.5).select(.24,.1)
  material.positionNode=base.add(right.mul(positionGeometry.x.mul(half).mul(tree.w)))
    .add(vec3(0,1,0).mul(positionGeometry.y.sub(sunk).mul(tall).mul(tree.w)))
  const frame=varying(floor(fract(atan(toCamera.x,toCamera.y).div(Math.PI*2).add(look.x)).mul(8)).add(.02))
  const kind=varying(look)
  const cell=vec2(floor(frame).add(positionGeometry.x.mul(.5).add(.5).mul(.98).add(.01)).div(8),
    floor(kind.y.add(.5)).add(positionGeometry.y.oneMinus().mul(.985).add(.008)).div(shapes.length))
  const leaf=texture(color,cell),facing=texture(normal,cell).rgb.mul(2).sub(1)
  const snow=smoothstep(.05,.62,facing.y.add(positionGeometry.y.mul(.2)).add(kind.z.sub(1).mul(.9))).mul(smoothstep(.1,.5,kind.z))
  const tint=mix(vec3(.62,.8,.52),vec3(1.02,1.05,.72),kind.w)
  // Crowns are darker inside and near the ground.
  const depth=positionGeometry.y.mul(.5).add(.55)
  const shade=mountainShade(terrain)
  material.colorNode=mix(leaf.rgb.mul(tint).mul(depth),vec3(.9,.94,1),snow)
  material.opacityNode=leaf.a
  const side=varying(right),out=varying(vec3(toCamera.x,0,toCamera.y))
  const bent=side.mul(facing.x.negate()).add(vec3(0,1,0).mul(facing.y.mul(.8).add(.35))).add(out.mul(facing.z.mul(.7).add(.2)))
  material.normalNode=transformNormalToView(normalize(bent))
  material.aoNode=shade.sky.mul(depth)
  // The card that casts a shadow faces the sun and would cut this one in half.
  material.receivedShadowNode=Fn(()=>shade.sun) as unknown as typeof material.receivedShadowNode
  // Sunlight glows through needles and leaves seen against the light.
  material.emissiveNode=leaf.rgb.mul(tint).mul(snow.oneMinus()).mul(shade.sun).mul(depth).mul(glow)
  material.mrtNode=quiet

  interface Chunk {mesh:T.Mesh|null,x:number,z:number,total:number}
  const chunks=new Map<string,Chunk>()
  function plant(ci:number,cj:number):Chunk {
    const trees:number[]=[],looks:number[]=[],n=Math.floor(CHUNK/SPACING)
    const order=Array.from({length:n*n},(_,i)=>i).sort((a,b)=>random(a,ci,cj)-random(b,ci,cj))
    let low=Infinity,high=0
    for(const k of order){
      const i=k%n,j=Math.floor(k/n),id=ci*7919+cj*104729
      const x=(ci+(i+random(k,id,1))/n)*CHUNK,z=(cj+(j+random(k,id,2))/n)*CHUNK
      const density=terrain.sample(terrain.ground,1,x,z),urban=terrain.sample(terrain.extra,0,x,z)
      if(random(k,id,3)>density*.97)continue
      const y=terrain.height(x,z),snow=terrain.sample(terrain.ground,0,x,z)
      // Broadleaf trees keep to low ground, spruce to the heights.
      const leafy=y<75 && random(k,id,4)<.32+urban
      const size=(leafy?.8+.5*random(k,id,5):.62+.62*random(k,id,5))*(1-Math.min(.42,Math.max(0,y-330)/700))
      trees.push(x,y-.3,z,size)
      looks.push(random(k,id,6),leafy?2:random(k,id,7)<.6?0:1,snow,random(k,id,8))
      low=Math.min(low,y);high=Math.max(high,y)
    }
    const chunk:Chunk={mesh:null,x:(ci+.5)*CHUNK,z:(cj+.5)*CHUNK,total:trees.length/4}
    if(!chunk.total)return chunk
    const g=new T.InstancedBufferGeometry()
    g.setAttribute('position',new T.BufferAttribute(card,3))
    g.setAttribute('normal',new T.BufferAttribute(new Float32Array(12).map((_,i)=>i%3===2?1:0),3))
    g.setIndex(index)
    g.setAttribute('tree',new T.InstancedBufferAttribute(new Float32Array(trees),4))
    g.setAttribute('look',new T.InstancedBufferAttribute(new Float32Array(looks),4))
    g.boundingSphere=new T.Sphere(new T.Vector3(chunk.x,(low+high)/2+8,chunk.z),Math.hypot(CHUNK*.72,(high-low)/2+20))
    const mesh=chunk.mesh=new T.Mesh(g,material)
    mesh.matrixAutoUpdate=false
    mesh.receiveShadow=true
    mesh.castShadow=true
    scene.add(mesh)
    return chunk
  }
  const reach=economy?1900:3400,full=economy?330:620
  function update(x:number,z:number,budget=1){
    const ci=Math.floor(x/CHUNK),cj=Math.floor(z/CHUNK),span=Math.ceil(reach/CHUNK)
    const wanted:[number,number,number][]=[]
    for(let j=cj-span;j<=cj+span;j++)for(let i=ci-span;i<=ci+span;i++){
      if(chunks.has(i+','+j))continue
      const d=Math.hypot((i+.5)*CHUNK-x,(j+.5)*CHUNK-z)
      if(d<reach+CHUNK*.7)wanted.push([d,i,j])
    }
    wanted.sort((a,b)=>a[0]-b[0])
    for(const [,i,j] of wanted.slice(0,budget))chunks.set(i+','+j,plant(i,j))
    for(const [key,chunk] of chunks){
      const d=Math.max(Math.abs(chunk.x-x),Math.abs(chunk.z-z))-CHUNK/2
      if(d>reach+CHUNK*1.6){
        if(chunk.mesh){scene.remove(chunk.mesh);chunk.mesh.geometry.dispose()}
        chunks.delete(key)
        continue
      }
      if(!chunk.mesh)continue
      chunk.mesh.visible=d<reach
      // Thin out distant stands. Trees are shuffled, so any prefix is even.
      const share=d<full?1:Math.max(economy?.1:.2,.62-(d-full)/reach*.6)
      ;(chunk.mesh.geometry as T.InstancedBufferGeometry).instanceCount=Math.ceil(chunk.total*share)
      if(d<140)chunk.mesh.layers.enable(2)
      else chunk.mesh.layers.disable(2)
    }
    return wanted.length<=budget
  }
  return {update,setGlow(value:number){glow.value=value}}
}
