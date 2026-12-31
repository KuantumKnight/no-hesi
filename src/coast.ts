import * as T from 'three/webgpu'
import {mrt,vec4} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {Terrain} from './landscape.ts'
import {bayWidth,road} from './road.ts'

// A separate batch per landmark. Parts have baked colours so a structure
// including the steel, enamel and glazing needs only one draw per view.
const white=0xd3d8d8,iron=0x48555c,zinc=0x95a1a4,black=0x242a2e
const vermilion=0xc4391b,glass=0x213948,ochre=0xe5a42e
const up=new T.Vector3(0,1,0)
type Point=[number,number,number]
function model(){
  const parts:T.BufferGeometry[]=[]
  const color=new T.Color()
  function part(g:T.BufferGeometry,tint:number,x=0,y=0,z=0){
    const n=g.getAttribute('position').count,rgb=new Float32Array(n*3)
    color.setHex(tint)
    for(let i=0;i<n;i++)color.toArray(rgb,i*3)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    g.deleteAttribute('uv')
    parts.push(g.translate(x,y,z))
  }
  function box(tint:number,x:number,y:number,z:number,w:number,h:number,l:number){
    part(new T.BoxGeometry(w,h,l),tint,x,y,z)
  }
  function beam(tint:number,a:Point,b:Point,width:number,depth=width){
    const v=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2])
    const g=new T.BoxGeometry(width,v.length(),depth)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,v.normalize()))
    part(g,tint,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2)
  }
  return {box,beam,part,finish:()=>mergeGeometries(parts)!}
}

// Three twisted blades, broad near the root and swept at the tip. The
// span stations are elliptical sections in the rotor's own XY plane.
function rotor(){
  const hub=model(),sides=8
  hub.part(new T.SphereGeometry(3.8,12,8).scale(1,1,1.35),white)
  for(let blade=0;blade<3;blade++){
    const g=new T.BufferGeometry(),pos:number[]=[],index:number[]=[]
    const stations=[
      [2.2,1.46,1.46,0,0],[6,1.55,1.32,.48,0],[12,2.77,.79,.38,-.4],
      [19,2.45,.52,.28,-.4],[39,1.78,.32,.14,.15],[60,.99,.16,.03,.94],[65,.19,.09,0,2.1]
    ]
    for(const [i,[r,a,b,twist,sweep]] of stations.entries())for(let j=0;j<sides;j++){
      const u=Math.cos(2*Math.PI*j/sides)*a,v=Math.sin(2*Math.PI*j/sides)*b
      pos.push(sweep+u*Math.cos(twist)-v*Math.sin(twist),r,u*Math.sin(twist)+v*Math.cos(twist))
      if(i){
        const k=(i-1)*sides+j,l=(i-1)*sides+(j+1)%sides
        index.push(k,k+sides,l,l,k+sides,l+sides)
      }
    }
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setIndex(index)
    g.computeVertexNormals()
    hub.part(g.rotateZ(blade*2*Math.PI/3),0xe8e7df)
  }
  return hub.finish()
}

// Offshore masts on the shelf facing West Headland. Place the rotor on
// the seaward end of each nacelle, clear of the tapered support.
function offshore(terrain:Terrain){
  const farm=model(),hubs:T.Vector3[]=[],angle=1.04
  for(const [x,z] of [
    [5380,-390],[5810,-212],[6240,-34],[6670,144],
    [5640,250],[6070,428],[6500,606],
    [6210,1160],[6640,1338],[6090,1790],[6520,1968],[6400,2550]
  ]){
    if(terrain.height(x,z)>-3)continue
    const top=106,dx=Math.sin(angle),dz=Math.cos(angle)
    farm.part(new T.CylinderGeometry(2.07,3.6,top-8,12),white,x,(top+8)/2,z)
    farm.part(new T.CylinderGeometry(3.65,3.72,14,12),ochre,x,3,z)
    farm.part(new T.CylinderGeometry(4.5,4.3,1,12),iron,x,10,z)
    farm.part(new T.BoxGeometry(5.5,5.2,14).rotateY(angle),white,x-2*dx,top,z-2*dz)
    farm.part(new T.BoxGeometry(5.61,1.4,9).rotateY(angle),zinc,x-4*dx,top,z-4*dz)
    hubs.push(new T.Vector3(x+6*dx,top,z+6*dz))
  }
  return {base:farm.finish(),hubs,angle}
}

