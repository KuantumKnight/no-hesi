// Four owner-supplied cars. Node and material IDs are specific to the audited hashes.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {compactPrimitive,compressTexture,joinPrimitives,prune,transformPrimitive} from '@gltf-transform/functions'
import {MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer'
import {Matrix4} from 'three'

const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
const catalog=JSON.parse(await readFile('assets/inspection.json','utf8'))
const cars=[
  {id:'wing',file:'bmw_m4.glb',scale:.337,lift:.009,
    front:[.829,.342,1.544],rear:[.829,.342,-1.336],column:[.379,.873,.355,.367],
    steering:[40,47,59,63],glass:[15],paint:17,trim:7,engine:0,
    wheel:id=>id>=105&&id<=130,brake:id=>id===162||id===163},
  {id:'competition',file:'2021_bmw_m4_competition.glb',scale:.726,lift:.003,
    front:[.81,.344,1.556],rear:[.81,.344,-1.299],column:[.386,.907,.368,.276],
    steering:[165,166,167,168,169],glass:[7],paint:0,trim:42,
    wheel:id=>id>=49&&id<=62||id>=177&&id<=190||id>=203&&id<=232,
    brake:id=>id>=65&&id<=67||id>=172&&id<=174||id>=193&&id<=200},
  {id:'rx8',file:'2017_pandem_mazda_rx-8_v1_aero_kit.glb',scale:100,lift:0,
    front:[.827,.319,1.349],rear:[.841,.332,-1.349],column:[-.374,.728,.273,.34],
    steering:[42],glass:[14],paint:17,trim:4,engine:5,
    wheel:(id,m)=>m===1||id>=79&&id<=93,brake:(id,m)=>m===0||m===2},
  {id:'supra',file:'2025_veilside_tomos_toyota_gr_supra_vfs90r.glb',scale:100,lift:.023,
    front:[.867,.338,1.214],rear:[.893,.345,-1.244],column:[.375,.730,-.075,.311],
    steering:[70,71],glass:[26,28],paint:24,trim:9,engine:6,
    wheel:(id,m)=>m>=3&&m<=5,brake:(id,m)=>m<=2}
]
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready])

// Assign whole connected pieces. A distance cut alone slices the rim or
// attaches the stalks to the wheel when they overlap it in the front view.
function steeringParts(car,positions,idx){
  const remap=MeshoptSimplifier.generatePositionRemap(positions,3)
  function root(i){
    while(remap[i]!==i){remap[i]=remap[remap[i]];i=remap[i]}
    return i
  }
  for(let j=0;j<idx.length;j+=3){
    const a=root(idx[j])
    remap[root(idx[j+1])]=a
    remap[root(idx[j+2])]=a
  }
  const [cx,cy,cz,pitch]=car.column
  const parts=new Map()
  for(const i of idx){
    const key=root(i)
    let v=parts.get(key)
    if(!v){v={r:0,lo:Infinity,hi:-Infinity};parts.set(key,v)}
    const dx=positions[3*i]-cx,dy=positions[3*i+1]-cy-car.lift,dz=positions[3*i+2]-cz
    const z=dz*Math.cos(pitch)-dy*Math.sin(pitch)
    v.r=Math.max(v.r,Math.hypot(dx,dy*Math.cos(pitch)+dz*Math.sin(pitch)))
    v.lo=Math.min(v.lo,z)
    v.hi=Math.max(v.hi,z)
  }
  return i=>{
    const o=parts.get(root(i))
    return o.r<.211 && o.lo>-.095 && o.lo<.052 && o.hi<.155
  }
}

