import * as THREE from 'three/webgpu'
import {mrt,vec4} from 'three/tsl'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { createSpray } from './spray.ts'
import { createSkidMarks } from './skidMarks.ts'
import { fitLenses, trafficLights, lightEffects } from './lamps.ts'
import { createPlates, mountedPlate } from './plates.ts'
import { flatSix } from './flatSix.ts'
import { registerBlocks } from './blocks.ts'
import { cabinRange } from './cabinRange.ts'
import { driver } from './driver.ts'
import { bindDriverShade, bridgeShadeGain } from './bridgeShade.ts'
import { playerShadows, trafficShadows } from './vehicleShadows.ts'
import { trafficModels } from './sim.ts'
import { specs, wheelAngle } from './dynamics.ts'
import { road, distance, LENGTH } from './road.ts'
import { createRoadFeel } from './roadFeel.ts'
import { loadDashFonts } from './gauges.ts'
import { mergeParts } from './mergeParts.ts'
import { blinking, lit, playerSignals } from './signals.ts'
import { hidesRearWheels, poseWheel } from './wheelPose.ts'
import { rainfall } from './weather.ts'
import { rainGlass, glassIsWet } from './glass.ts'
import type { CarPose, Frame } from './types.ts'

const models=trafficModels.map(m=>m.id)
const paint = [0xb6c0c8, 0x344356, 0x752527, 0x17191e, 0xe5e2d7, 0x213644, 0x727b80, 0x345149,
  0x393b3f, 0x9f9d93, 0x204381, 0xd9dada, 0x45444c].map(hex => new THREE.Color(hex))

// Share the same paint instance across every LOD, including mirror passes.
const workPaint=[0xe0e2dc,0xcacaca,0xe5e2d9,0x243b59,0xdfdeda,0xdddcd7,0x68757c].map(hex=>new THREE.Color(hex))
const supercar=[0xf47912,0x9bbc2d,0x34373c,0x158485,0xf3bd20,0x542e72,0xe5e1da].map(hex=>new THREE.Color(hex))
const coupe=[0xb7c1c7,0x104193,0xa21b20,0xe8ece9,0x31353d,0x648099].map(hex=>new THREE.Color(hex))
const finishes=models.map(id=>id==='express'||id==='npr'?workPaint:id==='aventador'?supercar:id==='e46'?coupe:paint)

// The same driver often stays in an instance slot for hundreds of frames.
// Compare in GPU precision and upload only changed paint and lens entries.
function writeInstance(data:THREE.InstancedBufferAttribute,index:number,x:number,y:number,z:number){
  if(data.getX(index)===Math.fround(x) && data.getY(index)===Math.fround(y) && data.getZ(index)===Math.fround(z))return
  data.setXYZ(index,x,y,z)
  data.addUpdateRange(index*3,3)
  data.needsUpdate=true
}

function shadowMap() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(64,64,0,64,64,64)
  g.addColorStop(0, '#000f')
  g.addColorStop(.62, '#000e')
  g.addColorStop(1, '#0000')
  ctx.fillStyle = g
  ctx.fillRect(0,0,128,128)
  return new THREE.CanvasTexture(canvas)
}

// A clear layer over the metallic base gives sharp reflections above a softer
// flake highlight. Compact presets keep the imported finish and its cost.
function lacquer(paint:THREE.MeshStandardMaterial){
  const coat=paint as THREE.MeshPhysicalMaterial
  if(!coat.isMeshPhysicalMaterial)return ()=>{}
  const {clearcoat,clearcoatRoughness}=coat
  let glossy=false
  return (on:boolean)=>{
    if(on===glossy)return
    glossy=on
    coat.clearcoat=on?1:clearcoat
    coat.clearcoatRoughness=on?.045:clearcoatRoughness
    coat.needsUpdate=true
  }
}

