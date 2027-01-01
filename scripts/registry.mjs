import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const load=async file=>JSON.parse(await readFile('./assets/'+file+'.json','utf8'))
const players=await load('players')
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
  ...players,
  ...await load('map'),
  ...await load('menu-art'),
  ...port.map(p=>({...p,file:p.file.replace('public/',''),modifications:'Used in the port texture atlas.'})),
  ...surface.map(({creator,...e})=>({...e,title:e.file.split('/')[1],author:creator,licenseUrl:cc0})),
  ...(await load('engine-sounds')).map(({cars,url,license,...e})=>({file:'sound/engines/'+cars[0]+'.mp3',...e,source:url,license,
    licenseUrl:license==='CC0 1.0'?cc0:'https://creativecommons.org/licenses/by/'+license.slice(6)+'/'})),
  ...['title','sans'].map((id,i)=>({file:'fonts/'+id+'.ttf',title:i?'Barlow SemiBold':'Barlow Condensed ExtraBold Italic',author:'The Barlow Project Authors',
    source:'https://github.com/jpt/barlow',url:'https://raw.githubusercontent.com/google/fonts/main/ofl/'+(i?'barlow/Barlow-SemiBold.ttf':'barlowcondensed/BarlowCondensed-ExtraBoldItalic.ttf'),
    license:'SIL OFL 1.1',licenseUrl:'/fonts/OFL-'+id+'.txt',modifications:'Original font file.'})),
  ...[['saira','saira','Saira','The Saira Project Authors','Saira%5Bwdth%2Cwght%5D.ttf'],['exo2-italic','exo2','Exo 2 Italic','The Exo 2 Project Authors','Exo2-Italic%5Bwght%5D.ttf'],['inter','inter','Inter','The Inter Project Authors','Inter%5Bopsz%2Cwght%5D.ttf']]
    .map(([id,family,title,author,file])=>({file:'fonts/dash-'+id+'.woff2',title,author,source:'https://github.com/google/fonts/tree/main/ofl/'+family,
      url:'https://raw.githubusercontent.com/google/fonts/main/ofl/'+family+'/'+file,license:'SIL OFL 1.1',licenseUrl:'/fonts/OFL-'+family+'.txt',
      modifications:'Reduced to basic Latin for the instrument displays.'})),
  {file:'meridian.jpg',title:'Pacific Expressway opening frame',author:'Sarvesh M with vehicle models credited above',source:players[0].source,license:'See individual model credits',modifications:'In-engine still of the starting scene. Uses the adapted vehicles and CC0 environment credited here.'},
  {file:'ignition.svg',title:'Loading screen brake assembly',author:'No Hesi project',source:'public/ignition.svg',license:'MIT',modifications:'Original vector illustration, lettering and separate rotor, caliper and hub layers.'},
  {file:'audio/menu/mechanics.ogg',title:'Menu sounds and engine revs',author:'No Hesi project with FiExhaust, LA VLOGS, Andreabarata, cz125cz125, editboy23, Mr.Alexandre, jerry.berumen, colorsCrimsonTears, mhad and therisingorder',source:'docs/menu-audio.md',license:'See individual CC BY 3.0, CC BY 4.0 and CC0 sources above',modifications:'28 stereo cues. Original synthesized switches and mechanical effects, pitch-shifted road and tire sounds and five pairs of revs remixed from the engine recordings credited above.'},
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