// Two lanes of gondolas run over the summit approach. The same sag function
// places both the hangers and their ropes. Towers touch the graded terrain.
function cableway(terrain:Terrain){
  const p=road(23400,0,3),yaw=p.yaw-Math.PI/2
  const frame=new T.Matrix4().makeRotationY(yaw).setPosition(p.x,0,p.z)
  const lift=model(),cabin=model()
  const spans=[[-400,276,6],[-62,488,2],[69,495,15],[550,507,6],[798,556,3],[963,663,3],[1130,653,0]]
  const level=(i:number,f:number)=>spans[i][1]*(1-f)+spans[i+1][1]*f-4*f*(1-f)*spans[i][2]
  for(const [i,[d,y]] of spans.entries()){
    const q=road(23400,d,3),bottom=terrain.height(q.x,q.z)-5
    if(i===0 || i===spans.length-1){
      lift.box(iron,0,(bottom+y-4)/2,d,15,y-4-bottom,24)
      lift.box(glass,0,y-1,d,17,6,25)
      lift.box(vermilion,0,y+2,d,18,1.25,26)
      lift.box(white,0,y+2.8,d,18.2,.55,26.2)
      for(let j=-8;j<=8;j+=2)lift.box(zinc,j,y-1,d,.23,5.4,25.3)
    }else{
      const h=y-bottom
      lift.box(iron,0,y-1.2,d,6.3,.82,2.2)
      for(const side of [-1,1]){
        lift.box(iron,side*3.1,y-.8,d,1.4,.52,1.6)
        lift.box(zinc,side*4,y-.44,d,.75,.68,5.5)
        lift.beam(iron,[0,y-6,d],[side*2.8,y-1.3,d],.57)
        for(let k=-2;k<=2;k++)lift.part(new T.CylinderGeometry(.41,.41,.9,8).rotateZ(Math.PI/2),black,side*4,y-.41,d+k)
      }
      const bays=Math.ceil(h/9)
      for(const sx of [-1,1])for(const sz of [-1,1]){
        const leg=(f:number):Point=>[sx*(1+(1-f)*3.9),bottom+(h-1.5)*f,d+sz*(1+(1-f)*3.9)]
        lift.beam(zinc,leg(0),leg(1),.6)
        lift.box(0x8a8c86,sx*4.9,bottom+2,d+sz*4.9,2.6,16,2.6)
        for(let k=0;k<bays;k++){
          const a=leg(k/bays),b=leg((k+1)/bays)
          if(sx===sz){
            lift.beam(iron,a,[-b[0],b[1],b[2]],.26)
            lift.beam(iron,a,[b[0],b[1],2*d-b[2]],.26)
          }else{
            lift.beam(zinc,a,[-a[0],a[1],a[2]],.28)
            lift.beam(zinc,a,[a[0],a[1],2*d-a[2]],.28)
          }
        }
      }
    }
    if(i===spans.length-1)break
    const length=spans[i+1][0]-d,n=Math.ceil(length/17)
    for(const x of [-4,4])for(let k=0;k<n;k++)
      lift.beam(black,[x,level(i,k/n),d+length*k/n],[x,level(i,(k+1)/n),d+length*(k+1)/n],.107)
  }
  // Enamel skirt, wraparound glazing, door frames, roof, hanger and grip.
  cabin.box(black,0,-.05,0,.33,.44,1.4)
  cabin.beam(iron,[0,0,0],[1.16,-.54,0],.17)
  cabin.beam(iron,[1.16,-.54,0],[.51,-2.4,0],.17)
  cabin.box(iron,0,-2.42,0,1.75,.26,1.9)
  cabin.box(white,0,-2.65,0,2.62,.24,2.87)
  cabin.box(black,0,-2.82,0,2.69,.13,2.91)
  cabin.box(glass,0,-3.61,0,2.56,1.53,2.87)
  cabin.box(vermilion,0,-4.7,0,2.61,.86,2.91)
  cabin.box(black,0,-5.19,0,2.35,.16,2.7)
  for(const x of [-1.24,1.24])for(const z of [-1.4,0,1.4])
    cabin.box(black,x,-3.6,z,.115,1.53,.103)
  return {base:lift.finish().applyMatrix4(frame),cabin:cabin.finish(),frame,spans,level}
}

