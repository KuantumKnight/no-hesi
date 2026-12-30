import * as THREE from 'three/webgpu'
import {mrt,vec4} from 'three/tsl'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createSpray } from './spray.ts'
import { createPlates } from './plates.ts'
import { flatSix } from './flatSix.ts'
import { registerBlocks } from './blocks.ts'
import { cabinRange } from './cabinRange.ts'
import { dashboard } from './gauges.ts'
import { road, distance, LENGTH } from './road.ts'
import type { CarPose, Frame } from './types.ts'

const models = ['executive-sedan', 'hot-hatchback', 'luxury-suv', 'electric-fastback','e180','passat','m4']
const paint = [0xb6c0c8, 0x344356, 0x752527, 0x17191e, 0xe5e2d7, 0x213644, 0x727b80, 0x345149,
  0x393b3f, 0x9f9d93, 0x204381, 0xd9dada, 0x45444c].map(hex => new THREE.Color(hex))

function cockpitMaterials(player: THREE.Group, coupe: boolean) {
  const screens = dashboard(coupe)
  const steering = player.getObjectByName('Steering_Wheel')!
  steering.position.y -= coupe ? .048 : .052
  const wheels = ['FL','FR','RL','RR'].map(side => player.getObjectByName('Wheel_' + side)!)
  const mirror = new THREE.MeshBasicMaterial({ fog: false, color: 0xd4dde6 })
  const calipers=wheels.slice(0,2).map(wheel=>{
    const hub=new THREE.Group()
    hub.position.copy(wheel.position)
    return hub
  })
  let glass!: THREE.MeshStandardMaterial, tail!: THREE.MeshStandardMaterial
  player.traverse(child => {
    if (!(child as THREE.Mesh).isMesh) return
    const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
    const mat = mesh.material as THREE.MeshStandardMaterial
    switch (mat.name) {
      case 'Caliper_Yellow': case 'Caliper_Red': case 'Pad': {
        // On the coupe the red material belongs to the engine covers.
        if(coupe && mat.name==='Caliper_Red')break
        const geometry=mesh.geometry, pos=geometry.getAttribute('position')
        const indices=geometry.getIndex()!
        const buckets:number[][]=[[],[],[]]
        for(let i=0;i<indices.count;i+=3) {
          const v=indices.getX(i)
          const part=pos.getZ(v)<0?2:pos.getX(v)>0?0:1
          buckets[part].push(v,indices.getX(i+1),indices.getX(i+2))
        }
        for(let side=0;side<2;side++){
          const g=geometry.clone(), hub=calipers[side]
          g.setIndex(buckets[side])
          g.translate(-hub.position.x,-hub.position.y,-hub.position.z)
          hub.add(new THREE.Mesh(g,mat))
        }
        geometry.setIndex(buckets[2])
        break
      }
      case 'Mirror_Case':
        if(coupe)mesh.position.set(0,-.025,.19)
        break
      case 'Mirror': {
        // Side mirrors sample the outer fields of a single wide rear camera.
        const geo=mesh.geometry
        const pos=geo.getAttribute('position')
        const uv=new THREE.BufferAttribute(new Float32Array(pos.count*2),2)
        for(let i=0;i<pos.count;i++){
          const x=pos.getX(i), y=pos.getY(i)
          const side=Math.sign(x)
          uv.setXY(i,.5+side*.226+(x-side*(coupe?.971:.951))*1.32,.52-(y-(coupe?.89:1))*5.8)
        }
        geo.setAttribute('uv',uv)
        mesh.material=mirror
        break
      }
      case 'Glass':
        glass = mat
        mat.opacity=.57
        mat.depthWrite = false
        mat.roughness = .08
        break
      case 'Lens_Smoke': case 'Lens_Red': case 'Lens':
        mat.opacity = .13
        mat.depthWrite = false
        break
      case 'LED_Red': tail = mat; break
      case 'LED': mat.emissiveIntensity = 4; break
      case 'Paint_Grey': case 'Paint_Yellow':
        mat.color.set(coupe?0xf2a214:0x263d58)
        mat.roughness = .24
        mat.metalness = .58
        break
      case 'Trim': case 'Skin': case 'Seat':
        mat.roughness = .67
        mat.envMapIntensity = .36
        break
      case 'Screens': {
        const uv=mesh.geometry.getAttribute('uv')
        for(let i=0;i<uv.count;i++){
          const u=uv.getX(i),v=uv.getY(i)
          if(u>.5)uv.setXY(i,2*u-1,v)
          else uv.setXY(i,2*u,v+.25)
        }
        mesh.material=screens.material
        break
      }
    }
  })
  player.add(...calipers)
  const face = new THREE.Mesh(new THREE.PlaneGeometry(.226, .056), mirror)
  face.position.set(0, coupe?1.015:1.25, coupe?.32:.07)
  face.rotation.y = Math.PI
  const uv = face.geometry.getAttribute('uv')
  for (let i=0; i<uv.count; i++) uv.setXY(i, .81-.62*uv.getX(i), .81-.62*uv.getY(i))
  player.add(face)
  const eye = coupe ? new THREE.Vector3(.35, .967, -.18) : new THREE.Vector3(.36, 1.171, -.245)
  const radii = wheels.map(w=>w.position.y)
  return { player, eye, screens, mirror, glass, tail, steering, wheels, calipers, radii }
}

