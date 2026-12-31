import * as T from 'three/webgpu'
import {BasicShadowFilter,PCFShadowFilter,float,mix,shadow as shadowNode,smoothstep} from 'three/tsl'
import {CROSSINGS,distance,road,TUNNEL} from './road.ts'
import {SUNS,type Sky} from './suns.ts'
import type {Frame} from './types.ts'
import {shadowProfile,type ShadowQuality} from './shadowProfile.ts'
import {tentShadowFilter} from './shadowFilter.ts'

// Sun direction follows the warm opening in the sunset panorama. The fixed
// basis lets us lock the shadow projection to world texels on a banked road.
const towardSun=new T.Vector3(),across=new T.Vector3(),up=new T.Vector3()
function aim(sky:Sky){
  towardSun.set(...SUNS[sky])
  across.set(towardSun.z,0,-towardSun.x).normalize()
  up.crossVectors(towardSun,across)
}
aim('day')
// Sun color and strength, sky fill, environment strength and exposure.
const looks={
  day:{sun:0xfff2dc,power:3.55,sky:0xbddfff,ground:0x918578,fill:.51,world:.69,exposure:.84,shadow:.96},
  sunset:{sun:0xff9347,power:3.6,sky:0xa7b6e6,ground:0x5b463c,fill:.22,world:.3,exposure:.9,shadow:.95},
  night:{sun:0x9fb8e6,power:.31,sky:0x637eab,ground:0x29374c,fill:.24,world:.095,exposure:1.48,shadow:.6}
}

