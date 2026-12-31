import * as T from 'three/webgpu'
import {cameraPosition,exp,float,mix,normalize,positionWorld,sin,smoothstep,step,texture,transformNormalToView,uniform,vec2,vec3} from 'three/tsl'
import {mapUV,mountainShade,type Terrain} from './landscape.ts'
import type {Sky} from './suns.ts'

// Open sea, bay and fjord in one sheet that follows the camera. Depth comes
// from the height map, so color, clarity and surf fit every beach and quay.
export async function createWater(scene:T.Object3D,terrain:Terrain,economy:boolean){
  const waves=await new T.TextureLoader().loadAsync('/map/waves.webp')
  waves.wrapS=waves.wrapT=T.RepeatWrapping
  waves.anisotropy=economy?4:8
  const rings=[0,30,70,140,260,460,800,1400,2500,4500,8000,16000],sides=64
  const position:number[]=[],index:number[]=[]
  for(const [k,r] of rings.entries())for(let i=0;i<sides;i++){
    const a=i/sides*Math.PI*2
    position.push(Math.cos(a)*r,0,Math.sin(a)*r)
    if(!k)continue
    const p=(k-1)*sides+i,q=(k-1)*sides+(i+1)%sides
    index.push(p,q,p+sides,q,q+sides,p+sides)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3))
  geometry.setAttribute('normal',new T.Float32BufferAttribute(position.map((_,i)=>i%3===1?1:0),3))
  geometry.setIndex(index)
  const time=uniform(0),deep=uniform(new T.Color()),shallow=uniform(new T.Color()),light=uniform(1)
  const wind=uniform(0)
  const p=positionWorld.xz,range=positionWorld.distance(cameraPosition)
  const wave=(size:number,x:number,z:number)=>texture(waves,p.div(size).add(vec2(x,z).mul(time))).xy.mul(2).sub(1)
  const swell=wave(173,.006,.0035),chop=wave(41,-.011,.017),ripple=wave(11.3,.031,-.024)
  // Fade each scale out before it becomes noise.
  const near=smoothstep(260,40,range),middle=smoothstep(1700,250,range)
  const current=wave(670,-.001,.0006)
  const slope=swell.mul(.21).add(chop.mul(middle.mul(.15).add(.03))).add(ripple.mul(near.mul(.12))).add(current.mul(.072)).mul(wind.mul(.45).add(1))
  const at=mapUV(p),onMap=step(.002,at.x).mul(step(at.x,.998)).mul(step(.002,at.y)).mul(step(at.y,.998))
  const depth=mix(float(24),float(24).sub(texture(terrain.maps.shape,at).b.mul(30)),onMap).max(0)
  // The shallow shelf shows between the reef and the deep Pacific. The
  // larger eddies break up the contour without lifting the water off shore.
  const clear=exp(depth.mul(current.x.mul(.068).sub(.128)))
  const body=mix(deep,shallow,clear).mul(current.x.mul(.42).add(1)).add(slope.x.mul(.018)).max(0)
  // Curl the breakers into the beach, keeping the lace confined to the
  // foreground. Farther out the wind picks foam off exposed wave crests.
  const beat=sin(depth.mul(2.35).add(time.mul(1.12)).add(swell.x.mul(6)).add(chop.y.mul(2)).add(current.y.mul(8)))
  const lace=chop.x.mul(1.65).add(ripple.y.mul(near)).add(.49).clamp(0,1)
  const wash=smoothstep(.05,1.3,depth).oneMinus()
  const breaker=smoothstep(0,.93,beat).mul(smoothstep(.25,4.6,depth).oneMinus())
  const surf=breaker.mul(.66).add(wash.mul(.72)).mul(lace.mul(.82).add(.18))
  const crest=swell.y.mul(.93).add(chop.x.mul(.74)).add(current.y.mul(.34)).add(wind.mul(.13))
  const caps=smoothstep(.38,.59,crest).mul(smoothstep(3,10,depth)).mul(middle.mul(.54))
  const foam=surf.add(caps).clamp(0,1)
  const material=new T.MeshStandardNodeMaterial({metalness:0})
  const shade=mountainShade(terrain)
  // Light scattered up from below does not come from the surface normal.
  material.colorNode=mix(body.mul(.35),vec3(.86,.92,.95),foam)
  material.emissiveNode=body.mul(foam.oneMinus()).mul(light).mul(shade.sun.mul(.45).add(.55))
  material.roughnessNode=mix(smoothstep(80,3500,range).mul(.2).add(.055),float(.75),foam)
  material.normalNode=transformNormalToView(normalize(vec3(slope.x.negate(),1,slope.y.negate())))
  material.envMapIntensity=.64
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.renderOrder=2
  scene.add(mesh)
  function setSky(sky:Sky,rain=0){
    deep.value.set(sky==='day'?0x0a3a54:sky==='sunset'?0x16283c:0x02060c)
    shallow.value.set(sky==='day'?0x2f9c9c:sky==='sunset'?0x4a7476:0x07161c)
    light.value=(sky==='day'?.95:sky==='sunset'?.42:.12)*(1-.5*rain)
    wind.value=rain
    const grey=new T.Color(sky==='night'?0x05080c:0x3c4a50)
    deep.value.lerp(grey,rain*.55);shallow.value.lerp(grey,rain*.6)
  }
  setSky('day')
  return {setSky,update(camera:T.Vector3,t:number){
    // Move in whole steps so the vertices never swim under the camera.
    mesh.position.set(Math.round(camera.x/20)*20,0,Math.round(camera.z/20)*20)
    mesh.updateMatrixWorld()
    time.value=t%3600
  }}
}
