import * as T from 'three/webgpu'
import {attribute,cos,float,floor,hash,int,mix,normalize,positionGeometry,sin,smoothstep,step,texture,transformNormalToView,uniform,varying,vec2,vec3} from 'three/tsl'
import {GRID,mapUV,mountainShade,quiet,type Terrain} from './landscape.ts'

// Outside the fade circle a tuft collapses to a point. Keep a one-cell margin
// for jitter anywhere in the cell, preserving original coordinates and order.
export function groundcoverSlots(side:number){
  const slots:number[]=[],r=side/2
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    if((x+.5-r)**2+(y+.5-r)**2<(r+1)**2)slots.push(x,y)
  }
  return new Float32Array(slots)
}

// Grass, flowers and ferns around the player. Each field is a fixed block of
// tufts that wraps around the eye. The GPU works out where every tuft stands,
// so nothing is uploaded while driving.
const KINDS=6 // long grass, seeded grass, dry stalks, fern, lavender, nettle
export async function createGroundcover(scene:T.Object3D,terrain:Terrain,details:T.DataArrayTexture,economy:boolean){
  const loader=new T.TextureLoader()
  const atlas=await loader.loadAsync('/map/plant-color.webp')
  atlas.flipY=false
  atlas.anisotropy=4
  atlas.colorSpace=T.SRGBColorSpace
  const time=uniform(0),shade=mountainShade(terrain)
  const fields:{side:number,gap:number,lead:number,origin:T.UniformNode<'vec2',T.Vector2>}[]=[]
  // `size` is the height of long grass in metres.
  function field(side:number,gap:number,size:number,planes:number,flowers:number){
    const g=new T.InstancedBufferGeometry(),pos:number[]=[],tex:number[]=[],index:number[]=[]
    for(let k=0;k<planes;k++){
      const a=k/planes*Math.PI+.3,x=Math.cos(a),z=Math.sin(a),b=pos.length/3
      pos.push(-x,0,-z, x,0,z, x,1,z, -x,1,-z)
      tex.push(0,1, 1,1, 1,0, 0,0)
      index.push(b,b+1,b+2,b,b+2,b+3)
    }
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(pos.map((_,i)=>i%3===1?1:0),3))
    g.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
    g.setIndex(index)
    const slots=new T.InstancedBufferAttribute(groundcoverSlots(side),2)
    g.setAttribute('slot',slots)
    g.instanceCount=slots.count
    const origin=uniform(new T.Vector2()),radius=side*gap/2
    const slot=attribute('slot','vec2').add(origin)
    // Seeds follow the ground, not the slot, so tufts stay put as it wraps.
    const seed=slot.x.mod(1500).add(slot.y.mod(1500).mul(1500)).add(200)
    const r=(k:number)=>hash(seed.add(k*17.13))
    const at=slot.add(vec2(r(1),r(2))).mul(gap),map=mapUV(at)
    const grid=map.mul(GRID).sub(.5),base=floor(grid),f=grid.sub(base)
    const h=(x:number,y:number)=>texture(terrain.maps.height,base.add(vec2(x+.5,y+.5)).div(GRID)).level(float(0)).r
    const height=mix(mix(h(0,0),h(1,0),f.x),mix(h(0,1),h(1,1),f.x),f.y)
    const classes=texture(terrain.maps.ground,map).level(float(0)),extra=texture(terrain.maps.extra,map).level(float(0))
    const patchy=texture(details,at.div(260)).depth(int(3)).level(float(0)).b
    const room=classes.a.mul(classes.r.mul(1.7).oneMinus()).mul(smoothstep(.85,.45,classes.b)).mul(extra.r.mul(2).oneMinus()).mul(extra.b.mul(1.6).oneMinus())
    const grows=step(r(3),room.mul(patchy.mul(.7).add(.55))).mul(step(1.6,height)).mul(step(.92,classes.a))
    const middle=origin.add(side/2).mul(gap),fade=smoothstep(radius,radius*.72,at.distance(middle))
    // Mostly grass, with a patch of something else here and there.
    const drift=texture(details,at.yx.div(97)).depth(int(1)).level(float(0)).b,pickOne=r(4)
    const special=step(pickOne,float(flowers).mul(smoothstep(.45,.7,drift)))
    const wood=step(.45,classes.g)
    const plain=floor(r(5).mul(2.35)),odd=wood.greaterThan(.5).select(step(.4,r(6)).mul(2).add(3),r(6).mul(3).floor().add(2))
    const kind=special.greaterThan(.5).select(odd,plain)
    const tall=kind.lessThan(.5).select(.8,kind.lessThan(1.5).select(1,kind.lessThan(2.5).select(1.15,kind.lessThan(3.5).select(.95,1.2))))
    const scale=grows.mul(fade).mul(r(7).mul(.75).add(.6)).mul(size)
    const turn=r(8).mul(6.283),c=cos(turn),s=sin(turn),p=positionGeometry
    const sway=sin(time.mul(1.7).add(at.x.mul(.21)).add(at.y.mul(.17))).mul(.09).add(sin(time.mul(4.3).add(seed)).mul(.03)).mul(p.y).mul(p.y)
    const m=new T.MeshStandardNodeMaterial({side:T.DoubleSide,roughness:.9,alphaTest:.38})
    m.positionNode=vec3(at.x,height.sub(.05),at.y).add(vec3(p.x.mul(c).add(p.z.mul(s)).mul(.72).add(sway),p.y.mul(tall),p.z.mul(c).sub(p.x.mul(s)).mul(.72).add(sway.mul(.6))).mul(scale))
    const look=varying(vec3(floor(r(9).mul(8)),kind,r(10))),tone=varying(vec2(patchy,texture(details,at.yx.div(610)).depth(int(1)).level(float(0)).b))
    const uv=attribute('uv','vec2')
    const leaf=texture(atlas,vec2(floor(look.x.add(.1)).add(uv.x.mul(.96).add(.02)).div(8),floor(look.y.add(.1)).add(uv.y.mul(.96).add(.02)).div(KINDS)))
    const dry=smoothstep(.35,.75,tone.y.add(tone.x.sub(.5).mul(.6)))
    const plainGrass=step(look.y,2.5)
    const tint=mix(vec3(1.7,1.8,1.5),mix(vec3(1.7,2.8,.95),vec3(3,3.4,1.5),dry.mul(.75).add(look.z.mul(.25))),plainGrass)
    const lift=positionGeometry.y.mul(.62).add(.42)
    m.colorNode=leaf.rgb.mul(tint).mul(lift)
    m.opacityNode=leaf.a
    m.alphaToCoverage=true
    m.alphaTestNode=T.TSL.Fn(builder=>builder.renderer.currentSamples>1?
      leaf.a.fwidth().min(.6).mul(-.5).add(.38):float(.38))()
    m.normalNode=transformNormalToView(normalize(vec3(look.z.sub(.5).mul(.5),1,look.x.div(8).sub(.45).mul(.5))))
    m.aoNode=shade.sky.mul(lift)
    m.emissiveNode=leaf.rgb.mul(tint).mul(lift).mul(shade.sun).mul(glow)
    m.receivedShadowNode=receive as unknown as typeof m.receivedShadowNode
    m.mrtNode=quiet
    const mesh=new T.Mesh(g,m)
    mesh.frustumCulled=false
    mesh.receiveShadow=true
    mesh.renderOrder=3
    scene.add(mesh)
    fields.push({side,gap,lead:radius*.55,origin:origin as never})
  }
  const glow=uniform(.12)
  const receive=T.TSL.Fn(([live]:[T.Node<'float'>])=>float(live).mul(shade.sun))
  if(economy)field(60,1.6,.85,2,.25)
  else{
    field(150,.62,.6,3,.2)
    field(190,1.7,.85,2,.28)
  }
  return {setGlow(value:number){glow.value=value},
    update(x:number,z:number,dx:number,dz:number,t:number){
      time.value=t%3600
      for(const f of fields)f.origin.value.set(Math.floor((x+dx*f.lead)/f.gap-f.side/2),Math.floor((z+dz*f.lead)/f.gap-f.side/2))
    }}
}
