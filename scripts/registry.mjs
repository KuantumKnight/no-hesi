import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const load=async file=>JSON.parse(await readFile('./assets/'+file+'.json','utf8'))
const cars=await load('cars')
const port=await load('port')
const surface=await load('environment')
const cc0='https://creativecommons.org/publicdomain/zero/1.0/'
const catalog=[
  ...await load('local-pack'),
  await load('flat-six'),
  await load('flat-six-lite'),
  ...await load('block-textures'),
  await load('horizon'),
  ...await load('commuters'),
  ...cars.map(c=>({file:'cars/'+c.url.split('/').pop(),title:c.title,author:c.author,source:c.source,url:c.url,license:c.license,licenseUrl:c.licenseUrl,modifications:c.changes,sourceSha256:c.sha256})),
  ...port.map(p=>({...p,file:p.file.replace('public/',''),modifications:'Used in the port texture atlas.'})),
  ...surface.map(({creator,...e})=>({...e,title:e.file.split('/')[1],author:creator,licenseUrl:cc0})),
  ...['title','sans'].map((id,i)=>({file:'fonts/'+id+'.ttf',title:i?'Barlow SemiBold':'Barlow Condensed ExtraBold Italic',author:'The Barlow Project Authors',
    source:'https://github.com/jpt/barlow',url:'https://raw.githubusercontent.com/google/fonts/main/ofl/'+(i?'barlow/Barlow-SemiBold.ttf':'barlowcondensed/BarlowCondensed-ExtraBoldItalic.ttf'),
    license:'SIL OFL 1.1',licenseUrl:'/fonts/OFL-'+id+'.txt',modifications:'Original font file.'})),
  {file:'north-quay.jpg',title:'North Quay opening frame',author:'Sarvesh M with vehicle models by vinish.dev',source:'https://vinish.dev/free-3d-models/',license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',modifications:'In-engine still of the starting scene used during shader compilation. Uses the adapted vehicles and CC0 environment credited here.'},
  {file:'rail-bridge.glb',title:'Port Meridian rail truss',author:'Sarvesh M',source:'assets/rail-bridge.sculta',license:'MIT',modifications:'Designed in metres and exported with Sculta v0.4.7.'},
  {file:'ventilation.glb',title:'Tunnel jet fan',author:'Sarvesh M',source:'assets/ventilation.sculta',license:'MIT',modifications:'Designed in metres and exported with Sculta v0.4.7.'},
  {file:'davit.glb',title:'Median luminaire',author:'Sarvesh M',source:'assets/double-davit.sculta',license:'MIT',modifications:'Designed in metres and exported with Sculta v0.4.7.'}
]
for(const item of catalog) {
  const sum=createHash('sha256').update(await readFile('public/'+item.file)).digest('hex')
  if(item.sha256)assert.equal(sum,item.sha256,item.file)
  item.sha256=sum
}
await writeFile('assets/registry.json',JSON.stringify(catalog,null,2)+'\n')
const escape=t=>t.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const rows=catalog.map(a=>{
  const title=a.source.startsWith('https:')?'<a href="'+escape(a.source)+'">'+escape(a.title)+'</a>':escape(a.title)
  const license=a.licenseUrl?'<a href="'+escape(a.licenseUrl)+'">'+a.license+'</a>':a.license
  return '<article><h2>'+title+'</h2><p>'+escape(a.author)+' · '+license+'</p><p>'+escape(a.modifications)+'</p></article>'
})
const engine=await readFile('node_modules/three/LICENSE','utf8')
await writeFile('public/credits.html',`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>No Hesi · Asset credits</title>
<style>@font-face{font-family:Barlow;src:url(/fonts/sans.ttf)}
body{background:#0c131c;color:#dbe3e7;max-width:980px;padding:4vw;margin:auto;font:17px/1.45 Barlow,Arial}
a{color:#ff916a}h1{font-size:42px}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:26px}
article{border-top:1px solid #354251;overflow-wrap:anywhere}h2{font-size:20px;margin-bottom:0}p{margin:.4em 0}pre{white-space:pre-wrap;font-size:13px}</style></head>
<body><a href="/">← No Hesi</a><h1>Asset credits</h1><section>${rows.join('\n')}</section>
<h2>Three.js</h2><pre>${escape(engine)}</pre></body></html>\n`)
console.log(catalog.length+' licensed or original assets verified.')
