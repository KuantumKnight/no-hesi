import assert from 'node:assert/strict'
import test from 'node:test'
import {bayWidth,fork,LENGTH,localMetres,road,ROUTES,TUNNEL} from './road.ts'
import {fixedRows,railBank,roadRows,sweep} from './roadMesh.ts'

test('both levels track every metre of the driven network and retain the same span ends',()=>{
  let near=0,far=0,original=0
  for(const [route,{from,to}] of [{from:0,to:LENGTH},...ROUTES].entries()){
    for(let start=from;start<to;start+=1200){
      const end=Math.min(to,start+1200)
      const {pavement,barriers}=roadRows(start,end,route)
      for(const rows of [pavement,barriers]){
        const coarse=rows.filter(p=>p.far)
        near+=rows.length
        if(route<=3)original+=rows.length
        far+=coarse.length
        for(const level of [rows,coarse]){
          const tolerance=level===rows?.008:.04
          assert.equal(level[0].s,start)
          assert.equal(level.at(-1)!.s,end)
          for(let j=1;j<level.length;j++){
            const a=level[j-1],b=level[j]
            assert(a.s<b.s && b.s-a.s<=16)
            for(let s=a.s+1;s<b.s;s++){
              const split=fork(s,route)
              if(rows===pavement && split && split.offset<16){
                const left=fork(a.s,route)!,right=fork(b.s,route)!
                assert(left && right && b.s-a.s<=4)
                const width=left.offset+(right.offset-left.offset)*(s-a.s)/(b.s-a.s)
                assert(Math.abs(split.offset-width)<.005)
              }
              for(const d of [route?0:-16.2,16.2+bayWidth(s,route)]){
                const p=road(s,d,route)
                const y=rows===pavement?p.y:road(s,0,route).y+d*railBank(s,route)
                const x0=a.x+d*a.dx,y0=a.y+d*a.dy,z0=a.z+d*a.dz
                const x=b.x+d*b.dx-x0,h=b.y+d*b.dy-y0,z=b.z+d*b.dz-z0
                const t=((p.x-x0)*x+(y-y0)*h+(p.z-z0)*z)/(x*x+h*h+z*z)
                const delta=Math.hypot(p.x-x0-t*x,y-y0-t*h,p.z-z0-t*z)
                assert(delta<=tolerance,`route ${route} at ${s} misses by ${delta} m`)
              }
            }
          }
        }
      }
    }
  }
  // A smooth road needs few rows even up close, which narrows the gap.
  // Preserve the original route budget. Tighter connectors and the street
  // junctions get at most 400 additional rows per actual kilometre.
  const added=ROUTES.slice(3).reduce((sum,r)=>sum+r.length,0)
  assert(original<17000,original+' on the original loop and branches')
  assert(far<near*.7 && near<17000+added*.4,near+' near, '+far+' far')
})

test('pavement vertices carry exact station and offset UVs, bank normals and tunnel mask',()=>{
  const [start,end]=TUNNEL
  const {pavement}=roadRows(start-20,end+20,0)
  const g=sweep(pavement,[()=>[[-15,0],[-5,0],[5,0],[15,0]]],'road')
  const {position,uv,place,normal}=g.attributes
  for(let i=0;i<position.count;i++){
    const d=uv.getX(i),s=uv.getY(i),p=road(s,d)
    assert.equal(s,pavement[i>>2].s)
    assert.equal(d,-15+10*(i%4))
    assert.equal(position.getX(i),Math.fround(p.x))
    assert.equal(position.getY(i),Math.fround(p.y))
    assert.equal(position.getZ(i),Math.fround(p.z))
    assert(normal.getY(i)>.99)
    if(s<=start-2 || s>=end+2)assert.equal(place.getY(i),0)
    if(s>=start+16 && s<=end-16)assert.equal(place.getY(i),1)
  }
  const span=6*3
  assert.equal(g.drawRange.count,(pavement.length-1)*span)
  assert.equal(g.index!.count-g.drawRange.count,(pavement.filter(p=>p.far).length-1)*span)
  assert.equal(fixedRows(start,end,0,4).at(-1)!.s,end)
})

test('guardrails follow the grade through the north-coast bend without oscillating',()=>{
  const {barriers}=roadRows(28800,LENGTH,0)
  const edge=barriers.filter(p=>p.s>=29065 && p.s<=29140).map(p=>p.y+16*p.dy)
  assert(edge.length>5)
  for(let i=1;i<edge.length;i++)assert(edge[i]<edge[i-1])
  const bend:[number,number]=[15.6,.5]
  const g=sweep(barriers,[()=>[[15.7,.4],bend,bend,[15.7,.6]]],'rail')
  assert.equal(g.drawRange.count,(barriers.length-1)*12)
  assert.equal(g.attributes.uv,undefined)
  assert.equal(g.attributes.wet,undefined)
  assert.equal(g.attributes.place,undefined)
})

test('branch surface history uses network station and route while paint follows measured distance',()=>{
  for(const [i,{from,to}] of ROUTES.entries()){
    const route=i+1,s=Math.floor((from+to)/2)
    const rows=fixedRows(s,s+4,route,2)
    const {uv,wet,place}=sweep(rows,[()=>[[1,0],[15,0]]],'road').attributes
    for(let j=0;j<rows.length;j++){
      assert.equal(uv.getY(2*j),Math.fround(localMetres(rows[j].s,route)))
      assert.equal(wet.getZ(2*j),rows[j].s)
      assert.equal(place.getW(2*j),route)
    }
  }
})

test('branch shoulders pin the outer rail and pavement to the parent road at every join',()=>{
  for(const [i,alt] of ROUTES.entries())for(const s of [alt.from,alt.to]){
    const main=roadRows(s-16,s+16,s===alt.from?alt.entry:alt.rejoin)
    const branch=roadRows(Math.max(alt.from,s-16),Math.min(alt.to,s+16),i+1)
    for(const key of ['pavement','barriers'] as const){
      const a=main[key].find(p=>p.s===s)!,b=branch[key].find(p=>p.s===s)!
      assert(a.far && b.far)
      assert.deepEqual([a.x,a.y,a.z,a.dx,a.dy,a.dz],[b.x,b.y,b.z,b.dx,b.dy,b.dz])
    }
  }
})