function reduce(p,group,car,m) {
  const positions=p.getAttribute('POSITION').getArray(), normals=p.getAttribute('NORMAL')?.getArray()
  const uv=p.getAttribute('TEXCOORD_0')?.getArray()
  const weights=[.08,.08,.08]
  const idx=p.getIndices()
  let triangles=new Uint32Array(idx.getArray())
  const gear=group.startsWith('Wheel')||group.startsWith('Brake')
  const engine=m===car.engine
  const paint=m===car.paint
  if(normals && triangles.length>3000 && group!=='Steering_Wheel' && !car.glass.includes(m)){
    const lock=new Uint8Array(positions.length/3)
    const same=uv?MeshoptSimplifier.generatePositionRemap(positions,3):null
    for(let i=0;i<lock.length;i++){
      const y=positions[i*3+1],z=positions[i*3+2]
      if(!gear&&!engine&&z>-.66&&z<.96&&y>.53)lock[i]=1
      else if(uv&&!engine&&!gear){
        const j=same[i]
        if(Math.abs(uv[i*2]-uv[j*2])>.01||Math.abs(uv[i*2+1]-uv[j*2+1])>.01)lock[i]=2
      }
    }
    const target=engine?.075:gear?(group.startsWith('Brake')?.045:.31):paint?.66:.42
    const flags=['ErrorAbsolute',paint?'LockBorder':'Permissive']
    if(gear||engine)flags.push('Prune')
    const [reduced]=MeshoptSimplifier.simplifyWithAttributes(triangles,positions,3,normals,3,weights,lock,
      Math.floor(triangles.length/3*target)*3,engine?.013:gear?.004:paint?.0023:.003,flags)
    if(reduced.length)triangles=reduced
  }
  const ordered=triangles.slice()
  const [map,count]=MeshoptEncoder.reorderMesh(ordered,true,false)
  idx.setArray(triangles)
  compactPrimitive(p,map,count)
  idx.setArray(count<65536?new Uint16Array(ordered):ordered)
}

