// Run with node scripts/compact-911.mjs after scripts/flat-six.mjs.
// Start with the rigged car, so the standard and integrated GPU models use
// exactly the same axes, suspension pivots and coordinates for src/flatSix.ts.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {compactPrimitive,compressTexture,joinPrimitives,prune} from '@gltf-transform/functions'
import {MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer'

const credit=JSON.parse(await readFile('assets/flat-six.json','utf8'))
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
const source=await readFile('public/'+credit.file)
const doc=await io.readBinary(source),root=doc.getRoot()
assert.equal(root.getAsset().extras.source,credit.source)
await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready])

// Fractions of the original triangles, with an additional error limit below.
// Preserve small lights, seals, screens and their outlines at full resolution.
const ratios={
  body_main:.58, reisin:.47, bl_pl_M_ext:.24, black_metal:.17, brakes:.18, invisible_all:.66,
  bl_pl__GL_int_ext:.35, chrom_int:.46, pipes_chrom:.42, pl_leather_int:.34, upholstery:.30,
  LOGO1:.30, belts:.25, rug_interior:.24, leather_int:.40, leather_perforated:.32,
  bl_pl_M_int:.385, rim_chrome:.34, rim_black:.23, tires:.45, Discs:.16
}
const smooth=new Set(['body_main','tires','leather_int','pl_leather_int','leather_perforated','upholstery'])
function reduce(p,body,material,ratio) {
  const positions=p.getAttribute('POSITION').getArray()
  const normals=p.getAttribute('NORMAL').getArray()
  const uv=p.getAttribute('TEXCOORD_0')?.getArray()
  const lock=new Uint8Array(positions.length/3)
  // Use one protected region across materials to keep the headliner and
  // sun visors aligned. Include the A-pillars, upper doors, front seat backs
  // and handles. Extend it down over the dash, clock and centre controls.
  if(body&&material!=='black_metal'&&material!=='belts')for(let i=0;i<lock.length;i++){
    const y=positions[i*3+1],z=positions[i*3+2]
    if(z>-.51&&z<.90&&(y>.585||(z>.25&&y>.45)))lock[i]=1
  }
  const flags=['ErrorAbsolute']
  if(material==='body_main')flags.push('LockBorder')
  const protectedArea=lock.includes(1)
  if(!protectedArea)flags.push('Prune')
  if(!smooth.has(material)){
    flags.push('Permissive')
    // Allow split normals on trim to collapse, protecting UV discontinuities.
    // Only the small exterior badges may collapse across texture islands.
    if(uv&&material!=='LOGO1'){
      const samePosition=MeshoptSimplifier.generatePositionRemap(positions,3)
      for(let i=0;i<lock.length;i++){
        const j=samePosition[i]
        if(!lock[i]&&(Math.abs(uv[i*2]-uv[j*2])>.01||Math.abs(uv[i*2+1]-uv[j*2+1])>.01))lock[i]=2
      }
    }
  }
  const weight=smooth.has(material)?.16:.065
  const error=smooth.has(material)?.003:protectedArea?.002:.005
  const indices=new Uint32Array(p.getIndices().getArray())
  const [triangles]=MeshoptSimplifier.simplifyWithAttributes(
    indices,positions,3,normals,3,[weight,weight,weight],lock,Math.floor(indices.length/3*ratio)*3,error,flags)
  assert(triangles.length>0,material)
  // Optimize index order for the vertex cache. compactPrimitive expects the
  // old indices while remapping every stream, including tangents and UV1.
  const ordered=triangles.slice()
  const [remap,vertices]=MeshoptEncoder.reorderMesh(ordered,true,false)
  p.getIndices().setArray(triangles)
  compactPrimitive(p,remap,vertices)
  p.getIndices().getArray().set(ordered)
}

function stats(model) {
  const parts=model.listMeshes().flatMap(mesh=>mesh.listPrimitives())
  const pixels=model.listTextures().reduce((total,texture)=>{
    const [w,h]=texture.getSize()
    return total+w*h
  },0)
  return {
    primitives:parts.length,
    triangles:parts.reduce((n,p)=>n+p.getIndices().getCount()/3,0),
    vertices:parts.reduce((n,p)=>n+p.getAttribute('POSITION').getCount(),0),
    pixels
  }
}
const original=stats(root)
assert.equal(original.triangles,423947)
for(const mesh of root.listMeshes()){
  const groups=new Map()
  for(const p of mesh.listPrimitives()){
    const mat=p.getMaterial(),name=mat.getName()
    // The two protective mirror sheets are always hidden. The license plate
    // uses the live dashboard texture in both interior and exterior views.
    if(name==='monitor'&&p.getAttribute('POSITION').getCount()!==142){p.dispose();continue}
    if(name==='number_plate1')mat.setBaseColorTexture(null)
    // Keep glass and lamp covers separate for camera-dependent alpha sorting.
    if(mat.getAlphaMode()==='BLEND')continue
    if(!groups.has(mat))groups.set(mat,[])
    groups.get(mat).push(p)
  }
  for(const [mat,parts] of groups){
    const primitive=parts.length===1?parts[0]:joinPrimitives(parts)
    if(parts.length>1){
      mesh.addPrimitive(primitive)
      for(const p of parts)p.dispose()
    }
    const name=mat.getName()
    if(mesh.getName()!=='Steering_Wheel'&&ratios[name])reduce(primitive,mesh.getName()==='Body',name,ratios[name])
  }
}
await doc.transform(prune({keepAttributes:true,keepSolidTextures:true}))
// Retain the original dashboard, steering wheel, upholstery details, paint
// and tail light textures. Resize the running gear and other distant details.
const detailed=new Set(['body_main','red_light_main','pl_leather_int','leather_int',
  'leather_perforated','leather_seam','bl_pl_M_int','LOGO1','upholstery','rug_interior',
  'reisin','bl_pl_M_ext'])
for(const texture of root.listTextures()){
  const limit=texture.listParents().some(parent=>detailed.has(parent.getName()))?1024:512
  if(Math.max(...texture.getSize())>limit)await compressTexture(texture,{resize:[limit,limit]})
}

const binary=await io.writeBinary(doc)
const check=(await io.readBinary(binary)).getRoot()
const compact=stats(check)
assert(compact.triangles<225000&&compact.pixels<original.pixels*.45)
const parts=check.listMeshes().flatMap(mesh=>mesh.listPrimitives())
for(const p of parts){
  const vertices=p.getAttribute('POSITION').getCount()
  assert(p.getIndices().getArray().every(i=>i<vertices))
  assert(p.listAttributes().every(a=>a.getCount()===vertices))
}
for(const [name,vertices] of [['monitor',142],['number_plate1',128],['Mirror',256]]){
  const matches=parts.filter(p=>p.getMaterial().getName()===name)
  assert.equal(matches.length,1,name)
  assert.equal(matches[0].getAttribute('POSITION').getCount(),vertices,name)
}
const file='cars/flat-six-lite.glb'
await writeFile('public/'+file,binary)
await writeFile('assets/flat-six-lite.json',JSON.stringify({...credit,file,
  modifications:credit.modifications+' For the integrated GPU version, simplified body, trim and running gear, joined compatible parts, removed unused mirror covers and plate texture, optimized vertex order and reduced selected texture resolutions.'
},null,2)+'\n')
console.table({original:{...original,bytes:source.length},compact:{...compact,bytes:binary.length}})