export async function createVehicles(scene: THREE.Scene,compressed:boolean,refinedCasters=false,economy=false) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  if(compressed)registerBlocks(loader)
  // Production builds can gzip a whole model. Unpack it with the browser's own
  // decoder. Development and older builds serve the plain file.
  async function asset(name:string){
    const base=`${import.meta.env.BASE_URL}cars/`
    const response=await fetch(`${base}${name}.glb`)
    if(!response.ok)throw Error('Car model unavailable: '+name)
    let data=await response.arrayBuffer()
    const head=new Uint8Array(data,0,2)
    if(head[0]===0x1f && head[1]===0x8b)
      data=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    return (await loader.parseAsync(data,base)).scene
  }
  await loadDashFonts()
  const [horizon,...traffic]=await Promise.all(['horizon',...models].map(asset))
  const packTrafficShadows=trafficShadows(scene,horizon,traffic,refinedCasters)
  type Rig=ReturnType<typeof flatSix>&{plate:ReturnType<typeof mountedPlate>,visibility:ReturnType<typeof cabinRange>,shade:ReturnType<typeof bindDriverShade>,updateShadows:()=>void,drops:(on:boolean)=>void,setGloss:(on:boolean)=>void,signals:ReturnType<typeof playerSignals>}
  const drivers:Rig[]=[]
  const cache=new Map<string,Rig>()
  let active:Rig|undefined
  // Keep decoded CPU data for re-selection. Release the old car's device
  // resources after the new car loads, so a failed swap leaves it drivable.
  function park(rig:Rig){
    scene.remove(rig.player)
    const geometry=new Set<THREE.BufferGeometry>()
    const materials=new Set<THREE.Material>()
    const textures=new Set<THREE.Texture>()
    rig.player.traverse(node=>{
      const mesh=node as THREE.Mesh
      if(!mesh.isMesh)return
      if(mesh instanceof THREE.InstancedMesh)mesh.dispose()
      geometry.add(mesh.geometry)
      if(Array.isArray(mesh.material))for(const mat of mesh.material)materials.add(mat)
      else materials.add(mesh.material)
    })
    for(const mat of materials){
      for(const value of Object.values(mat)){
        if(value instanceof THREE.Texture && !value.isRenderTargetTexture)textures.add(value)
      }
      mat.dispose()
    }
    for(const g of geometry)g.dispose()
    for(const texture of textures)texture.dispose()
  }
  async function loadDriver(index:number,compact:boolean) {
    const flat=compact?(compressed?'flat-six-bc':'flat-six-lite'):'flat-six'
    const original=index===4?'flat-six-lite':specs[index].id
    const name=index===4?flat:original+(compressed?'-bc':'')
    let rig=cache.get(name)
    if(!rig){
      const model=name.endsWith('-bc')?await asset(name).catch(()=>asset(original)):await asset(name)
      const car=index===4?flatSix(model,economy):driver(model,index,economy)
      // Nested glTF groups reset Three's inherited group order. Give each
      // opaque draw priority so the dash can reject occluded road fragments.
      car.player.traverse(node=>{
        const mesh=node as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>
        if(!mesh.isMesh || mesh.material.transparent)return
        mesh.renderOrder=-3
        const mat=mesh.material
        // Marine haze begins outside the cabin. Keep the atmospheric
        // integration off the dashboard and other sheltered surfaces.
        if(mat.userData.interior)mat.fog=false
        mesh.receiveShadow=!!mat.isMeshStandardMaterial && !mat.userData.window &&
          !/light|lamp|mirror|lens|reflector/i.test(mat.name) && (mat.userData.interior || mat.emissive.getHex()===0)
      })
      const signals=playerSignals(car.player,index)
      mergeParts(car.player)
      const drops=rainGlass(car.player,car.windows,car.eye,economy,index)
      const updateShadows=playerShadows(model,car.wheels,car.radii)
      const plate=mountedPlate(0,index)
      car.player.add(plate)
      rig={...car,plate,drops,visibility:cabinRange(model,car.eye),shade:bindDriverShade(car.player,car.paint),updateShadows,setGloss:lacquer(car.paint),signals}
      // view.render updates the driver once after the suspension and steering.
      // Mirror and shadow traversals can then reuse those same world matrices.
      car.player.updateMatrixWorld=()=>{}
      cache.set(name,rig)
    }
    rig.setGloss(!compact)
    if(rig!==active){
      if(active)park(active)
      scene.add(rig.player)
      active=rig
      drivers[index]=rig
    }
    return rig
  }
  const batches:{mesh:THREE.InstancedMesh, shared?:THREE.InstancedMesh}[]=[]
  function batch(geometry: THREE.BufferGeometry, material: THREE.Material, count=256, shared?:THREE.InstancedMesh) {
    const mesh = new THREE.InstancedMesh(geometry,material,shared?0:count)
    // Body, trim and lenses stay in lockstep for each LOD. Use one versioned
    // buffer per group so later draws can reuse the first draw's upload.
    if(shared)mesh.instanceMatrix=shared.instanceMatrix
    mesh.frustumCulled=false
    mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false
    batches.push({mesh,shared})
    scene.add(mesh)
    return mesh
  }
  const metal = new THREE.MeshStandardMaterial({ roughness: .24, metalness: .47 })
  const trim = new THREE.MeshStandardMaterial({ vertexColors:true, roughness: .26, metalness: .36 })
  const tire = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.47,metalness:.22})
  const lamps = trafficLights()
  // Existing color instancing multiplies the baked trim/wheel vertex
  // colors. Initialize to unshaded, so cars outside a crossing do not
  // generate any repeat color uploads in either camera pass.
  function shadeBuffer(mesh:THREE.InstancedMesh) {
    const colors=new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*3).fill(1),3)
    mesh.instanceColor=colors
    return colors
  }
  const fleet = traffic.map((source,i) => ['near_', 'far_', i+'_'].map((lod,level) => {
    const root=level===2?horizon:source
    function geometry(key: string) {
      return (root.getObjectByName(lod+key) as THREE.Mesh).geometry
    }
    const body=batch(geometry('paint'),metal)
    const details=batch(geometry('trim'),trim,0,body)
    const shade=shadeBuffer(details)
    body.receiveShadow=details.receiveShadow=level===0
    const lights=batch(geometry('lights'),lamps,0,body)
    const state=fitLenses(lights.geometry,i,level,body.instanceMatrix.count)
    const paints=new THREE.InstancedBufferAttribute(new Float32Array(body.instanceMatrix.count*3),3)
    body.instanceColor=paints
    return {body,state,paints,shade}
  }))
  const runningGear = traffic.map(root => {
    const wheel=root.getObjectByName('near_wheel') as THREE.Mesh
    const hubs=wheel.userData.hubs as [number,number,number][]
    // Round the number of rotations per lap so wheels do not jump at s = 0.
    const rate=Math.round(LENGTH/(2*Math.PI*hubs[0][1]))*2*Math.PI/LENGTH
    const mesh=batch(wheel.geometry,tire)
    mesh.receiveShadow=true
    return {mesh,hubs,rate,shade:shadeBuffer(mesh)}
  })
  const hubPose=new THREE.Object3D()
  const contact=new THREE.MeshBasicNodeMaterial({map:shadowMap(), transparent:true, depthWrite:false})
  contact.mrtNode=mrt({normalRough:vec4(0)})
  const shadow = batch(new THREE.PlaneGeometry(3.2,6.5).rotateX(-Math.PI/2).translate(0,.017,0),contact)
  const illuminate=lightEffects(batch)
  const skidMarks=createSkidMarks(scene)
  const spray=createSpray(scene)
  const plates=createPlates(scene)
  const transform = new THREE.Object3D()
  const local = new THREE.Matrix4()

  function pose(car:CarPose,path:ReturnType<typeof road>) {
    transform.position.set(path.x,path.y,path.z)
    transform.rotation.set(-Math.atan(path.grade),path.yaw,path.bank,'YXZ')
    transform.rotateY(car.yaw)
    transform.updateMatrix()
  }
  // The sun, mirror and forward passes place the same traffic. Sample the road
  // and build each transform once per presented frame. IDs are stable.
  interface Placed {frame:Frame|undefined,matrix:THREE.Matrix4,path:ReturnType<typeof road>}
  const placed:Placed[]=[]
  let presented:Frame|undefined
  function place(car:CarPose){
    let entry=placed[car.id]
    if(!entry)entry=placed[car.id]={frame:undefined,matrix:new THREE.Matrix4(),path:road(0)}
    if(entry.frame!==presented || !presented){
      entry.path=road(car.s,car.d,car.route)
      pose(car,entry.path)
      entry.matrix.copy(transform.matrix)
      entry.frame=presented
    }
    return entry
  }
  // Rain soaks every open road. On the pass, tires throw up powder instead.
  const soaked=(path:ReturnType<typeof road>)=>path.wet?Math.max(path.wet,rainfall.value*.85*(1-path.snow),path.snow*.62):0
  const shadowPose=(car:CarPose)=>place(car).matrix
  function prepareShadows(frame:Frame,reach:number,refined=false) {
    drivers[frame.player.model].updateShadows()
    packTrafficShadows(frame.player,frame.traffic,reach,refined,shadowPose)
  }
  function effects(car:CarPose,range:number,time:number,wet:number,camera:THREE.Camera,signal=0,wake=true) {
    if(wake)spray.emit(car,transform.matrix,wet,range,time)
    if(car.id!==0 && (car.model===3||car.model===4)){
      const {width,length}=trafficModels[car.model]
      local.makeScale(width/1.9,1,length/4.65).premultiply(transform.matrix)
      shadow.setMatrixAt(shadow.count++,local)
    }else shadow.setMatrixAt(shadow.count++,transform.matrix)
    const body=car.id===0?drivers[car.model].player.matrixWorld:transform.matrix
    return illuminate(car.id===0?models.length+car.model:car.model,body,transform.matrix,camera.position,
      car.brake>.02,signal,wet,range)
  }
  const spin=[0,0,0,0]
  const still={heave:0,pitch:0}
  let last = 0, motion = true, warming = false
  const nothing=new THREE.Matrix4().makeScale(0,0,0)
  const feel=createRoadFeel()
  function update(frame:Frame, mode:number,time:number) {
    const cockpit=mode===0
    const p = frame.player
    presented=frame
    const {player,screens,windows,setBrake,steering,wheels,calipers,radii}=drivers[p.model]
    skidMarks(frame,wheels)
    pose(p,road(p.s,p.d,p.route))
    player.position.copy(transform.position)
    player.quaternion.copy(transform.quaternion)
    const dt=Math.min(.1,Math.max(0,time-last))
    last = time
    if(!motion || mode===-1)feel.reset()
    const {FRONT,WHEELBASE}=specs[p.model]
    const {heave,pitch:bump}=motion && mode!==-1?feel.update(p.s,p.d,dt,FRONT,WHEELBASE):still
    // Boosted brakes load the nose harder than the springs could travel. Firm up
    // the visible dive past the standard range to keep the bumper off the road.
    const dive=p.pitch<-.05?-.05+(p.pitch+.05)*.25:p.pitch
    const pitch=dive+bump
    player.position.y+=heave
    player.rotateX(-pitch)
    player.rotateZ(p.roll)
    steering.rotation.z = -p.steer*specs[p.model].steeringRatio
    // Hidden wheels keep moving, so their shadows and skid marks stay right.
    const bareRear=hidesRearWheels(p.model,mode)
    for(const [i,hub] of calipers.entries()){
      hub.visible=!cockpit && mode!==2 && !(bareRear && i>1)
      hub.rotation.y=wheelAngle(p.steer,i,p.model)
      hub.position.y=radii[i]-hub.position.x*p.roll-hub.position.z*pitch-heave
    }
    for (const [i,wheel] of wheels.entries()) {
      wheel.visible=!cockpit && mode!==2 && !(bareRear && i>1)
      spin[i]=(spin[i]+p.tread[i]*dt/radii[i])%(2*Math.PI)
      const {x,z} = wheel.position
      wheel.position.y = radii[i] - x*p.roll - z*pitch - heave
      const steer=i<2?calipers[i].rotation.y:0
      poseWheel(wheel.quaternion,p.model,i,spin[i],steer)
      wheel.userData.steer=steer
    }
    drivers[p.model].shade.update(p.s,p.route)
    setBrake(p.brake)
    const [left,right]=lit(p.signal,p.signalTicks)
    drivers[p.model].signals(left,right,!cockpit,warming)
    for(const glass of windows)glass.visible=!cockpit
    drivers[p.model].drops(cockpit && (glassIsWet() || warming))
    screens.show(cockpit)
    drivers[p.model].plate.visible=mode!==0 && mode!==2
    drivers[p.model].mirror.visible=cockpit
    return cockpit && screens.update(p,time)
  }

  // The two views look in opposite directions. Pack visible actors separately
  // so a car behind the driver costs no vertex work in the forward pass.
  const frustum=new THREE.Frustum(),projection=new THREE.Matrix4()
  const bounds=new THREE.Sphere()
  function prepare(frame:Frame,camera:THREE.PerspectiveCamera,mode:number,time:number,viewportHeight:number,rear=false,showcase=false) {
    const p=frame.player
    for(const {mesh} of batches)mesh.count=0
    spray.clear()
    plates.begin(warming)
    camera.updateMatrixWorld()
    if(!rear)drivers[p.model].visibility(camera,mode===0)
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(projection,camera.coordinateSystem,camera.reversedDepth)
    if(!rear && mode!==0){
      const path=road(p.s,p.d,p.route)
      pose(p,path)
      const [left,right]=lit(p.signal,p.signalTicks)
      effects(p,0,time,soaked(path),camera,left && right?2:+left-+right)
    }else if(rear){
      // Keep the player's body, lamps, plate and shadow out of the rear pass,
      // but show the wet-tire wake trailing behind it.
      const path=road(p.s,p.d,p.route)
      pose(p,path)
      spray.emit(p,transform.matrix,soaked(path),0,time,{camera,wheels:drivers[p.model].wheels})
    }
    // Switch when body width is around 12 pixels. Use actual optics and
    // framebuffer dimensions, including the higher angular density of zoom.
    const nearRange=rear?28:46
    const player0=drivers[p.model].player.position
    const farRange=Math.max(nearRange+25,viewportHeight*camera.projectionMatrix.elements[5]/12)
    for (const car of frame.traffic) {
      const stations = Math.abs(distance(car.s,p.s))
      if (stations > 760) continue
      // Roads run side by side here, so judge visibility by real distance.
      const placedCar=place(car),range=(car.route??0)===(p.route??0) ? stations : Math.hypot(placedCar.path.x-player0.x,placedCar.path.z-player0.z)
      if (range > 760) continue
      const {path,matrix}=placedCar
      // A menu camera can orbit through a neighbouring lane during a pass.
      // Leave that small swept circle clear without moving any simulated cars.
      if(showcase && Math.hypot(path.x-player0.x,path.z-player0.z)<10)continue
      bounds.center.set(path.x,path.y+.72,path.z)
      // Keep a margin for a car whose wake crosses the edge of the view.
      bounds.radius=range<80?20:6.6
      if(!frustum.intersectsSphere(bounds)) continue
      transform.matrix.copy(matrix)
      const signal=blinking(car.signalTicks)?-car.signal:0
      const view=effects(car,range,time,soaked(path),camera,signal,!rear || range<70)
      bounds.radius=car.model===4?4.45:3.35
      if(!frustum.intersectsSphere(bounds))continue
      const shade=bridgeShadeGain(car.s,car.route)
      // The sign of local camera Z works in both mirrors and forward views.
      // Vans and trucks also have visible side decals in the same batch.
      if(range<40 && (view<0 || car.model===3 || car.model===4))plates.add(car,transform.matrix,shade)
      const forward=Math.cos(car.yaw)>0
      if(range<nearRange) {
        const {hubs,mesh,rate,shade:wheelShade}=runningGear[car.model]
        const angle=car.s*rate*(forward?1:-1)
        const steer=path.curvature*(forward?2.8:-2.8)
        for(const [x,y,z] of hubs){
          hubPose.position.set(x,y,z)
          hubPose.rotation.set(angle,z>0?steer:0,0,'YXZ')
          if(x<0)hubPose.rotateY(Math.PI)
          hubPose.updateMatrix()
          local.multiplyMatrices(transform.matrix,hubPose.matrix)
          writeInstance(wheelShade,mesh.count,shade,shade,shade)
          mesh.setMatrixAt(mesh.count++,local)
        }
      }
      const {body,state,paints,shade:trimShade} = fleet[car.model][range < nearRange ? 0 : range < farRange ? 1 : 2]
      const colors=finishes[car.model]
      const color=colors[car.id % colors.length]
      writeInstance(paints,body.count,color.r*shade,color.g*shade,color.b*shade)
      writeInstance(trimShade,body.count,shade,shade,shade)
      // Both front and rear lens smoothsteps saturate outside this range.
      writeInstance(state,body.count,car.brake,signal,Math.max(-.5,Math.min(.5,view)))
      body.setMatrixAt(body.count++,transform.matrix)
    }
    spray.flush()
    plates.flush(warming)
    // Loading frames also draw every empty batch once at zero size, so its
    // shader exists before a brake light, signal or new model first appears.
    if(warming)for(const {mesh,shared} of batches)if(!shared && !mesh.count)mesh.setMatrixAt(mesh.count++,nothing)
    for(const {mesh:batch,shared} of batches) {
      if(shared)batch.count=shared.count
      batch.visible=batch.count>0
      if(!batch.visible)continue
      if(!shared){
        batch.instanceMatrix.clearUpdateRanges()
        batch.instanceMatrix.addUpdateRange(0,batch.count*16)
        batch.instanceMatrix.needsUpdate=true
      }
      if(batch.instanceColor && batch.material!==metal && batch.material!==trim && batch.material!==tire){
        batch.instanceColor.clearUpdateRanges()
        batch.instanceColor.addUpdateRange(0,batch.count*3)
        batch.instanceColor.needsUpdate=true
      }
    }
  }
  function setPaint(hex:string){active!.shade.setPaint(hex)}
  function setMotion(on:boolean){motion=on}
  function setWarming(on:boolean,racers?:readonly {id:number,model:number}[]){
    warming=on
    if(on && racers)for(const {id,model} of racers)plates.fit(id,model)
  }
  return { drivers, update, prepare, prepareShadows, loadDriver, setPaint, setMotion, setWarming, horizon,
    everyday:[0,1,2,3,5,6,7,8,10] }
}
