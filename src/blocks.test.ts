import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {BlockLoader} from './blocks.ts'
import {RED_RGTC1_Format,RGBA_BPTC_Format} from 'three/webgpu'

const loader=new BlockLoader()
function file(name:string){
  const bytes=readFileSync('public/'+name)
  return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer
}

test('the road uses full 2K textures including partial blocks at the mip tail',()=>{
  for(const id of ['asphalt_track_diff','asphalt_track_nor_gl','asphalt_track_rough','concrete_diff','concrete_nor_gl']){
    const bytes=file('surface/bc/'+id+'_2k.dds')
    const image=loader.parse(bytes), mask=id.endsWith('_rough')
    assert.equal(image.format,mask?RED_RGTC1_Format:RGBA_BPTC_Format)
    assert.equal(image.width,2048)
    assert.equal(image.height,2048)
    assert.equal(image.mipmapCount,12)
    assert.equal(image.mipmaps.at(-1)!.data.byteLength,mask?8:16)
    assert.throws(()=>loader.parse(bytes.slice(0,-1)))
  }
})

for(const car of ['wing','competition','rx8','supra','flat-six'])test(car+' BC7 has complete mip chains and identical geometry',()=>{
  const bytes=file('cars/'+car+'-bc.glb')
  function header(data:ArrayBuffer){
    const length=new DataView(data).getUint32(12,true)
    return {json:JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,length))),bin:28+length}
  }
  const {json,bin}=header(bytes), original=header(file('cars/'+car+(car==='flat-six'?'-lite':'')+'.glb')).json
  assert.deepEqual(json.meshes,original.meshes)
  assert.deepEqual(json.accessors,original.accessors)
  assert.equal(json.textures.length,original.textures.length)
  for(const texture of json.textures){
    const id=texture.extensions.MSFT_texture_dds.source
    const image=json.images[id]
    assert.equal(image.mimeType,'image/vnd-ms.dds')
    const {byteOffset,byteLength}=json.bufferViews[image.bufferView]
    const mip=loader.parse(bytes.slice(bin+byteOffset,bin+byteOffset+byteLength))
    assert.equal(mip.format,RGBA_BPTC_Format)
    assert.equal(mip.mipmaps.at(-1)!.width,1)
    assert.equal(mip.mipmaps.at(-1)!.height,1)
  }
})
