// Windows asset build. Expects Microsoft DirectXTex texconv.exe under .tools.
// Repack only the GLB image buffer views, preserving geometry and the rig.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {parse} from 'node:path'

const converter=process.env.TEXCONV || '.tools/directxtex/texconv.exe'
const temp='.tools/bc'
const manifest=[]
await mkdir(temp,{recursive:true})
await mkdir('public/surface/bc',{recursive:true})
const hash=data=>createHash('sha256').update(data).digest('hex')
function convert(source,srgb,road=false,mask=false){
  const flags=srgb?['-srgb']:['--ignore-srgb']
  if(road)flags.push('-vflip','-wrap')
  if(process.env.TEXCONV_GPU)flags.push('-gpu',process.env.TEXCONV_GPU)
  const format=mask?'BC4_UNORM':srgb?'BC7_UNORM_SRGB':'BC7_UNORM'
  execFileSync(converter,['-nologo','-y','-dx10','-if','BOX','-m','0','-f',format,...flags,'-o',temp,source],{windowsHide:true})
  return temp+'/'+parse(source).name+'.dds'
}
const load=async file=>JSON.parse(await readFile('assets/'+file+'.json','utf8'))
for(const item of await load('environment')){
  if(!item.file.endsWith('_2k.jpg'))continue
  const original='public/'+item.file
  const mask=item.file.includes('_rough')
  const out=convert(original,item.file.includes('_diff'),true,mask)
  const file='surface/bc/'+parse(item.file).name+'.dds'
  await copyFile(out,'public/'+file)
  manifest.push({...item,file,title:parse(item.file).name+' · GPU blocks',author:item.creator,
    licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/',sourceSha256:item.sha256,
    sha256:hash(await readFile(out)),modifications:'Preserved resolution, flipped vertically and encoded all mip levels in '+(mask?'BC4':'BC7')+' with DirectXTex.'})
  console.log(file)
}

for(const car of [...await load('players'),await load('flat-six-lite')]){
  const original=await readFile('public/'+car.file)
  const jsonLength=original.readUInt32LE(12)
  const gltf=JSON.parse(original.subarray(20,20+jsonLength))
  const bin=original.subarray(28+jsonLength)
  assert.equal(gltf.buffers.length,1)
  const sources=new Map(), color=new Set()
  for(const m of gltf.materials){
    for(const ref of [m.pbrMetallicRoughness?.baseColorTexture,m.emissiveTexture])if(ref)color.add(gltf.textures[ref.index].source)
  }
  const extension='MSFT_texture_dds'
  for(const [i,image] of gltf.images.entries()){
    assert(image.bufferView!==undefined && !sources.has(image.bufferView))
    sources.set(image.bufferView,i)
  }
  for(const tex of gltf.textures){
    tex.extensions={...tex.extensions,[extension]:{source:tex.source}}
    delete tex.source
  }
  gltf.extensionsRequired=[...gltf.extensionsRequired??[],extension]
  gltf.extensionsUsed=[...gltf.extensionsUsed??[],extension]
  const chunks=[]
  let length=0
  for(const [i,view] of gltf.bufferViews.entries()){
    const start=view.byteOffset??0
    let bytes=bin.subarray(start,start+view.byteLength)
    if(sources.has(i)){
      const id=sources.get(i),image=gltf.images[id]
      const src=temp+'/car-'+id+(image.mimeType==='image/png'?'.png':'.jpg')
      await writeFile(src,bytes)
      bytes=await readFile(convert(src,color.has(id)))
      assert.equal(bytes.toString('ascii',84,88),'DX10')
      assert([98,99].includes(bytes.readUInt32LE(128)))
      image.mimeType='image/vnd-ms.dds'
    }
    view.byteOffset=length
    view.byteLength=bytes.length
    const pad=(4-bytes.length%4)%4
    chunks.push(bytes,Buffer.alloc(pad))
    length+=bytes.length+pad
  }
  gltf.buffers[0].byteLength=length
  const data=Buffer.from(JSON.stringify(gltf))
  const json=Buffer.concat([data,Buffer.alloc((4-data.length%4)%4,32)])
  const header=Buffer.from(original.subarray(0,20)),block=Buffer.from(original.subarray(jsonLength+20,jsonLength+28))
  header.writeUInt32LE(28+json.length+length,8)
  header.writeUInt32LE(json.length,12)
  block.writeUInt32LE(length,0)
  const out=Buffer.concat([header,json,block,...chunks])
  const file=car.file.replace('-lite','').replace('.glb','-bc.glb')
  await writeFile('public/'+file,out)
  manifest.push({...car,file,title:car.title+' · GPU blocks',sourceSha256:hash(original),sha256:hash(out),
    modifications:car.modifications+' Encoded texture mip chains with DirectXTex BC7 and embedded them with MSFT_texture_dds.'})
  console.log(gltf.images.length,'images in',file,out.length,'bytes')
}
await writeFile('assets/block-textures.json',JSON.stringify(manifest,null,2)+'\n')
