import * as T from 'three/webgpu'
import {attribute,cos,float,Fn,fract,hash,mix,normalGeometry,positionGeometry,sin,smoothstep,step,transformNormalToView,uniform,varying,vec3} from 'three/tsl'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {heightNode,mountainShade,STREETS,type Terrain} from './landscape.ts'
import {streetGrade} from './metroClearance.ts'
import {rainfall} from './weather.ts'

// Cars and people on the side streets. Each one follows a straight run of
// street, back to its start when it reaches the end. The GPU places them from
// the clock, so a busy city costs nothing on the CPU.
// One draw per car: paint, trim and lamps share a buffer. `limb` holds the trim
// color and which of the three a vertex belongs to.
export function wholeCar(horizon:T.Object3D,kind:number){
  const pieces:T.BufferGeometry[]=[]
  for(const [i,part] of ['paint','trim','lights'].entries()){
    const source=(horizon.getObjectByName(kind+'_'+part) as T.Mesh|undefined)?.geometry
    if(!source)continue
    const g=new T.BufferGeometry(),n=source.getAttribute('position').count,pos=new Float32Array(n*3),nor=new Float32Array(n*3),limb=new Float32Array(n*4),hue=source.getAttribute('color')
    const p=source.getAttribute('position'),q=source.getAttribute('normal')
    for(let j=0;j<n;j++){
      pos.set([p.getX(j),p.getY(j),p.getZ(j)],j*3);nor.set([q.getX(j),q.getY(j),q.getZ(j)],j*3)
      limb.set([i===1 && hue?hue.getX(j):.02,i===1 && hue?hue.getY(j):.02,i===1 && hue?hue.getZ(j):.02,i],j*4)
    }
    g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('normal',new T.BufferAttribute(nor,3));g.setAttribute('limb',new T.BufferAttribute(limb,4))
    g.setIndex(source.index?[...source.index.array]:Array.from({length:n},(_,j)=>j))
    pieces.push(g)
  }
  return pieces.length?mergeGeometries(pieces):null
}

