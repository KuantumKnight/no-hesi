import * as T from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {abs,attribute,cameraPosition,float,floor,Fn,fract,hash,max,mix,normalLocal,normalize,positionGeometry,positionWorld,reflect,sin,smoothstep,step,texture,transformNormalToView,uniform,varying,vec2,vec3} from 'three/tsl'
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
  const p=positionGeometry.mul(size),n=normalize(normalLocal),seed=info.y,style=floor(info.x.add(.5))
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
  const wallTint=mix(mix(vec3(.47,.46,.42),vec3(.19,.23,.25),info.z),mix(vec3(.32,.128,.084),vec3(.47,.36,.26),info.z),brick)
  const spandrel=mix(vec3(.12,.17,.2),vec3(.3,.36,.38),info.z)
  const grime=hash(floor(u.mul(.7)).add(seed.mul(135))).mul(.13).add(.87)
  const streak=smoothstep(0,19,v).mul(.36).add(.64)
  let wall=mix(wallTint,spandrel,glass).mul(info.w).mul(grime).mul(streak)
  wall=mix(wall,mix(vec3(.72,.73,.71),vec3(.35,.47,.55),info.z).mul(sin(u.mul(9)).mul(.06).add(.94)),shed)
  const roof=vec3(.34,.335,.32).mul(info.w)
  const row=hash(id.y.add(seed.mul(142)))
  const fine=blur.oneMinus()
  // Deep spandrels, slab reveals and an intermediate aluminium mullion
  // in each wide bay. Fade to the average material at subpixel sizes.
  const lip=smoothstep(.18,0,f.y).mul(fine)
  const split=abs(fract(f.x.mul(bands.mul(2).add(1))).sub(.5))
  const bar=smoothstep(.026,.006,split).mul(bands.add(balcony)).mul(fine)
  const sill=smoothstep(.07,.004,abs(f.y.sub(low))).mul(fine)
  wall=wall.mul(lip.mul(.47).oneMinus()).add(sill.mul(.13))
  const glazing=window.mul(bar.oneMinus())
  const view=normalize(positionWorld.sub(cameraPosition))
  const incidence=abs(view.dot(n)).max(.16)
  const grazing=incidence.oneMinus().pow(3)
  const wobble=vec3(dice.sub(.5),row.sub(.5).mul(.54),fract(dice.mul(7.3)).sub(.5)).mul(glazing.mul(.024))
  const paneNormal=normalize(n.add(wobble))
  // Parallax between the outer glass and an inset blind. Occupancy,
  // blind height and the wall behind it are stable in building space.
  const lateral=view.x.mul(n.z).sub(view.z.mul(n.x))
  const inner=f.add(vec2(lateral.div(wide),view.y.div(tall)).mul(.46).div(incidence))
  const reveal=smoothstep(.02,.09,inner.x.min(inner.x.oneMinus())).mul(smoothstep(.03,.14,inner.y.oneMinus()))
  const blindHeight=fract(dice.mul(37)).mul(.67).add(.25)
  const blind=smoothstep(blindHeight.sub(.025),blindHeight,inner.y).mul(step(.47,fract(dice.mul(17)))).mul(fine)
  const slats=sin(inner.y.mul(76)).mul(.1).add(.9)
  const indoors=mix(vec3(.026,.043,.057).mul(reveal.mul(.8).add(.23)),vec3(.17,.158,.137).mul(slats),blind)
  // Project the reflected view onto a simplified opposite street front,
  // so passing towers occlude the bright sky in lower floors.
  const ray=reflect(view,paneNormal)
  const opposite=positionWorld.add(ray.mul(float(68).div(incidence)))
  const bay=mix(opposite.x,opposite.z,sideways)
  const neighbour=hash(floor(bay.div(38)).add(seed.mul(31)))
  const skyline=smoothstep(-3,3,opposite.y.sub(neighbour.mul(94).add(32)))
  const floorBand=smoothstep(.08,.17,fract(opposite.y.div(3.7))).mul(fine)
  const mirror=mix(vec3(.069,.102,.135).mul(neighbour.add(.35)).mul(floorBand.mul(.62).add(.38)),
    vec3(.37,.575,.735).mul(ray.y.mul(.45).add(.88)),skyline)
  const pane=mix(indoors,mirror,mix(float(.42),float(.91),grazing).add(glass.mul(.06)))
    .mul(mix(vec3(.75,.94,1),vec3(.98,.97,.88),info.z)).mul(row.mul(.28).add(.66))
  mat.colorNode=mix(mix(wall,pane,glazing),roof,top)
  mat.metalnessNode=glazing.mul(glass.mul(.27).add(.3))
  mat.roughnessNode=mix(mix(float(.84),float(.49),glass.max(shed)),float(.115),glazing)
  mat.normalNode=transformNormalToView(paneNormal)
  const lit=step(dice,row.mul(.48).add(.12)).mul(step(.18,fract(dice.mul(13.7))))
  const warm=mix(vec3(1,.59,.28),vec3(.61,.81,1),step(.63,fract(dice.mul(5.1))))
  const ceiling=smoothstep(.75,.86,inner.y).mul(fine).mul(reveal)
  const lamps=ceiling.mul(.63).add(reveal.mul(.51)).add(.19).mul(blind.mul(.69).oneMinus())
  mat.emissiveNode=warm.mul(lit).mul(glazing).mul(night).mul(fract(dice.mul(41)).mul(.88).add(.09)).mul(lamps)
  const shade=mountainShade(terrain)
  mat.receivedShadowNode=Fn(([live]:[T.Node<'float'>])=>float(live).mul(shade.sun)) as unknown as typeof mat.receivedShadowNode
  mat.aoNode=smoothstep(-6,34,positionWorld.y.sub(19)).mul(.35).add(.65)
  mat.envMapIntensity=.85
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
  type Spot=[number,number,number,number,number?,T.Quaternion?] // x y z turn size slope
  const placed=new T.Object3D()
  function transform([x,y,z,turn,size=1,slope]:Spot){
    placed.position.set(x,y,z);placed.rotation.set(0,turn,0);placed.scale.setScalar(size)
    if(slope)placed.quaternion.premultiply(slope)
    placed.updateMatrix()
    return placed.matrix
  }
  function models(root:T.Object3D,spots:Spot[]){
    for(const {geometry,material:mat} of bakeParts(root)){
      const mesh=new T.InstancedMesh(geometry,mat,spots.length)
      spots.forEach((s,i)=>mesh.setMatrixAt(i,transform(s)))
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
  const boulders:Spot[]=[],slabs:Spot[]=[]
  for(let i=0;i<90000 && boulders.length+slabs.length<(economy?1400:3200);i++){
    const x=6400-rand()*12600,z=-5100+rand()*9400,y=terrain.height(x,z)
    const beachy=y>-1.6 && y<3.2,steep=!beachy && y>8 && y<420 && Math.abs(terrain.height(x+7,z)-y)+Math.abs(terrain.height(x,z+7)-y)>6.2 && rand()<.12
    if(!beachy && !steep || terrain.sample(terrain.extra,0,x,z)>.2 || clearance(x,z)<4)continue
    const slab=beachy && rand()>=.5
    const turn=rand()*6.28,size=rand()
    if(beachy)(slab?slabs:boulders).push([x,y-.5,z,turn,1.4+size*2.6])
    else{
      // Seat the compact scan in the slope. Flat shoreline slabs would
      // overhang the cut by their full width when placed horizontally.
      const normal=new T.Vector3(terrain.height(x-4,z)-terrain.height(x+4,z),8,
        terrain.height(x,z-4)-terrain.height(x,z+4)).normalize()
      const slope=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),normal)
      const scale=Math.min(1.6+size*3.2,clearance(x,z)/3.2)
      boulders.push([x,y-.45*scale,z,turn,scale,slope])
    }
  }
  // Trace the north shore of Rocha from the strait. Cluster the larger
  // scanned outcrops on headlands, leaving sheltered coves between them.
  const reef=seeded(419)
  for(const headland of [3900,4050,4460,4590,4710]){
    for(let i=-3;i<=3;i++){
      const x=headland+18*i+reef()*8
      let z=-1200
      while(z>-2600 && terrain.height(x,z)<1)z-=6
      if(z<=-2600)continue
      z+=reef()*14-8
      const size=(13+reef()*9)*(1-.16*Math.abs(i))
      // The scan extends just over 2 m from the pivot on each axis.
      if(clearance(x,z)<size*3.1+8)continue
      const y=terrain.height(x,z)
      if(y< -size*.55 || y>9)continue
      boulders.push([x,y-size*.22,z,reef()*Math.PI*2,size])
    }
  }
  // Keep full scans in the shadow volume. Beyond it, select by angular size
  // so the large island headlands retain their silhouette from the bridge.
  const rockBatches=[boulders,slabs].map((spots,k)=>{
    const root=rocks.scene.getObjectByName(k?'coast_land_rocks_04':'coast_rocks_05')!
    const [{geometry,material}]=bakeParts(root)
    geometry.computeBoundingSphere()
    const radius=geometry.boundingSphere!.radius
    const levels=[geometry,...(root.userData.detail as number[][]).map(indices=>{
      const reduced=new T.BufferGeometry()
      for(const [key,value] of Object.entries(geometry.attributes))reduced.setAttribute(key,value)
      return reduced.setIndex(indices)
    })].map((g,i)=>{
      const mesh=new T.InstancedMesh(g,material,spots.length)
      mesh.count=0
      mesh.castShadow=i===0
      mesh.receiveShadow=true
      mesh.renderOrder=1
      scene.add(mesh)
      return mesh
    })
    const matrices=spots.map(s=>transform(s).clone())
    return (eye:T.Vector3)=>{
      for(const mesh of levels)mesh.count=0
      for(let i=0;i<spots.length;i++){
        const [x,y,z,,size=1]=spots[i],r=radius*size
        const d2=(x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2
        if(d2>(r*670)**2)continue
        const m=levels[d2<Math.max(196,r*34)**2?0:d2<(r*125)**2?1:2]
        m.setMatrixAt(m.count++,matrices[i])
      }
      for(const mesh of levels){
        mesh.visible=mesh.count>0
        if(!mesh.visible)continue
        mesh.computeBoundingSphere()
        mesh.instanceMatrix.clearUpdateRanges()
        mesh.instanceMatrix.addUpdateRange(0,mesh.count*16)
        mesh.instanceMatrix.needsUpdate=true
      }
    }
  })
  const rockEye=new T.Vector3(Infinity,0,0)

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
    // Compile both the main and mirror variants before the first city sightline.
    setWarming(on:boolean){walls.frustumCulled=roofs.frustumCulled=boxMesh.frustumCulled=!on},
    update(t:number,eye:T.Vector3){
      if(rockEye.distanceToSquared(eye)>12*12){
        rockEye.copy(eye)
        for(const select of rockBatches)select(eye)
      }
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
