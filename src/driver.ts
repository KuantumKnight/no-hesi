import * as T from 'three/webgpu'
import {dashboard} from './gauges.ts'
import {ambientStrip,frontHoop,supraGrips} from './cockpit.ts'
import {playerLights} from './lamps.ts'

// Measured points on the four converted cockpits. +X is the driver's left.
const seats=[
  [.378,1.123,-.155], [.386,1.16,-.155], [-.374,1.00,-.314], [.375,.966,-.477]
]
// Material, center, projected slope and half extents of each mirror face.
const mirrors=[
  [[6,0,1.197,.358,0,-.022,.121,.030],[6,.950,1.009,.480,-.345,.035,.087,.052]],
  [[52,.016,1.227,.317,0,0,.126,.032],[46,.942,1.031,.471,-.5,0,.086,.057]],
  [[19,.025,1.087,.140,.47,-.112,.107,.034],[12,.831,.886,.263,-.51,.045,.078,.055]],
  [[14,.011,1.057,.058,.276,-.14,.120,.033],[14,.899,.908,.067,-.365,-.028,.088,.058]]
]

// Reuse exactly the original curved face triangles, including rounded corners.
// Housings and mirror inserts sometimes share the same single interior mesh.
function installMirrors(player:T.Group,model:number) {
  const mirror=new T.MeshBasicMaterial({fog:false,color:0xd4dde6,side:T.DoubleSide})
  const positions:number[]=[],uv:number[]=[]
  const v=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
  player.getObjectByName('Body')!.traverse(node=>{
    const mesh=node as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
    if(!mesh.isMesh)return
    const g=mesh.geometry,p=g.getAttribute('position'),idx=g.getIndex()!
    for(const [side,[material,x,y,z,dx,dy,w,h]] of mirrors[model].entries()){
      if(mesh.material.userData.sourceMaterial!==material)continue
      for(let i=0;i<idx.count;i+=3){
        const a=idx.getX(i),j=idx.getX(i+1),k=idx.getX(i+2)
        const cx=(p.getX(a)+p.getX(j)+p.getX(k))/3,cy=(p.getY(a)+p.getY(j)+p.getY(k))/3
        const cz=(p.getZ(a)+p.getZ(j)+p.getZ(k))/3
        const px=(side?Math.abs(cx):cx)-x,py=cy-y
        if(Math.abs(px)>w||Math.abs(py)>h||Math.abs(cz-z-px*dx-py*dy)>.009)continue
        v.fromBufferAttribute(p,a)
        b.fromBufferAttribute(p,j).sub(v).cross(c.fromBufferAttribute(p,k).sub(v)).normalize()
        if(Math.abs(b.z)<.79)continue
        for(const n of [a,j,k]){
          const sign=side?Math.sign(cx):0
          positions.push(p.getX(n),p.getY(n),p.getZ(n)-.0012)
          uv.push(.5+sign*.224+(p.getX(n)-(side?sign*x:x))/w*(side?.131:.3),.5-(p.getY(n)-y)/h*.28)
        }
      }
    }
  })
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const faces=new T.Mesh(geometry,mirror)
  faces.name='RearView'
  player.add(faces)
  return mirror
}

export function driver(player:T.Group,model:number,economy=false){
  const screens=dashboard(model,economy)
  const steering=player.getObjectByName('Steering_Wheel')!
  const corners=['FL','FR','RL','RR']
  const wheels=corners.map(s=>player.getObjectByName('Wheel_'+s)!)
  const calipers=corners.map(s=>player.getObjectByName('Brake_'+s)!)
  const radii=wheels.map(w=>w.position.y)
  const eye=new T.Vector3(...seats[model])
  const windows:T.MeshStandardMaterial[]=[]
  let paint!:T.MeshStandardMaterial
  const materials=new Set<T.MeshStandardMaterial>()
  // Keep the donor inserts from peeking out above or behind the new plates.
  const insert=[-1,39,11,23][model]
  player.traverse(node=>{
    const mesh=node as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
    if(!mesh.isMesh)return
    if(mesh.material.userData.sourceMaterial===insert)mesh.visible=false
    materials.add(mesh.material)
  })
  for(const mat of materials){
    if(mat.userData.window){
      windows.push(mat)
      mat.opacity=.35
      mat.roughness=.08
      mat.depthWrite=false
      mat.color.set(0x192735)
    }else if(mat.userData.paint){
      paint=mat
      mat.metalness=.55
      mat.roughness=.236
    }else if(mat.userData.interior){
      mat.envMapIntensity=.92
      mat.metalness=.16
      mat.roughness=.57
      if(model===1)mat.color.set(0xaba9a6)
    }else if(model===0 && mat.userData.sourceMaterial===5){
      // The center speaker grille is exported as a polished white metal.
      mat.color.set(0x26272b)
      mat.metalness=.18
      mat.roughness=.72
    }else if(model===1 && mat.userData.sourceMaterial===53){
      mat.color.set(0x242327)
      mat.roughness=.83
    }
    if(mat.transparent && mat.side===T.DoubleSide)mat.forceSinglePass=true
  }
  const setBrake=playerLights(player,model)
  const mirror=installMirrors(player,model)
  // A screen shows a rectangle of its artwork, given as x, y, width, height
  // in 0 to 1. Dials are round.
  function display(kind:'cluster'|'centre',[u,v,w,h]:readonly number[],x:number,y:number,z:number,width:number,height:number,pitch:number,yaw=0,round=false){
    const geometry=round?new T.CircleGeometry(width*.5,72):new T.PlaneGeometry(width,height),uv=geometry.getAttribute('uv')
    for(let i=0;i<uv.count;i++)uv.setXY(i,u+w*uv.getX(i),v+h*(1-uv.getY(i)))
    const screen=new T.Mesh(geometry,screens[kind])
    screen.position.set(x,y,z)
    screen.rotation.set(pitch,Math.PI-yaw,0)
    screen.name=kind
    player.add(screen)
  }
  const whole=[0,0,1,1]
  if(model===0){
    frontHoop(player)
    display('cluster',whole,.3764,.9035,.6165,.303,.1168,.302)
    display('centre',whole,.005,.905,.541,.251,.091,.372,.13)
  }else if(model===1){
    ambientStrip(player)
    display('cluster',whole,.3682,.9187,.7735,.3084,.1233,.07)
    display('centre',whole,-.045,.909,.615,.272,.079,.414)
  }else if(model===2){
    // Three round faces on one sheet: revs, then temperature and fuel.
    display('cluster',[0,0,.4,1],-.3723,.7675,.4912,.1072,.1072,.192,0,true)
    display('cluster',[560/1400,70/560,420/1400,420/560],-.2826,.7656,.4962,.0945,.0945,-.098,0,true)
    display('cluster',[980/1400,70/560,420/1400,420/560],-.4620,.7656,.4962,.0945,.0945,-.098,0,true)
    display('centre',whole,0,.807,.534,.202,.028,-.065)
  }else{
    supraGrips(steering)
    display('cluster',whole,.375,.766,.231,.272,.1171,.223)
    display('centre',whole,0,.839,.164,.235,.105,.248)
  }
  return {player,eye,screens,mirror,paint,windows,setBrake,steering,wheels,calipers,radii}
}
