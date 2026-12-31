// Pack the CC0 sources into the few textures the game loads.
import sharp from 'sharp'
import {copyFile,mkdir,writeFile} from 'node:fs/promises'
const src='.tools/polyhaven/',out='public/map/'
await mkdir(out,{recursive:true})
// One strip per map. Layers: grass, forest floor, cliff, scree, snow, sand.
const layers=['grass_ground','forest_floor','rock_face_03','aerial_rocks_02','snow_02','coast_sand_01'],size=1024
const raw=(file,gray)=>{let i=sharp(file).resize(size,size);if(gray)i=i.grayscale();return i.removeAlpha().raw().toBuffer({resolveWithObject:true})}
const color=Buffer.alloc(size*size*layers.length*3),detail=Buffer.alloc(color.length)
for(const [k,id] of layers.entries()){
  const [d,n,r]=await Promise.all([raw(src+id+'_diff.jpg'),raw(src+id+'_nor.jpg'),raw(src+id+'_rough.jpg',true)])
  const at=k*size*size*3,rc=r.info.channels
  d.data.copy(color,at)
  for(let i=0;i<size*size;i++){detail[at+i*3]=n.data[i*3];detail[at+i*3+1]=n.data[i*3+1];detail[at+i*3+2]=r.data[i*rc]}
}
const strip={raw:{width:size,height:size*layers.length,channels:3}}
await sharp(color,strip).webp({quality:86}).toFile(out+'ground-color.webp')
await sharp(detail,strip).webp({quality:90}).toFile(out+'ground-detail.webp')
// Building skins. Layers: brick, plaster, concrete, ribbed steel, paving, roof tiles.
const skins=['factory_brick','plastered_wall_04','concrete_wall_008','corrugated_iron_02','concrete_pavement','roof_07'],side=512
const face=(file,gray)=>{let i=sharp(file).resize(side,side);if(gray)i=i.grayscale();return i.removeAlpha().raw().toBuffer({resolveWithObject:true})}
const skin=Buffer.alloc(side*side*skins.length*3),skinDetail=Buffer.alloc(skin.length)
for(const [k,id] of skins.entries()){
  const [d,n,r]=await Promise.all([face(src+id+'_diff.jpg'),face(src+id+'_nor.jpg'),face(src+id+'_rough.jpg',true)]),at=k*side*side*3,rc=r.info.channels
  d.data.copy(skin,at)
  for(let i=0;i<side*side;i++){skinDetail[at+i*3]=n.data[i*3];skinDetail[at+i*3+1]=n.data[i*3+1];skinDetail[at+i*3+2]=r.data[i*rc]}
}
const wall={raw:{width:side,height:side*skins.length,channels:3}}
await sharp(skin,wall).webp({quality:88}).toFile(out+'wall-color.webp')
await sharp(skinDetail,wall).webp({quality:90}).toFile(out+'wall-detail.webp')
for(const [name,id] of [['day','kloofendal_48d_partly_cloudy_puresky'],['sunset','qwantani_sunset_puresky'],['night','qwantani_night_puresky']])
  await copyFile(src+id+'.hdr',out+'sky-'+name+'.hdr')
// Tiling ocean normals from a sum of directional waves with whole periods.
const n=512,h=new Float64Array(n*n)
let seed=9
const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32}
for(let w=0;w<150;w++){
  const k=2+Math.floor(rand()**1.7*46),a=(rand()-.5)*2.3+.5,kx=Math.round(k*Math.cos(a)),ky=Math.round(k*Math.sin(a)),p=rand()*6.283,amp=1/(1+Math.hypot(kx,ky))**1.35
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const v=Math.sin((kx*x+ky*y)*2*Math.PI/n+p);h[y*n+x]+=amp*(1-Math.abs(v))**1.5}
}
const px=Buffer.alloc(n*n*3)
for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const at=(i,j)=>h[((j+n)%n)*n+(i+n)%n],dx=(at(x+1,y)-at(x-1,y))*2.6,dy=(at(x,y+1)-at(x,y-1))*2.6,l=Math.hypot(dx,dy,1)
  px.set([(-dx/l*.5+.5)*255,(-dy/l*.5+.5)*255,(1/l*.5+.5)*255],(y*n+x)*3)
}
await sharp(px,{raw:{width:n,height:n,channels:3}}).webp({quality:92}).toFile(out+'waves.webp')
console.log('textures ready')
