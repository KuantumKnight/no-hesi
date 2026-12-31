// Export road samples and sun directions for scripts/terrain.py.
import {mkdirSync,writeFileSync} from 'node:fs'
import {BRIDGES,CROSSINGS,LENGTH,road,ROUTES,station,TUNNEL} from '../src/road.ts'
import {SUNS} from '../src/suns.ts'
const within=(s,[a,b])=>s>a&&s<b
const row=(s,d,route,kind)=>{const p=road(s,d,route);return [-p.x,p.z,p.y,kind].map(v=>+v.toFixed(2))}
const loop=[]
for(let s=0;s<LENGTH;s+=6)loop.push(row(s,0,0,BRIDGES.some(b=>within(s,[b.from,b.to]))?1:within(s,[TUNNEL[0]+14,TUNNEL[1]-14])?2:
  within(s,[CROSSINGS[0]-260,CROSSINGS.at(-1)+260])?3:0))
const paths={loop}
for(const [i,a] of ROUTES.entries()){
  const rows=[]
  for(let s=a.from+90;s<a.to-90;s+=5)rows.push(row(s,8.2,i+1,a.name==='Harbor Front'&&within(s,[station('city')+650,station('industrial')+100])?4:0))
  paths['branch'+(i+1)]=rows
}
mkdirSync('artifacts',{recursive:true})
// Shoulder heights include banking and the narrow ends of each merge.
const edges=[]
for(const [route,{from,to}] of [{from:0,to:LENGTH},...ROUTES].entries()){
  for(let s=from;s<to;s++){
    if(!route && within(s,TUNNEL))continue
    for(const d of [route ? .35:-15.65,15.65])edges.push(row(s,d,route,0).slice(0,3))
  }
}
writeFileSync('artifacts/edges.json',JSON.stringify(edges))
writeFileSync('artifacts/paths.json',JSON.stringify(paths))
writeFileSync('artifacts/suns.json',JSON.stringify(Object.fromEntries(Object.entries(SUNS).map(([k,v])=>[k,[-v[0],v[2],v[1]]]))))
console.log(Object.entries(paths).map(([k,v])=>k+' '+v.length).join(', '))
