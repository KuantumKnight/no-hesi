import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {Document,NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS,KHRMeshQuantization} from '@gltf-transform/extensions'
import {reorder,transformPrimitive,weld} from '@gltf-transform/functions'
import {MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer'
import {Matrix4} from 'three'

// On these exact files node IDs are stable. Only listed exterior parts are exported.
// Offsets and axle measurements use mm in the rotated, metric +Z frame.
// Wheel selectors pick ONE front-left wheel to instance. The E30's rear wheel
// is straight, unlike the 28.7-degree steering pose of its front wheels.
const rubber=[2,3,3],glass=[3,5,7],dark=[4,5,6],steel=[32,36,40],silver=[92,99,106]
const box=[151,157,161],red=[255,3,1],white=[168,204,255],orange=[144,36,2],grey=[54,58,61]
const black=[6,7,7],gloss=[12,13,14],shade=[2,2,3],disc=[34,36,38]
const cars=[
  {
    id:'e180',source:'2014_toyota_corolla_e180_eu_with_interior.glb',
    hash:'a589c3210f64b8ee9805e6657bfff7199272544dd5d4cbf54dbdfc95d5d138ac',
    scale:1.04,offset:[0,6.45,0],axles:[760,322,1303,-1345],
    paint:[10],lights:[13,28],window:[26],silver:[4,7,11,14,29,30],dark:[5,8,12,15,16,19,31],
    wheels:[21,22,23,24],tire:[21,22],rim:[23]
  },{
    id:'passat',source:'volkswagen_passat_b8.glb',
    hash:'4ff726d90ca7f2ab90dccc09e1de4087adde4c830d8ccf0e58dec0d49c75adc3',
    offset:[0,577.2,71.5],axles:[755,359,1518.5,-1283.5],
    paint:[9],silver:[11],dark:[15,19,25,27],
    split:{17:(x,y,z)=>z>1.78?white:z<-1.96?red:glass},
    wheels:[41,42,43],tire:[42],rim:[41]
  },{
    id:'prius',source:'toyota_prius_2012.glb',
    hash:'81aa100289ceb37d2d2c940f375c5e47a59f944723adb35f5d5098a791be3c85',
    scale:.235,angle:Math.PI,offset:[62,-238,-354],axles:[752,327,1329,-1382],
    paint:[18],lights:[3,11],window:[26],silver:[16,22],dark:[19,20,21],
    wheels:[23,24,25],rim:[23],tire:[24]
  },{
    id:'express',source:'2003_chevrolet_express_gmc_savana_2500_cargo_van.glb',
    hash:'25fb62d2d0c5f0d870aaefdd16bac67d476a677e1dfdef213fac3fbadf4590e2',
    scale:100,offset:[0,423,-159],axles:[870,389,1856,-1612],
    paint:[16],lights:[26],window:[20],dark:[14,22,32],steel:[18],orange:[27],
    split:{28:(x,y,z)=>z>2.4?white:z>0?glass:silver},
    wheels:[34,36,40],tire:[34],rim:[36]
  },{
    id:'npr',source:'2017_isuzu_npr.glb',
    hash:'4b2dc0a7f0992ce86503a3d15de0790e06300254edc16181d48daebf91c210c3',
    offset:[0,-1,495],axles:[930,402,2159,-1298,1030],
    // Keep the dry box. The refrigerated body overlaps the same chassis.
    paint:[6],dark:[4,12,34,48],steel:[10,38],silver:[40],
    split:{
      8:(x,y,z)=>z<-2.86&&y<.8?red:grey,
      14:(x,y,z)=>z>3.02&&y<1.33?white:glass,
      36:()=>box
    },
    wheels:[50]
  },{
    id:'e30',source:'free_bmw_m3_e30.glb',
    hash:'4af350460ea34b7901c8512adafd2c04faa632629ab6b2bcbbbb48694f902738',
    offset:[0,1,59],axles:[709,312,1409,-1182],rear:true,
    paint:[4],dark:[5],silver:[6,9,12],window:[7],lights:[13],
    wheels:[35,37,39],tire:[37],rim:[35]
  },{
    id:'focus',source:'2013_ford_focus_st.glb',
    hash:'5880c63b41763de38d45a0d867fa9b93a76cf4a2dab1aaa3a1162693f231cf6e',
    scale:100,offset:[0,7,-5],axles:[767,328,1284,-1370],wheelY:340,
    paint:[369,373,406],lights:[312,325,320,333],
    window:[114,118,122,126,130,134,138,142],
    dark:[46,50,54,58,62,66,70,74,78,82,86,90,94,102,337,341,345,349,353,357,361,365,377,395,399,403,409,418,551,557],
    silver:[316,329,379,383,387,549],wheels:[588,591,594,596,598],tire:[596],rim:[594]
  },{
    id:'g63',source:'2020_mercedes-benz_g-class_amg_g63.glb',
    hash:'8b53404fb9ddd0ae918c26056a9adecb4cd13dbb528219c0319f092e3dd226f4',
    scale:100,offset:[0,-1,-10],axles:[836,396,1515,-1368],
    paint:[2120],dark:[2063,2066,2072,2078,2081,2084,2087,2090,2093,2096,2099,2102,2129],
    silver:[2060],orange:[2137],
    split:{2135:(x,y,z)=>z>2.09&&y<1.03?white:glass,2139:(x,y,z)=>z<-1.96||y>1.7?red:dark},
    wheelGroup:[518,902],
    // Keep the real spokes and rebuild the rest: simplifying the whole wheel
    // left lumpy tires and a shredded rim. Radii and widths in metres.
    round:{rim:.302,width:.157,face:.018,spokes:10,caliper:[118,7,6]}
  },{
    id:'190e',source:'1990_mercedes-benz_190e_2.5-16_evolution_ii.glb',
    hash:'27a95a23abd35b9d726aacdd9b27dac167c0f230d56121f74a2247ff856132b9',
    offset:[0,-10,0],axles:[726,313,1473,-1201],
    paint:[44,62,64,70,74,80,116,120,122],lights:[28,82,90,114],window:[42,68,84,98,106,110],
    dark:[30,36,48,50,52,86,92,94,96,102,108,118,126],silver:[38,46,76,112],
    wheels:[34,88,100],tire:[100],rim:[88]
  },{
    id:'aventador',source:'lamborghini_aventador.glb',
    hash:'34f24728ca58a0a7d99af4d71343226edd12e3a6fc3a3f6e53d393b679e7077c',
    scale:100,angle:-Math.PI/2,offset:[0,13,-22],axles:[870,332,1238,-1462,886],
    paint:[56],dark:[22,31,34,37,47,53,58,61],lights:[42],silver:[64],orange:[16],
    split:{12:(x,y,z)=>z>1.6&&x<.87?white:z<-1.8?(y>.82&&x<.3?red:null):glass},
    wheelGroup:[1370,2066]
  },{
    id:'e46',source:'2005_bmw_m3_e46_gtr_-_nfs_most_wanted.glb',
    hash:'badfd97dfcdcc313ddee0a302602166e6b32afbee7ca1eb7dfedda98ffb69faf',
    scale:100,offset:[0,117,-68],axles:[774,330,1512,-1249],
    paint:[8,36,46,70],lights:[38,73],window:[10,72],
    dark:[4,24,26,28,40,42,64,79,81],silver:[44],steel:[75],
    wheels:[20,48,83],tire:[83],rim:[48]
  }
]
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
await MeshoptSimplifier.ready
const credits=[]

function part(){
  return {indices:[],p:[],n:[],color:[]}
}

function exterior(car,nodes,hubs){
  const [hx,r,hz]=hubs[car.rear?2:0]
  const [ox,oy,oz]=car.offset.map(n=>n/1000)
  const [x,y,z]=[hx,car.wheelY?car.wheelY/1000:r,hz]
  const scale=car.scale||1
  const basis=new Matrix4().makeRotationY(car.angle||0).setPosition(ox,oy,oz)
    .multiply(new Matrix4().makeScale(scale,scale,scale))
  const parts={paint:part(),trim:part(),lights:part(),wheel:part()}
  for(const [id,node] of nodes.entries()){
    if(!node.getMesh())continue
    const wheel=car.wheels?.includes(id)||(car.wheelGroup&&id>=car.wheelGroup[0]&&id<=car.wheelGroup[1])
    const paint=car.paint.includes(id)
    const split=car.split?.[id]
    const color=car.window?.includes(id)?glass:car.dark?.includes(id)?dark:car.silver?.includes(id)?silver:
      car.steel?.includes(id)?steel:car.orange?.includes(id)?orange:null
    if(!wheel&&!paint&&!color&&!split&&!car.lights?.includes(id))continue
    for(const geom of node.getMesh().listPrimitives()){
      const mat=basis.clone().multiply(new Matrix4().fromArray(node.getWorldMatrix()))
      transformPrimitive(geom,mat.toArray())
      const pos=geom.getAttribute('POSITION').getArray(),norm=geom.getAttribute('NORMAL').getArray()
      const ix=geom.getIndices().getArray(),remaps=new Map()
      for(let i=0;i<ix.length;i+=3){
        const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3
        const mid=k=>(pos[a+k]+pos[b+k]+pos[c+k])/3
        const X=mid(0),Y=mid(1),Z=mid(2)
        let rgb=color,group=parts.trim
        if(wheel){
          const radius=Math.hypot(Y-y,Z-z)
          if(Math.abs(X-x)>.21||radius>r+.018)continue
          if(car.round&&(radius>car.round.rim||X-x<car.round.face))continue
          group=parts.wheel
          if(car.round)rgb=radius>.27?gloss:black
          else if(car.tire)rgb=car.tire.includes(id)?rubber:car.rim.includes(id)?grey:steel
          else{
            // Some sources have the rim and the tyre on the same material.
            const edge=[a,b,c].some(v=>Math.hypot(pos[v+1]-y,pos[v+2]-z)>.79*r)
            rgb=edge?rubber:radius>.57*r?grey:steel
          }
        }else if(paint)group=parts.paint
        else{
          if(!rgb)rgb=split?split(Math.abs(X),Y,Z):Z<0?red:white
          if(!rgb)continue
          if(rgb===red||rgb===white)group=parts.lights
        }
        if(!remaps.has(rgb))remaps.set(rgb,new Map())
        const remap=remaps.get(rgb)
        for(let j=i;j<i+3;j++){
          const v=ix[j]*3
          if(!remap.has(v)){
            remap.set(v,group.p.length/3)
            if(wheel)group.p.push(pos[v]-x,pos[v+1]-y,pos[v+2]-z)
            else if(car.id==='npr'&&rgb===red){
              // Mount the lamps on the dry box liftgate, clear of its overhang.
              const height=pos[v+1]+.38
              group.p.push(pos[v],height,-3.27+.14*(height-1.032))
            }else group.p.push(pos[v],pos[v+1],pos[v+2])
            group.n.push(norm[v],norm[v+1],norm[v+2])
            if(rgb)group.color.push(...rgb)
          }
          group.indices.push(remap.get(v))
        }
      }
    }
  }
  return parts
}

// Offline depth probes against the opaque shell, including the tinted windows.
// Keep seams and small features conservatively. A face may go only if all
// corners and the center stay buried by >6 cm in every sampled direction.
// Wheels move independently and can never be occluders.
function stripBuried({paint,trim,lights}){
  const size=256,depth=new Float32Array(size*size)
  const layers=[paint,trim,lights].map(({p,indices})=>({
    p,indices,screen:new Float32Array(p.length),seen:new Uint8Array(indices.length/3)
  }))
  for(const pitch of [-.07,.16,.59,1.12,Math.PI/2]){
    for(let angle=0;angle<12;angle+=pitch===Math.PI/2?12:1){
      const x=Math.sin(angle*Math.PI/6),z=Math.cos(angle*Math.PI/6)
      const up=Math.sin(pitch),fwd=Math.cos(pitch)
      depth.fill(-Infinity)
      for(const {p,indices,screen:s} of layers){
        for(let i=0;i<p.length;i+=3){
          const y=p[i+1]-1.45,d=x*p[i]+z*p[i+2]
          s[i]=128+30*(z*p[i]-x*p[i+2])
          s[i+1]=128+30*(fwd*y-up*d)
          s[i+2]=d*fwd+y*up
        }
        for(let i=0;i<indices.length;i+=3){
          const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3
          const ax=s[a],ay=s[a+1],bx=s[b],by=s[b+1],cx=s[c],cy=s[c+1]
          const area=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay)
          if(area<=1e-7)continue
          const right=Math.max(ax,bx,cx),bottom=Math.max(ay,by,cy)
          for(let v=Math.ceil(Math.min(ay,by,cy));v<=bottom;v++){
            for(let u=Math.ceil(Math.min(ax,bx,cx));u<=right;u++){
              const e=(u-ax)*(cy-ay)-(v-ay)*(cx-ax)
              const f=(v-ay)*(bx-ax)-(u-ax)*(by-ay)
              if(e<0||f<0||e+f>area)continue
              const d=s[a+2]+(e*(s[b+2]-s[a+2])+f*(s[c+2]-s[a+2]))/area
              const k=v*size+u
              if(d>depth[k])depth[k]=d
            }
          }
        }
      }
      const exposed=(u,v,d)=>d+.06>=depth[Math.round(u)+size*Math.round(v)]
      for(const {screen:s,indices,seen} of layers){
        for(let i=0;i<indices.length;i+=3){
          if(seen[i/3])continue
          const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3
          if(exposed(s[a],s[a+1],s[a+2])||exposed(s[b],s[b+1],s[b+2])||exposed(s[c],s[c+1],s[c+2])||
            exposed((s[a]+s[b]+s[c])/3,(s[a+1]+s[b+1]+s[c+1])/3,(s[a+2]+s[b+2]+s[c+2])/3))seen[i/3]=1
        }
      }
    }
  }
  let removed=0
  for(const {indices,seen} of layers.slice(0,2)){
    let count=0
    for(let i=0;i<indices.length;i++)if(seen[Math.floor(i/3)])indices[count++]=indices[i]
    removed+=(indices.length-count)/3
    indices.length=count
  }
  return removed
}

