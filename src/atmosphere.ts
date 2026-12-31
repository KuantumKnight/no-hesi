import * as T from 'three/webgpu'
import {cameraPosition,exp,float,mix,output,positionWorld,smoothstep,texture,uniform,vec3,vec4} from 'three/tsl'
import {sunMix} from './landscape.ts'
import {SUNS,type Sky} from './suns.ts'

// Integrate the marine layer along each view ray. Simpson's rule stays
// well-conditioned on level roads and when a pass looks down into a valley.
export function atmosphere(scene:T.Scene){
  const tint=uniform(new T.Vector3()),forward=uniform(new T.Vector3()),density=uniform(0)
  const sun=uniform(new T.Vector3())
  const ray=positionWorld.sub(cameraPosition),range=ray.length().max(.01)
  const a=exp(cameraPosition.y.max(0).mul(-1/1450)),b=exp(positionWorld.y.max(0).mul(-1/1450))
  const layer=a.add(b).add(a.mul(b).sqrt().mul(4)).div(6)
  const path=range.mul(density).mul(layer.mul(.8).add(.2)).mul(smoothstep(0,430,range).mul(.77).add(.23))
  const cosine=ray.dot(sun).div(range).clamp(0,1)
  const scattering=cosine.pow(6).mul(.45).add(cosine.pow(45).mul(.55))
  // Red light travels farther through the coastal mist than blue light.
  const clear=exp(vec3(.82,1,1.23).mul(path).negate())
  const air=tint.add(forward.mul(scattering))
  scene.fogNode=vec4(output.rgb.mul(clear).add(air.mul(clear.oneMinus())),output.a)
  const grey=new T.Color()
  return (sky:Sky,rain=0)=>{
    sun.value.set(...SUNS[sky])
    if(sky==='day'){
      tint.value.set(.285,.431,.623)
      forward.value.set(.63,.52,.39)
      density.value=.000118
    }else if(sky==='sunset'){
      tint.value.set(.235,.166,.19)
      forward.value.set(1.13,.49,.152)
      density.value=.000166
    }else{
      tint.value.set(.005,.009,.021)
      forward.value.set(.017,.019,.031)
      density.value=.000215
    }
    grey.set({day:0x8e989f,sunset:0x6f6769,night:0x0b0f17}[sky])
    tint.value.lerp(new T.Vector3(grey.r,grey.g,grey.b),rain)
    forward.value.multiplyScalar(1-rain)
    density.value*=1+3.6*rain+17*rain**6
  }
}

// The relief outside the drivable grid is baked by scripts/ranges.py.
// One sample per 4x4 cells for shape, full resolution for snow and lighting.
export async function createRanges(scene:T.Object3D){
  const [data,map]=await Promise.all([
    fetch('/map/range.bin').then(response=>response.arrayBuffer()),
    new T.TextureLoader().loadAsync('/map/range.webp')
  ])
  const heights=new Int16Array(data),width=1024,depth=160
  if(heights.length!==(width+1)*(depth+1))throw Error('Incomplete outer range height map')
  map.flipY=false
  map.anisotropy=4
  const sample=texture(map),snow=smoothstep(.59,.94,sample.b)
  const stone=mix(vec3(.42,.64,.44),vec3(.94,.93,.94),smoothstep(240,1100,positionWorld.y))
  const base=mix(stone,vec3(.97,1,1.04),snow).mul(sample.b.mul(sample.b))
  // Cool skylight remains in shade, especially on snow. Direct light and
  // cast shadows are both encoded in the two solar visibility channels.
  const day=vec3(.09,.155,.265).add(vec3(1.48,1.35,1.22).mul(sample.r))
  const sunset=vec3(.051,.085,.173).add(vec3(1.3,.47,.125).mul(sample.g))
  const moon=vec3(.029,.055,.116).mul(sample.r.mul(.62).add(.38))
  const material=new T.MeshBasicNodeMaterial()
  const night=float(1).sub(sunMix.x).sub(sunMix.y)
  material.colorNode=base.mul(day.mul(sunMix.x).add(sunset.mul(sunMix.y)).add(moon.mul(night)))
  const sectors:T.Mesh[]=[]
  // Cull in angular sectors. Duplicate just the shared boundary vertices.
  for(let start=0;start<width;start+=64){
    const pos:number[]=[],tex:number[]=[],indices:number[]=[]
    for(let j=0;j<=depth;j++){
      const radius=6700+7500*j/depth
      for(let i=start;i<=start+64;i++){
        const theta=(118+348*i/width)*Math.PI/180
        const a=pos.length/3
        pos.push(radius*Math.sin(theta),heights[j*(width+1)+i]/8,300+radius*Math.cos(theta))
        tex.push((i*4+.5)/4096,(j*4+.5)/640)
        if(i>start&&j>0)indices.push(a-66,a-1,a-65,a-65,a-1,a)
      }
    }
    const mesh=new T.BufferGeometry()
    mesh.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    mesh.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
    mesh.setIndex(indices)
    mesh.computeVertexNormals()
    const sector=new T.Mesh(mesh,material)
    sector.renderOrder=3
    mesh.computeBoundingBox()
    sectors.push(sector)
    scene.add(sector)
  }
  // A sphere around a long ridge can reach behind the camera.
  return (frustum:T.Frustum)=>{
    for(const sector of sectors)sector.visible=frustum.intersectsBox(sector.geometry.boundingBox!)
  }
}