export function daylight(renderer:T.WebGPURenderer,scene:T.Scene,economy:boolean,
    prepare:(frame:Frame,reach:number,refined:boolean)=>void,quality:ShadowQuality='auto') {
  const sun=new T.DirectionalLight(0xffc08d,1)
  const sky=new T.HemisphereLight(0xbcd7ff,0x644938,.4)
  const sunDistance=132
  sun.position.copy(towardSun).multiplyScalar(sunDistance)
  scene.add(sun,sun.target,sky)
  const shadow=sun.shadow, camera=shadow.camera
  const {device,gl}=renderer.backend as {device?:GPUDevice,gl?:WebGL2RenderingContext}
  const profile=shadowProfile(economy,device?.limits.maxTextureDimension2D ?? gl?.getParameter(gl.MAX_TEXTURE_SIZE),quality)
  const {spanX,spanY,stepX,stepY}=profile
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  sun.castShadow=true
  shadow.autoUpdate=false
  shadow.mapSize.set(profile.width,profile.height)
  shadow.bias=economy?-.0001:-.00006
  shadow.normalBias=economy?.025:.016
  shadow.radius=1.65
  // Share one visibility lookup between sunlight and the wet sky reflection.
  const visibility=shadow.shadowNode=shadowNode(sun)
  camera.layers.set(2)
  Object.assign(camera,{left:-spanX/2,right:spanX/2,top:spanY/2,bottom:-spanY/2,near:1,far:sunDistance*2})
  camera.updateProjectionMatrix()
  // r188's TSL filter accepts one record. Its type declarations still show
  // positional parameters. Keep the filter identity constant across frames.
  type Filter=NonNullable<typeof shadow.filterNode>
  // Four deterministic linear-depth comparisons remove screen-space filter
  // noise without widening the edge. Keep the existing filter on the cheap
  // tier or where the backend cannot supply linear depth comparisons.
  const linearCompare=renderer.hasCompatibility?.(T.Compatibility.TEXTURE_COMPARE)
  const filter=profile.refined && linearCompare?'tent':economy?'basic':'pcf'
  const sample=(filter==='tent'?tentShadowFilter:filter==='basic'?BasicShadowFilter:PCFShadowFilter) as unknown as Filter
  shadow.filterNode=inputs=>{
    const c=inputs.shadowCoord
    const edge=c.xy.sub(.5).abs()
    const fade=smoothstep(.365,.495,edge.x.max(edge.y)).max(smoothstep(.39,.49,c.z.sub(.5).abs()))
    return mix(sample({depthTexture:inputs.depthTexture,shadowCoord:c,shadow,depthLayer:inputs.depthLayer}) as T.Node<'float'>,float(1),fade)
  }
  const anchor=sun.target.position
  // Enclose the orthographic frustum in any sun direction, including the
  // grazing sunset. The sphere follows the texel-snapped shadow anchor.
  const volume=new T.Sphere(anchor,Math.hypot(sunDistance,spanX/2,spanY/2)+.01)
  let captured=-1, lastS=-1,lastD=0, lastModel=-1, enabled=true, passes=0
  // Count real depth renders, including any work initiated by the renderer.
  scene.onBeforeRender=(_renderer,_scene,view)=>{if(view===camera)passes++}
  let pending=false
  function invalidate(){captured=-1;pending=false}
  function capture(){
    if(pending)shadow.needsUpdate=true
    pending=false
  }
  function setEnabled(value:boolean){enabled=value;invalidate()}
  let current:Sky='day',night=0,wet=0
  function setSky(sky:Sky,rain=0){current=sky;wet=rain;night=sky==='night'?1:0;aim(sky);invalidate()}
  // `sunlit` is the baked mountain shadow at the car, 0 to 1.
  const citySky=new T.Color(0x98b1d2),reflected=new T.Color(0x957764)
  function update(frame:Frame,sunlit:number,urban=0) {
    const {s,d,model,route=0}=frame.player
    const inside=route?-100:Math.min(s-TUNNEL[0],TUNNEL[1]-s)
    const enclosed=T.MathUtils.smoothstep(inside,-4,24)
    let cover=0
    if(!route)for(const crossing of CROSSINGS){
      cover=Math.max(cover,1-T.MathUtils.smoothstep(Math.abs(distance(s,crossing)),4,16))
    }
    const outside=1-enclosed
    // Geometry blocks direct sunlight. Reduce just the sky contribution
    // beneath concrete decks, preserving wet-road highlights and local lamps.
    const look=looks[current]
    sun.color.setHex(look.sun)
    sun.intensity=look.power*outside*(1-.88*wet)
    sky.color.setHex(look.sky).lerp(citySky,urban)
    sky.groundColor.setHex(look.ground).lerp(reflected,urban)
    sky.intensity=(look.fill+urban*.14)*outside*(1-.4*cover)*(1+.9*wet)+.5*enclosed
    scene.environmentIntensity=look.world*outside*(1+.45*wet)*(1-.35*cover)*(.72+.28*sunlit)+.043*enclosed
    // Eyes open up inside the tunnel and in the shadow of the mountains.
    renderer.toneMappingExposure=look.exposure*(1+(1-sunlit)*.22*outside)+enclosed*(night?.1:.62)
    shadow.intensity=enabled?look.shadow*outside*(1-.45*wet):0
    if(!enabled || outside===0){invalidate();return}
    // Reuse the map on a parked frame. The light frustum also includes
    // approaching vehicles behind or beside the driver, outside the view.
    if(captured===frame.tick && s===lastS && d===lastD && model===lastModel)return
    const center=road(s+(economy?13:19),d*.58,route)
    anchor.set(center.x,center.y+2.5,center.z)
    const x=anchor.dot(across),y=anchor.dot(up)
    anchor.addScaledVector(across,Math.round(x/stepX)*stepX-x)
    anchor.addScaledVector(up,Math.round(y/stepY)*stepY-y)
    sun.position.copy(anchor).addScaledVector(towardSun,sunDistance)
    prepare(frame,economy?93:126,profile.refined)
    pending=true
    captured=frame.tick
    lastS=s
    lastD=d
    lastModel=model
  }
  // size is the historical scalar diagnostic (map width); profile includes both axes.
  return {visibility,volume,update,capture,invalidate,setEnabled,setSky,get passes(){return passes},size:profile.width,profile,filter}
}
