import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'

const entries = []
const base = 'https://dl.polyhaven.org/file/ph-assets/'
function material(id,creator,channels) {
  for(const channel of channels) {
    const name=id+'_'+channel+'_2k.jpg'
    entries.push({file:'surface/'+name, creator, source:'https://polyhaven.com/a/'+id, url:base+'Textures/jpg/2k/'+id+'/'+name})
  }
}
material('asphalt_track','Dimitrios Savva',['diff','nor_gl','rough'])
material('concrete','Rob Tuytel',['diff','nor_gl'])
const sky='the_sky_is_on_fire'
entries.push({file:'surface/sky.hdr',creator:'Greg Zaal',source:'https://polyhaven.com/a/'+sky,url:base+'HDRIs/hdr/2k/'+sky+'_2k.hdr'})
function sound(name,id,author='Chippy569',user=1277206) {
  entries.push({file:'sound/'+name+'.mp3',creator:author,source:'https://freesound.org/people/'+author+'/sounds/'+id+'/',url:'https://cdn.freesound.org/previews/'+Math.floor(id/1000)+'/'+id+'_'+user+'-hq.mp3'})
}
for (const [i,rpm] of [500,2500,6500].entries()) {
  sound('engine-'+rpm,162507+i*3)
  sound('exhaust-'+rpm,162506+i*3)
  sound('coast-'+rpm,162516+i*3)
  sound('lift-'+rpm,162515+i*3)
}
sound('wind',82267,'ra_gun',94000)
sound('road',390796,'mhad',7336549)
sound('skid',271337,'therisingorder',2196252)
sound('pass',538687,'colorsCrimsonTears',11785387)
sound('tunnel',724873,'djericmark',8772782)
const known=await readFile('assets/environment.json','utf8').then(JSON.parse,()=>[])
for (const dir of ['public/surface','public/sound','assets']) await mkdir(dir,{recursive:true})
for (let i=0;i<entries.length;i+=3) await Promise.all(entries.slice(i,i+3).map(async asset=>{
  const path='public/'+asset.file
  const bytes=await readFile(path).catch(async ()=>{
    const r=await fetch(asset.url)
    if (!r.ok) throw new Error(asset.url+' '+r.status)
    return Buffer.from(await r.arrayBuffer())
  })
  asset.license='CC0-1.0'
  asset.modifications=asset.file.endsWith('.hdr')?'Runtime horizon remapping and PMREM filtering.':asset.file.endsWith('.mp3')?'Public HQ MP3. Runtime trimming, looping and mixing.':'Runtime tiled PBR material.'
  asset.sha256=createHash('sha256').update(bytes).digest('hex')
  const original=known.find(x=>x.url===asset.url)
  if (original && asset.sha256!==original.sha256) throw new Error('Unexpected hash '+path)
  await writeFile(path,bytes)
  console.log(path,bytes.length)
}))
await writeFile('assets/environment.json',JSON.stringify(entries,null,2)+'\n')
