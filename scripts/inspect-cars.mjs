import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {getBounds} from '@gltf-transform/functions'
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'

const dir='3d model hunt-sarvesh/'
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
await mkdir('artifacts/inspection',{recursive:true})
const rows=[]
const display=v=>v.map(x=>+x.toFixed(4)).join(',')
for(const file of await readdir(dir)){
  if(!/\.glb$/i.test(file)||!file.includes(process.argv[2]||''))continue
  const bytes=await readFile(dir+file)
  if(bytes.readUInt32LE(8)!==bytes.byteLength){console.warn('Incomplete file',file);continue}
  const header=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)))
  if([...(header.images??[]),...header.buffers].some(a=>a.uri&&!a.uri.startsWith('data:'))){
    console.warn('Skipped external references in',file)
    continue
  }
  const root=(await io.readBinary(bytes)).getRoot()
  const {min,max}=getBounds(root.listScenes()[0])
  const info=[],materials=root.listMaterials()
  let triangles=0
  for(const node of root.listNodes()){
    const mesh=node.getMesh()
    if(!mesh)continue
    const bb=getBounds(node)
    let size=0
    for(const p of mesh.listPrimitives())size+=(p.getIndices()??p.getAttribute('POSITION')).getCount()/3
    triangles+=size
    info.push([root.listNodes().indexOf(node),size,mesh.listPrimitives().map(p=>materials.indexOf(p.getMaterial())).join(','),display(bb.min),display(bb.max),node.getParentNode()?.getName(),node.getName()].join(' '))
  }
  const credit=header.asset.extras??{}
  console.log(file,triangles,'triangles',info.length,'meshes',materials.length,'materials',display(min),display(max),credit.license)
  rows.push({file,triangles,materials:materials.length,meshes:info.length,min,max,credit,sha256:createHash('sha256').update(bytes).digest('hex')})
  const list=materials.map((m,i)=>[i,m.getName(),m.getAlphaMode(),display(m.getBaseColorFactor()),m.getBaseColorTexture()?.getName()].join(' '))
  await writeFile('artifacts/inspection/'+file+'.txt',[...list,...info].join('\n'))
}
if(!process.argv[2])await writeFile('artifacts/inspection/vehicles.json',JSON.stringify(rows,null,2)+'\n')
