import * as T from 'three/webgpu'
import {clamp} from './dynamics.ts'
import {lit} from './signals.ts'
import type {Player} from './types.ts'

// The 911's own rev counter: printed ring, chrome needle and warning lamps are
// real geometry in the model. Light the print, free the needle and wire up the
// lamps. Positions are in the car's frame, +X to the driver's left.
const HUB=new T.Vector3(.34,.8533,.4866),REACH=.0618,SWEEP=233*Math.PI/180
export const needleTurn=(rpm:number)=>SWEEP*clamp(rpm,0,8200)/8000

export function analogDial(player:T.Group){
  player.updateMatrixWorld(true)
  const back=player.matrixWorld.clone().invert(),v=new T.Vector3()
  const parts:Record<string,T.BufferGeometry[]>={needle:[],print:[],name:[],left:[],right:[],lamps:[]}
  let printed:T.MeshStandardMaterial|undefined,chrome:T.MeshStandardMaterial|undefined
  const print:T.Vector3[]=[]
  player.traverse(node=>{
    const mesh=node as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>,name=mesh.material?.name
    if(!mesh.isMesh || name!=='LOGO1' && name!=='chrom_int')return
    const g=mesh.geometry,p=g.getAttribute('position'),index=g.getIndex()
    if(!index)return
    const move=new T.Matrix4().multiplyMatrices(back,mesh.matrixWorld),place=(i:number)=>v.fromBufferAttribute(p,i).applyMatrix4(move).clone()
    const kept:number[]=[],taken:Record<string,number[]>={}
    for(let i=0;i<index.count;i+=3){
      const ids=[index.getX(i),index.getX(i+1),index.getX(i+2)],at=ids.map(place)
      if(!at.every(q=>Math.hypot(q.x-HUB.x,q.y-HUB.y)<REACH && Math.abs(q.z-HUB.z)<.03)){kept.push(...ids);continue}
      let key='needle'
      if(name==='LOGO1'){
        const x=(at[0].x+at[1].x+at[2].x)/3-HUB.x,y=(at[0].y+at[1].y+at[2].y)/3-HUB.y,range=Math.hypot(x,y)
        key=range>.0365?'print':Math.abs(x)<.0195 && Math.abs(y-.012)<.0052?'name':Math.abs(Math.abs(x)-.0167)<.0056 && Math.abs(y-.0213)<.0048?(x>0?'left':'right'):'lamps'
        if(key==='print')print.push(...at)
      }
      ;(taken[key]??=[]).push(...ids)
    }
    if(kept.length===index.count)return
    if(name==='LOGO1')printed=mesh.material
    else chrome=mesh.material
    for(const [key,ids] of Object.entries(taken)){
      const part=new T.BufferGeometry()
      for(const n of ['position','normal','uv'])if(g.getAttribute(n))part.setAttribute(n,g.getAttribute(n))
      part.setIndex(ids)
      parts[key].push(part.toNonIndexed().applyMatrix4(move))
    }
    g.setIndex(kept)
  })
  // The dial leans back a little. Fit its plane from the printed marks.
  let yy=0,yz=0
  const cy=print.reduce((s,q)=>s+q.y,0)/Math.max(1,print.length),cz=print.reduce((s,q)=>s+q.z,0)/Math.max(1,print.length)
  for(const q of print){yy+=(q.y-cy)**2;yz+=(q.y-cy)*(q.z-cz)}
  const lean=Math.atan(yy?yz/yy:0),axis=new T.Vector3(0,Math.sin(lean),-Math.cos(lean))
  const glow=(color:number,gain=1)=>new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(gain),map:printed?.map??null,alphaTest:printed?.alphaTest??0,transparent:!!printed?.transparent,side:T.DoubleSide,toneMapped:false,fog:false})
  const add=(key:string,material:T.Material)=>parts[key].map(g=>{const mesh=new T.Mesh(g,material);mesh.renderOrder=-2;player.add(mesh);return mesh})
  add('print',glow(0xeef2f6,2.6));add('name',glow(0xd5dae0,2.2));add('lamps',glow(0x0c0d0e))
  const left=add('left',glow(0x39ff6e,2)),right=add('right',glow(0x39ff6e,2))
  const pivot=new T.Group(),metal=chrome?.clone()??new T.MeshStandardMaterial()
  metal.emissive=new T.Color(0xf2f4f6)
  metal.emissiveIntensity=.55
  pivot.position.copy(HUB)
  for(const g of parts.needle){g.translate(-HUB.x,-HUB.y,-HUB.z);pivot.add(new T.Mesh(g,metal))}
  player.add(pivot)
  return {lean,found:parts.needle.length>0,update(p:Player){
    // Seen from the seat the hand climbs clockwise from its rest at zero.
    pivot.quaternion.setFromAxisAngle(axis,-needleTurn(p.rpm))
    const [l,r]=lit(p.signal,p.signalTicks)
    for(const m of left)m.visible=l
    for(const m of right)m.visible=r
  }}
}
