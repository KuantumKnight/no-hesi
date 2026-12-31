import * as T from 'three/webgpu'
import {float,mrt,positionGeometry,smoothstep,uniform,vec3,vec4} from 'three/tsl'

// Blinkers for the player cars. The source models have no separate indicator
// parts, so an amber overlay is cut from their own lens and housing triangles.
// Bounds are |x| and y in millimetres: left, right, bottom, top. The mask is
// evaluated per pixel, so it stays crisp on coarse lens meshes.
type Box=readonly [number,number,number,number]
interface Lamps {rear:Box,front:Box}
const lamps:Lamps[]=[
  {rear:[620,775,826,868],front:[610,820,632,660]},
  {rear:[620,775,862,900],front:[620,835,655,688]},
  {rear:[594,645,759,809],front:[655,765,552,592]},
  {rear:[480,715,705,732],front:[700,850,600,640]},
  {rear:[600,800,742,762],front:[600,780,668,694]}
]
const margin=60

export function playerSignals(player:T.Group,index:number){
  const {rear,front}=lamps[index]
  const positions:number[]=[]
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),normal=new T.Vector3()
  player.getObjectByName('Body')!.traverse(node=>{
    const mesh=node as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>
    if(!mesh.isMesh || Array.isArray(mesh.material) || mesh.material.userData.window || !mesh.geometry.index)return
    const p=mesh.geometry.getAttribute('position'),index=mesh.geometry.index
    for(let i=0;i<index.count;i+=3){
      a.fromBufferAttribute(p,index.getX(i))
      b.fromBufferAttribute(p,index.getX(i+1))
      c.fromBufferAttribute(p,index.getX(i+2))
      const z=(a.z+b.z+c.z)/3
      if(Math.abs(z)<1.5)continue
      const [left,right,bottom,top]=z<0?rear:front
      const x=[a.x,b.x,c.x].map(v=>Math.abs(v)*1000),y=[a.y,b.y,c.y].map(v=>v*1000)
      if(Math.max(...x)<left-margin || Math.min(...x)>right+margin || Math.max(...y)<bottom || Math.min(...y)>top)continue
      normal.crossVectors(b.clone().sub(a),c.clone().sub(a))
      // Keep surfaces that face out through the lens, in either winding.
      if(Math.abs(normal.z)<normal.length()*.12)continue
      for(const v of [a,b,c])positions.push(v.x,v.y,v.z+Math.sign(z)*.0015)
    }
  })
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  const power=uniform(new T.Vector2())
  const x=positionGeometry.x.abs().mul(1000),y=positionGeometry.y.mul(1000)
  const inside=([left,right,bottom,top]:Box)=>{
    const edge=(v:typeof x,lo:number,hi:number,soft:number)=>smoothstep(lo-soft,lo+soft,v).mul(smoothstep(hi+soft,hi-soft,v))
    return edge(x,left,right,7).mul(edge(y,bottom,top,4))
  }
  const ahead=smoothstep(-.1,.1,positionGeometry.z)
  const mask=inside(rear).mul(float(1).sub(ahead)).add(inside(front).mul(ahead))
  const side=smoothstep(-.01,.01,positionGeometry.x)
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-6})
  material.forceSinglePass=true
  material.colorNode=vec3(4.6,1.05,.02)
  material.opacityNode=mask.mul(side.mul(power.x).add(float(1).sub(side).mul(power.y)))
  material.mrtNode=mrt({normalRough:vec4(0)})
  const mesh=new T.Mesh(geometry,material)
  mesh.name='Signals'
  mesh.renderOrder=3
  mesh.visible=false
  player.add(mesh)
  // Left is +X. A draw is spent only while a lamp is lit, or while loading.
  return (left:boolean,right:boolean,outside:boolean,loading:boolean)=>{
    power.value.set(+left,+right)
    mesh.visible=loading || (outside && (left || right))
  }
}

export const BLINK_TICKS=80
// Lit for the first half of each cycle, starting as soon as it is switched on.
export const blinking=(ticks:number)=>ticks%BLINK_TICKS<BLINK_TICKS/2
export function lit(signal:number|undefined,ticks:number|undefined):[boolean,boolean]{
  if(!signal || !blinking(ticks??0))return [false,false]
  return [signal!==1,signal!==-1]
}