// Preserve the silhouette of the rotating tyre, even when an intricate rim
// consumes most of the wheel budget. Lock one contact per angular sector.
function protectTread(p,sectors){
  const lock=new Uint8Array(p.length/3)
  const samples=new Map()
  for(let i=0;i<p.length;i+=3){
    const angle=Math.atan2(p[i+1],p[i+2])+Math.PI
    const bin=(Math.round(angle*sectors/(2*Math.PI))%sectors)*2+(p[i]>0?1:0)
    const radius=Math.hypot(p[i+1],p[i+2])
    if(radius>(samples.get(bin)?.radius??0))samples.set(bin,{radius,i})
  }
  for(const {i} of samples.values())lock[i/3]=1
  return lock
}

function reduce(src,target,far,wheel=false){
  const {p,n,color,indices}=src
  let keep=indices
  if(indices.length>3*target){
    const weight=far?.06:.075
    const lock=wheel?protectTread(p,far?14:24):null
    keep=MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(indices),Float32Array.from(p),3,
      Float32Array.from(n),3,[weight,weight,weight],lock,3*target,far?.065:.016,['Permissive','Prune'])[0]
  }
  const out=part(),remap=new Map()
  for(const v of keep){
    if(!remap.has(v)){
      remap.set(v,remap.size)
      for(let i=3*v;i<3*v+3;i++){
        out.p.push(p[i])
        out.n.push(n[i])
        if(color.length)out.color.push(color[i])
      }
    }
    out.indices.push(remap.get(v))
  }
  return out
}