// A continuous shed on the steep Mountain Link cutting. Corners are sampled
// on both station lines, so the soffit follows grade and there are no
// daylight slits through the slab around a bend.
function rockGallery(scene:T.Object3D){
  const shell=model(),lights=model()
  const box=(to:ReturnType<typeof model>,color:number,s:number,d:number,h:number,w:number,y:number,len:number)=>{
    const g=new T.BoxGeometry(w,y,len),p=g.getAttribute('position')
    for(let i=0;i<p.count;i++){
      const q=road(s+p.getZ(i),d-p.getX(i),8)
      p.setXYZ(i,q.x,q.y+h+p.getY(i),q.z)
    }
    g.computeVertexNormals()
    to.part(g,color)
  }
  const start=24676,end=24852
  for(let s=start;s<=end;s+=4){
    const portal=s===start||s===end
    const concrete=portal?0xaaa69f:s%12===0?0x8a8987:0x94938e
    box(shell,concrete,s,8.2,7.08,20,1.03,.85)
    if(portal){
      // Capped edge above a recessed drip joint on the portal beam.
      box(shell,0xb2b0a6,s,8.2,8.19,20.26,1.34,1.03)
      box(shell,iron,s,8.2,7.63,20.3,.098,1.055)
      box(shell,zinc,s,8.2,8.87,20.52,.13,1.23)
    }
    for(const side of [-1,1]){
      const d=8.2+9.28*side
      box(shell,concrete,s,d,2.34,1.12,9.09,portal?1.12:.64)
      box(shell,iron,s,d,1.04,1.15,.22,portal?1.14:.66)
      box(shell,concrete,s,d-side*.41,6.16,2,1.03,.78)
      if(portal){
        for(let i=0;i<8;i++)box(shell,i%2?ochre:black,s,d,1.82+i*.4,1.17,.4,1.145)
      }else if(s%12===0){
        // Recessed edge lamps sit on the inside of every third bay.
        box(shell,black,s,d-side*.572,1.27,.105,.72,.34)
        box(lights,white,s,d-side*.624,1.3,.042,.44,.23)
      }
    }
    if(s%16===0){
      box(shell,iron,s,16.79,4.58,.38,.56,.56)
      box(shell,zinc,s,16.83,3.19,.16,2.48,.16)
      for(const h of [2.19,3.84])box(shell,iron,s,16.88,h,.34,.11,.27)
    }
    if(s===end)break
    box(shell,0x777879,s+2,8.2,8,20.12,.98,4)
    box(shell,0x928f86,s+2,17.45,2.17,.84,10.72,4)
    box(shell,0x444746,s+2,17.01,1.48,.05,.24,4)
    box(shell,0x555756,s+2,-1.53,8.64,.39,.47,4)
    box(shell,zinc,s+2,-1.55,8.92,.57,.107,4)
    box(shell,iron,s+2,-1.66,7.58,.44,.28,4)
    box(shell,iron,s+2,16.79,4.62,.17,.21,4)
    box(shell,zinc,s+2,16.79,4.96,.14,.14,4)
    for(const d of [3.7,12.75]){
      box(shell,iron,s+2,d,7.34,.35,.39,4)
      if(s%8===0)box(lights,white,s+2,d,7.06,.38,.2,1.74)
    }
  }
  const concrete=new T.Mesh(shell.finish(),new T.MeshStandardMaterial({vertexColors:true,roughness:.9}))
  // Project the same scanned aggregate as the adjacent viaduct. The slab
  // faces have distinct vertices, so the underside and walls can meet neatly.
  const {position,normal}=concrete.geometry.attributes
  const uv=new Float32Array(position.count*2)
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    const flat=Math.abs(normal.getY(i))>.65
    uv[i*2]=(flat||Math.abs(normal.getZ(i))>.65?x:z)/5
    uv[i*2+1]=(flat?z:y)/5
  }
  concrete.geometry.setAttribute('uv',new T.BufferAttribute(uv,2))
  const lamp=new T.MeshBasicMaterial(),strip=new T.Mesh(lights.finish(),lamp)
  concrete.castShadow=concrete.receiveShadow=true
  concrete.name='Mountain Link · rock gallery'
  concrete.geometry.computeBoundingSphere()
  scene.add(concrete,strip)
  return {
    setConcrete(texture:T.Texture){
      concrete.material.map=texture
      concrete.material.color.setRGB(2.4,2.8,3.3)
    },
    setNight(power:number){lamp.color.setHex(0xffe4bd).multiplyScalar(1.7+power*3.4)},
    update(eye:T.Vector3){concrete.visible=strip.visible=concrete.geometry.boundingSphere!.distanceToPoint(eye)<1250}
  }
}