const credits=[]
for(const car of cars){
  const raw=await readFile('3d model hunt-sarvesh/'+car.file)
  const sha=createHash('sha256').update(raw).digest('hex')
  const item=catalog.find(v=>v.file===car.file)
  assert.equal(sha,item.sha256)
  const doc=await io.readBinary(raw),root=doc.getRoot(),nodes=root.listNodes()
  const scene=root.listScenes()[0],mats=root.listMaterials(),groups=new Map()
  function group(name,x=0,y=0,z=0,angle=0){
    const node=doc.createNode(name).setTranslation([x,y,z]).setMesh(doc.createMesh(name))
    if(angle)node.setRotation([Math.sin(angle/2),0,0,Math.cos(angle/2)])
    scene.addChild(node)
    groups.set(name,node)
  }
  const [x,y,z,pitch]=car.column
  group('Body')
  group('Steering_Wheel',x,y+car.lift,z,pitch)
  for(const side of ['FL','FR','RL','RR']){
    const [width,height,depth]=side[0]==='F'?car.front:car.rear
    for(const type of ['Wheel','Brake'])group(type+'_'+side,side[1]==='L'?width:-width,height,depth)
  }
  const basis=new Matrix4().makeScale(car.scale,car.scale,car.scale).setPosition(0,car.lift,0)
  for(const [id,node] of nodes.entries()){
    if(!node.getMesh())continue
    const world=basis.clone().multiply(new Matrix4().fromArray(node.getWorldMatrix()))
    for(const prim of node.getMesh().listPrimitives()){
      const mat=prim.getMaterial(),m=mats.indexOf(mat)
      if(mat.getBaseColorFactor()[3]===0 && !mat.getEmissiveTexture())continue
      const p=prim.clone()
      for(const s of prim.listSemantics()){
        const a=prim.getAttribute(s)
        p.setAttribute(s,a.clone().setArray(a.getArray().slice()))
      }
      p.setIndices(prim.getIndices().clone().setArray(prim.getIndices().getArray().slice()))
      transformPrimitive(p,world.toArray())
      const idx=p.getIndices().getArray(),a=p.getAttribute('POSITION').getArray()
      const steer=car.steering.includes(id)?(car.id==='competition'?()=>true:steeringParts(car,a,idx)):null
      const wheel=car.wheel(id,m),brake=car.brake(id,m)
      const buckets=new Map()
      for(let j=0;j<idx.length;j+=3){
        const u=idx[j],v=idx[j+1],w=idx[j+2]
        let key='Body'
        if(steer?.(u))key='Steering_Wheel'
        if(wheel||brake){
          const left=a[u*3]+a[v*3]+a[w*3]>0,front=a[u*3+2]+a[v*3+2]+a[w*3+2]>0
          key=(brake?'Brake_':'Wheel_')+(front?'F':'R')+(left?'L':'R')
        }
        if(!buckets.has(key))buckets.set(key,[])
        buckets.get(key).push(u,v,w)
      }
      for(const [key,tris] of buckets){
        const parent=groups.get(key)
        const sub=p.clone()
        sub.setIndices(p.getIndices().clone().setArray(new Uint32Array(tris)))
        for(const s of p.listSemantics()){
          const attr=p.getAttribute(s)
          sub.setAttribute(s,attr.clone().setArray(attr.getArray().slice()))
        }
        compactPrimitive(sub)
        const align=new Matrix4().fromArray(parent.getWorldMatrix()).invert()
        if(car.id==='competition'&&/_(FL|FR)$/.test(key)){
          const left=key.endsWith('L')
          // Rotate about the original hub and eliminate the asymmetric display pose.
          align.makeRotationY(Math.PI/9).multiply(new Matrix4().makeTranslation(left?-.798:.822,-.344,left?-1.543:-1.570))
        }
        if(key!=='Body')transformPrimitive(sub,align.toArray())
        parent.getMesh().addPrimitive(sub)
      }
      p.dispose()
    }
  }
  for(const n of nodes)n.dispose()
  for(const a of [...root.listAnimations(),...root.listSkins()])a.dispose()
  for(const [id,mat] of mats.entries()){
    mat.setExtras({sourceMaterial:id,window:car.glass.includes(id),paint:id===car.paint,interior:id===car.trim})
    if(mat.getName().includes('InteriorA'))mat.setAlphaMode('OPAQUE')
  }
  const stats={}
  for(const [key,g] of groups){
    const mesh=g.getMesh(), batches=new Map()
    for(const p of mesh.listPrimitives()){
      const m=mats.indexOf(p.getMaterial())
      const k=m+':'+p.listSemantics().sort().join()
      if(!batches.has(k))batches.set(k,[])
      batches.get(k).push(p)
    }
    let triangles=0
    for(const parts of batches.values()){
      const p=parts.length===1?parts[0]:joinPrimitives(parts)
      if(parts.length>1){
        mesh.addPrimitive(p)
        for(const part of parts)part.dispose()
      }
      reduce(p,key,car,mats.indexOf(p.getMaterial()))
      triangles+=p.getIndices().getCount()/3
    }
    stats[key]=triangles
    assert(triangles>0,key)
  }
  await doc.transform(prune({keepAttributes:true,keepSolidTextures:true}))
  for(const t of root.listTextures()){
    const detailed=t.listParents().some(mat=>mat.getExtras?.().interior)
    const limit=detailed?1024:512
    if(Math.max(...t.getSize())>limit)await compressTexture(t,{resize:[limit,limit]})
  }
  const file='cars/'+car.id+'.glb',data=await io.writeBinary(doc)
  const check=(await io.readBinary(data)).getRoot()
  const parts=check.listMeshes().flatMap(m=>m.listPrimitives())
  for(const p of parts){
    const n=p.getAttribute('POSITION').getCount()
    assert(p.getIndices().getArray().every(i=>i<n))
    assert(p.listAttributes().every(a=>a.getCount()===n))
  }
  const triangles=Object.values(stats).reduce((a,b)=>a+b,0)
  assert(triangles<item.triangles && stats.Steering_Wheel>1000)
  console.log(car.id,triangles,parts.length,'primitives',data.length,'bytes',stats)
  await writeFile('public/'+file,data)
  const {title,source,author,license}=item.credit
  credits.push({file,title,source,url:source,author,license:license.split(' ')[0].replace('CC-','CC ').replace('-4.0',' 4.0'),
    licenseUrl:license.split('(')[1].slice(0,-1).replace('http:','https:'),sourceSha256:sha,triangles,
    modifications:'Owner-supplied model. Aligned and scaled, separated steering, calipers and road wheels, simplified hidden and distant detail, reduced textures and batched materials. Adapted paint, mirrors, lamps and instruments.'})
}
await writeFile('assets/players.json',JSON.stringify(credits,null,2)+'\n')
