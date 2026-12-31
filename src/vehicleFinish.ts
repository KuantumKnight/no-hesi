import * as T from 'three/webgpu'
import {attribute,varying,vec2} from 'three/tsl'

// The traffic converter keeps the original finish as a small vertex palette
// (scripts/commuters.mjs). Decode it before the per-car shade multiplier, so a
// window remains glass when a car passes under a bridge. The same shader works
// on the combined distant trim and the separately rotating near wheels.
export function trafficTrim(){
  const material=new T.MeshStandardNodeMaterial({vertexColors:true})
  const code=attribute('color','vec3').r.mul(255).round()
  const rubber=vec2(.69,0),glass=vec2(.105,.1),plastic=vec2(.47,.055)
  const alloy=vec2(.27,.74),chrome=vec2(.185,.86)
  // Orange reflectors and white cargo panels are also in this batch.
  const surface=varying(code.equal(2).select(rubber,
    code.equal(3).select(glass,
    code.equal(4).select(plastic,
    code.equal(92).select(chrome,
    code.greaterThan(110).select(vec2(.39,.13),alloy))))))
  material.roughnessNode=surface.x
  material.metalnessNode=surface.y
  return material
}

// Approximate near-field occlusion in the folds of a pressed panel. Across
// a concave edge the vertex normals converge. Convex creases and long edges
// on the roof and doors get no cavity tint. The result follows the original
// geometry through every camera and costs one packed colour per vertex.
export function panelShade(g:T.BufferGeometry){
  const p=g.getAttribute('position'),n=g.getAttribute('normal'),idx=g.getIndex()
  if(!p || !n || !idx)return
  const cavity=new Float32Array(p.count)
  function edge(a:number,b:number){
    const x=p.getX(b)-p.getX(a),y=p.getY(b)-p.getY(a),z=p.getZ(b)-p.getZ(a)
    const r2=x*x+y*y+z*z
    if(r2<1e-8 || r2>=.01)return
    const facing=x*(n.getX(a)-n.getX(b))+y*(n.getY(a)-n.getY(b))+z*(n.getZ(a)-n.getZ(b))
    if(facing<=0)return
    const amount=Math.min(1,facing/Math.sqrt(r2))*(1-r2*100)
    cavity[a]=Math.max(cavity[a],amount)
    cavity[b]=Math.max(cavity[b],amount)
  }
  for(let j=0;j<idx.count;j+=3){
    const a=idx.getX(j),b=idx.getX(j+1),c=idx.getX(j+2)
    edge(a,b);edge(b,c);edge(c,a)
  }
  const original=g.getAttribute('color')
  const color=new T.Uint8BufferAttribute(new Uint8Array(p.count*4),4,true)
  for(let i=0;i<p.count;i++){
    const sill=1-T.MathUtils.smoothstep(p.getY(i),.11,.54)
    const gain=(1-.28*cavity[i])*(1-sill*(.12+.19*Math.max(0,-n.getY(i))))
    color.setXYZW(i,gain*(original?.getX(i)??1),gain*(original?.getY(i)??1),
      gain*(original?.getZ(i)??1),original?.itemSize===4?original.getW(i):1)
  }
  g.setAttribute('color',color)
}

// The Supra packs spokes and rubber into one textured primitive. A two-texel
// roughness/metalness strip keeps the original colour, normal map and draw.
function wheelStrip(){
  const map=new T.DataTexture(new Uint8Array([255,66,219,255,255,173,0,255]),2,1)
  map.channel=2
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// The preserved sourceMaterial IDs stay stable across mesh optimizations.
function wheelFinish(m:T.MeshStandardMaterial,model:number){
  const id=m.userData.sourceMaterial
  if((model===0 && id===21) || (model===1 && (id===20 || id===21)) ||
     (model===2 && id===1) || (model===4 && m.name==='tires')){
    m.metalness=0
    m.roughness=m.roughnessMap ? .72 : .68
    if(!m.map)m.color.set(0x202123)
  }else if((model===0 && id===22) || (model===1 && id===22) || (model===2 && id===25)){
    m.color.set(0x2b2e32)
    m.metalness=.69
    m.roughness=.29
  }else if((model===0 && id===19) || (model===1 && id===24)){
    m.metalness=.84
    m.roughness=.38
  }
}

export function vehicleFinish(player:T.Object3D,paint:T.MeshStandardMaterial,
    windows:T.MeshStandardMaterial[],wheels:T.Object3D[],model:number){
  player.traverse(node=>{
    if(!(node instanceof T.Mesh))return
    if(node.material===paint)panelShade(node.geometry)
    // Wing and diffuser were exported as near-perfect black metals. Restore
    // the soft grazing reflection on the dark composite even in shadow.
    if(model===0 && node.material instanceof T.MeshStandardMaterial){
      const m=node.material,id=m.userData.sourceMaterial
      if(id===23 || id===26 || id===10){
        m.color.set(id===23?0x202329:0x15171a)
        m.metalness=.12
        m.roughness=id===23?.26:.42
      }
    }
  })
  let strip:T.DataTexture|undefined
  for(const hub of wheels)hub.traverse(node=>{
    if(!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial))return
    const m=node.material
    wheelFinish(m,model)
    if(model===3 && m.userData.sourceMaterial===4){
      const pos=node.geometry.getAttribute('position')
      const uv=new T.Float32BufferAttribute(new Float32Array(pos.count*2),2)
      for(let i=0;i<pos.count;i++){
        const radius=Math.hypot(pos.getY(i),pos.getZ(i))
        uv.setXY(i,.25+.5*T.MathUtils.smoothstep(radius,.253,.272),.5)
      }
      node.geometry.setAttribute('uv2',uv)
      m.metalness=m.roughness=1
      m.metalnessMap=m.roughnessMap=strip??=wheelStrip()
    }
  })
  for(const pane of windows){
    pane.metalness=0
    pane.roughness=.078
    if(pane instanceof T.MeshPhysicalMaterial)pane.clearcoat=0
  }
  paint.vertexColors=true
  const coat=paint instanceof T.MeshPhysicalMaterial?paint:null
  const compactLayer=coat?.clearcoat??0
  let glossy:boolean|undefined
  return (on:boolean)=>{
    if(on===glossy)return
    glossy=on
    paint.metalness=model===4 ? .535 : .46
    // Broad base highlight under the clear layer. Keep a single tighter
    // highlight where the compact preset has no second reflection lobe.
    const layered=!!coat && (on || compactLayer>0)
    paint.roughness=layered?.305:.205
    if(coat){
      coat.clearcoat=on?1:compactLayer
      coat.clearcoatRoughness=on?.085:.12
    }
    paint.needsUpdate=true
  }
}
