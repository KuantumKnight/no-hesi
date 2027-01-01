import * as T from 'three/webgpu'
import {attribute,cameraPosition,cameraProjectionMatrix,floor,Fn,fract,int,mix,normalize,positionGeometry,positionPrevious,smoothstep,texture,uniform,varying,vec2,vec3,vec4} from 'three/tsl'
import {mapUV,quiet,type Terrain} from './landscape.ts'
import {SUNS,type Sky} from './suns.ts'

// The streaming list can lag the player by one 3 m update and a 10 m upload.
export const LEAD=24,fadeLength={tree:110,understory:56}

// Keep the car's range origin separate from the main camera's previous eye.
// A mirror or shadow pass must not move the fade bands or advance history.
export const plantView=()=>uniform(new T.Vector4())

// Trees need two-sided, diffuse leaf lighting. Fetch the baked sky and
// sunlight at the trunk once per vertex instead of per overlapping pixel.
export async function foliage(terrain:Terrain,atlas:keyof typeof fadeLength,rows:number,view:ReturnType<typeof plantView>){
  const loader=new T.TextureLoader()
  const [color,normal]=await Promise.all(['color','normal'].map(async channel=>{
    const map=await loader.loadAsync('/map/'+atlas+'-'+channel+'.webp')
    map.flipY=false
    map.anisotropy=2
    return map
  }))
  color.colorSpace=T.SRGBColorSpace
  const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide,alphaTest:.32})
  const tree=attribute('tree','vec4'),look=attribute('look','vec4'),width=attribute('halfWidth','float')
  const sun=uniform(new T.Vector3()),direct=uniform(new T.Vector3()),ambient=uniform(new T.Vector3())
  const base=tree.xyz
  // Directional shadows have parallel rays. Turning cards toward the moving
  // shadow camera would swing shadows across the road as the car passes.
  const orthographic=cameraProjectionMatrix.mul(vec4(0,0,0,1)).w.greaterThan(.5)
  const toCamera=normalize(orthographic.select(sun.xz,cameraPosition.xz.sub(base.xz))).toVar()
  const right=vec3(toCamera.y,0,toCamera.x.negate())
  const distance=base.xz.distance(view.xy)
  const cover=smoothstep(0,fadeLength[atlas],look.x.sub(distance))
  mat.positionNode=Fn(()=>{
    // Fully faded cards may still be in the cached batch. Collapse them before rasterization.
    const offset=positionGeometry.x.mul(width).mul(cover.greaterThan(0).select(1,0))
    const stem=base.add(vec3(0,1,0).mul(positionGeometry.y.mul(tree.w)))
    const prior=normalize(view.zw.sub(base.xz))
    positionPrevious.assign(stem.add(vec3(prior.y,0,prior.x.negate()).mul(offset)))
    return stem.add(right.mul(offset))
  })()
  // The atlas tile belongs to the plant, so passing it never changes its branches.
  const row=floor(look.y.div(8)),column=look.y.sub(row.mul(8))
  const kind=varying(vec4(cover,row,look.z,look.w))
  const cell=varying(vec2(column.add(positionGeometry.x.mul(.49).add(.5)).div(8),
    row.add(positionGeometry.y.oneMinus().mul(.985).add(.008)).div(rows)))
  const leaf=texture(color,cell),facing=texture(normal,cell).rgb.mul(2).sub(1)
  const channel=uniform(new T.Vector3())
  const light=texture(terrain.maps.light,mapUV(base.xz)).level(int(0))
  const exposed=varying(light.rgb.dot(channel)),sky=varying(light.r)
  const sunLocal=varying(vec3(right.dot(sun),sun.y,toCamera.dot(sun.xz)))
  const snow=smoothstep(.06,.58,facing.y.add(positionGeometry.y.mul(.21)).add(kind.z.sub(1).mul(.93))).mul(smoothstep(.1,.55,kind.z))
  const green=mix(vec3(.48,.8,1.04),vec3(1.08,1.15,.93),kind.w)
  const tint=atlas==='tree'?green:mix(green,vec3(1.24,1.14,.92),smoothstep(3.4,4,kind.y).mul(smoothstep(4,4.6,kind.y).oneMinus()))
  // The lower branches are shaded by neighbouring trees. Upper branches
  // see more skylight, especially near the outer edges of the crown.
  const top=positionGeometry.y
  const depth=top.mul(top).mul(.78).add(positionGeometry.x.abs().mul(.23)).add(.39)
  // Diffuse reflection plus a softer transmitted component on backlit sprays.
  // Keep the shaded side of the crown visible even when each individual
  // twig occupies less than a pixel in the atlas mip levels.
  const crown=vec3(positionGeometry.x.mul(1.85),top.sub(.55).mul(1.75),.43)
  const dot=normalize(facing.mul(1.16).add(crown)).dot(sunLocal)
  const sunlit=dot.max(0).mul(1.54).add(dot.negate().max(0).mul(.32)).add(.075)
  const lighting=ambient.mul(sky.mul(.65).add(.35)).add(direct.mul(exposed.mul(sunlit)))
  const albedo=mix(leaf.rgb.mul(tint),vec3(.78,.84,.94),snow)
  // Stagger the cutout in plant space. A solid crown would otherwise vanish
  // all at once when its opacity crosses the depth-writing alpha threshold.
  const spot=floor(positionGeometry.xy.mul(vec2(24,96)))
  const gate=fract(fract(spot.dot(vec2(.06711056,.00583715))).mul(52.982)).mul(.8)
  const alpha=leaf.a.mul(smoothstep(gate,gate.add(.2),kind.x))
  mat.colorNode=vec4(albedo.mul(depth).mul(lighting),alpha)
  // Resolve fine twigs into the available MSAA samples. Center Three's
  // derivative ramp on the old cutout instead of shrinking each silhouette.
  mat.alphaToCoverage=true
  mat.alphaTestNode=Fn(builder=>builder.renderer.currentSamples>1?
    alpha.fwidth().min(.5).mul(-.5).add(.32):T.TSL.float(.32))()
  mat.mrtNode=quiet
  function setSky(s:Sky,rain=0){
    sun.value.set(...SUNS[s])
    channel.value.set(s==='night'?1:0,s==='day'?1:0,s==='sunset'?1:0)
    if(s==='day'){
      direct.value.set(1.49,1.33,1.04)
      ambient.value.set(.29,.395,.53)
    }else if(s==='sunset'){
      direct.value.set(1.31,.55,.19)
      ambient.value.set(.23,.23,.31)
    }else{
      direct.value.set(.026,.044,.084)
      ambient.value.set(.022,.032,.056)
    }
    direct.value.multiplyScalar(1-.85*rain)
    ambient.value.multiplyScalar(1-.28*rain)
  }
  setSky('day')
  return {mat,setSky}
}