// Revolve a profile of [across, radius] points around the axle. Normals face
// away from the left of the path, or toward the axle when inward is set.
function revolve(dst,profile,sectors,color,inward=false){
  const flip=inward?-1:1
  for(let k=0;k+1<profile.length;k++){
    const [x0,r0]=profile[k],[x1,r1]=profile[k+1],start=dst.p.length/3
    const len=Math.hypot(x1-x0,r1-r0),nx=-(r1-r0)/len*flip,nr=(x1-x0)/len*flip
    for(let i=0;i<=sectors;i++){
      const a=i/sectors*2*Math.PI,c=Math.cos(a),s=Math.sin(a)
      for(const [px,pr] of [[x0,r0],[x1,r1]]){
        dst.p.push(px,pr*c,pr*s)
        dst.n.push(nx,nr*c,nr*s)
        dst.color.push(...color)
      }
      if(i<sectors){
        const v=start+2*i
        for(const [a,b,c] of [[v,v+2,v+1],[v+1,v+2,v+3]])dst.indices.push(...(inward?[a,c,b]:[a,b,c]))
      }
    }
  }
}
// Round tire, wheel well and brake disc for a car whose source spokes are kept.
function roundWheel(dst,car,r,far){
  const {rim,width:w,spokes}=car.round,sectors=far?18:36
  const tire=far?[[-w,rim],[-w*.86,r],[w*.86,r],[w,rim+.02],[w*.9,rim-.008]]
    :[[-w*.92,rim],[-w,rim+.045],[-w*.9,r-.012],[-w*.72,r],[w*.72,r],[w*.9,r-.012],[w,rim+.045],[w*.92,rim-.006]]
  revolve(dst,tire,sectors,rubber)
  // Close the back, which shows under the car on the far side.
  revolve(dst,[[-w*.9,.001],[-w*.9,rim+.004]],sectors,shade)
  // One clean lip covers the seam between the rim and the tire.
  revolve(dst,far?[[w+.001,rim+.022],[w*.88,rim-.03]]:[[w-.004,rim+.013],[w+.002,rim+.006],[w+.002,rim-.008],[w*.9,rim-.02]],sectors,gloss)
  if(far){
    revolve(dst,[[.03,rim],[.03,.001]],sectors,shade)
    revolve(dst,[[.028,rim-.028],[w*.9,rim-.028]],sectors,shade,true)
    // Paired spokes, narrow at the hub and forked at the rim.
    for(let i=0;i<spokes;i++){
      const a=(i+.5)/spokes*2*Math.PI,start=dst.p.length/3
      for(const [rad,half,x] of [[.03,.012,.1],[.03,-.012,.1],[rim-.015,.021,w*.86],[rim-.015,-.021,w*.86]]){
        dst.p.push(x,rad*Math.cos(a)-half*Math.sin(a),rad*Math.sin(a)+half*Math.cos(a))
        dst.n.push(1,0,0)
        dst.color.push(...black)
      }
      dst.indices.push(start,start+1,start+2,start+1,start+3,start+2)
    }
  }else{
    revolve(dst,[[-w*.92,rim-.004],[w*.8,rim-.02]],sectors,shade,true)
    revolve(dst,[[-.035,.215],[-.035,.06]],sectors,disc)
    revolve(dst,[[-.06,rim],[-.06,.001]],18,shade)
  }
}
// The brake calipers stay with the body while the wheels turn.
function calipers(dst,car,hubs){
  for(const [x,y,z] of hubs){
    const side=Math.sign(x),behind=z>0?-1:1,start=dst.p.length/3,steps=5
    for(let i=0;i<=steps;i++){
      const a=(i/steps-.5)*1.05,c=Math.cos(a)*behind,s=Math.sin(a)
      for(const rad of [.15,.238]){
        dst.p.push(x+side*.004,y+rad*s,z+rad*c)
        dst.n.push(side,0,0)
        dst.color.push(...car.round.caliper)
      }
      if(i<steps){
        const v=start+2*i
        for(const t of [[v,v+1,v+2],[v+1,v+3,v+2]])dst.indices.push(...(side*behind>0?[t[0],t[2],t[1]]:t))
      }
    }
  }
}