function falloff(shadow: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(64,64,0,64,64,64)
  if (shadow) {
    g.addColorStop(0, '#000f')
    g.addColorStop(.62, '#000e')
  } else {
    g.addColorStop(0, '#ffff')
    g.addColorStop(.25, '#fff5')
    g.addColorStop(.6, '#fff1')
  }
  g.addColorStop(1, shadow ? '#0000' : '#fff0')
  ctx.fillStyle = g
  ctx.fillRect(0,0,128,128)
  return new THREE.CanvasTexture(canvas)
}

export async function createVehicles(scene: THREE.Scene,compressed:boolean) {
  const loader = new GLTFLoader()
  if(compressed)registerBlocks(loader)
  const asset=async (name:string)=>(await loader.loadAsync(`${import.meta.env.BASE_URL}cars/${name}.glb`)).scene
  const [horizon,...traffic]=await Promise.all(['horizon',...models].map(asset))
  type Rig=ReturnType<typeof flatSix>&{visibility:ReturnType<typeof cabinRange>}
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
    const name=['sport-sedan','mid-engine-supercar',flat][index]
    let rig=cache.get(name)
    if(!rig){
      const model=name==='flat-six-bc'?await asset(name).catch(()=>asset('flat-six-lite')):await asset(name)
      const car=index===2?flatSix(model):cockpitMaterials(model,index===1)
      rig={...car,visibility:cabinRange(model,car.eye)}
      // Nested glTF groups reset Three's inherited group order. Give each
      // opaque draw priority so the dash can reject occluded road fragments.
      rig.player.traverse(node=>{
        const mesh=node as THREE.Mesh<THREE.BufferGeometry,THREE.Material>
        if(mesh.isMesh && !mesh.material.transparent)mesh.renderOrder=-3
      })
      cache.set(name,rig)
    }
    if(rig!==active){
      if(active)park(active)
      scene.add(rig.player)
      active=rig
      drivers[index]=rig
    }
    return rig
  }
  const batches: THREE.InstancedMesh[] = []
  function batch(geometry: THREE.BufferGeometry, material: THREE.Material, count = 256) {
    const mesh = new THREE.InstancedMesh(geometry, material, count)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    batches.push(mesh)
    scene.add(mesh)
    return mesh
  }
  const metal = new THREE.MeshStandardMaterial({ roughness: .24, metalness: .47 })
  const trim = new THREE.MeshStandardMaterial({ vertexColors:true, roughness: .26, metalness: .36 })
  const lamps = new THREE.MeshBasicMaterial({ vertexColors:true, side: THREE.DoubleSide })
  const fleet = traffic.map((source,i) => ['near_', 'far_', i+'_'].map((lod,level) => {
    const root=level===2?horizon:source
    function geometry(key: string) {
      return (root.getObjectByName(lod+key) as THREE.Mesh).geometry
    }
    return { body: batch(geometry('paint'), metal), details: batch(geometry('trim'), trim), lights: batch(geometry('lights'), lamps) }
  }))
  const runningGear = traffic.map(root => {
    const wheel=root.getObjectByName('near_wheel') as THREE.Mesh
    const hubs=wheel.userData.hubs as [number,number,number][]
    // Round the number of rotations per lap so wheels do not jump at s = 0.
    const rate=Math.round(LENGTH/(2*Math.PI*hubs[0][1]))*2*Math.PI/LENGTH
    return {mesh:batch(wheel.geometry,trim),hubs,rate}
  })
  const indicator=batch(new THREE.BoxGeometry(.194,.043,.032),new THREE.MeshBasicMaterial({
    color:new THREE.Color(9,2.3,.023)
  }))
  const rearIndicator=[[.88,-2.533],[.82,-2.019],[1.08,-2.49],[.87,-2.34],[.91,-2.059],[.84,-2.23],[.829,-2.25]]
  const frontIndicator=[[.62,2.29],[.62,1.98],[.89,2.36],[.66,2.04],[.76,1.988],[.59,2.19],[.658,2.106]]
  const hubPose=new THREE.Object3D()
  const contact=new THREE.MeshBasicNodeMaterial({map:falloff(true), transparent:true, depthWrite:false})
  contact.mrtNode=mrt({normalRough:vec4(0)})
  const shadow = batch(new THREE.PlaneGeometry(3.2,6.5).rotateX(-Math.PI/2).translate(0,.017,0),contact)
  const halo = new THREE.MeshBasicNodeMaterial({map:falloff(false), transparent:true, blending:THREE.AdditiveBlending,
    depthWrite:false, side:THREE.DoubleSide })
  halo.mrtNode=mrt({normalRough:vec4(0)})
  const glow = batch(new THREE.PlaneGeometry(1.35,.73), halo, 512)
  const reflection = batch(new THREE.PlaneGeometry(.85,4.5).rotateX(-Math.PI/2), halo, 512)
  const spray=createSpray(scene)
  const plates=createPlates(scene)
  const transform = new THREE.Object3D()
  const local = new THREE.Matrix4()
  const color = new THREE.Color()
  const lampY = [.89,.86,.97,.87,.916,.846,.827,.88,.71,.778]
  const lampZ = [2.54,2.02,2.51,2.4,2.15,2.34,2.36,2.44,2.20,2.19]

  function pose(car:CarPose,path:ReturnType<typeof road>) {
    transform.position.set(path.x,path.y,path.z)
    transform.rotation.set(-Math.atan(path.grade),path.yaw,path.bank,'YXZ')
    transform.rotateY(car.yaw)
    transform.updateMatrix()
  }
  function effects(car:CarPose,range:number,time:number,wet:number) {
    if(range>=0)spray.emit(car,transform.matrix,wet,range,time)
    shadow.setMatrixAt(shadow.count++, transform.matrix)
    const model = car.id === 0 ? models.length+car.model : car.model
    const front = Math.cos(car.yaw) < 0
    const z = front ? lampZ[model]-.16 : -lampZ[model]
    color.set(front ? 0xc3dfff : 0xff1a0a).multiplyScalar(front ? .72 : .4 + 1.4*car.brake)
    for (const x of [-.65,.65]) {
      local.makeTranslation(x, lampY[model]-(front ? .2 : 0), z).premultiply(transform.matrix)
      glow.setColorAt(glow.count, color)
      glow.setMatrixAt(glow.count++, local)
      local.makeTranslation(x, .023, z+(front ? 1 : -1)).premultiply(transform.matrix)
      reflection.setColorAt(reflection.count, color)
      reflection.setMatrixAt(reflection.count++, local)
    }
  }
  const spin=[0,0,0,0]
  let last = 0
  function update(frame:Frame, mode:number,time:number) {
    const cockpit=mode===0
    const p = frame.player
    const {player,screens,glass,tail,steering,wheels,calipers,radii}=drivers[p.model]
    pose(p,road(p.s,p.d))
    player.position.copy(transform.position)
    player.quaternion.copy(transform.quaternion)
    player.rotateX(-p.pitch)
    player.rotateZ(p.roll)
    const dt=Math.min(.1,Math.max(0,time-last))
    last = time
    steering.rotation.z = -p.steer*(p.model?12.5:14)
    for(const hub of calipers){
      hub.visible=!cockpit && mode!==2
      hub.rotation.y=p.steer
      hub.position.y=radii[0]-hub.position.x*p.roll-hub.position.z*p.pitch
    }
    for (const [i,wheel] of wheels.entries()) {
      wheel.visible=!cockpit && mode!==2
      spin[i]=(spin[i]+p.tread[i]*dt/radii[i])%(2*Math.PI)
      const {x,z} = wheel.position
      wheel.position.y = radii[i] - x*p.roll - z*p.pitch
      wheel.rotation.set(spin[i], z>0 ? p.steer : 0, 0, 'YXZ')
      if (x<0 && p.model!==2) wheel.rotateY(Math.PI)
    }
    tail.emissiveIntensity = 1.4 + p.brake*5
    glass.visible = !cockpit
    return cockpit && screens.update(p,time)
  }

  // The two views look in opposite directions. Pack visible actors separately
  // so a car behind the driver costs no vertex work in the forward pass.
  const frustum=new THREE.Frustum(),projection=new THREE.Matrix4()
  const bounds=new THREE.Sphere()
  function prepare(frame:Frame,camera:THREE.PerspectiveCamera,mode:number,time:number,viewportHeight:number,rear=false) {
    const p=frame.player
    for(const mesh of batches)mesh.count=0
    spray.clear()
    camera.updateMatrixWorld()
    if(!rear)drivers[p.model].visibility(camera,mode===0)
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(projection,camera.coordinateSystem,camera.reversedDepth)
    if(!rear && mode!==0){
      const path=road(p.s,p.d)
      pose(p,path)
      effects(p,0,time,path.wet)
    }
    // Switch when body width is around 12 pixels. Use actual optics and
    // framebuffer dimensions, including the higher angular density of zoom.
    const nearRange=rear?28:46
    const farRange=Math.max(nearRange+25,viewportHeight*camera.projectionMatrix.elements[5]/12)
    for (const car of frame.traffic) {
      const range = Math.abs(distance(car.s,p.s))
      if (range > 540) continue
      const path=road(car.s,car.d)
      bounds.center.set(path.x,path.y+.72,path.z)
      // Keep a margin for a car whose wake crosses the edge of the view.
      bounds.radius=range<80?20:6.6
      if(!frustum.intersectsSphere(bounds)) continue
      pose(car,path)
      effects(car,range,time,path.wet)
      bounds.radius=3.35
      if(!frustum.intersectsSphere(bounds))continue
      if(range<40 && car.d>0)plates.add(car,transform.matrix)
      const forward=Math.cos(car.yaw)>0
      if(range<nearRange) {
        const {hubs,mesh,rate}=runningGear[car.model]
        const angle=car.s*rate*(forward?1:-1)
        const steer=path.curvature*(forward?2.8:-2.8)
        for(const [x,y,z] of hubs){
          hubPose.position.set(x,y,z)
          hubPose.rotation.set(angle,z>0?steer:0,0,'YXZ')
          if(x<0)hubPose.rotateY(Math.PI)
          hubPose.updateMatrix()
          local.multiplyMatrices(transform.matrix,hubPose.matrix)
          mesh.setMatrixAt(mesh.count++,local)
        }
      }
      if(car.signal && car.signalTicks%80<40 && range<100) {
        for(const [y,z] of [rearIndicator[car.model],frontIndicator[car.model]]){
          local.makeTranslation(-car.signal*.67,y,z).premultiply(transform.matrix)
          indicator.setMatrixAt(indicator.count++,local)
          glow.setColorAt(glow.count,color.setRGB(2.7,.48,.01))
          glow.setMatrixAt(glow.count++,local)
        }
      }
      const {body, details, lights} = fleet[car.model][range < nearRange ? 0 : range < farRange ? 1 : 2]
      body.setColorAt(body.count, paint[car.id % paint.length])
      body.setMatrixAt(body.count++, transform.matrix)
      details.setMatrixAt(details.count++, transform.matrix)
      lights.setColorAt(lights.count,color.setScalar(Math.cos(car.yaw)<0 ? 4 : 1.8+car.brake*7))
      lights.setMatrixAt(lights.count++, transform.matrix)
    }
    spray.flush()
    plates.flush()
    for (const batch of batches) {
      batch.visible=batch.count>0
      if(!batch.visible)continue
      batch.instanceMatrix.clearUpdateRanges()
      batch.instanceMatrix.addUpdateRange(0,batch.count*16)
      batch.instanceMatrix.needsUpdate=true
      if(batch.instanceColor){
        batch.instanceColor.clearUpdateRanges()
        batch.instanceColor.addUpdateRange(0,batch.count*3)
        batch.instanceColor.needsUpdate=true
      }
    }
  }
  return { drivers, update, prepare, loadDriver }
}
