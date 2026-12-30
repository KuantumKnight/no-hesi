// Losslessly pack the car models in a production build. Files in public/ keep
// their original bytes, so registry hashes and the importers stay valid.
// Vertex and index data use EXT_meshopt_compression without quantization.
// PNG textures become lossless WebP. Every result is decoded and compared.
// Files that still shrink are gzipped whole. The loader checks for the header.
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {MeshoptDecoder,MeshoptEncoder} from 'meshoptimizer'
import {gunzipSync,gzipSync} from 'node:zlib'
import sharp from 'sharp'

const dir=join(process.argv[2]??'dist','cars'),cache='node_modules/.cache/no-hesi-cars',version='3'
const EXT='EXT_meshopt_compression'
await Promise.all([MeshoptEncoder.ready,MeshoptDecoder.ready])
await mkdir(cache,{recursive:true})

function read(file){
  const size=file.readUInt32LE(12)
  return {json:JSON.parse(file.subarray(20,20+size).toString()),bin:file.subarray(28+size,28+size+file.readUInt32LE(20+size))}
}

// Returns null unless the WebP decodes to exactly the same 8-bit pixels.
async function webp(png){
  const info=await sharp(png).metadata()
  if(info.depth!=='uchar')return null
  const out=await sharp(png).webp({lossless:true,exact:true,effort:4}).toBuffer()
  if(out.length>=png.length*.97)return null
  const pixels=data=>sharp(data).toColourspace('srgb').ensureAlpha().raw().toBuffer()
  const [a,b]=await Promise.all([pixels(png),pixels(out)])
  return a.equals(b)?out:null
}

async function pack(file){
  const {json,bin}=read(file)
  assert.equal(json.buffers.length,1)
  if(json.extensionsUsed?.includes(EXT))return file
  const uses=json.bufferViews.map(()=>[])
  for(const a of json.accessors){
    assert(!a.sparse)
    if(a.bufferView!==undefined)uses[a.bufferView].push(a)
  }
  const indices=new Set(json.meshes.flatMap(m=>m.primitives.map(p=>p.indices)).filter(i=>i!==undefined).map(i=>json.accessors[i]))
  assert(json.meshes.every(m=>m.primitives.every(p=>(p.mode??4)===4)))
  const width={5121:1,5123:2,5125:4,5126:4,5122:2,5120:1},items={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}
  const chunks=[]
  let offset=0,original=0
  const append=data=>{
    const at=offset
    chunks.push(data)
    offset+=data.length
    const pad=-offset&3
    if(pad){chunks.push(Buffer.alloc(pad));offset+=pad}
    return at
  }
  const textures=new Map()
  await Promise.all((json.images??[]).map(async (image,i)=>{
    if(image.mimeType!=='image/png' || image.bufferView===undefined)return
    const view=json.bufferViews[image.bufferView],at=view.byteOffset??0
    const out=await webp(bin.subarray(at,at+view.byteLength))
    if(out)textures.set(i,out)
  }))
  const replaced=new Map()
  for(const [i,out] of textures){
    const image=json.images[i]
    image.mimeType='image/webp'
    replaced.set(image.bufferView,out)
    for(const texture of json.textures)if(texture.source===i){
      delete texture.source
      texture.extensions={...texture.extensions,EXT_texture_webp:{source:i}}
    }
  }
  if(textures.size)for(const key of ['extensionsUsed','extensionsRequired'])json[key]=[...json[key]??[],'EXT_texture_webp']
  for(const [i,view] of json.bufferViews.entries()){
    const texture=replaced.get(i)
    if(texture){
      view.byteOffset=append(texture)
      view.byteLength=texture.length
      continue
    }
    const data=bin.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength),accessors=uses[i]
    const index=accessors.length>0 && accessors.every(a=>indices.has(a))
    const mixed=!index && accessors.some(a=>indices.has(a))
    const natural=accessors[0] && width[accessors[0].componentType]*items[accessors[0].type]
    const stride=index?natural:view.byteStride??(accessors.length===1?natural:0)
    // Each index accessor must begin and end on a whole triangle.
    const whole=index?stride>=2 && data.length%(stride*3)===0 && accessors.every(a=>a.count%3===0 && (a.byteOffset??0)%(stride*3)===0)
      :stride>0 && stride%4===0 && stride<=256 && data.length%stride===0
    let encoded
    if(accessors.length && !mixed && whole){
      const mode=index?'TRIANGLES':'ATTRIBUTES',count=data.length/stride
      encoded=Buffer.from(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(data),count,stride,mode))
      const check=new Uint8Array(data.length)
      MeshoptDecoder.decodeGltfBuffer(check,count,stride,encoded,mode)
      if(index){
        // The codec may rotate a triangle's corners. Winding and order remain.
        const type=stride===2?Uint16Array:Uint32Array
        const a=new type(new Uint8Array(data).buffer),b=new type(check.buffer)
        for(let t=0;t<a.length;t+=3){
          const turn=[0,1,2].some(r=>[0,1,2].every(k=>a[t+k]===b[t+(k+r)%3]))
          assert(turn,'Triangle changed')
        }
      }else assert.equal(Buffer.compare(data,Buffer.from(check)),0,'Vertex data changed')
      if(encoded.length<data.length*.95){
        view.extensions={...view.extensions,[EXT]:{buffer:0,byteOffset:append(encoded),byteLength:encoded.length,byteStride:stride,count,mode}}
        view.buffer=1
        view.byteOffset=original
        original+=data.length+(-data.length&3)
        continue
      }
    }
    view.byteOffset=append(data)
  }
  json.buffers=[{byteLength:offset}]
  if(original){
    json.buffers.push({byteLength:original,extensions:{[EXT]:{fallback:true}}})
    for(const key of ['extensionsUsed','extensionsRequired'])json[key]=[...json[key]??[],EXT]
  }
  let text=Buffer.from(JSON.stringify(json))
  text=Buffer.concat([text,Buffer.alloc(-text.length&3,32)])
  const head=Buffer.alloc(20),mid=Buffer.alloc(8)
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+text.length+offset,8)
  head.writeUInt32LE(text.length,12);head.write('JSON',16)
  mid.writeUInt32LE(offset);mid.write('BIN\0',4)
  return Buffer.concat([head,text,mid,...chunks])
}

function squeeze(glb){
  const out=gzipSync(glb,{level:9})
  if(out.length>glb.length*.92)return glb
  assert(gunzipSync(out).equals(glb))
  return out
}

let before=0,after=0
const queue=(await readdir(dir)).filter(f=>f.endsWith('.glb'))
async function worker(){
  for(let name;(name=queue.shift());){
    const source=await readFile(join(dir,name))
    const key=join(cache,createHash('sha256').update(version).update(source).digest('hex')+'.glb')
    const packed=existsSync(key)?await readFile(key):squeeze(await pack(source))
    if(!existsSync(key))await writeFile(key,packed)
    const smaller=packed.length<source.length?packed:source
    await writeFile(join(dir,name),smaller)
    before+=source.length
    after+=smaller.length
    if(source.length>4e6)console.log(name.padEnd(22),(source.length/1e6).toFixed(1)+' → '+(smaller.length/1e6).toFixed(1)+' MB')
  }
}
// Two at a time keeps memory use modest on a laptop.
await Promise.all([worker(),worker()])
console.log('Cars '+(before/1e6).toFixed(1)+' → '+(after/1e6).toFixed(1)+' MB')