function alpineMarkers(scene:T.Object3D,metal:T.Material){
  const post=model(),m=new T.Matrix4()
  post.part(new T.CylinderGeometry(.05,.055,1.55,7),zinc,0,.695,0)
  for(let i=0;i<4;i++)post.part(new T.CylinderGeometry(.055,.055,.29,7),i%2?vermilion:white,0,1.615+.29*i,0)
  post.box(black,0,1.33,0,.18,.39,.14)
  post.box(ochre,0,1.34,0,.117,.25,.155)
  const geometry=post.finish(),batches:T.InstancedMesh[]=[]
  for(let start=20552;start<26700;start+=540){
    const poses:T.Matrix4[]=[]
    for(let s=start;s<start+540;s+=30){
      for(const d of [.45,15.95+bayWidth(s,3)]){
        const p=road(s,d,3)
        poses.push(m.makeRotationY(p.yaw).setPosition(p.x,p.y,p.z).clone())
      }
    }
    const markers=new T.InstancedMesh(geometry,metal,poses.length)
    poses.forEach((pose,i)=>markers.setMatrixAt(i,pose))
    markers.computeBoundingSphere()
    markers.name='Alpine Pass · snow poles'
    markers.layers.set(3)
    batches.push(markers)
    scene.add(markers)
  }
  return batches
}

