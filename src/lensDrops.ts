import * as T from 'three/webgpu'
import {atan,attribute,float,hash,mix,mrt,positionGeometry,screenUV,sin,smoothstep,texture,uniform,varying,vec2,vec3,vec4,viewportMipTexture} from 'three/tsl'
import {before} from './glass.ts'

// Water on the lens of the outside cameras. A few soft drops land away from
// the middle of the picture, sit for a moment and dry, or run off in the wind.
export interface Drop {x:number,y:number,size:number,age:number,life:number,run:number,seed:number,tail:number,angle:number}
export const MOST=28

// `rain` 0 to 1, `spray` thrown up by a car close ahead, speed in m/s.
export function stepDrops(drops:Drop[],rain:number,spray:number,speed:number,aspect:number,dt:number,random=Math.random){
  const wind=Math.min(1,speed/45),rate=rain*(.55+1.5*rain)*(.6+.4*wind)+spray*rain*7
  for(let i=drops.length-1;i>=0;i--){
    const d=drops[i]
    d.age+=dt
    if(d.run){
      // Air spreads out from the middle of the lens. At rest water just falls.
      const away=Math.hypot(d.x/aspect,d.y)||1,pace=d.run*dt*(.35+d.age)
      const vx=wind*d.x/aspect/away,vy=wind*d.y/away-(1-wind)*.55
      d.x+=vx*pace*aspect;d.y+=vy*pace
      d.angle=Math.atan2(vy,vx*aspect)
      d.tail=Math.min(5,d.tail+pace/d.size*.55)
    }
    if(d.age>d.life || Math.abs(d.x)>aspect*1.15 || Math.abs(d.y)>1.15)drops.splice(i,1)
  }
  if(drops.length>=MOST || random()>rate*dt)return
  // Keep the road ahead readable: nothing lands in the middle.
  let x=0,y=0
  for(let k=0;k<12;k++){
    x=(random()*2-1)*aspect;y=random()*2-1
    if((x/aspect/.5)**2+((y+.05)/.5)**2>1)break
  }
  if((x/aspect/.5)**2+((y+.05)/.5)**2<=1)return
  const size=.026+.075*random()**2.2+.02*spray*random()
  drops.push({x,y,size,age:0,life:1.3+2.6*random(),run:random()<.3?.12+.3*random():0,seed:random(),tail:0,angle:0})
}

export function createLensDrops(scene:T.Scene,economy:boolean){
  const g=new T.InstancedBufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  g.setIndex([0,1,2,0,2,3])
  const place=new T.InstancedBufferAttribute(new Float32Array(MOST*4),4),look=new T.InstancedBufferAttribute(new Float32Array(MOST*4),4)
  place.setUsage(T.DynamicDrawUsage);look.setUsage(T.DynamicDrawUsage)
  g.setAttribute('place',place) // x, y, size, tail
  g.setAttribute('look',look) // angle, strength, seed
  const aspect=uniform(1.78),shine=uniform(1),at=attribute('place','vec4'),how=attribute('look','vec4')
  const m=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,depthTest:false,fog:false,side:T.DoubleSide})
  m.forceSinglePass=true
  // In units of the drop: +x is the way it runs, with the tail behind it.
  const p=vec2(positionGeometry.x.mul(at.w.mul(.5).add(1.25)).sub(at.w.mul(.5)),positionGeometry.y.mul(1.25)),c=how.x.cos(),s=how.x.sin()
  const turned=vec2(p.x.mul(c).sub(p.y.mul(s)),p.x.mul(s).add(p.y.mul(c))).mul(at.z).add(at.xy)
  m.vertexNode=vec4(turned.x.div(aspect),turned.y,.5,1)
  const q=varying(p),info=varying(how),length=varying(at.w),turn=atan(q.y,q.x)
  const lobes=sin(turn.mul(2).add(info.z.mul(40))).mul(.09).add(sin(turn.mul(3).add(info.z.mul(91))).mul(.06)).add(1)
  // The head is a bead. The tail narrows and breaks up behind it.
  const behind=q.x.negate().max(0).div(length.max(.01)),width=mix(float(1),float(.42).mul(behind.oneMinus().max(0)),smoothstep(0,.35,behind).mul(smoothstep(.2,1,length)))
  const local=vec2(q.x.max(0).add(q.x.min(0).mul(mix(float(1),float(1).div(length.max(1)),smoothstep(.2,1.2,length)))),q.y.div(width.max(.12))).div(lobes)
  const edge=local.length(),gaps=mix(float(1),smoothstep(.25,.6,hash(q.x.mul(3).floor().add(info.z.mul(900)))),smoothstep(.3,.7,behind))
  // Too close to the lens to be in focus, so the rim melts away.
  const body=smoothstep(1,.62,edge).mul(gaps).mul(info.y)
  const tilt=local.div(edge.max(1)),bent=vec2(tilt.x.mul(c2(info.x)).sub(tilt.y.mul(s2(info.x))),tilt.x.mul(s2(info.x)).add(tilt.y.mul(c2(info.x))))
  const uv=screenUV.add(vec2(bent.x.mul(-.2),bent.y.mul(.34))).clamp(.003,.997)
  const seen=economy?texture(before,uv).rgb:vec4(viewportMipTexture(uv,float(3.2)) as T.Node<'vec4'>).rgb
  const light=smoothstep(.1,.95,bent.y).mul(-.3).add(smoothstep(.1,.9,bent.y.negate()).mul(.28)).add(economy?.96:1)
  m.colorNode=seen.mul(light).add(vec3(.8,.88,1).mul(shine).mul(smoothstep(.42,.08,bent.sub(vec2(-.32,.38)).length())).mul(economy?.04:.12))
  m.opacityNode=body
  // The lens moves with the picture, so a drop on it has no motion of its own.
  m.mrtNode=mrt({normalRough:vec4(0),velocity:vec4(0,0,0,body.greaterThan(.35).select(float(1),float(0)))})
  const mesh=new T.Mesh(g,m)
  mesh.frustumCulled=false
  mesh.renderOrder=20
  mesh.layers.set(3)
  mesh.visible=false
  scene.add(mesh)
  const drops:Drop[]=[]
  let last=0
  return {
    get wet(){return mesh.visible},
    setLight(value:number){shine.value=value},
    clear(){drops.length=0;mesh.visible=false},
    update(outside:boolean,rain:number,spray:number,speed:number,ratio:number,time:number,warming=false){
      const dt=Math.min(.1,Math.max(0,time-last))
      last=time
      if(!outside){
        this.clear()
        if(warming){
          // One empty draw in the menu, so the first drop cannot stutter.
          place.setXYZW(0,0,0,0,0);look.setXYZW(0,0,0,0,0)
          place.needsUpdate=look.needsUpdate=true
          g.instanceCount=1
          mesh.visible=true
        }
        return
      }
      stepDrops(drops,rain,spray,speed,ratio,dt)
      aspect.value=ratio
      for(const [i,d] of drops.entries()){
        const grown=1-(1-Math.min(1,d.age/.09))**2,fade=Math.min(1,(d.life-d.age)/.7)
        place.setXYZW(i,d.x,d.y,d.size*(.55+.45*grown),d.tail)
        look.setXYZW(i,d.angle,grown*fade*.94,d.seed,0)
      }
      g.instanceCount=drops.length
      mesh.visible=drops.length>0
      place.needsUpdate=look.needsUpdate=true
    }}
}
const c2=(a:T.Node<'float'>)=>a.cos(),s2=(a:T.Node<'float'>)=>a.sin()
