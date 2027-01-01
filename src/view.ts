import * as T from 'three/webgpu'
import { cameraProjectionMatrix,equirectUV,exp2,float,mix,modelViewMatrix,positionLocal,positionWorldDirection,texture,uniform,vec2,vec4 } from 'three/tsl'
import {daylight} from './daylight.ts'
import {shadowProfile,type ShadowQuality} from './shadowProfile.ts'
import { optics } from './optics.ts'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { createVehicles } from './vehicles.ts'
import { createHighway } from './highway.ts'
import {cloudTime,createLandscape,loadTerrain,setSun} from './landscape.ts'
import {createWater} from './water.ts'
import {createForest} from './forest.ts'
import {createSnowfall,createSplashes} from './snowfall.ts'
import {setSprayLight} from './spray.ts'
import {setConditions} from './telemetry.ts'
import {createGroundcover} from './groundcover.ts'
import {glassIsWet,keepFrame,setGlass} from './glass.ts'
import {overcast,rainClock,rainfall} from './weather.ts'
import {createLife} from './life.ts'
import {createLensDrops} from './lensDrops.ts'
import {atmosphere,cityGlow,createRanges} from './atmosphere.ts'
import {createCoast} from './coast.ts'
import {createCity} from './city.ts'
import {cityShadows} from './cityVisibility.ts'
import {routeWarmup} from './routeWarmup.ts'
import {bakeStreets} from './streetLight.ts'
import {SUNS,type Sky} from './suns.ts'
import {distance,road} from './road.ts'
import {showcaseShot,type CameraMount,type Showcase} from './showcase.ts'
import {createPausePoster} from './pausePoster.ts'
import type { Frame } from './types.ts'

