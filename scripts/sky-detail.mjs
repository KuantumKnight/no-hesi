// Bake the visible sky separately from the radiance map used by PMREM.
// Run with the optional offline sharp package, from the project root.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {FloatType} from 'three'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'

await mkdir('.tools/skies',{recursive:true})
for(const [name,slug,hash] of [
  ['day','kloofendal_48d_partly_cloudy_puresky','3061c00a16ecae748e84fd6c44c04804f539c118bb66325db858bad87b11bf88'],
  ['sunset','qwantani_sunset_puresky','10ac5a0327925511e17fb0b6d903899265ffbb2b4a5ebdc9c66abec38778eddb']
]){
  const path='.tools/skies/'+slug+'.hdr'
  const bytes=await readFile(path).catch(async e=>{
    if(e.code!=='ENOENT')throw e
    const req=await fetch('https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/'+slug+'_4k.hdr')
    if(!req.ok)throw Error(req.statusText)
    const b=Buffer.from(await req.arrayBuffer())
    assert.equal(createHash('sha256').update(b).digest('hex'),hash)
    await writeFile(path,b)
    return b
  })
  assert.equal(createHash('sha256').update(bytes).digest('hex'),hash)
  const {data,width,height}=new HDRLoader().setDataType(FloatType)
    .parse(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))
  assert.deepEqual([width,height],[4096,2048])
  // Keep the top 112.5 degrees. Water and land hide the nadir. Same
  // radiance cap as the lighting map, with more precision near black.
  const rows=height*5/8,rgb=Buffer.alloc(width*rows*3),gain=255/Math.log2(89)
  for(let i=0;i<width*rows;i++)for(let k=0;k<3;k++){
    rgb[i*3+k]=Math.round(gain*Math.log2(1+4*Math.min(22,data[i*4+k])))
  }
  const result=await sharp(rgb,{raw:{width,height:rows,channels:3}})
    .webp({lossless:true,effort:5}).toFile('public/map/sky-'+name+'.webp')
  console.log(name,result.size)
}
