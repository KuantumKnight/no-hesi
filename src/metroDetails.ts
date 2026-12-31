import * as T from 'three/webgpu'
import {attribute} from 'three/tsl'

// Trim, lighting and structural steel share a single draw per spatial cell.
// Small details stay out of the mirrors, shadow atlas and distant sight lines.
export function metroDetails(){
  type Cell={matrices:number[],paint:number[],light:number[],local:boolean}
  const cells=new Map<string,Cell>()
  const pose=new T.Object3D(),color=new T.Color(),up=new T.Vector3(0,1,0),axis=new T.Vector3()
  function add(hex:number,power:number,local:boolean){
    const unit=local?460:1450
    const key=Number(local)+':'+Math.floor(pose.position.x/unit)+','+Math.floor(pose.position.z/unit)
    let cell=cells.get(key)
    if(!cell)cells.set(key,cell={matrices:[],paint:[],light:[],local})
    pose.updateMatrix()
    pose.matrix.toArray(cell.matrices,cell.matrices.length)
    color.setHex(hex).toArray(cell.paint,cell.paint.length)
    color.multiplyScalar(power).toArray(cell.light,cell.light.length)
  }
  function box(x:number,y:number,z:number,w:number,h:number,l:number,yaw:number,hex:number,power=0,local=false){
    pose.position.set(x,y,z);pose.rotation.set(0,yaw,0);pose.scale.set(w,h,l)
    add(hex,power,local)
  }
  function beam(a:T.Vector3,b:T.Vector3,size:number,hex:number,power=0,local=false){
    axis.subVectors(b,a)
    pose.position.lerpVectors(a,b,.5);pose.scale.set(size,axis.length(),size)
    pose.quaternion.setFromUnitVectors(up,axis.normalize())
    add(hex,power,local)
  }
  function finish(scene:T.Object3D,night:T.Node<'float'>,nearby:[T.InstancedMesh,number][],economy:boolean){
    const mat=new T.MeshStandardNodeMaterial({roughness:.49,metalness:.34})
    mat.emissiveNode=attribute('fixtureLight','vec3').mul(night)
    let first:T.InstancedMesh|undefined
    for(const {matrices,paint,light,local} of cells.values()){
      const geo=new T.BoxGeometry()
      geo.setAttribute('fixtureLight',new T.InstancedBufferAttribute(new Float32Array(light),3))
      const mesh=new T.InstancedMesh(geo,mat,paint.length/3)
      mesh.instanceMatrix.array.set(matrices)
      mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(paint),3)
      mesh.computeBoundingSphere()
      mesh.receiveShadow=true
      mesh.renderOrder=1
      if(local){
        mesh.layers.set(3)
        nearby.push([mesh,economy?270:560])
      }else first??=mesh
      scene.add(mesh)
    }
    cells.clear()
    return (on:boolean)=>{if(first)first.frustumCulled=!on}
  }
  return {box,beam,finish}
}
export type MetroDetails=ReturnType<typeof metroDetails>

