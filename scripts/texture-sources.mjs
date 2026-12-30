// Fetch optional test variants separately. The runtime only needs public/.
import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const dir='.tools/textures'
await mkdir(dir,{recursive:true})
const slots={asphalt_track:['Diffuse','nor_gl','Rough'],concrete:['Diffuse','nor_gl']}
const manifest=[]
for(const [material,channels] of Object.entries(slots)){
  const response=await fetch('https://api.polyhaven.com/files/'+material,{headers:{'User-Agent':'Saltline/0.1 browser comparison'}})
  assert(response.ok)
  const files=await response.json()
  for(const channel of channels){
    for(const [size,format] of [['1k','jpg'],['2k','png'],['2k','jpg']]){
      const {url,md5,size:bytes}=files[channel][size][format]
      const name=url.split('/').pop()
      const path=(format==='jpg'&&size==='2k'?'public/surface/':dir+'/')+name
      const data=await readFile(path).catch(async e=>{
        if(e.code!=='ENOENT')throw e
        const src=await fetch(url)
        if(!src.ok)throw Error(src.status+' '+url)
        const data=Buffer.from(await src.arrayBuffer())
        assert.equal(data.length,bytes)
        await writeFile(path,data)
        return data
      })
      assert.equal(createHash('md5').update(data).digest('hex'),md5,name)
      manifest.push({material,channel,size,format,path,url,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex'),
        license:'CC0-1.0',source:'https://polyhaven.com/a/'+material,changes:'Original download for a local browser comparison.'})
      console.log(path,data.length)
    }
  }
}
await mkdir('artifacts',{recursive:true})
await writeFile('artifacts/texture-sources.json',JSON.stringify(manifest,null,2)+'\n')
