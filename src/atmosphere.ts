import * as T from 'three/webgpu'
import {cameraPosition,exp,float,int,mix,normalWorld,output,positionWorld,smoothstep,texture,uniform,vec2,vec3,vec4} from 'three/tsl'
import {sunMix} from './landscape.ts'
import {SUNS,type Sky} from './suns.ts'

// Broad light spill around the port and downtown. Outside the lowlands
// the road sees moonlight and the local fixtures alone.
export function cityGlow(x:number,y:number,z:number){
  const radius=Math.hypot((x+2260)/2550,(z+595)/1840)
  return (1-T.MathUtils.smoothstep(radius,.66,1.42))*(1-T.MathUtils.smoothstep(y,72,360))
}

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
  const base=new T.Vector3()
  function set(sky:Sky,rain=0){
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
    base.copy(tint.value)
    forward.value.multiplyScalar(1-rain)
    density.value*=1+3.6*rain+17*rain**6
  }
  return {set,scatter(glow:T.Vector3){tint.value.copy(base).add(glow)}}
}

// The relief outside the drivable grid is baked by scripts/ranges.py.
// One sample per 4x4 cells for shape, full resolution for snow and lighting.
export async function createRanges(scene:T.Object3D,ground:Promise<T.DataArrayTexture>){
  const [data,map,colors]=await Promise.all([
    fetch('/map/range.bin').then(response=>response.arrayBuffer()),
    new T.TextureLoader().loadAsync('/map/range.webp'),ground
  ])
  const heights=new Int16Array(data),width=1024,depth=160
  if(heights.length!==(width+1)*(depth+1))throw Error('Incomplete outer range height map')
  map.flipY=false
  map.anisotropy=4
  const sample=texture(map),snow=smoothstep(.59,.94,sample.b)
  // Project strata through the slopes. Using two different planes and
  // a horizontal crown texture keeps both cliffs and plateaus resolved.
  const p=positionWorld
  const bedding=texture(colors,vec2(p.x.add(p.z.mul(.64)),p.y.mul(1.3).add(p.z.mul(.21))).div(287)).depth(int(2)).r
  const faults=texture(colors,vec2(p.z.sub(p.x.mul(.35)),p.y.add(p.x.mul(.14))).div(96)).depth(int(3)).r
  const canopy=texture(colors,p.xz.div(46)).depth(int(1)).g
  const elevation=smoothstep(500,1250,p.y.add(bedding.sub(.23).mul(1600)))
  const shear=smoothstep(.18,.45,normalWorld.y.abs().oneMinus().add(bedding.sub(.23).mul(1.6)).add(faults.sub(.17).mul(.6)))
  const stone=vec3(.85,.87,.91).mul(bedding.mul(1.55).add(faults.mul(1.7)).add(.42))
  const forest=vec3(.22,.39,.28).mul(canopy.mul(2.3).add(.45))
  const cover=mix(forest,stone,shear.max(elevation))
  const ice=vec3(.96,.99,1.05).mul(faults.mul(.39).add(.94))
  const base=mix(cover,ice,snow).mul(sample.b.mul(sample.b))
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
