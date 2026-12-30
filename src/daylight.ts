import * as T from 'three/webgpu'
import {BasicShadowFilter,PCFShadowFilter,float,mix,shadow as shadowNode,smoothstep} from 'three/tsl'
import {CROSSINGS,distance,road,TUNNEL} from './road.ts'
import type {Frame} from './types.ts'
import {shadowProfile,type ShadowQuality} from './shadowProfile.ts'
import {tentShadowFilter} from './shadowFilter.ts'

// Sun direction follows the warm opening in the sunset panorama. The fixed
// basis lets us lock the shadow projection to world texels on a banked road.
const towardSun=new T.Vector3(-.21,.234,1).normalize()
const across=new T.Vector3(towardSun.z,0,-towardSun.x).normalize()
const up=new T.Vector3().crossVectors(towardSun,across)

export function daylight(renderer:T.WebGPURenderer,scene:T.Scene,economy:boolean,
    prepare:(frame:Frame,reach:number,refined:boolean)=>void,quality:ShadowQuality='auto') {
  const sun=new T.DirectionalLight(0xffc08d,1)
  const sky=new T.HemisphereLight(0xbcd7ff,0x644938,.4)
  sun.position.copy(towardSun).multiplyScalar(132)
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
  Object.assign(camera,{left:-spanX/2,right:spanX/2,top:spanY/2,bottom:-spanY/2,near:1,far:264})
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
  function update(frame:Frame,cloudy:boolean) {
    const {s,d,model}=frame.player
    const inside=Math.min(s-TUNNEL[0],TUNNEL[1]-s)
    const enclosed=T.MathUtils.smoothstep(inside,-4,24)
    let cover=0
    for(const crossing of CROSSINGS){
      cover=Math.max(cover,1-T.MathUtils.smoothstep(Math.abs(distance(s,crossing)),4,16))
    }
    const outside=1-enclosed
    // Geometry blocks direct sunlight. Reduce just the sky contribution
    // beneath concrete decks, preserving wet-road highlights and local lamps.
    sun.color.setHex(cloudy?0xe2ebfa:0xffbf88)
    sun.intensity=(cloudy?.17:1.26)*outside
    sky.intensity=(cloudy?.61:.35)*outside*(1-.4*cover)+.155*enclosed
    scene.environmentIntensity=(cloudy?.195:.263)*outside*(1-.31*cover)+.043*enclosed
    renderer.toneMappingExposure=(cloudy?1.03:.96)+enclosed*.5
    shadow.intensity=enabled?(cloudy?.36:.94)*outside:0
    if(!enabled || outside===0){invalidate();return}
    // Reuse the map on a parked frame. The light frustum also includes
    // approaching vehicles behind or beside the driver, outside the view.
    if(captured===frame.tick && s===lastS && d===lastD && model===lastModel)return
    const center=road(s+(economy?13:19),d*.58)
    anchor.set(center.x,center.y+2.5,center.z)
    const x=anchor.dot(across),y=anchor.dot(up)
    anchor.addScaledVector(across,Math.round(x/stepX)*stepX-x)
    anchor.addScaledVector(up,Math.round(y/stepY)*stepY-y)
    sun.position.copy(anchor).addScaledVector(towardSun,132)
    prepare(frame,economy?93:126,profile.refined)
    pending=true
    captured=frame.tick
    lastS=s
    lastD=d
    lastModel=model
  }
  // size is the historical scalar diagnostic (map width); profile includes both axes.
  return {visibility,update,capture,invalidate,setEnabled,get passes(){return passes},size:profile.width,profile,filter}
}
