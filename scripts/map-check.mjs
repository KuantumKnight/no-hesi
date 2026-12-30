// Print the layout's key numbers and draw a plan of it for review.
import {writeFileSync,mkdirSync} from 'node:fs'
import * as R from '../src/road.ts'
const {road,LENGTH,ROUTES}=R
const scan=(from,to,route)=>{let r=1e9,at=0,g=0,lo=1e9,hi=0;for(let s=from;s<to;s+=5){const p=road(s,0,route);if(Math.abs(1/p.curvature)<r){r=Math.abs(1/p.curvature);at=s}g=Math.max(g,Math.abs(p.grade));lo=Math.min(lo,p.scale);hi=Math.max(hi,p.scale)}return `tightest ${r.toFixed(0)} m at ${at}, steepest ${(g*100).toFixed(1)}%, scale ${lo.toFixed(2)}-${hi.toFixed(2)}`}
console.log('world scale',R.WORLD_SCALE.toFixed(3),'| loop',scan(0,LENGTH,0))
for(const [i,a] of ROUTES.entries())console.log(a.name,a.from,a.to,'real',a.length.toFixed(0),'m',scan(a.from+5,a.to-5,i+1))
console.log('tunnel',R.TUNNEL,'bridges',R.BRIDGES.map(b=>[b.from,b.to,b.to-b.from].join('-')),'crossings',R.CROSSINGS.join())
let close=1e9,where;for(let a=0;a<LENGTH;a+=40)for(let b=a+900;b<LENGTH-(a<900?900-a:0);b+=40){const p=road(a),q=road(b),d=Math.hypot(p.x-q.x,p.z-q.z);if(d<close){close=d;where=[a,b]}}console.log('closest approach of the loop to itself',close.toFixed(0),where.join())
let gap=[];for(const [i,a] of ROUTES.entries()){let m=1e9,w=0;for(let s=a.from+500;s<a.to-500;s+=30)for(let t=0;t<LENGTH;t+=60){const p=road(s,0,i+1),q=road(t),d=Math.hypot(p.x-q.x,p.z-q.z);if(d<m){m=d;w=[s,t]}}gap.push(a.name+' '+m.toFixed(0)+' m at '+w)}console.log(gap.join(' | '))
const pt=(s,r)=>{const p=road(s,0,r);return (-p.x/10+700).toFixed(1)+','+(-p.z/10+650).toFixed(1)}
let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 1250"><rect width="1400" height="1250" fill="#bcd"/>'
const line=(a,b,r,c)=>{const q=[];for(let s=a;s<=b;s+=20)q.push(pt(s,r));svg+=`<polyline points="${q.join(' ')}" fill="none" stroke="${c}" stroke-width="5"/>`}
line(0,LENGTH,0,'#222');ROUTES.forEach((a,i)=>line(a.from,a.to,i+1,'#d50'));for(const b of R.BRIDGES)line(b.from,b.to,0,'#09f');line(...R.TUNNEL,0,'#a0a')
for(let s=0;s<LENGTH;s+=2000)svg+=`<text x="${pt(s,0).split(',')[0]}" y="${pt(s,0).split(',')[1]}" font-size="22">${s/1000}k</text>`
mkdirSync('artifacts',{recursive:true});writeFileSync('artifacts/plan.svg',svg+'</svg>')