// Modular timber seats around raised, powder-coated planting beds. The
// opening faces the pavement. Every foot lands on the same paved plinth.
export function plazaFurniture(trim:MetroDetails,sites:readonly {
  x:number,y:number,z:number,yaw:number,base:number,kind:number
}[],economy:boolean){
  const plants:{x:number,y:number,z:number,size:number}[]=[]
  for(const {x,y,z,yaw,base,kind} of sites){
    const c=Math.cos(yaw),s=Math.sin(yaw)
    const green=kind%3===0?0x203d36:kind%3===1?0x2f464f:0x22443e
    const charcoal=0x242b30,cedar=kind%2?0xb48255:0xa67148
    const put=(a:number,h:number,b:number,w:number,rise:number,l:number,tint:number,power=0)=>
      trim.box(x+c*a+s*b,y+h,z-s*a+c*b,w,rise,l,yaw,tint,power,true)
    function shrub(a:number,b:number,size:number){
      plants.push({x:x+c*a+s*b,y:y+.82,z:z-s*a+c*b,size})
    }
    put(0,(base-y)*.5,0,3.35,y-base,8.2,0x68696a)
    if(!economy)for(const k of [-1,0,1])put(0,.009,k*2.05,3.35,.024,.032,0x303131)
    if(kind===3){
      // Open-sided, lit rain shelter with a shallow silver roof and timber back.
      put(0,2.84,0,2.83,.16,6.1,0x697478)
      put(.96,2.74,0,.085,.045,5.76,0xffe4bb,2.2)
      for(const b of [-2.55,0,2.55]){
        put(-.89,1.39,b,.125,2.78,.125,charcoal)
        put(.15,2.69,b,2.45,.14,.11,charcoal)
      }
      for(const h of [.74,1.02,1.3,1.58])put(-.79,h,0,.083,.238,5.19,cedar)
      put(-.36,.216,0,.58,.432,4.95,green)
      put(-.36,.462,0,.63,.06,5.02,cedar)
      continue
    }
    const length=kind%2?4.3:6.5
    put(-.42,.05,0,1.52,.10,length-.1,charcoal)
    put(-.42,.45,0,1.64,.72,length,green)
    put(-.42,.815,0,1.49,.02,length-.14,0x2b2620)
    const tree=kind%3!==0 || kind===9
    if(tree)shrub(-.42,0,.50+kind*.014)
    for(let i=-2;i<=2;i++){
      if(tree && i===0)continue
      shrub(-.42+(i%2)*.15,i*length*.19,.095+((i+kind+3)%4)*.023)
    }
    if(kind>=6&&kind%3===0)continue
    const b=kind%2?.68:-.68
    put(.73,.223,b,.59,.451,2.91,green)
    if(economy)put(.73,.464,b,.64,.062,2.96,cedar)
    else for(let i=-2;i<=2;i++)put(.73+i*.127,.464,b,.117,.062,2.96,i%2?cedar:0xbb9068)
    if(kind===1||kind===7){
      put(.99,.49,-3.1,.24,.98,.24,charcoal)
      put(.99,.90,-3.1,.245,.122,.245,0xffdfb9,1.7)
    }
  }
  return plants
}

// Recessed ground-floor windows in the facade shader get real canopies and
// street-facing stone pilasters where the driver can see their parallax.
export function arcade(trim:MetroDetails,x:number,y:number,z:number,turn:number,w:number,l:number,h:number,seed:number){
  const c=Math.cos(turn),s=Math.sin(turn),finish=seed>.58?0x79634f:0x35414a
  const stone=seed>.72?0xb9ac97:seed>.28?0x858889:0x50585c
  function put(a:number,v:number,b:number,width:number,height:number,depth:number,tint:number,power=0){
    trim.box(x+c*a+s*b,y+v,z-s*a+c*b,width,height,depth,turn,tint,power,true)
  }
  for(const side of [-1,1]){
    const d=side*l*.5,width=Math.min(18,w*.7)
    // Align the entrance with a whole shop bay, even on a two-bay frontage.
    const bays=Math.max(1,Math.round(w/5.4)),door=bays%2===0?side*w/(2*bays):0
    put(0,3.21,d+side*.93,width,.25,2.1,finish)
    put(0,3.16,d+side*2,width-.7,.085,.08,0xffdda9,1.7)
    put(door,2.65,d+side*.12,2.85,.13,.29,0x282d32)
    put(door,1.39,d+side*.07,.08,2.48,.15,0x29333b)
    put(door,.19,d+side*.58,3.2,.17,1.22,stone)
    for(const edge of [-1,1]){
      const post=edge*(width/2-.32)
      put(door+edge*1.34,1.39,d+side*.1,.16,2.5,.23,0x29333b)
      put(post,1.65,d+side*1.65,.22,3.04,.22,finish)
      put(post,.36,d+side*1.65,.47,.72,.47,stone)
      put(edge*(w/2-.17),h/2,d,.54,h,.58,stone)
    }
    put(0,h-.34,d,w,.36,.6,finish)
    put(side*w/2,h-.34,0,.6,.36,l,finish)
    if(seed>.56){
      put(side*(w/2+.72),3.23,0,1.7,.19,l*.84,finish)
      put(side*(w/2+1.6),3.17,0,.08,.075,l*.8,0xffe8c4,1.5)
    }
  }
}