function placeWheels(dst,wheel,hubs){
  for(const [x,y,z] of hubs){
    const sign=Math.sign(x),start=dst.p.length/3
    for(let i=0;i<wheel.p.length;i+=3){
      dst.p.push(x+sign*wheel.p[i],y+wheel.p[i+1],z+sign*wheel.p[i+2])
      dst.n.push(sign*wheel.n[i],wheel.n[i+1],sign*wheel.n[i+2])
    }
    dst.color.push(...wheel.color)
    for(const v of wheel.indices)dst.indices.push(v+start)
  }
}

// ONLY=g63 rebuilds one car and leaves the others and their credits alone.
const only=process.env.ONLY
for(const car of only?cars.filter(c=>c.id===only):cars){
  const src=await readFile('3d model hunt-sarvesh/'+car.source)
  assert.equal(createHash('sha256').update(src).digest('hex'),car.hash)
  const input=(await io.readBinary(src)).getRoot()
  const {author,source,title,license}=input.getAsset().extras
  const match=license.match(/^CC-(BY(?:-NC(?:-SA)?)?)-4\.0 /)
  assert(match,license)
  const file='cars/'+car.id+'.glb'
  const credit={file,title,author,source,url:source,sourceSha256:car.hash,license:'CC '+match[1]+' 4.0',
    licenseUrl:'https://creativecommons.org/licenses/'+match[1].toLowerCase()+'/4.0/',
    modifications:'User-supplied model. Baked metric exterior only, removed cabins, textures and buried surfaces, isolated lamps, recolored trim, instanced the running gear and simplified distance levels.'}
  const output=new Document(),scene=output.createScene(),buffer=output.createBuffer()
  output.getRoot().getAsset().extras=credit
  const [x,y,f,r,rear=x]=car.axles.map(n=>n/1000)
  const hubs=[[x,y,f],[-x,y,f],[rear,y,r],[-rear,y,r]]
  const parts=exterior(car,input.listNodes(),hubs)
  console.log(car.id,'buried',stripBuried(parts))
  const accessor=(type,a)=>output.createAccessor().setType(type).setArray(a).setBuffer(buffer)
  for(const far of [false,true]){
    const limits=far?{paint:2600,trim:2100,lights:440}:{paint:9400,trim:6400,lights:1350,wheel:980}
    let triangles=0
    for(const [type,target] of Object.entries(limits)){
      const data=reduce(parts[type],target,far,type==='wheel')
      if(type==='trim'&&far){
        const wheel=car.round?part():reduce(parts.wheel,220,true,true)
        if(car.round)roundWheel(wheel,car,y,true)
        placeWheels(data,wheel,hubs)
      }
      if(car.round&&type==='wheel')roundWheel(data,car,y,false)
      if(car.round&&type==='trim'&&!far)calipers(data,car,hubs)
      const {indices,p,n,color}=data
      const name=(far?'far_':'near_')+type
      assert(indices.length&&p.length===n.length&&p.length/3<65536,car.id+'/'+name)
      assert(p.every(Number.isFinite)&&n.every(Number.isFinite))
      const geom=output.createPrimitive().setIndices(accessor('SCALAR',new Uint16Array(indices)))
        .setAttribute('POSITION',accessor('VEC3',new Float32Array(p)))
        .setAttribute('NORMAL',accessor('VEC3',Int8Array.from(n,v=>Math.round(v*127))).setNormalized(true))
      if(type!=='paint'){
        assert.equal(color.length,p.length)
        geom.setAttribute('COLOR_0',accessor('VEC3',new Uint8Array(color)).setNormalized(true))
      }
      if(type==='lights')assert(p.some((v,i)=>i%3===2&&v<0)&&p.some((v,i)=>i%3===2&&v>0),car.id)
      const node=output.createNode(name).setMesh(output.createMesh(name).addPrimitive(geom))
      if(type==='wheel')node.setExtras({hubs})
      scene.addChild(node)
      triangles+=(type==='wheel'?4:1)*indices.length/3
    }
    assert(triangles<(far?7500:25000),car.id+' LOD budget')
    console.log(car.id,far?'far':'near',triangles)
  }
  await output.transform(weld(),reorder({encoder:MeshoptEncoder,target:'performance'}))
  output.createExtension(KHRMeshQuantization).setRequired(true)
  await writeFile('public/'+file,await io.writeBinary(output))
  credits.push(credit)
}
if(!only)await writeFile('assets/commuters.json',JSON.stringify(credits,null,2)+'\n')