const quad=new Float32Array([-1,0,0, 1,0,0, 1,1,0, -1,1,0])

export function plantPatch(trees:number[],looks:number[],widths:number[],bounds:T.Sphere,range:(rank:number)=>number){
  const data=new Float32Array(widths.length*9)
  for(let i=0,j=0;i<widths.length;i++){
    for(let k=0;k<4;k++)data[j++]=trees[i*4+k]
    data[j++]=range((i+.5)/widths.length)
    data[j++]=looks[i*4+1]*8+Math.floor(looks[i*4]*8)
    data[j++]=looks[i*4+2]
    data[j++]=looks[i*4+3]
    data[j++]=widths[i]
  }
  return {data,bounds,total:widths.length,count:widths.length,casts:false}
}
type Patch=ReturnType<typeof plantPatch>

// A streaming tile can straddle both cameras. Partition *after* assigning
// fade distances, so the same trees stay on the skyline at every distance.
// Counting sort preserves descending range in every contiguous subarray.
export function splitGrove(tile:Patch,x:number,z:number,size:number):Patch[]{
  if(tile.total<128)return [tile]
  const side=4,scale=side/size
  const cell=new Uint8Array(tile.total),end=new Uint32Array(side*side)
  const data=new Float32Array(tile.data.length)
  for(let i=0;i<tile.total;i++){
    const col=Math.max(0,Math.min(side-1,Math.floor((tile.data[i*9]-x)*scale)))
    const row=Math.max(0,Math.min(side-1,Math.floor((tile.data[i*9+2]-z)*scale)))
    cell[i]=row*side+col
    end[cell[i]]++
  }
  let offset=0
  for(let j=0;j<end.length;j++){
    const n=end[j]
    end[j]=offset
    offset+=n
  }
  for(let i=0;i<tile.total;i++){
    const to=end[cell[i]]++*9
    for(let k=0;k<9;k++)data[to+k]=tile.data[i*9+k]
  }
  const out:Patch[]=[]
  let from=0
  for(const to of end){
    if(to===from)continue
    let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity
    for(let i=from*9;i<to*9;i+=9){
      const px=data[i],py=data[i+1],pz=data[i+2],w=data[i+8]
      x0=Math.min(x0,px-w);x1=Math.max(x1,px+w)
      z0=Math.min(z0,pz-w);z1=Math.max(z1,pz+w)
      y0=Math.min(y0,py);y1=Math.max(y1,py+data[i+3])
    }
    const bounds=new T.Sphere(new T.Vector3((x0+x1)/2,(y0+y1)/2,(z0+z1)/2),
      Math.hypot(x1-x0,y1-y0,z1-z0)/2+.01)
    out.push({data:data.subarray(from*9,to*9),bounds,total:to-from,count:to-from,casts:false})
    from=to
  }
  return out
}

