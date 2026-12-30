import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {compactPrimitive,transformPrimitive,simplifyPrimitive,joinPrimitives,prune} from '@gltf-transform/functions'
import {MeshoptSimplifier} from 'meshoptimizer'
import {Matrix4} from 'three'

// The source-specific indices below refer to GLB nodes, verified against the input hashes.
// All three cars face +Z. Only one wheel is stored for near instancing.
const rubber=[.009,.011,.013],glass=[.012,.019,.028],dark=[.017,.019,.023]
const silver=[.34,.36,.39],red=[1,.012,.004],white=[.66,.8,1]
const cars=[
  {
    id:'e180',source:'2014_toyota_corolla_e180_eu_with_interior.glb',
    hash:'a589c3210f64b8ee9805e6657bfff7199272544dd5d4cbf54dbdfc95d5d138ac',
    scale:1.04,y:.0062,z:0,hubs:[.731,.3094,1.253,-1.293],
    wheel:[21,22,23,24],paint:[10],lights:{13:red,28:white},
    trim:{4:silver,5:dark,7:[.65,.68,.7],8:dark,11:silver,12:dark,14:silver,15:dark,
      16:rubber,19:silver,21:rubber,22:rubber,23:silver,24:dark,26:glass,29:dark,30:silver,31:dark},
    near:1,far:.32
  },
  {
    id:'passat',source:'volkswagen_passat_b8.glb',
    hash:'4ff726d90ca7f2ab90dccc09e1de4087adde4c830d8ccf0e58dec0d49c75adc3',
    scale:1,y:.5772,z:.0715,hubs:[.755,.359,1.447,-1.355],
    wheel:[33,34,35,37,38,39,41,42,43,45,46,47],paint:[9],lights:{21:red,7:white},
    trim:{11:silver,15:dark,17:glass,19:dark,25:silver,27:dark,33:silver,34:rubber,35:dark,
          37:silver,38:rubber,39:dark,41:silver,42:rubber,43:dark,45:silver,46:rubber,47:dark},
    near:.18,far:.045
  },
  {
    id:'m4',source:'bmw_m4.glb',
    hash:'60f0912819aa8b087619696fefe77317621c9e67c65c05fbc88bf277feccdff7',
    scale:.337,y:.0269,z:-.1125,hubs:[2.59,1.016,4.581,-3.966],
    wheel:[105,108,111,114,118,121,124,127,130],paint:[101,211],lights:{86:red,71:white,142:red},
    trim:{16:dark,20:dark,24:dark,28:dark,32:dark,36:dark,47:silver,55:dark,63:dark,67:glass,79:glass,83:glass,
          89:dark,93:dark,97:dark,105:dark,108:silver,111:silver,114:rubber,118:dark,121:silver,124:[.102,.111,.121],
          127:silver,130:rubber,134:dark,138:glass,146:dark,150:dark,154:dark,158:dark,167:dark,171:dark,175:dark,
          179:dark,183:dark,187:dark,191:dark,195:dark,199:dark,203:dark,207:dark},
    near:.106,far:.023
  }
]
// The source has split normals at material seams. Decimate across them only on
// small or distant parts, after separating lights, paint, rubber and glass.
const relaxed={
  simplify(indices,positions,stride,count,error){
    return MeshoptSimplifier.simplify(indices,positions,stride,count,error,['Permissive'])
  }
}
const credits=[]
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
await MeshoptSimplifier.ready
for(const car of cars){
  const src=await readFile('3d model hunt-sarvesh/'+car.source)
  assert.equal(createHash('sha256').update(src).digest('hex'),car.hash)
  const doc=await io.readBinary(src),root=doc.getRoot(),scene=root.listScenes()[0],nodes=root.listNodes()
  const {author,source,title,license}=root.getAsset().extras
  assert(license.startsWith('CC-BY-4.0 '))
  const scale=car.scale
  const [x,y,f,r]=car.hubs
  const hubs=[[x,f],[-x,f],[x,r],[-x,r]].map(([a,b])=>[a*scale,y*scale,(b+car.z)*scale])
  const basis=new Matrix4().makeScale(scale,scale,scale).setPosition(0,car.y*scale,car.z*scale)
  for(const far of [false,true]){
    const parts={paint:[],trim:[],lights:[]}
    if(!far)parts.wheel=[]
    for(const [i,node] of nodes.entries()){
      const wheel=car.wheel.includes(i)&&!far
      const key=wheel?'wheel':car.paint.includes(i)?'paint':car.lights[i]?'lights':car.trim[i]?'trim':''
      if(!key)continue
      for(const p of node.getMesh().listPrimitives()){
        const geom=doc.createPrimitive()
        for(const attr of ['POSITION','NORMAL']){
          const a=p.getAttribute(attr)
          geom.setAttribute(attr,a.clone().setArray(a.getArray().slice()))
        }
        geom.setIndices(p.getIndices().clone().setArray(p.getIndices().getArray().slice()))
        const transform=basis.clone().multiply(new Matrix4().fromArray(node.getWorldMatrix()))
        transformPrimitive(geom,transform.toArray())
        if(wheel){
          const indices=geom.getIndices(),ix=indices.getArray(),pos=geom.getAttribute('POSITION').getArray()
          const keep=[]
          for(let t=0;t<ix.length;t+=3)if(pos[ix[t]*3]>0 && pos[ix[t]*3+2]>0)keep.push(ix[t],ix[t+1],ix[t+2])
          if(!keep.length){geom.dispose();continue}
          indices.setArray(new ix.constructor(keep))
          compactPrimitive(geom)
          const [hx,hy,hz]=hubs[0]
          transformPrimitive(geom,new Matrix4().makeTranslation(-hx,-hy,-hz).toArray())
        }
        const ratio=key==='lights'?(far?.24:.87):wheel?(car.id==='m4'?.051:.28):(far?car.far:car.near)
        if(ratio<1)simplifyPrimitive(geom,{simplifier:far||wheel||key==='trim'?relaxed:MeshoptSimplifier,ratio,error:far?.065:.015})
        if(!geom.getIndices().getCount()){geom.dispose();continue}
        if(key!=='paint'){
          const rgb=car.lights[i]||car.trim[i]
          const arr=new Uint8Array(geom.getAttribute('POSITION').getCount()*3)
          for(let j=0;j<arr.length;j++)arr[j]=Math.round(rgb[j%3]*255)
          geom.setAttribute('COLOR_0',doc.createAccessor().setType('VEC3').setNormalized(true).setArray(arr).setBuffer(root.listBuffers()[0]))
        }
        parts[key].push(geom)
      }
    }
    let triangles=0
    for(const [type,group] of Object.entries(parts)){
      assert(group.length,car.id+'/'+type)
      const primitive=joinPrimitives(group)
      const name=(far?'far_':'near_')+type
      const n=doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive))
      if(type==='wheel')n.setExtras({hubs})
      triangles+=(type==='wheel'?4:1)*primitive.getIndices().getCount()/3
      scene.addChild(n)
      for(const p of group)p.dispose()
    }
    console.log(car.id,far?'far':'near',triangles)
  }
  for(const n of nodes)n.dispose()
  await doc.transform(prune())
  const file='cars/'+car.id+'.glb'
  await writeFile('public/'+file,await io.writeBinary(doc))
  credits.push({file,title,source,author,url:source,sourceSha256:car.hash,license:'CC BY 4.0',
    licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
    modifications:'Supplied by project owner. Measured hubs, scaled to metres, baked exterior into paint and trim batches, removed cockpit and textures, separated running gear and lamps, simplified near and distant mesh sets.'})
}
await writeFile('assets/commuters.json',JSON.stringify(credits,null,2)+'\n')