export async function createView(canvas:HTMLCanvasElement, test:boolean,loaded:(label:string)=>void) {
  const params=new URLSearchParams(location.search)
  const integrated=params.get('gpu')==='integrated'
  const requestedShadows=params.get('shadowQuality')
  const shadowQuality:ShadowQuality=requestedShadows==='fine'||requestedShadows==='performance'?requestedShadows:'auto'
  const renderer=new T.WebGPURenderer({canvas, powerPreference:integrated?'low-power':'high-performance',antialias:true,reversedDepthBuffer:true})
  await renderer.init()
  loaded('Reading terrain')
  const backend='isWebGPUBackend' in renderer.backend?'WebGPU':'WebGL2'
  const device=(renderer.backend as {device?:GPUDevice}).device
  const adapter=device?.adapterInfo
  const economy=integrated || backend==='WebGL2' || adapter?.isFallbackAdapter ||
    (adapter?.vendor==='intel' && !/dg2|battlemage/.test(adapter.architecture))
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.03
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(64,1,.06,21500)
  // Small reflectors and distant glints sit on layer 3. The mirrors skip them.
  camera.layers.enable(3)
  const world=new T.Object3D()
  scene.add(world)
  const compressed=backend==='WebGPU' && renderer.hasFeature('texture-compression-bc') &&
    params.get('blocks')!=='off'
  const terrain=await loadTerrain()
  loaded('Building the coast')
  const ground=createLandscape(world,terrain,!!economy)
  const casters=cityShadows(world)
  async function panorama(name:Sky){
    const image=await new T.TextureLoader().loadAsync('/map/sky-'+name+'.webp')
    image.generateMipmaps=false
    image.minFilter=T.LinearFilter
    image.wrapS=T.RepeatWrapping
    image.colorSpace=T.NoColorSpace
    return image
  }
  // Advance as each of the ten independent pieces becomes available. Their
  // download order varies with caching, so count completions in one place.
  async function ready<T>(asset:T|Promise<T>){
    const result=await asset
    loaded('Building the coast')
    return result
  }
  const [vehicles,highway,landscape,water,forest,city,hdr,ranges,coast,clouds]=await Promise.all([
    ready(createVehicles(scene,!!economy && compressed,shadowProfile(!!economy,device?.limits.maxTextureDimension2D,shadowQuality).refined,!!economy)),
    ready(createHighway(world,terrain,compressed,casters,!!economy)),ready(ground),ready(createWater(world,terrain,!!economy)),
    ready(createForest(world,terrain,!!economy)),ready(createCity(world,terrain,!!economy,casters)),ready(new HDRLoader().loadAsync('/map/sky-day.hdr')),
    ready(createRanges(world,ground.then(g=>g.colors))),ready(createCoast(world,terrain,!!economy)),ready(panorama('day'))
  ])
  coast.setConcrete(highway.concrete)
  const selectShadows=casters.build()
  forest.addPlantings(city.plantings)
  city.park(vehicles.horizon,vehicles.everyday.slice(0,economy?4:6))
  bakeStreets(terrain.maps.streets,city.roofs.map)
  const life=createLife(world,terrain,city.clearance,vehicles.horizon,vehicles.everyday.slice(0,economy?3:5),!!economy)
  const snowfall=createSnowfall(scene,!!economy),rain=createSnowfall(scene,!!economy,true),splashes=economy?null:createSplashes(scene)
  const groundcover=await createGroundcover(world,terrain,landscape.details,!!economy)
  loaded('Setting the sun')
  // Static transforms are fixed in road coordinates. Block visibility,
  // material uniforms and the water's instance buffers still update normally.
  world.updateMatrixWorld(true)
  const movingLights:T.Light[]=[]
  world.traverse(node=>{
    // Filter receivers and decorative batches before the depth render list is built.
    if(node.castShadow)node.layers.enable(2)
    if(node instanceof T.Light){movingLights.push(node);return}
    node.matrixAutoUpdate=false
    node.matrixWorldAutoUpdate=false
  })
  // World-space transforms are baked. Skip recursive matrix updates in every
  // view and shadow pass, leaving the moving lights on the dynamic scene.
  for(const lamp of movingLights)scene.add(lamp)
  world.updateMatrixWorld=()=>{}
  const warmRoutes=economy && device?routeWarmup(world):null
  let warming=false
  // Turn each panorama until its own sun stands where the key light comes from.
  function facing(map:T.DataTexture,sky:Sky){
    const {data,width,height}=map.image as unknown as {data:Uint16Array,width:number,height:number}
    let best=-1,column=0
    for(let j=0;j<height*.52;j+=2)for(let i=0;i<width;i+=2){
      const k=(j*width+i)*4,v=T.DataUtils.fromHalfFloat(data[k])+T.DataUtils.fromHalfFloat(data[k+1])
      if(v>best){best=v;column=i}
    }
    // A long exposure picks up town glow. Turn it back into a deep blue night.
    if(sky==='night')for(let k=0;k<data.length;k+=4){
      const v=T.DataUtils.fromHalfFloat(data[k])*.3+T.DataUtils.fromHalfFloat(data[k+1])*.4+T.DataUtils.fromHalfFloat(data[k+2])*.3
      const star=v*.5/(1+v*.42)
      data[k]=T.DataUtils.toHalfFloat(star*.42)
      data[k+1]=T.DataUtils.toHalfFloat(star*.62)
      data[k+2]=T.DataUtils.toHalfFloat(star*1.15)
    }
    // Keep the sun's own disc from being counted twice, by the light and here.
    const cap=T.DataUtils.toHalfFloat(sky==='night'?6:22)
    for(let k=0;k<data.length;k++)if(data[k]>cap && (k&3)!==3)data[k]=cap
    map.mapping=T.EquirectangularReflectionMapping
    map.needsUpdate=true
    const [x,,z]=SUNS[sky]
    return (column/width-.5)*Math.PI*2-Math.atan2(z,x)
  }
  const turns={day:facing(hdr as T.DataTexture,'day')} as Record<Sky,number>
  // Keep the filtered lighting environment. For the visible sky use the
  // source panorama directly, avoiding a second, 1024px half-float cubemap.
  const rotation=uniform(new T.Matrix4())
  const directionUV=equirectUV(rotation.mul(vec4(positionWorldDirection,0)).xyz.normalize())
  const clearSkies:Partial<Record<Sky,T.Texture>>={day:clouds}
  const packed=uniform(1)
  const skyTexture=texture(clouds as T.Texture,vec2(directionUV.x,
    mix(directionUV.y,directionUV.y.mul(1.6).sub(.6),packed)),0)
  const skyIntensity=uniform(1)
  const skyglow=uniform(new T.Vector3())
  {
    // The panorama is the last opaque draw. Its depth test rejects pixels
    // under the dash, road, enclosed tunnel, traffic and port.
    const material=new T.NodeMaterial()
    const direction=modelViewMatrix.mul(vec4(positionLocal,0))
    const clip=cameraProjectionMatrix.mul(vec4(direction.xyz,1))
    // The dome is drawn last. With reversed depth the far plane has z=0,
    // otherwise it would cover the entire opaque world on economy devices.
    material.vertexNode=vec4(clip.xy,renderer.reversedDepthBuffer?float(0):clip.w,clip.w)
    const radiance=exp2(skyTexture.rgb.min(1).mul(Math.log2(89))).sub(1).mul(.25)
    // A low cloud ceiling catches scattered light above the city. The
    // horizon uses the same scattering colour as the geometry fog.
    const lowSky=directionUV.y.sub(.5).max(0).mul(3.6).oneMinus().max(0)
    material.colorNode=vec4(mix(skyTexture.rgb,radiance,packed).mul(skyIntensity)
      .add(skyglow.mul(lowSky.mul(lowSky).mul(.84).add(.16))),1)
    material.side=T.BackSide
    material.depthWrite=false
    material.fog=false
    const dome=new T.Mesh(new T.SphereGeometry(1,32,32),material)
    dome.renderOrder=100
    dome.frustumCulled=false
    scene.add(dome)
  }
  const air=atmosphere(scene)
  const light=daylight(renderer,scene,!!economy,vehicles.prepareShadows,shadowQuality)
  const skies={day:hdr} as Record<Sky,T.DataTexture>,grey:Partial<Record<Sky,T.DataTexture>>={}
  let raining=0
  const lens=createLensDrops(scene,!!economy)
  // Backdrop strength, lamps, road moisture.
  const moods={day:[1,0,0],sunset:[.48,.38,.29],night:[.075,1,.49]} as const
  let sky:Sky='day'
  async function changeSky(next:Sky,wet=raining) {
    if(!skies[next]){
      const [map,visible]=await Promise.all([
        new HDRLoader().loadAsync('/map/sky-'+next+'.hdr') as Promise<T.DataTexture>,
        next==='sunset'?panorama(next):undefined
      ])
      if(visible)clearSkies[next]=visible
      turns[next]=facing(map,next)
      skies[next]=map
    }
    sky=next
    raining=wet
    const [strength,glow,damp]=moods[sky],lamps=Math.max(glow,raining*.3)
    // The grey sky is made from the clear one the first time it rains.
    const map=raining?grey[sky]??=overcast(skies[sky],sky):skies[sky]
    rainfall.value=raining
    setConditions(sky,raining)
    scene.environment=map
    scene.backgroundRotation.y=scene.environmentRotation.y=turns[sky]
    rotation.value.makeRotationFromEuler(scene.backgroundRotation).transpose()
    const visible=raining?undefined:clearSkies[sky]
    skyTexture.value=visible??map
    packed.value=visible?1:0
    skyIntensity.value=strength
    air.set(sky,raining)
    skyglow.value.set(0,0,0)
    setSun(sky,raining)
    light.setSky(sky,raining)
    water.setSky(sky,raining)
    highway.setNight(lamps,damp)
    city.setNight(lamps)
    coast.setNight(lamps)
    life.setNight(lamps)
    landscape.setNight(lamps)
    forest.setSky(sky,raining)
    groundcover.setGlow((sky==='day'?.16:sky==='sunset'?.1:0)*(1-.6*raining))
    const falling=sky==='day'?1:sky==='sunset'?.7:.22
    rain.setGlow(falling)
    splashes?.setGlow(falling)
    lens.setLight(sky==='day'?1:sky==='sunset'?.5:.08)
    lens.clear()
    setSprayLight(sky==='day'?1:sky==='sunset'?.55:.12)
    snowfall.setGlow(sky==='day'?1:sky==='sunset'?.75:.3)
    lastMirror=-1000
    lastMode=-1
  }
  const rear=new T.PerspectiveCamera(31,4,.15,2600)
  rear.layers.enable(4)
  // All three mirror UV crops fit this subrectangle. Keep the original
  // texel density while omitting the unused outer rows and columns.
  rear.setViewOffset(768,192,96,28,576,136)
  // Each refresh clears the mirror. Only the resolved color survives.
  const mirror=new T.RenderTarget(576,136,{type:T.HalfFloatType,resolveDepthBuffer:false,
    storeMultisampledColorBuffer:false,storeMultisampledDepthBuffer:false})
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
  const direction=new T.Vector3(),velocity=new T.Vector3()
  let shadeNow=1
  const timer=new T.GPUTimer(renderer)
  let lastProbe=-Infinity,pendingProbe=false,freshGPU:number|undefined
  let probeSupported=!!device?.features.has('timestamp-query')
  function timing(){
    const sample=freshGPU
    freshGPU=undefined
    return sample
  }
  const gpu:number[]=[]
  const pipelines:Partial<Record<string,ReturnType<typeof optics>>>={}
  let pipeline='',shutter=0
  let previousTime=0, lastMode=-1, gaze=0, tilt=0, lean=0, surge=0
  let lastHeading=0, headingLag=0, lastS=0
  let mount:CameraMount|undefined
  let drawPoster:ReturnType<typeof createPausePoster>|undefined
  let switchAt=-Infinity
  const startRotation=new T.Quaternion(),source=new T.Quaternion()
  // Widen the lens gradually above 100 km/h for a stronger sense of speed.
  let motion=true
  // A brief push after a tight pass, decaying in about a third of a second.
  let kick=0
  function pulse(strength:number){kick=Math.max(kick,strength)}
  function setMotion(on:boolean){motion=on;vehicles.setMotion(on)}
  let quality='high', lastMirror=-1000,mirrorDue=0
  const cinematic=()=>quality==='high'||quality==='ultra'
  let targetWidth=0,targetHeight=0,scale=1
  function resolution(value:number){
    scale=quality==='native'?1:value
    const ratio=cinematic()?1:scale
    const width=Math.round(targetWidth*ratio),height=Math.round(targetHeight*ratio)
    if(width!==canvas.width||height!==canvas.height)renderer.setSize(width,height,false)
    freshGPU=undefined
  }
  function dimensions(){
    return {scale,width:quality==='ultra'?Math.floor(targetWidth*scale):canvas.width,
      height:quality==='ultra'?Math.floor(targetHeight*scale):canvas.height,targetWidth,targetHeight}
  }
  function resize(preset:string,exposure:number) {
    shutter=exposure
    const next=preset==='high'||preset==='ultra'?preset:shutter?'forward':''
    if(pipeline!==next)pipelines[pipeline]?.release()
    if(!pipeline && next){
      // Postprocessing supplies its own HDR target. Free the forward pass's full-size MSAA buffers.
      const target=renderer.getCanvasTarget()
      target.dispose()
      renderer.setCanvasTarget(target)
    }
    pipeline=next
    quality=preset
    const w=innerWidth,h=innerHeight
    // Ultra supersamples at 125% up to a 1440p-class output budget. Adaptive
    // resolution still scales the scene independently of the TAA history.
    const pixels=preset==='ultra'?2560*1600:preset==='medium'?1600*1000:preset==='low'?1280*800:Infinity
    const limit=(device?.limits.maxTextureDimension2D??8192)/Math.max(w,h)
    const ratio=Math.min(devicePixelRatio*(preset==='ultra'?1.25:1),limit,Math.sqrt(pixels/(w*h)))
    targetWidth=Math.max(1,Math.round(w*ratio))
    targetHeight=Math.max(1,Math.round(h*ratio))
    // Match mirror texel density to the display, keeping the same three UV crops.
    const mirrorScale=cinematic()?Math.max(1.5,Math.round(targetHeight/340)/2):1
    mirror.samples=cinematic()?4:0
    mirror.setSize(576*mirrorScale,136*mirrorScale)
    resolution(1)
    lastMirror=-1000
    lastMode=-1
    camera.aspect=w/h
    camera.updateProjectionMatrix()
  }
  function selectWorld(eye:T.PerspectiveCamera,mirror=false){
    const frustum=landscape.select(eye,mirror)
    if(economy && !warming)highway.select(frustum,light.volume,mirror)
    city.select(frustum,light.volume,quality==='ultra',eye.position)
    ranges(frustum)
    forest.select(eye,mirror)
    if(warming)warmRoutes?.(true)
  }
  function render(frame:Frame,mode:number,now:number,fov:number,lookX=0,lookY=0,adaptive=false,showcase?:Showcase) {
    const p=frame.player, t=frame.tick/120, intro=mode===-1
    // A single outstanding async query bounds probing overhead. Timestamp
    // profiling remains opt-in per frame, separate from ordinary driving.
    const probe=test || (adaptive && probeSupported && !pendingProbe && now-lastProbe>185)
    if(probe){timer.begin();lastProbe=now;pendingProbe=true}
    const {player,eye}=vehicles.drivers[p.model]
    // Capture before vehicles.update moves the car from its interpolated
    // driving pose to the frozen physics pose. Stay in that car's local frame.
    if(!showcase || showcase.progress>=1)mount=undefined
    else if(!mount && lastMode>=0 && lastMode<=2){
      const {x,y,z}=player.worldToLocal(camera.position.clone())
      mount={x,y,z,fov:camera.fov}
      startRotation.copy(player.quaternion).invert().multiply(camera.quaternion)
    }
    // Keep instruments, mirrors and clear glass until the lens is outside.
    const inCabin=showcase?.from==='cockpit' && showcase.progress<.16 && !!mount
    const instruments=vehicles.update(frame,inCabin?0:mode,t)
    player.updateWorldMatrix(false,true)
    highway.update(p,player.matrixWorld,player.position,frame.tick)
    // Load forests ahead of a jump or a menu, then a stand at a time.
    const jumped=Math.abs(distance(p.s,lastS))>60 || intro
    forest.update(player.position.x,player.position.z,jumped)
    const sunlit=sky==='night'?1:terrain.sample(terrain.light,sky==='day'?1:2,player.position.x,player.position.z)
    shadeNow=jumped?sunlit:shadeNow+(sunlit-shadeNow)*.06
    const glow=sky==='night'?cityGlow(player.position.x,player.position.y,player.position.z):0
    if(sky==='night'){
      skyglow.value.set(.013+.027*raining,.022+.021*raining,.041+.013*raining).multiplyScalar(glow)
      air.scatter(skyglow.value)
    }
    light.update(frame,shadeNow,glow)
    selectShadows(light.volume)
    city.update(t,player.position)
    coast.update(t,player.position)
    life.update(t,player.position)
    const here=road(p.s,0,p.route)
    velocity.set(Math.sin(here.yaw+p.yaw),0,Math.cos(here.yaw+p.yaw)).multiplyScalar(p.speed)
    groundcover.update(player.position.x,player.position.z,Math.sin(here.yaw),Math.cos(here.yaw),t)
    cloudTime.value=t%36000
    // It snows harder on the pass when it rains below. The tunnel stays dry.
    snowfall.update(here.snow*(1+.5*raining),player.matrixWorld,velocity,t)
    const pouring=here.wet?raining*(1-here.snow):0
    rain.update(pouring,player.matrixWorld,velocity,t)
    splashes?.update(pouring,player.matrixWorld,t)
    rainClock.value=t%1000
    // Following closely means driving through somebody else's spray.
    let soaking=0
    for(const a of frame.traffic){
      const gap=distance(a.s,p.s)
      if(gap<4 || gap>45 || a.d<0 || (a.route??0)!==(p.route??0) || Math.abs(a.d-p.d)>2.7)continue
      soaking=Math.max(soaking,(1-gap/45)*Math.min(1,a.speed/25)*(a.model===3 || a.model===4?1:.6))
    }
    // Outside cameras get a wet lens instead of a wet windscreen.
    lens.update(mode===1 || mode===2,pouring,soaking,p.speed,camera.aspect,t,intro && raining>0)
    setGlass(pouring,soaking*pouring,sky==='day'?.8:sky==='sunset'?.4:.05,p.speed,t)
    const shake=p.impact*Math.sin(58*t)
    const rush=motion && !intro?6*T.MathUtils.smoothstep(Math.abs(p.speed),28,78)+kick*2.4:0
    kick=kick<.01?0:kick*Math.exp(-Math.min(100,Math.max(0,now-previousTime))/130)
    const shot=intro && showcase?showcaseShot(p,camera.aspect,showcase,mount):null
    // Ease into each driving mount from a safe position on the same side
    // of the body. Never take a shortcut through the roof or windscreen.
    if(mode!==lastMode)switchAt=!warming && mode>=0 && mode<3 ? now : -Infinity
    const slide=motion && !warming && !intro ? (1-T.MathUtils.smoothstep(now-switchAt,0,mode===1?375:260)) : 0
    const desiredFov=shot?shot.fov:mode===3?59:(mode===0?fov:intro?37:mode===1?59:66)+rush+slide*(mode===0?4:mode===1?2:3)
    if(shot){
      camera.fov=desiredFov
      const aspect=camera.aspect
      camera.setViewOffset(aspect,1,shot.offsetX*aspect,shot.offsetY,aspect,1)
    }else if(camera.view?.enabled){
      camera.fov=desiredFov
      camera.clearViewOffset()
    }else if(camera.fov!==desiredFov) {
      camera.fov=desiredFov
      camera.updateProjectionMatrix()
    }
    function local(v:T.Vector3,x:number,y:number,z:number) {
      return v.set(x,y,z).applyMatrix4(player.matrixWorld)
    }
    // The eye leads a corner and the chase arm trails it. Measure the actual
    // chassis rotation so countersteering or turning at rest cannot jerk the view.
    const dt=Math.min(.1,Math.max(0,(now-previousTime)/1000))
    const heading=here.yaw+p.yaw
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
      camera.position.y+=shake*.027+.028*slide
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
        selectWorld(rear,true)
        renderer.setRenderTarget(mirror)
        renderer.render(scene,rear)
        renderer.setRenderTarget(null)
        player.visible=true
      }
    } else {
      if(shot) {
        local(camera.position,shot.x,shot.y,shot.z)
        local(direction,shot.aimX,shot.aimY,shot.aimZ)
      } else if(intro) {
        local(camera.position,3.08,1.36,-6.62)
        local(direction,.15,1.08,3.15)
      } else if(mode===3) {
        // Keep the whole plate in view even in narrow garage windows.
        const {x,y,z}=vehicles.drivers[p.model].plate.position
        local(camera.position,x+.032,y+.048,z-Math.max(.396,.655/camera.aspect))
        local(direction,x,y,z)
      } else if(mode===1) {
        const turn=Math.sin(headingLag),forward=Math.cos(headingLag)
        local(camera.position,7.2*turn,2.65+.26*slide,-(7.2+.47*slide)*forward)
        local(direction,-5*turn,1.25,5*forward)
      } else {
        local(camera.position,eye.x*.66,eye.y+.018+.075*slide,1.08+.19*slide)
        local(direction,0,.63,12)
      }
      // Preserve the road bank while isolating the chase rig from body roll.
      const correction=mode===1?p.roll*.68:0
      camera.up.set(Math.sin(correction),Math.cos(correction),0).applyQuaternion(player.quaternion)
      camera.lookAt(direction)
      if(shot && shot.handoff<1){
        source.multiplyQuaternions(player.quaternion,startRotation)
        camera.quaternion.slerp(source,1-shot.handoff)
      }
    }
    light.capture()
    vehicles.prepare(frame,camera,mode,t,targetHeight,false,!!shot)
    selectWorld(camera)
    water.update(camera.position,t)
    if(pipeline){
      const advanced=pipelines[pipeline]??=optics(renderer,scene,camera,pipeline)
      const continuous=mode===lastMode && mode>=0 && mode<3 && !jumped && dt>0 && dt<.1
      const amount=continuous?Math.min(.85,shutter/(dt*1000))*T.MathUtils.smoothstep(Math.abs(p.speed),2,14):0
      advanced.render(amount,scale,mode)
    }else renderer.render(scene,camera)
    if(showcase?.poster){
      drawPoster??=createPausePoster(renderer)
      drawPoster(player,camera,showcase.poster)
    }
    if(!cinematic() && (mode===0?glassIsWet():lens.wet))keepFrame(renderer)
    if(warming)warmRoutes?.(false)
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
  function setWarming(on:boolean,racers?:readonly {id:number,model:number}[]){
    warming=on
    vehicles.setWarming(on,racers)
    city.setWarming(on)
    highway.setWarming(on)
  }
  await changeSky('day')
  loaded('Loading your car')
  return {idle:async()=>{await device?.queue.onSubmittedWorkDone()},scene,terrain,get rain(){return raining},get night(){return sky==='night'},
    get drivingMode(){return lastMode>=0 && lastMode<=2?lastMode:undefined},
    render,resize,light,timing,dimensions,targets:()=>pipelines[pipeline]?.sizes(),resolution,changeSky,loadDriver,setMotion,pulse,setWarming,setPaint:vehicles.setPaint,gpu,backend,renderer,adapter,economy}
}
