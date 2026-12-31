import * as T from 'three/webgpu'
import { cameraProjectionMatrix,equirectUV,float,modelViewMatrix,positionLocal,positionWorldDirection,texture,uniform,vec4 } from 'three/tsl'
import {daylight} from './daylight.ts'
import {shadowProfile,type ShadowQuality} from './shadowProfile.ts'
import { optics } from './optics.ts'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { createVehicles } from './vehicles.ts'
import { createHighway } from './highway.ts'
import { createPort } from './port.ts'
import {distance,road} from './road.ts'
import type { Frame } from './types.ts'

export async function createView(canvas:HTMLCanvasElement, test:boolean) {
  const params=new URLSearchParams(location.search)
  const integrated=params.get('gpu')==='integrated'
  const requestedShadows=params.get('shadowQuality')
  const shadowQuality:ShadowQuality=requestedShadows==='fine'||requestedShadows==='performance'?requestedShadows:'auto'
  const renderer=new T.WebGPURenderer({canvas, powerPreference:integrated?'low-power':'high-performance',antialias:true})
  await renderer.init()
  const backend='isWebGPUBackend' in renderer.backend?'WebGPU':'WebGL2'
  const device=(renderer.backend as {device?:GPUDevice}).device
  const adapter=device?.adapterInfo
  const economy=integrated || backend==='WebGL2' || adapter?.isFallbackAdapter ||
    (adapter?.vendor==='intel' && !/dg2|battlemage/.test(adapter.architecture))
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.03
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(64,1,.04,2600)
  // Small reflectors and distant glints sit on layer 3. The mirrors skip them.
  camera.layers.enable(3)
  const world=new T.Object3D()
  scene.add(world)
  const compressed=!!economy && backend==='WebGPU' && renderer.hasFeature('texture-compression-bc') &&
    params.get('blocks')!=='off'
  const [vehicles,highway,port,hdr]=await Promise.all([
    createVehicles(scene,compressed,shadowProfile(!!economy,device?.limits.maxTextureDimension2D,shadowQuality).refined),createHighway(world,compressed),createPort(world),new HDRLoader().loadAsync('/surface/sky.hdr')
  ])
  // Static transforms are fixed in road coordinates. Block visibility,
  // material uniforms and the water's instance buffers still update normally.
  world.updateMatrixWorld(true)
  world.traverse(node=>{
    // Filter receivers and decorative batches before the depth render list is built.
    if(node.castShadow)node.layers.enable(2)
    if(node instanceof T.Light)return
    node.matrixAutoUpdate=false
    node.matrixWorldAutoUpdate=false
  })
  // Use only the sky in the shore-facing part of this panorama. Its buildings
  // otherwise hang above the simulated skyline and appear in car reflections.
  function fitSky(map:T.Texture,overcast:boolean) {
  const {data,width,height}=map.image as {data:Uint16Array,width:number,height:number}
  const pixels=data.slice()
  for(let i=0;i<width;i++){
    const u=i/width
    const ramp=T.MathUtils.smoothstep(u,.39,.49)*(1-T.MathUtils.smoothstep(u,.79,.91))
    // The cliffside panorama has trees above its photographic horizon.
    // Fit the lower edge of the clouds to the virtual shoreline.
    const horizon=overcast
      ? .307+.146*Math.sin(2*Math.PI*(u-.068))-.005*Math.cos(6*Math.PI*u)
      : .38+.112*ramp-.067*Math.exp(-((u-.23)**2)/.002)
    for(let j=0;j<height*.6;j++) {
      const y=j/height
      const row=overcast
        ? Math.floor(height*(y<.5?y*2*horizon:horizon+(y-.5)*.14))
        : Math.floor(height*(y-(.5-horizon)*T.MathUtils.smoothstep(y,.16,.5)))
      const dst=4*(j*width+i), src=4*(row*width+i)
      for(let c=0;c<3;c++) data[dst+c]=pixels[src+c]
    }
  }
  map.mapping=T.EquirectangularReflectionMapping
  map.needsUpdate=true
  }
  fitSky(hdr,false)
  scene.backgroundRotation.y=scene.environmentRotation.y=-.70
  // Keep the filtered lighting environment. For the visible sky use the
  // source panorama directly, avoiding a second, 1024px half-float cubemap.
  const rotation=uniform(new T.Matrix4().makeRotationFromEuler(scene.backgroundRotation).transpose())
  const directionUV=equirectUV(rotation.mul(vec4(positionWorldDirection,0)).xyz.normalize())
  const sky=texture(hdr,directionUV,0)
  const skyIntensity=uniform(.38)
  if(economy){
    // The panorama is the last opaque draw. Its depth test rejects pixels
    // under the dash, road, enclosed tunnel, traffic and port.
    const material=new T.NodeMaterial()
    const direction=modelViewMatrix.mul(vec4(positionLocal,0))
    const clip=cameraProjectionMatrix.mul(vec4(direction.xyz,1))
    material.vertexNode=vec4(clip.xy,clip.w,clip.w)
    material.colorNode=sky.mul(skyIntensity)
    material.side=T.BackSide
    material.depthWrite=false
    material.fog=false
    const dome=new T.Mesh(new T.SphereGeometry(1,32,32),material)
    dome.renderOrder=100
    dome.frustumCulled=false
    scene.add(dome)
  }
  function environment(map:T.DataTexture){
    scene.environment=map
    if(economy){
      sky.value=map
      skyIntensity.value=cloudy?.177:.38
    }else scene.background=map
  }
  scene.backgroundIntensity=.38
  scene.environmentIntensity=.095
  const fog=new T.FogExp2(0x7d8297,.00174)
  scene.fog=fog
  const light=daylight(renderer,scene,!!economy,vehicles.prepareShadows,shadowQuality)
  // Partially occlude the broad sunset lobe in the wet asphalt under a
  // blocker. Direct illumination already uses the same depth comparison.
  highway.pavement.aoNode=float(light.visibility as unknown as T.Node<'float'>).mul(.39).add(.61)
  let cloudMap:T.DataTexture|undefined,cloudy=false
  environment(hdr)
  async function changeSky(overcast:boolean) {
    if(overcast && !cloudMap){
      const map=await new HDRLoader().loadAsync('/surface/overcast.hdr')
      fitSky(map,true)
      cloudMap=map
    }
    cloudy=overcast
    environment(cloudy?cloudMap!:hdr)
    scene.backgroundIntensity=cloudy?.177:.38
    fog.color.set(cloudy?0x8799ae:0x7d8297)
    fog.density=cloudy?.00235:.00174
    light.invalidate()
    lastMirror=-1000
    lastMode=-1
  }
  const rear=new T.PerspectiveCamera(31,4,.15,400)
  // All three mirror UV crops fit this subrectangle. Keep the original
  // texel density while omitting the unused outer rows and columns.
  rear.setViewOffset(768,192,96,28,576,136)
  const mirror=new T.RenderTarget(576,136,{type:T.HalfFloatType})
  mirror.texture.repeat.set(768/576,192/136)
  mirror.texture.offset.set(-96/576,-28/136)
  async function loadDriver(index:number,preset:string) {
    const car=await vehicles.loadDriver(index,preset==='low' || preset==='native')
    light.invalidate()
    if(!car.mirror.map){
      car.mirror.map=mirror.texture
      car.mirror.needsUpdate=true
    }
    lastMode=-1
    lastMirror=-1000
  }
  const direction=new T.Vector3()
  const timer=new T.GPUTimer(renderer)
  let lastProbe=-Infinity,pendingProbe=false,freshGPU:number|undefined
  let probeSupported=!!device?.features.has('timestamp-query')
  function timing(){
    const sample=freshGPU
    freshGPU=undefined
    return sample
  }
  const gpu:number[]=[]
  let advanced:ReturnType<typeof optics>|undefined
  let previousTime=0, lastMode=-1, gaze=0, tilt=0, lean=0, surge=0
  let lastHeading=0, headingLag=0, lastS=0
  // Widen the lens gradually above 100 km/h for a stronger sense of speed.
  let motion=true
  // A brief push after a tight pass, decaying in about a third of a second.
  let kick=0
  function pulse(strength:number){kick=Math.max(kick,strength)}
  function setMotion(on:boolean){motion=on;vehicles.setMotion(on)}
  let quality='high', lastMirror=-1000,mirrorDue=0
  let targetWidth=0,targetHeight=0,scale=1
  function resolution(value:number){
    scale=quality==='native'?1:value
    // High scales just the reflection and occlusion buffers under load.
    const ratio=quality==='high'?1:scale
    const width=Math.round(targetWidth*ratio),height=Math.round(targetHeight*ratio)
    if(width!==canvas.width||height!==canvas.height)renderer.setSize(width,height,false)
    freshGPU=undefined
  }
  function dimensions(){
    return {scale,width:canvas.width,height:canvas.height,targetWidth,targetHeight}
  }
  function resize(preset:string) {
    if(quality==='high' && preset!=='high')advanced?.release()
    if(quality!=='high' && preset==='high'){
      // High supplies its own HDR target. Free the forward pass's full-size MSAA buffers.
      const target=renderer.getCanvasTarget()
      target.dispose()
      renderer.setCanvasTarget(target)
    }
    quality=preset
    const w=innerWidth,h=innerHeight
    const pixels=preset==='medium'?1600*1000:preset==='low'?1280*800:Infinity
    const limit=(device?.limits.maxTextureDimension2D??8192)/Math.max(w,h)
    const ratio=Math.min(devicePixelRatio,limit,Math.sqrt(pixels/(w*h)))
    targetWidth=Math.max(1,Math.round(w*ratio))
    targetHeight=Math.max(1,Math.round(h*ratio))
    // Match mirror texel density to the display, keeping the same three UV crops.
    const mirrorScale=preset==='high'?Math.max(1.5,Math.round(targetHeight/340)/2):1
    mirror.samples=preset==='high'?4:0
    mirror.setSize(576*mirrorScale,136*mirrorScale)
    resolution(1)
    lastMirror=-1000
    lastMode=-1
    camera.aspect=w/h
    camera.updateProjectionMatrix()
  }
  function render(frame:Frame,mode:number,now:number,fov:number,lookX=0,lookY=0,adaptive=false) {
    const p=frame.player, t=frame.tick/120, intro=mode===-1
    // A single outstanding async query bounds probing overhead. Timestamp
    // profiling remains opt-in per frame, separate from ordinary driving.
    const probe=test || (adaptive && probeSupported && !pendingProbe && now-lastProbe>185)
    if(probe){timer.begin();lastProbe=now;pendingProbe=true}
    const {player,eye}=vehicles.drivers[p.model]
    const instruments=vehicles.update(frame,mode,t)
    port.update(p.s,t)
    player.updateMatrixWorld()
    highway.update(p,player.matrixWorld,cloudy)
    light.update(frame,cloudy)
    const shake=p.impact*Math.sin(58*t)
    const rush=motion && !intro?6*T.MathUtils.smoothstep(Math.abs(p.speed),28,78)+kick*2.4:0
    kick=kick<.01?0:kick*Math.exp(-Math.min(100,Math.max(0,now-previousTime))/130)
    const desiredFov=mode===3?59:(mode===0?fov:intro?37:mode===1?59:66)+rush
    if(camera.fov!==desiredFov) {
      camera.fov=desiredFov
      camera.updateProjectionMatrix()
    }
    function local(v:T.Vector3,x:number,y:number,z:number) {
      return v.set(x,y,z).applyMatrix4(player.matrixWorld)
    }
    // The eye leads a corner and the chase arm trails it. Measure the actual
    // chassis rotation so countersteering or turning at rest cannot jerk the view.
    const dt=Math.min(.1,Math.max(0,(now-previousTime)/1000))
    const heading=road(p.s).yaw+p.yaw
    const delta=heading-lastHeading
    const rotated=Math.atan2(Math.sin(delta),Math.cos(delta))
    const decay=Math.exp(-dt/.135)
    headingLag=mode===lastMode && Math.abs(distance(p.s,lastS))<12 && Math.abs(rotated)<.3 && dt>0?
      T.MathUtils.clamp(headingLag*decay+rotated*(1-decay)*.135/dt,-.105,.105):0
    lastHeading=heading
    lastS=p.s
    if(mode===0) {
      const follow=lastMode===0?1-Math.exp(-dt*16):1
      const inertia=lastMode===0?1-Math.exp(-dt*7):1
      gaze+=(T.MathUtils.clamp(lookX,-1.76,1.76)-gaze)*follow
      tilt+=(T.MathUtils.clamp(lookY,-.35,.56)-tilt)*follow
      // The driver lags the sprung body and stabilizes the horizon slightly.
      lean+=(T.MathUtils.clamp(p.roll,-.085,.085)-lean)*inertia
      surge+=(T.MathUtils.clamp(p.pitch,-.055,.055)-surge)*inertia
      camera.position.copy(eye)
      camera.position.x-=lean*.35
      camera.position.y+=shake*.027
      camera.position.z-=surge*.75
      camera.position.applyMatrix4(player.matrixWorld)
      camera.quaternion.copy(player.quaternion)
      camera.rotateZ(-lean*.43)
      camera.rotateX(surge*.32)
      camera.rotateY(Math.PI+headingLag*.68-gaze)
      camera.rotateX(-.113+shake*.018-tilt)
      // Keep a running rear-view deadline instead of accumulating an extra
      // partial frame every refresh. Prefer a frame without a gauge upload.
      const elapsed=now-lastMirror
      const compact=quality==='low'||quality==='native'
      const period=compact?62.5:1000/30
      const margin=Math.min(period*.21,Math.max(0,now-previousTime)*.8)
      const invalid=elapsed<0 || elapsed>2*period
      if(invalid || (elapsed>=period*.72 && now>=mirrorDue+(instruments?margin:-margin))) {
        mirrorDue=(invalid?now:mirrorDue)+period
        lastMirror=now
        local(rear.position,0,eye.y,-1.95)
        rear.quaternion.copy(player.quaternion)
        player.visible=false
        vehicles.prepare(frame,rear,mode,t,mirror.height,true)
        renderer.setRenderTarget(mirror)
        renderer.render(scene,rear)
        renderer.setRenderTarget(null)
        player.visible=true
      }
    } else {
      if(intro) {
        local(camera.position,3.08,1.36,-6.62)
        local(direction,.15,1.08,3.15)
      } else if(mode===3) {
        // Keep the whole plate in view even in narrow garage windows.
        const {x,y,z}=vehicles.drivers[p.model].plate.position
        local(camera.position,x+.032,y+.048,z-Math.max(.396,.655/camera.aspect))
        local(direction,x,y,z)
      } else if(mode===1) {
        const turn=Math.sin(headingLag),forward=Math.cos(headingLag)
        local(camera.position,7.2*turn,2.65,-7.2*forward)
        local(direction,-5*turn,1.25,5*forward)
      } else {
        local(camera.position,eye.x*.66,eye.y+.018,1.08)
        local(direction,0,.63,12)
      }
      // Preserve the road bank while isolating the chase rig from body roll.
      const correction=mode===1?p.roll*.68:0
      camera.up.set(Math.sin(correction),Math.cos(correction),0).applyQuaternion(player.quaternion)
      camera.lookAt(direction)
    }
    light.capture()
    vehicles.prepare(frame,camera,mode,t,targetHeight)
    if(quality==='high'){
      advanced??=optics(renderer,scene,camera)
      advanced.render(scale)
    }else renderer.render(scene,camera)
    lastMode=mode
    previousTime=now
    if(probe)timer.end().then(r=>{
      pendingProbe=false
      if(r){
        if(test)gpu.push(r.delta)
        if(adaptive)freshGPU=r.delta
      }else probeSupported=false
    },()=>{pendingProbe=false;probeSupported=false})
    return (now===lastMirror?1:0) | (instruments?2:0)
  }
  return {scene,render,resize,light,timing,dimensions,targets:()=>quality==='high'?advanced?.sizes():undefined,resolution,changeSky,loadDriver,setMotion,pulse,setWarming:vehicles.setWarming,setPaint:vehicles.setPaint,gpu,backend,renderer,adapter,economy}
}
