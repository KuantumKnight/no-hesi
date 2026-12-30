import * as T from 'three/webgpu'
import { cameraProjectionMatrix,equirectUV,modelViewMatrix,positionLocal,positionWorldDirection,texture,uniform,vec4 } from 'three/tsl'
import { optics } from './optics.ts'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { createVehicles } from './vehicles.ts'
import { createHighway } from './highway.ts'
import { createPort } from './port.ts'
import { road, TUNNEL } from './road.ts'
import type { Frame } from './types.ts'

export async function createView(canvas:HTMLCanvasElement, test:boolean) {
  const integrated=new URLSearchParams(location.search).get('gpu')==='integrated'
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
  const world=new T.Object3D()
  scene.add(world)
  const compressed=!!economy && backend==='WebGPU' && renderer.hasFeature('texture-compression-bc') &&
    new URLSearchParams(location.search).get('blocks')!=='off'
  const [vehicles,highway,port,hdr]=await Promise.all([
    createVehicles(scene,compressed),createHighway(world,compressed),createPort(world),new HDRLoader().loadAsync('/surface/sky.hdr')
  ])
  // Static transforms are fixed in road coordinates. Block visibility,
  // material uniforms and the water's instance buffers still update normally.
  world.updateMatrixWorld(true)
  world.traverse(node=>{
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
  const sun=new T.DirectionalLight(0xffd0a3,1.1)
  sun.position.set(380,132,550)
  const fill=new T.HemisphereLight(0xc3d9ff,0x6d5851,.75)
  scene.add(sun,fill)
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
    sun.color.set(cloudy?0xe0ebff:0xffd0a3)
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
    if(!car.mirror.map){
      car.mirror.map=mirror.texture
      car.mirror.needsUpdate=true
    }
    lastMode=-1
    lastMirror=-1000
  }
  const lights=[-1,0,1].map(()=>{
    const light=new T.PointLight(0xffc182,460,34,2)
    scene.add(light)
    return light
  })
  const direction=new T.Vector3()
  const timer=test?new T.GPUTimer(renderer):null
  const gpu:number[]=[]
  let advanced:ReturnType<typeof optics>|undefined
  let previousTime=0, lastMode=-1, gaze=0, tilt=0, lean=0, surge=0
  let quality='high', lastMirror=-1000
  function resize(preset:string) {
    quality=preset
    const w=innerWidth,h=innerHeight
    const pixels=preset==='high'?1920*1200:preset==='medium'?1600*1000:1280*800
    const limit=(device?.limits.maxTextureDimension2D??8192)/Math.max(w,h)
    const ratio=Math.min(devicePixelRatio,limit,preset==='native'?Infinity:Math.sqrt(pixels/(w*h)))
    renderer.setSize(Math.round(w*ratio),Math.round(h*ratio),false)
    camera.aspect=w/h
    camera.updateProjectionMatrix()
  }
  function render(frame:Frame,mode:number,now:number,fov:number,lookX=0,lookY=0) {
    const p=frame.player, t=frame.tick/120, intro=mode===-1
    timer?.begin()
    const {player,eye}=vehicles.drivers[p.model]
    const instruments=vehicles.update(frame,mode,t)
    port.update(p.s,t)
    highway.update(p)
    const enclosed=Math.min(1,Math.max(0,Math.min(p.s-TUNNEL[0],TUNNEL[1]-p.s)/24))
    sun.intensity=(cloudy?.18:.49)*(1-enclosed)
    scene.environmentIntensity=(cloudy?.186:.29)*(1-enclosed)+.035*enclosed
    fill.intensity=(cloudy?.54:.29)*(1-enclosed)+.12*enclosed
    renderer.toneMappingExposure=.96+enclosed*.55
    const spacing=enclosed>0?12.5:50
    const anchor=enclosed>0?5:18
    const s=Math.round((p.s-anchor)/spacing)*spacing+anchor
    for(const [i,l] of lights.entries()) {
      const path=road(s+(i-1)*spacing, enclosed>0?8.7:4)
      l.position.set(path.x,path.y+(enclosed>0?7.2:12.6),path.z)
      const span=Math.abs(s+(i-1)*spacing-p.s)/spacing
      l.intensity=(enclosed>0?175:cloudy?145:480)*(1-T.MathUtils.smoothstep(span,.85,1.5))
    }
    player.updateMatrixWorld()
    const shake=p.impact*Math.sin(58*t)
    const desiredFov=mode===0?fov:intro?37:mode===1?59:66
    if(camera.fov!==desiredFov) {
      camera.fov=desiredFov
      camera.updateProjectionMatrix()
    }
    function local(v:T.Vector3,x:number,y:number,z:number) {
      return v.set(x,y,z).applyMatrix4(player.matrixWorld)
    }
    if(mode===0) {
      const dt=Math.min(.1,Math.max(0,(now-previousTime)/1000))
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
      camera.rotateY(Math.PI+p.steer*.32-gaze)
      camera.rotateX(-.113+shake*.018-tilt)
      // Pull a rear pass slightly forward if the next frame is likely
      // to need new instruments. Never delay a mirror beyond its old deadline.
      const elapsed=now-lastMirror
      const compact=quality==='low'||quality==='native'
      const refresh=compact?60:32
      if(elapsed>refresh || elapsed<0 || (compact && !instruments && elapsed>=53)) {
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
      } else if(mode===1) {
        local(camera.position,0,2.65,-7.2)
        local(direction,0,1.25,5)
      } else {
        local(camera.position,eye.x*.66,eye.y+.018,1.08)
        local(direction,0,.63,12)
      }
      camera.up.set(0,1,0).applyQuaternion(player.quaternion)
      camera.lookAt(direction)
    }
    vehicles.prepare(frame,camera,mode,t,canvas.height)
    if(quality==='high'){
      advanced??=optics(renderer,scene,camera)
      advanced(mode===lastMode&&!intro?Math.min(.21,3.5/Math.max(1,now-previousTime)):0)
    }else renderer.render(scene,camera)
    lastMode=mode
    previousTime=now
    timer?.end().then(r=>{if(r)gpu.push(r.delta)})
    return (now===lastMirror?1:0) | (instruments?2:0)
  }
  return {render,resize,changeSky,loadDriver,setPaint:vehicles.setPaint,gpu,backend,renderer,adapter,economy}
}