// Ranges decrease with rank. Include every plant that can become visible
// before the next upload, even if the driver reverses or turns around.
export function visiblePlants(patch:Patch,nearest:number){
  let lo=0,hi=patch.total
  while(lo<hi){
    const mid=(lo+hi)>>>1
    if(patch.data[mid*9+4]>nearest-LEAD)lo=mid+1
    else hi=mid
  }
  return lo
}

function closeCaster(data:Float32Array,k:number,eye:T.Vector3){
  return (data[k]-eye.x)**2+(data[k+2]-eye.z)**2<200*200
}

// Keep tiles as CPU data. One resident buffer per view avoids resubmitting
// dozens of independent meshes and materials every frame.
function stream(scene:T.Object3D,mat:T.Material,layer:number){
  const mesh=new T.Mesh(new T.InstancedBufferGeometry(),mat)
  mesh.frustumCulled=mesh.matrixAutoUpdate=mesh.visible=false
  mesh.castShadow=layer===2
  mesh.layers.set(layer)
  mesh.renderOrder=2
  scene.add(mesh)
  let buffer:T.InstancedInterleavedBuffer
  return (patches:Patch[],eye:T.Vector3)=>{
    let total=0
    // The directional light needs a tiny part of the streamed forest.
    // Size the allocation for the actual caster set, not the entire tile.
    for(const {data,count} of patches){
      if(layer!==2){total+=count;continue}
      for(let k=0;k<count*9;k+=9)if(closeCaster(data,k,eye))total++
    }
    mesh.visible=total>0
    if(!total)return
    if(!buffer || total>buffer.count){
      mesh.geometry.dispose()
      const g=mesh.geometry=new T.InstancedBufferGeometry()
      // Static usage only uploads on version changes. Dynamic would resend
      // every tree for every frame, even when this view has not changed.
      const capacity=T.MathUtils.ceilPowerOfTwo(layer===2?Math.max(512,total):total)
      buffer=new T.InstancedInterleavedBuffer(new Float32Array(capacity*9),9)
      g.setAttribute('position',new T.BufferAttribute(quad,3))
      g.setAttribute('normal',new T.BufferAttribute(new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1]),3))
      g.setIndex([0,1,2,0,2,3])
      g.setAttribute('tree',new T.InterleavedBufferAttribute(buffer,4,0))
      g.setAttribute('look',new T.InterleavedBufferAttribute(buffer,4,4))
      g.setAttribute('halfWidth',new T.InterleavedBufferAttribute(buffer,1,8))
    }
    let used=0
    for(const {data,count} of patches){
      if(layer===2){
        // The light camera covers only the immediate surroundings of the car.
        for(let k=0;k<count*9;k+=9)if(closeCaster(data,k,eye)){
          for(let j=0;j<9;j++)buffer.array[used++]=data[k+j]
        }
      }else{
        buffer.array.set(data.subarray(0,count*9),used)
        used+=count*9
      }
    }
    mesh.geometry.instanceCount=used/9
    mesh.visible=used>0
    buffer.clearUpdateRanges()
    if(used){buffer.addUpdateRange(0,used);buffer.needsUpdate=true}
  }
}

export function plantBatches(scene:T.Object3D,mat:T.Material){
  const patches:Patch[]=[],visible:Patch[]=[]
  const clip=new T.Frustum(),projection=new T.Matrix4(),sphere=new T.Sphere()
  const shadows=stream(scene,mat,2),anchor=new T.Vector3(Infinity,0,0)
  function view(layer:number){
    const upload=stream(scene,mat,layer),eye=new T.Vector3(Infinity,0,0),rotation=new T.Quaternion()
    let fov=0,aspect=0
    return (camera:T.PerspectiveCamera,refresh:boolean)=>{
      if(!refresh && camera.aspect===aspect && eye.distanceToSquared(camera.position)<100 &&
        Math.abs(rotation.dot(camera.quaternion))>.999 && Math.abs(camera.fov-fov)<2)return
      eye.copy(camera.position)
      rotation.copy(camera.quaternion)
      fov=camera.fov
      aspect=camera.aspect
      projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      clip.setFromProjectionMatrix(projection,camera.coordinateSystem,camera.reversedDepth)
      visible.length=0
      for(const p of patches){
        sphere.copy(p.bounds)
        // Expand the frustum for the travel, steering and zoom between uploads.
        sphere.radius+=14+.16*sphere.center.distanceTo(eye)
        if(clip.intersectsSphere(sphere))visible.push(p)
      }
      visible.sort((a,b)=>a.bounds.center.distanceToSquared(eye)-b.bounds.center.distanceToSquared(eye))
      upload(visible,eye)
    }
  }
  const front=view(3),rear=view(4)
  return {patches,select(camera:T.PerspectiveCamera,mirror:boolean,refresh:boolean){
    if(mirror){rear(camera,refresh);return}
    front(camera,refresh)
    if(refresh || anchor.distanceToSquared(camera.position)>18*18){
      anchor.copy(camera.position)
      shadows(patches.filter(p=>p.casts),anchor)
    }
  }}
}