interface Run {a:number,b:number,ux:number,uz:number,length:number,room:number}
export function createLife(scene:T.Object3D,terrain:Terrain,clearance:(x:number,z:number)=>number,horizon:T.Object3D,kinds:number[],economy:boolean){
  const {x:GX,z:GZ,cos:C,sin:S}=STREETS
  const spot=(a:number,b:number):[number,number]=>[-(300+a*C-b*S),-300+a*S+b*C]
  let seed=4711
  const rand=()=>{seed=Math.imul(1664525,seed)+1013904223>>>0;return seed/4294967296}
  // Unbroken stretches of a street, clear of the expressway.
  function runs(offset:number,far:number,longest:number){
    const out:Run[]=[]
    for(const along of [0,1])for(let line=along?-24:-3;line<(along?30:62);line++)for(const side of [-1,1]){
      const across=(line+.5)*(along?GZ:GX)+side*offset,from=(along?-3*GX:-24*GZ),to=(along?62*GX:30*GZ)
      let start=NaN,near=999
      for(let t=from;t<=to;t+=6){
        const [x,z]=along?spot(t,across):spot(across,t),room=clearance(x,z)
        const open=z>-1100 && t<to && terrain.sample(terrain.extra,0,x,z)>.95 && room>13 && room<far+40 &&
          terrain.height(x,z)>=14 && streetGrade(terrain.height,x,z)<.055
        if(open){if(Number.isNaN(start))start=t;near=Math.min(near,room);continue}
        if(!Number.isNaN(start) && t-start>100 && near<far){
          // Keep right: travel towards +t on one side of the street, -t on the other.
          const forward=along?side>0:side<0,first=forward?start:t-6,[x0,z0]=along?spot(first,across):spot(across,first)
          const [x1,z1]=along?spot(forward?first+1:first-1,across):spot(across,forward?first+1:first-1)
          // Short stretches keep each group small enough to skip when out of view.
          const whole=t-6-start,pieces=Math.max(1,Math.round(whole/longest)),length=whole/pieces
          for(let k=0;k<pieces;k++){
            const a=x0+(x1-x0)*length*k,b=z0+(z1-z0)*length*k,room=Math.min(...[0,.5,1].map(q=>clearance(a+(x1-x0)*length*q,b+(z1-z0)*length*q)))
            if(room<far)out.push({a,b,ux:x1-x0,uz:z1-z0,length,room})
          }
        }
        start=NaN;near=999
      }
    }
    return out
  }
  const clock=uniform(0),night=uniform(0),shade=mountainShade(terrain)
  const run=attribute('run','vec4'),pace=attribute('pace','vec4') // start and direction; length, speed, phase, seed
  const gone=fract(clock.mul(pace.y).div(pace.x).add(pace.z)).mul(pace.x)
  const base=run.xy.add(run.zw.mul(gone)),shown=smoothstep(0,5,gone).mul(smoothstep(pace.x,pace.x.sub(5),gone))
  const turned=(p:T.Node<'vec3'>)=>vec3(run.z.mul(p.z).add(run.w.mul(p.x)),p.y,run.w.mul(p.z).sub(run.z.mul(p.x)))
  const lit=Fn(([live]:[T.Node<'float'>])=>float(live).mul(shade.sun))
  interface Group {mesh:T.Mesh,x:number,z:number,reach:number}
  const groups:Group[]=[]
  function scatter(source:T.BufferGeometry,material:T.Material,items:[Run,number[]][],reach:number){
    const cells=new Map<string,typeof items>()
    for(const item of items){
      const [r]=item,key=Math.floor((r.a+r.ux*r.length/2)/480)+','+Math.floor((r.b+r.uz*r.length/2)/480)
      if(!cells.has(key))cells.set(key,[])
      cells.get(key)!.push(item)
    }
    for(const list of cells.values()){
      const g=new T.InstancedBufferGeometry()
      for(const name of ['position','normal','color','limb'])if(source.getAttribute(name))g.setAttribute(name,source.getAttribute(name))
      g.setIndex(source.index)
      g.instanceCount=list.length
      g.setAttribute('run',new T.InstancedBufferAttribute(new Float32Array(list.flatMap(([r])=>[r.a,r.b,r.ux,r.uz])),4))
      g.setAttribute('pace',new T.InstancedBufferAttribute(new Float32Array(list.flatMap(([,p])=>p)),4))
      const box=new T.Box3()
      for(const [r] of list)for(const t of [0,r.length])box.expandByPoint(new T.Vector3(r.a+r.ux*t,20,r.b+r.uz*t))
      const sphere=g.boundingSphere=box.getBoundingSphere(new T.Sphere())
      sphere.radius+=4
      const mesh=new T.Mesh(g,material)
      mesh.receiveShadow=true
      mesh.renderOrder=1
      scene.add(mesh)
      groups.push({mesh,x:sphere.center.x,z:sphere.center.z,reach:reach+sphere.radius})
    }
  }

  // Traffic, in the lanes painted on the ground.
  const flows=runs(1.85,economy?60:105,300),fleet=kinds.map(()=>[] as [Run,number[]][])
  for(const r of flows){
    const speed=8.5+rand()*4,count=Math.max(1,Math.round(r.length/(economy?120:95)))
    for(let i=0;i<count;i++)fleet[Math.floor(rand()*kinds.length)].push([r,[r.length,speed,(i+rand()*.55)/count,rand()]])
  }
  const shades=[0xd8d9d8,0xb9bdc0,0x1b1d20,0x3a3f45,0x7b2321,0x22334d,0xe6e4dc,0x2d4438].map(c=>new T.Color(c))
  const pickShade=shades.reduceRight<T.Node<'vec3'>>((rest,c,i)=>pace.w.lessThan((i+1)/shades.length).select(vec3(c.r,c.g,c.b),rest),vec3(.5))
  const drive=(m:T.MeshStandardNodeMaterial)=>{
    const p=turned(positionGeometry).mul(shown)
    m.positionNode=vec3(base.x,heightNode(terrain,base).add(.03),base.y).add(p)
    m.normalNode=transformNormalToView(varying(turned(normalGeometry)))
    m.receivedShadowNode=lit as unknown as typeof m.receivedShadowNode
    return m
  }
  const coach=drive(new T.MeshStandardNodeMaterial()),finish=attribute('limb','vec4'),part=varying(finish.w),ahead=step(0,positionGeometry.z)
  const trimmed=step(.5,part),lens=step(1.5,part)
  coach.colorNode=mix(mix(varying(pickShade),varying(finish.xyz),trimmed),varying(mix(vec3(.32,.05,.04),vec3(.6,.6,.58),ahead)),lens)
  coach.roughnessNode=float(.33)
  coach.metalnessNode=lens.oneMinus().mul(.33)
  coach.emissiveNode=varying(mix(vec3(2.4,.1,.05),vec3(5.5,5,4.2),ahead)).mul(lens).mul(night)
  kinds.forEach((kind,k)=>{
    if(!fleet[k].length)return
    const shape=wholeCar(horizon,kind)
    if(shape)scatter(shape,coach,fleet[k],economy?180:330)
  })

  // People: a simple jointed figure, small enough on screen to pass as real.
  const parts:T.BufferGeometry[]=[]
  function limb(g:T.BufferGeometry,cloth:number,pivot=0,swing=0){
    const n=g.getAttribute('position').count,data=new Float32Array(n*3)
    for(let i=0;i<n;i++)data.set([cloth,pivot,swing],i*3)
    g.setAttribute('limb',new T.BufferAttribute(data,3))
    g.deleteAttribute('uv')
    parts.push(g)
  }
  for(const side of [-1,1]){
    limb(new T.CylinderGeometry(.085,.06,.84,5,1,true).translate(side*.095,.45,0),2,.86,side)
    limb(new T.BoxGeometry(.09,.07,.25).translate(side*.095,.035,.05),3,.86,side)
    limb(new T.CylinderGeometry(.05,.04,.6,4,1,true).translate(side*.235,1.14,0),1,1.4,-side)
  }
  limb(new T.CapsuleGeometry(.155,.36,2,6).scale(1.12,1,.72).translate(0,1.17,0),1)
  limb(new T.SphereGeometry(.105,6,4).scale(.9,1.15,1).translate(0,1.6,.01),0)
  limb(new T.SphereGeometry(.112,6,3,0,Math.PI*2,0,1.75).scale(.95,1.1,1.05).translate(0,1.625,-.018),3)
  limb(new T.ConeGeometry(.56,.24,8,1,true).translate(.1,2.02,.05),4)
  const figure=mergeGeometries(parts)!
  const kind=attribute('limb','vec3'),umbrella=step(3.5,kind.x),who=pace.w
  const stride=clock.mul(pace.y.mul(4.4)).add(who.mul(40)).sin().mul(.52).mul(kind.z),c=cos(stride),s=sin(stride)
  const q=positionGeometry,down=q.y.sub(kind.y),posed=vec3(q.x,mix(q.y,kind.y.add(down.mul(c)).sub(q.z.mul(s)),kind.z.abs()),mix(q.z,down.mul(s).add(q.z.mul(c)),kind.z.abs()))
    .mul(mix(float(1),step(who,.7).mul(step(.2,rainfall)),umbrella))
  const person=new T.MeshStandardNodeMaterial({roughness:.9,side:T.DoubleSide})
  // Pavements stand above the road, and drop where a street crosses.
  const e=base.x.negate().sub(300),n=base.y.add(300)
  const block=vec3(e.mul(C).add(n.mul(S)).div(GX),0,n.mul(C).sub(e.mul(S)).div(GZ)),gap=fract(block).sub(.5).abs().mul(vec3(GX,1,GZ))
  const kerb=smoothstep(7.2,8,gap.x.min(gap.z)).mul(.36)
  person.positionNode=vec3(base.x,heightNode(terrain,base).add(kerb).add(.03),base.y).add(turned(posed).mul(shown).mul(who.mul(.14).add(.93)))
  person.normalNode=transformNormalToView(varying(turned(normalGeometry)))
  const dye=(k:number)=>hash(who.mul(9973).add(k)),cloth=(k:number)=>mix(vec3(dye(k),dye(k+1),dye(k+2)).mul(.34).add(.03),vec3(.05,.055,.07).add(dye(k+3).mul(.25)),step(.45,dye(k+4)))
  person.colorNode=varying(kind.x.lessThan(.5).select(mix(vec3(.62,.42,.31),vec3(.2,.115,.07),dye(1)),kind.x.lessThan(1.5).select(cloth(10),kind.x.lessThan(2.5).select(cloth(30).mul(.55),kind.x.lessThan(3.5).select(vec3(.035,.026,.02),cloth(50).mul(1.3))))))
  person.receivedShadowNode=lit as unknown as typeof person.receivedShadowNode
  const walks:[Run,number[]][]=[]
  for(const r of runs(10.6,economy?45:85,150)){
    const count=Math.round(r.length/(economy?40:19)*(.5+rand()))
    for(let i=0;i<count;i++)walks.push([r,[r.length,1.05+rand()*.6,rand(),rand()]])
  }
  scatter(figure,person,walks,economy?80:190)
  return {cars:fleet.reduce((sum,f)=>sum+f.length,0),people:walks.length,
    setNight(power:number){night.value=power},
    update(time:number,eye:T.Vector3){
      clock.value=time%7200
      for(const {mesh,x,z,reach} of groups)mesh.visible=(x-eye.x)**2+(z-eye.z)**2<reach*reach
    }}
}
