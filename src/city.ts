import * as T from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {abs,attribute,float,floor,Fn,fract,hash,max,mix,normalLocal,normalize,positionGeometry,positionWorld,sin,smoothstep,step,texture,transformNormalToView,uniform,varying,vec2,vec3} from 'three/tsl'
import {bakeParts} from './mergeParts.ts'
import {mountainShade,type Terrain} from './landscape.ts'
import {LENGTH,road,ROUTES} from './road.ts'

// Metro Center, the port, the bayside town and everything standing on the
// shore. Buildings are unit boxes with their facades drawn in the shader, so
// thousands of them cost a handful of draws.
const seeded=(seed:number)=>()=>(seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296
const enum Style {Glass,Bands,Brick,Balcony,Plain,Shed}

function facades(terrain:Terrain,night:T.Node<'float'>){
  const mat=new T.MeshStandardNodeMaterial()
  const size=varying(attribute('size','vec3')),info=varying(attribute('info','vec4')) // style, seed, tint, brightness
  const p=positionGeometry.mul(size),n=normalLocal,seed=info.y,style=floor(info.x.add(.5))
  const sideways=step(.5,abs(n.x)),top=step(.5,n.y)
  const u=mix(p.x,p.z,sideways).add(100),v=p.y.add(size.y.mul(.5))
  const is=(k:Style)=>step(abs(style.sub(k)),.4)
  const glass=is(Style.Glass),bands=is(Style.Bands),brick=is(Style.Brick),balcony=is(Style.Balcony),plain=is(Style.Plain),shed=is(Style.Shed)
  // Window module per style, in metres.
  const wide=glass.mul(1.6).add(bands.mul(6)).add(brick.mul(2.7)).add(balcony.mul(4.2)).add(plain.add(shed).mul(9))
  const tall=glass.mul(3.9).add(bands.mul(3.8)).add(brick.mul(3.5)).add(balcony.mul(3.1)).add(plain.add(shed).mul(7))
  const cell=vec2(u.div(wide),v.div(tall)),id=floor(cell),f=fract(cell)
  const inset=glass.mul(.035).add(bands.mul(.03)).add(brick.mul(.24)).add(balcony.mul(.12))
  const low=glass.mul(.12).add(bands.mul(.34)).add(brick.mul(.24)).add(balcony.mul(.1)),high=glass.mul(.985).add(bands.mul(.92)).add(brick.mul(.82)).add(balcony.mul(.86))
  const soft=cell.fwidth().mul(.8).add(.004)
  const frame=smoothstep(inset.sub(soft.x),inset.add(soft.x),f.x).mul(smoothstep(inset.sub(soft.x),inset.add(soft.x),f.x.oneMinus()))
    .mul(smoothstep(low.sub(soft.y),low.add(soft.y),f.y)).mul(smoothstep(high.add(soft.y),high.sub(soft.y),f.y))
  // Far away the grid melts into its average instead of shimmering.
  const blur=smoothstep(.35,1.1,max(soft.x,soft.y)),share=float(1).sub(inset.mul(2)).mul(high.sub(low))
  const window=mix(frame,share,blur).mul(top.oneMinus()).mul(plain.add(shed).min(1).oneMinus()).mul(step(4.2,v).max(glass))
  const dice=hash(id.x.add(id.y.mul(131)).add(seed.mul(977)).add(sideways.mul(17)).add(step(0,n.x.add(n.z)).mul(51)))
  const wallTint=mix(mix(vec3(.62,.6,.55),vec3(.5,.52,.54),info.z),mix(vec3(.42,.2,.14),vec3(.55,.42,.3),info.z),brick)
  const spandrel=mix(vec3(.12,.17,.2),vec3(.3,.36,.38),info.z)
  const grime=texture(terrain.maps.ground,vec2(u.div(83).add(seed),v.div(61))).b.mul(.12).add(.92)
  const streak=smoothstep(0,9,v).mul(.18).add(.82)
  let wall=mix(wallTint,spandrel,glass).mul(info.w).mul(grime).mul(streak)
  wall=mix(wall,mix(vec3(.72,.73,.71),vec3(.35,.47,.55),info.z).mul(sin(u.mul(9)).mul(.06).add(.94)),shed)
  const roof=vec3(.34,.335,.32).mul(info.w)
  const pane=mix(vec3(.16,.24,.28),vec3(.34,.44,.47),info.z).mul(dice.mul(.35).add(.75))
  const reflective=window.mul(glass.mul(.55).add(.3))
  mat.colorNode=mix(mix(wall,pane.mul(mix(float(.5),float(1),glass)),window),roof,top)
  mat.metalnessNode=reflective
  mat.roughnessNode=mix(mix(float(.86),float(.5),glass.max(shed)),float(.07),window)
  // No two panes sit perfectly flat, which breaks reflections up by floor.
  const wobble=vec3(dice.sub(.5),hash(id.y.add(seed.mul(31))).sub(.5).mul(.6),fract(dice.mul(7.3)).sub(.5)).mul(window.mul(.045))
  mat.normalNode=transformNormalToView(normalize(n.add(wobble)))
  const lit=step(dice,glass.mul(.16).add(.26)).mul(step(.18,fract(dice.mul(13.7)))),warm=mix(vec3(1,.72,.42),vec3(.75,.88,1),step(.7,fract(dice.mul(5.1))))
  mat.emissiveNode=warm.mul(lit).mul(window).mul(night).mul(fract(dice.mul(41)).mul(1.1).add(.35))
  const shade=mountainShade(terrain)
  mat.receivedShadowNode=Fn(([live]:[T.Node<'float'>])=>float(live).mul(shade.sun)) as unknown as typeof mat.receivedShadowNode
  mat.aoNode=smoothstep(-6,34,positionWorld.y.sub(19)).mul(.35).add(.65)
  mat.envMapIntensity=1.05
  return mat
}

export async function createCity(scene:T.Object3D,terrain:Terrain,economy:boolean){
  const loader=new GLTFLoader()
  const [crane,ship,light,rocks]=await Promise.all(['quay-crane','container-ship','lighthouse','rocks'].map(id=>loader.loadAsync('/map/'+id+'.glb')))
  const night=uniform(0),rand=seeded(77)
  // Distance to the nearest carriageway, from a coarse grid of road samples.
  const near=new Map<string,[number,number,number][]>()
  const note=(s:number,d:number,route:number,half:number)=>{
    const p=road(s,d,route),key=Math.floor(p.x/80)+','+Math.floor(p.z/80)
    if(!near.has(key))near.set(key,[])
    near.get(key)!.push([p.x,p.z,half])
  }
  for(let s=0;s<LENGTH;s+=12)note(s,0,0,19)
  for(const [i,a] of ROUTES.entries())for(let s=a.from;s<a.to;s+=12)note(s,8.2,i+1,10.5)
  const clearance=(x:number,z:number)=>{
    let best=160
    const i=Math.floor(x/80),j=Math.floor(z/80)
    for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)for(const [px,pz,half] of near.get((i+a)+','+(j+b))??[])
      best=Math.min(best,Math.hypot(px-x,pz-z)-half)
    return best
  }

  interface Box {x:number,y:number,z:number,w:number,h:number,l:number,turn:number,style:Style,tint:number,glow:number}
  const boxes:Box[]=[]
  const put=(x:number,y:number,z:number,w:number,h:number,l:number,turn:number,style:Style,tint=rand(),glow=.82+rand()*.36)=>
    boxes.push({x,y:y+h/2,z,w,h,l,turn,style,tint,glow})
  const TURN=.14,cos=Math.cos(TURN),sin=Math.sin(TURN)
  function tower(x:number,y:number,z:number,w:number,l:number,h:number){
    const tint=rand(),glow=.85+rand()*.3,kind=h>95?(rand()<.72?Style.Glass:Style.Bands):h>42?[Style.Glass,Style.Bands,Style.Balcony,Style.Balcony][Math.floor(rand()*4)]:[Style.Brick,Style.Brick,Style.Bands,Style.Balcony][Math.floor(rand()*4)]
    if(h>42)put(x,y,z,Math.min(w*1.28,58),7+rand()*7,Math.min(l*1.28,50),TURN,rand()<.5?Style.Bands:Style.Glass,tint,glow)
    const steps=h>110 && rand()<.6?2+Math.floor(rand()*2):1
    let base=0,sw=w,sl=l
    for(let k=0;k<steps;k++){
      const part=k===steps-1?h-base:h*(.5+.12*k)-base
      put(x,y+base,z,sw,part,sl,TURN,kind,tint,glow)
      base+=part;sw*=.8;sl*=.82
    }
    // Plant rooms, lift housings and the odd mast.
    put(x,y+h,z,sw*.55,3+rand()*5,sl*.5,TURN,Style.Plain,tint,.7)
    for(let k=0;k<3;k++)put(x+(rand()-.5)*w*.6,y+h-(steps>1?0:0),z+(rand()-.5)*l*.6,2.4+rand()*3,1.4+rand()*1.6,2.4+rand()*3,TURN,Style.Plain,.5,.95)
    if(h>130)put(x,y+h+6,z,.9,18+rand()*22,.9,TURN,Style.Plain,.5,.8)
  }
  const kerbs:Box[]=[],GX=98,GZ=78
  for(let i=-10;i<72;i++)for(let j=-26;j<34;j++){
    const a=i*GX,b=j*GZ,e=300+a*cos-b*sin,n=-300+a*sin+b*cos,x=-e,z=n
    if(terrain.sample(terrain.extra,0,x,z)<.9 || n<-1150 || terrain.height(x,z)<14)continue
    const y=terrain.height(x,z),core=Math.exp(-(((e-2350)/1050)**2+((n+80)/640)**2)),park=Math.sin(i*1.7)*Math.cos(j*2.3+i)>.86 && core<.5
    if(clearance(x,z)>44)kerbs.push({x,y:y+.04,z,w:GX-15,h:.36,l:GZ-15,turn:TURN,style:Style.Plain,tint:.2,glow:1.35})
    if(park)continue
    const industry=e>4350,split=core>.45 && rand()<.6?1:industry?1:2
    for(let q=0;q<split;q++)for(let r=0;r<(split===2?2:1);r++){
      const lx=(GX-24)/split,lz=(GZ-24)/(split===2?2:1),ox=(q-(split-1)/2)*(lx+3),oz=split===2?(r-.5)*(lz+3):0
      const bx=x-(ox*cos-oz*sin),bz=z+(ox*sin+oz*cos),room=clearance(bx,bz)
      const w=lx*(.72+.26*rand()),l=lz*(.72+.26*rand())
      if(room<Math.hypot(w,l)/2+5)continue
      if(industry){
        const h=7+rand()*8
        put(bx,y,bz,w,h,l,TURN,rand()<.75?Style.Shed:Style.Bands,rand(),.9+rand()*.2)
        put(bx,y+h,bz,w*.7,1.6,3,TURN,Style.Plain,.5,1.1)
        continue
      }
      const h=core>.45?38+core*150*(.45+rand()**1.5*.95):core>.12?16+rand()*52*core*2.2+rand()*14:8+rand()*13
      tower(bx,y,bz,Math.min(w,core>.45?44:60),Math.min(l,core>.45?40:46),h)
    }
  }
  // Transit sheds between the elevated road and the container stacks.
  for(let e=620;e<3950;e+=92)for(const n of [-1470,-1585,-1700]){
    const x=-e,l=n===-1700?38:62
    if(clearance(x,n)<Math.hypot(76,l)/2+4)continue
    const h=9+rand()*6,tint=rand(),glow=.85+rand()*.3
    put(x,4.2,n,76,h,l,0,Style.Shed,tint,glow)
    for(let k=-1;k<2;k++)put(x+k*23,4.2+h,n,5,1.5,l*.8,0,Style.Plain,.5,1)
  }
  const material=facades(terrain,night),unit=new T.BoxGeometry()
  function field(list:Box[],casts:boolean){
    const cells=new Map<string,Box[]>()
    for(const b of list){
      const key=Math.floor(b.x/1300)+','+Math.floor(b.z/1300)
      if(!cells.has(key))cells.set(key,[])
      cells.get(key)!.push(b)
    }
    const o=new T.Object3D()
    for(const items of cells.values()){
      const g=unit.clone(),mesh=new T.InstancedMesh(g,material,items.length),size=new Float32Array(items.length*3),info=new Float32Array(items.length*4)
      for(const [i,b] of items.entries()){
        o.position.set(b.x,b.y,b.z);o.rotation.y=b.turn;o.scale.set(b.w,b.h,b.l);o.updateMatrix()
        mesh.setMatrixAt(i,o.matrix)
        size.set([b.w,b.h,b.l],i*3)
        info.set([b.style,rand(),b.tint,b.glow],i*4)
      }
      g.setAttribute('size',new T.InstancedBufferAttribute(size,3))
      g.setAttribute('info',new T.InstancedBufferAttribute(info,4))
      mesh.castShadow=casts
      mesh.receiveShadow=true
      mesh.renderOrder=1
      mesh.computeBoundingSphere()
      scene.add(mesh)
    }
  }
  field(boxes,true)
  field(kerbs,false)

  // Models placed by position, turn and size.
  type Spot=[number,number,number,number,number?] // x y z turn size
  function models(root:T.Object3D,spots:Spot[],split=1e9){
    const o=new T.Object3D(),cells=new Map<string,Spot[]>()
    for(const s of spots){
      const key=Math.floor(s[0]/split)+','+Math.floor(s[2]/split)
      if(!cells.has(key))cells.set(key,[])
      cells.get(key)!.push(s)
    }
    for(const {geometry,material:mat} of bakeParts(root))for(const items of cells.values()){
      const mesh=new T.InstancedMesh(geometry,mat,items.length)
      items.forEach(([x,y,z,turn,size=1],i)=>{
        o.position.set(x,y,z);o.rotation.set(0,turn,0);o.scale.setScalar(size);o.updateMatrix()
        mesh.setMatrixAt(i,o.matrix)
      })
      mesh.castShadow=mesh.receiveShadow=true
      mesh.renderOrder=1
      mesh.computeBoundingSphere()
      scene.add(mesh)
    }
  }
  const QUAY=-1905,cranes:Spot[]=[],ships:Spot[]=[]
  for(const e of [760,1500,2240,2980,3560])ships.push([-e,0,QUAY-31,e%3?Math.PI:0])
  for(const e of [700,790,1440,1540,2180,2290,2920,3030,3520])cranes.push([-e,4.3,QUAY+16,Math.PI/2])
  models(crane.scene,cranes)
  models(ship.scene,ships)
  models(light.scene,[[4985,terrain.height(4985,-3900)-.6,-3900,2.2]])

  // Containers on the quay and aboard, tank farms and moving boats.
  const colors=[0x9c3324,0x1f5674,0xcf6a28,0x2f6b5d,0xb9bdb6,0x2b3c5e,0x8f2f3b,0xd8b13a],stack:[number,number,number,number,number][]=[]
  for(let e=520;e<3950;e+=15){
    if(e%150<18)continue
    for(let k=0;k<6;k++){
      const n=QUAY+62+k*7+(k>2?18:0),x=-e
      if(clearance(x,n)<9)continue
      const h=1+Math.floor(rand()*4.4)
      for(let y=0;y<h;y++)stack.push([x,4.5+y*2.6,n,0,Math.floor(rand()*8)])
    }
  }
  // More stacks and trailers under and beside the harbour viaduct.
  for(let e=640;e<3900;e+=14.5)for(let n=-1300;n>-1450;n-=8){
    const x=-e
    if(terrain.height(x,n)>7 || clearance(x,n)<5 || e%116<22 || rand()<.35)continue
    const h=1+Math.floor(rand()*3)
    for(let y=0;y<h;y++)stack.push([x,4.5+y*2.6,n,0,Math.floor(rand()*8)])
  }
  for(const [x,,z,turn] of ships)for(let bay=0;bay<9;bay++)for(let c=0;c<9;c++){
    const h=3+Math.floor(rand()*4),along=(-51+bay*13.6)*(turn?-1:1)
    for(let y=0;y<h;y++)stack.push([x+along,12+y*2.6,z+(c-4)*2.62,0,Math.floor(rand()*8)])
  }
  const steel=await new T.TextureLoader().loadAsync('/port/container_side_diff_1k.jpg')
  steel.colorSpace=T.SRGBColorSpace
  const boxMesh=new T.InstancedMesh(new T.BoxGeometry(12.2,2.55,2.44),new T.MeshStandardMaterial({map:steel,roughness:.62,metalness:.15}),stack.length)
  const o=new T.Object3D(),tint=new T.Color()
  stack.forEach(([x,y,z,turn,c],i)=>{
    o.position.set(x,y+1.28,z);o.rotation.set(0,turn,0);o.scale.setScalar(1);o.updateMatrix()
    boxMesh.setMatrixAt(i,o.matrix)
    boxMesh.setColorAt(i,tint.setHex(colors[c]).multiplyScalar(1.7))
  })
  boxMesh.castShadow=boxMesh.receiveShadow=true
  scene.add(boxMesh)
  const white=new T.MeshStandardMaterial({color:0xdadbd6,roughness:.55}),tank=new T.CylinderGeometry(17,17,14,40)
  const tanks=new T.InstancedMesh(tank,white,12)
  for(let i=0;i<12;i++){
    const e=4250+(i%4)*46,n=-1690+Math.floor(i/4)*48
    o.position.set(-e,terrain.height(-e,n)+7,n);o.updateMatrix()
    tanks.setMatrixAt(i,o.matrix)
  }
  tanks.castShadow=tanks.receiveShadow=true
  scene.add(tanks)

  // Bayside town: gabled houses facing the water.
  const wallShape=new T.BoxGeometry(1,1,1).translate(0,.5,0),roofShape=new T.BufferGeometry()
  const q=[[-.56,1,-.56],[.56,1,-.56],[.56,1,.56],[-.56,1,.56],[0,1.62,-.56],[0,1.62,.56]]
  const faces=[[0,4,1],[2,5,3],[3,5,4],[3,4,0],[1,4,5],[1,5,2]]
  roofShape.setAttribute('position',new T.Float32BufferAttribute(faces.flat().flatMap(i=>q[i]),3))
  roofShape.computeVertexNormals()
  const homes:number[][]=[]
  for(let i=0;i<4200 && homes.length<(economy?320:620);i++){
    const e=-3300+rand()*2500,n=130+rand()*1000,x=-e,y=terrain.height(x,n)
    if(y<5 || y>120 || Math.abs(terrain.height(x+8,n)-y)>2.6 || Math.abs(terrain.height(x,n+8)-y)>2.6 || clearance(x,n)<16)continue
    if(homes.some(h=>Math.hypot(h[0]-x,h[2]-n)<21))continue
    homes.push([x,y-.7,n,Math.round(rand()*4)*Math.PI/2+.2+rand()*.2,7+rand()*4,4.4+rand()*2.6,9+rand()*5])
  }
  const walls=new T.InstancedMesh(wallShape,new T.MeshStandardMaterial({roughness:.85}),homes.length)
  const roofs=new T.InstancedMesh(roofShape,new T.MeshStandardMaterial({roughness:.8,side:T.DoubleSide}),homes.length)
  homes.forEach(([x,y,z,turn,w,h,l],i)=>{
    o.position.set(x,y,z);o.rotation.set(0,turn,0);o.scale.set(w,h,l);o.updateMatrix()
    walls.setMatrixAt(i,o.matrix);roofs.setMatrixAt(i,o.matrix)
    walls.setColorAt(i,tint.setHex([0xe8e2d4,0xd9cdb8,0xc7d0d2,0xe3d3c0,0xb9584a][i%5]))
    roofs.setColorAt(i,tint.setHex([0x5a4a44,0x7a4a3a,0x4a5058,0x6a5a50][i%4]))
  })
  for(const mesh of [walls,roofs]){mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh)}

  // Scanned rocks along the waterline and below steep ground.
  const shore:Spot[][]=[[],[],[]]
  for(let i=0;i<90000 && shore[0].length+shore[1].length+shore[2].length<(economy?1400:3200);i++){
    const x=6400-rand()*12600,z=-5100+rand()*9400,y=terrain.height(x,z)
    const beachy=y>-1.6 && y<3.2,steep=!beachy && y>8 && y<420 && Math.abs(terrain.height(x+7,z)-y)+Math.abs(terrain.height(x,z+7)-y)>6.2 && rand()<.12
    if(!beachy && !steep || terrain.sample(terrain.extra,0,x,z)>.2 || clearance(x,z)<4)continue
    const kind=beachy?1+Math.floor(rand()*2):0
    shore[kind].push([x,y-.5,z,rand()*6.28,kind?1.4+rand()*2.6:1.2+rand()*3.4])
  }
  for(const [name,spots] of [['coast_rocks_05',shore[1]],['coast_land_rocks_04',[...shore[0],...shore[2]]]] as const){
    const root=new T.Group()
    for(const child of [...rocks.scene.children])if(child.name.startsWith(name))root.add(child)
    if(root.children.length)models(root,[...spots],2200)
  }

  const hull=new T.BufferGeometry(),hp=[[-1.6,0,-5],[1.6,0,-5],[1.7,0,1.5],[0,0,6.4],[-1.7,0,1.5],[-1.7,1.3,-5],[1.7,1.3,-5],[1.9,1.4,1.5],[0,1.9,7.4],[-1.9,1.4,1.5]]
  const hf=[[0,5,6],[0,6,1],[1,6,7],[1,7,2],[2,7,8],[2,8,3],[3,8,9],[3,9,4],[4,9,5],[4,5,0],[5,9,7],[5,7,6],[9,8,7]]
  const cabin=new T.BoxGeometry(2.3,1.7,3.6).translate(0,2.2,-1.2).toNonIndexed(),cp=[...cabin.getAttribute('position').array]
  hull.setAttribute('position',new T.Float32BufferAttribute([...hf.flat().flatMap(i=>hp[i]),...cp],3))
  hull.computeVertexNormals()
  const BOATS=16,boats=new T.InstancedMesh(hull,new T.MeshStandardMaterial({color:0xf0f0ea,roughness:.4,side:T.DoubleSide}),BOATS)
  const trail=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2).translate(0,0,-.5),foam=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false})
  const w=positionGeometry.x.abs().mul(2),back=positionGeometry.z.negate()
  foam.colorNode=vec3(.9,.95,.97).mul(night.mul(.85).oneMinus())
  foam.opacityNode=smoothstep(1,.7,w).mul(smoothstep(back.mul(.75),back.mul(.95).add(.02),w).max(smoothstep(.35,0,back))).mul(smoothstep(1,.1,back)).mul(.7)
  const wakes=new T.InstancedMesh(trail,foam,BOATS)
  boats.frustumCulled=wakes.frustumCulled=false
  wakes.renderOrder=3
  scene.add(boats,wakes)
  const routes=Array.from({length:BOATS},(_,i)=>({e:[-2300,-3000,1200,-6300,2800,-600][i%6]+rand()*700,n:[-1150,-900,-3300,-600,-3000,-3400][i%6]-rand()*500,r:180+rand()*260,v:(4+rand()*7)*(i%2?1:-1),p:rand()*6}))
  return {
    setNight(power:number){night.value=power},
    update(t:number){
      routes.forEach(({e,n,r,v,p},i)=>{
        const a=p+v*t/r,x=-(e+Math.cos(a)*r*1.6),z=n+Math.sin(a)*r,dx=Math.sin(a)*1.6*Math.sign(v),dz=Math.cos(a)*Math.sign(v)
        // Stay off land: a boat that would run aground waits below the surface.
        const wet=terrain.height(x,z)<-2.5
        o.position.set(x,wet?.05+Math.sin(t*1.3+i)*.12:-20,z)
        o.rotation.set(-.04-Math.abs(v)*.004,Math.atan2(dx,dz),Math.sin(t+i)*.03)
        o.scale.setScalar(1.25);o.updateMatrix()
        boats.setMatrixAt(i,o.matrix)
        o.position.y=wet?.12:-20
        o.rotation.set(0,Math.atan2(dx,dz),0);o.scale.set(9+Math.abs(v),1,Math.abs(v)*13);o.updateMatrix()
        wakes.setMatrixAt(i,o.matrix)
      })
      boats.instanceMatrix.needsUpdate=wakes.instanceMatrix.needsUpdate=true
    }}
}
