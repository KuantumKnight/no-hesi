// Reduce the CC0 rock scans to one small instanced set.
import {NodeIO,Document} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {dedup,flatten,join,mergeDocuments,prune,simplify,textureCompress,weld} from '@gltf-transform/functions'
import {MeshoptSimplifier} from 'meshoptimizer'
import sharp from 'sharp'
await MeshoptSimplifier.ready
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS),out=new Document()
for(const [id,goal] of [['coast_rocks_05',2600],['coast_land_rocks_04',2200]]){
  const doc=await io.read(`.tools/polyhaven/${id}/${id}.gltf`)
  const count=()=>doc.getRoot().listMeshes().flatMap(m=>m.listPrimitives()).reduce((n,p)=>n+p.getIndices().getCount()/3,0)
  await doc.transform(weld({overwrite:true}),flatten(),join())
  const before=count()
  await doc.transform(simplify({simplifier:MeshoptSimplifier,ratio:goal/before,error:id==='boulder_01'?1:.06}))
  for(const n of doc.getRoot().listNodes())n.setName(id)
  for(const m of doc.getRoot().listMaterials())m.setName(id).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setMetallicFactor(0).setRoughnessFactor(.9)
  console.log(id,Math.round(before),'→',Math.round(count()))
  mergeDocuments(out,doc)
}
const [first,...rest]=out.getRoot().listScenes()
for(const s of rest){for(const n of s.listChildren())first.addChild(n);s.dispose()}
const [buffer,...extra]=out.getRoot().listBuffers()
for(const a of out.getRoot().listAccessors())a.setBuffer(buffer)
for(const b of extra)b.dispose()
await out.transform(dedup(),prune(),textureCompress({encoder:sharp,targetFormat:'webp',resize:[1024,1024],quality:82}))
// Coarse instances share the original vertices and textures. Only the index lists differ.
for(const node of out.getRoot().listNodes()){
  const part=node.getMesh()?.listPrimitives()[0]
  if(!part)continue
  const indices=Uint32Array.from(part.getIndices().getArray()),positions=part.getAttribute('POSITION').getArray()
  const detail=[340,60].map((count,i)=>{
    const [ids,error]=MeshoptSimplifier.simplify(indices,positions,3,count*3,i?.055:.022,['Permissive'])
    if(!ids.length || ids.length>count*3 || Math.max(...ids)>=positions.length/3)throw Error('Invalid rock detail level')
    console.log(node.getName(),ids.length/3,'triangles, error',error)
    return Array.from(ids)
  })
  node.setExtras({detail})
}
await io.write('public/map/rocks.glb',out)
