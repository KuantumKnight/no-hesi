import test from 'node:test'
import assert from 'node:assert/strict'
import {apart,BRIDGES,distance,districtName,EDGE,follow,fork,LANES,LENGTH,noses,rightEdge,road,ROUTES,STARTS,transfer,TUNNEL} from './road.ts'
import {forEachLocalLamp,lampInstalled,outdoorLampStations} from './roadLights.ts'

const metres=(a:{x:number,y:number,z:number},b:{x:number,y:number,z:number})=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)

test('the loop is 30 km, closes on itself and stays fast enough to drive flat out',()=>{
  let length=0
  for(let s=0;s<LENGTH;s+=10)length+=metres(road(s),road(s+10))
  assert(Math.abs(length-LENGTH)<60)
  assert(metres(road(LENGTH-1e-6,11),road(0,11))<.01)
  for(let s=0;s<LENGTH;s+=7){
    const p=road(s)
    assert(Math.abs(p.curvature)<1/600 && Math.abs(p.grade)<.05 && Math.abs(p.scale-1)<.01)
  }
})

test('every branch leaves and rejoins the loop without a step, a kink or a jump in height',()=>{
  for(const [i,alt] of ROUTES.entries()){
    const route=i+1
    assert(metres(road(alt.from,7),road(alt.from,7,route))<.05)
    assert(metres(road(alt.to,7),road(alt.to,7,route))<.05)
    let last=road(alt.from,0,route)
    for(let s=alt.from+1;s<=alt.to;s++){
      const p=road(s,0,route)
      assert(Number.isFinite(p.x+p.y+p.z+p.yaw+p.curvature))
      assert(metres(p,last)<1.75 && Math.abs(p.yaw-last.yaw)<.02 && Math.abs(p.y-last.y)<.2)
      assert(Math.abs(p.curvature)<1/220)
      last=p
    }
    // While both share pavement, the same spot has one position on either road.
    for(let s=alt.from;s<noses[i].exit;s+=20){
      const {offset}=fork(s)!
      const a=road(s,offset+6),b=road(s,6,route)
      assert(Math.abs(a.y-b.y)<.09 && metres(a,b)<1.3)
    }
  }
})

test('both roads lie flush on each other wherever they share pavement',()=>{
  for(const [i,{from,to}] of ROUTES.entries())for(let k=0;k<200;k++)for(const s of [from+k,to-k]){
    if(fork(s)!.offset>14.7)break
    for(const d of [3.7,7.3,11]){
      const here=road(s,d,i+1),at=transfer({s,d,yaw:0},i+1,0)
      assert(Math.abs(here.y-road(at.s,at.d).y)<.003,'step of '+(here.y-road(at.s,at.d).y)+' at '+s)
    }
  }
})

test('no road has a washboard or a kink, on any lane',()=>{
  for(let route=0;route<=ROUTES.length;route++){
    const {from,to}=route?ROUTES[route-1]:{from:0,to:LENGTH}
    for(let s=from+3;s<to-3;s++)for(const d of [3.7,11]){
      const change=road(s+1,d,route).y-2*road(s,d,route).y+road(s-1,d,route).y
      assert(Math.abs(change)<.005,'bump of '+change+' at '+s+' on '+route)
    }
  }
})

test('keeping right at an exit takes the branch and staying in lane does not',()=>{
  for(const [i,{exit,merge}] of noses.entries()){
    assert.equal(rightEdge(exit-1)>EDGE[1]+13,true)
    assert.equal(follow(exit+1,LANES[1],0).route,0)
    const {d,route}=follow(exit+1,fork(exit+1)!.offset+LANES[0],0)
    assert.equal(route,i+1)
    assert(Math.abs(d-LANES[0])<1e-9)
    // At the far end the branch hands back to the loop at the same place.
    const back=follow(merge+1,LANES[1],i+1)
    assert.equal(back.route,0)
    assert.equal(follow(ROUTES[i].to+500,LANES[1],i+1).route,0)
  }
})

test('changing road keeps the car exactly where it is, pointing the same way',()=>{
  for(const [i,{exit,merge}] of noses.entries())for(const [s,d,from,to] of [[exit+1,19,0,i+1],[merge+1,7.3,i+1,0]]){
    const car={s,d,yaw:.05},moved=transfer(car,from,to)
    const a=road(s,d,from),b=road(moved.s,moved.d,to)
    assert(Math.hypot(a.x-b.x,a.z-b.z)<.01 && Math.abs(a.y-b.y)<.1)
    assert(Math.abs((a.yaw+car.yaw)-(b.yaw+moved.yaw))<1e-3)
    const back=transfer(moved,to,from)
    assert(Math.abs(back.s-s)<.02 && Math.abs(back.d-d)<.02)
  }
})

test('cars on different roads only meet beside an exit or a merge',()=>{
  const {from,to}=ROUTES[2],a={d:7.3,route:0},b={d:7.3,route:3}
  assert.equal(apart(from,a,b),0)
  assert(apart(noses[2].exit,a,b)>14)
  assert.equal(apart((from+to)/2,a,b),Infinity)
  assert.equal(apart((from+to)/2,b,{...b,d:11}),11-7.3)
})

test('starting places are on open road, and names, snow and shelter follow the route',()=>{
  for(const {s,route} of STARTS){
    assert.equal(fork(s),null)
    assert.equal(follow(s,LANES[1],route).route,route)
  }
  assert.equal(districtName(23200,3),'Alpine Pass')
  assert.notEqual(districtName(23200),'Alpine Pass')
  assert(road(23200,0,3).snow===1 && road(23200).snow===0)
  assert(road(23200,0,3).y>350)
  assert.equal(road((TUNNEL[0]+TUNNEL[1])/2).wet,0)
  for(const {from,to} of BRIDGES)for(let s=from;s<to;s+=50)assert(road(s).y>45)
})

test('lamps skip the tunnel and hand over smoothly between fixtures',()=>{
  assert(outdoorLampStations.length>500)
  assert(!outdoorLampStations.some(s=>s>TUNNEL[0] && s<TUNNEL[1]))
  assert(lampInstalled(outdoorLampStations[3],false) && !lampInstalled(TUNNEL[0]+100,false))
  for(let s=0;s<LENGTH;s+=33){
    let total=0
    forEachLocalLamp(s,(_slot,at,_inside,gain)=>{
      total+=gain
      assert(gain===0 || Math.abs(distance(at,s))<120)
    })
    assert(total>.9)
  }
})