// The lantern on the existing Rocha tower is 27.1 m above its base. The
// narrow peak follows the bearing of its rotating lens. Depth testing keeps
// both the core and the soft halo behind hills and the windscreen pillars.
function lighthouse(scene:T.Object3D,terrain:Terrain){
  const x=4985,z=-3900,y=terrain.height(x,z)+26.5
  const n=64,pixels=new Uint8Array(n*n*4).fill(255)
  for(let i=0;i<n*n;i++){
    const u=(i%n+.5)*2/n-1,v=(Math.floor(i/n)+.5)*2/n-1,r=u*u+v*v
    const halo=.82*Math.exp(-94*r)+.15*Math.exp(-8*r)+.17*Math.exp(-u*u*5-v*v*1250)
    pixels[i*4+3]=Math.min(255,Math.round(halo*255))
  }
  const map=new T.DataTexture(pixels,n,n)
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=map.needsUpdate=true
  const lens=new T.MeshBasicNodeMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending})
  lens.mrtNode=mrt({normalRough:vec4(0)})
  const flare=new T.Mesh(new T.PlaneGeometry(23,23),lens)
  flare.name='Rocha · lighthouse lantern'
  scene.add(flare)
  return (t:number,eye:T.Vector3,night:number)=>{
    flare.visible=night>0 && (eye.x-x)**2+(eye.z-z)**2<3400**2
    if(!flare.visible)return
    const view=Math.atan2(eye.x-x,eye.z-z)
    const flash=Math.max(0,Math.cos(view-t*1.1))**84
    lens.color.setRGB(1,.82,.56).multiplyScalar(night*(.36+flash*12))
    flare.matrixWorld.makeRotationY(view).setPosition(x+2.32*Math.sin(view),y,z+2.32*Math.cos(view))
  }
}

export function createCoast(scene:T.Object3D,terrain:Terrain,economy:boolean){
  const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.55,metalness:.15})
  const m=new T.Matrix4(),rot=new T.Matrix4()
  const farm=offshore(terrain),lift=cableway(terrain)
  const towers=new T.Mesh(farm.base,metal),cables=new T.Mesh(lift.base,metal)
  const blades=new T.InstancedMesh(rotor(),metal,farm.hubs.length)
  const count=economy?10:16,cars=new T.InstancedMesh(lift.cabin,metal,count)
  towers.name='West Headland · offshore wind farm'
  cables.name='Alpine Saddle · aerial tramway'
  blades.name='Wind turbine rotors'
  cars.name='Summit gondolas'
  for(const [fixed,moving,margin] of [[towers,blades,70],[cables,cars,8]] as const){
    fixed.geometry.computeBoundingSphere()
    moving.boundingSphere=fixed.geometry.boundingSphere!.clone()
    moving.boundingSphere.radius+=margin
    scene.add(fixed,moving)
  }
  cables.castShadow=cables.receiveShadow=true
  const gallery=rockGallery(scene)
  const markers=alpineMarkers(scene,metal)
  const beacon=lighthouse(scene,terrain)
  let night=0
  return {
    setConcrete:gallery.setConcrete,
    setNight(power:number){night=power;gallery.setNight(power)},
    update(t:number,eye:T.Vector3){
      gallery.update(eye)
      beacon(t,eye,night)
      for(const batch of markers)batch.visible=batch.boundingSphere!.distanceToPoint(eye)<(economy?320:520)
      towers.visible=blades.visible=blades.boundingSphere!.distanceToPoint(eye)<(economy?3600:5200)
      if(blades.visible){
        for(let i=0;i<farm.hubs.length;i++){
          m.makeRotationY(farm.angle).multiply(rot.makeRotationZ(i*1.716+t*(.82+.034*(i%5))))
          blades.setMatrixAt(i,m.setPosition(farm.hubs[i]))
        }
        blades.instanceMatrix.needsUpdate=true
      }
      cables.visible=cars.visible=cars.boundingSphere!.distanceToPoint(eye)<(economy?1350:2100)
      if(cars.visible){
        const {spans,frame,level}=lift
        const length=spans.at(-1)![0]-spans[0][0]
        for(let k=0;k<count;k++){
          const phase=((k/count+t*2.6/length+.1333)%1)*2
          const d=spans[0][0]+length*(1-Math.abs(phase-1))
          let i=0
          while(d>spans[i+1][0])i++
          const f=(d-spans[i][0])/(spans[i+1][0]-spans[i][0])
          m.makeRotationY(phase<1?Math.PI:0).setPosition(phase<1?-4:4,level(i,f),d)
          cars.setMatrixAt(k,m.premultiply(frame))
        }
        cars.instanceMatrix.needsUpdate=true
      }
    }
  }
}
