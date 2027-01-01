import {test} from 'node:test'
import assert from 'node:assert/strict'
import {specs} from './dynamics.ts'
import {EDGE,LANES} from './road.ts'
import {PAUSE_MOVES,showcaseShot,type CameraMount,type Showcase} from './showcase.ts'

type View=Showcase['from']
const mounts:Record<View,CameraMount>={
  cockpit:{x:.378,y:1.123,z:-.155,fov:64},
  chase:{x:0,y:2.65,z:-7.2,fov:59},
  hood:{x:.25,y:1.141,z:1.08,fov:66}
}
const close=(a:number,b:number)=>assert(Math.abs(a-b)<1e-8,`${a} vs ${b}`)
const home={portrait:false,front:true,detail:false}
const car={model:0,d:LANES[1]}
const frame=(from:View,progress:number,mount=mounts[from])=>
  showcaseShot(car,16/9,{...home,from,progress},mount)

test('all three moves leave the live mount and descend without any upward excursion',()=>{
  for(const {from,duration,reveal} of PAUSE_MOVES){
    assert.equal(duration,{cockpit:900,chase:850,hood:800}[from])
    assert(reveal>0 && reveal<=.3*duration)
    const mount=mounts[from],start=frame(from,0),end=frame(from,1)
    for(const key of ['x','y','z','fov'] as const)close(start[key],mount[key])
    close(start.handoff,0)
    close(start.offsetX,0)
    close(start.offsetY,0)
    assert(end.z>6 && end.y>=.55 && end.y<.9)
    close(end.aimX,0)
    close(end.aimZ,0)
    let previous=start
    for(let n=1;n<=120;n++){
      const c=frame(from,n/120)
      assert(c.y<=previous.y+1e-10 && c.y>=end.y)
      assert(Math.hypot(c.x-previous.x,c.y-previous.y,c.z-previous.z)<.23)
      assert(Math.abs(c.fov-previous.fov)<1)
      previous=c
    }
    const middle=frame(from,.5)
    assert((start.y-middle.y)/(start.y-end.y)>.63)
    assert(Math.abs(frame(from,.8).y-end.y)<.03)
    assert(Math.abs(frame(from,.999).z-end.z)<.001)
  }
})

test('chase drops on a quarter ellipse through the turn, starting at live yaw and speed FOV',()=>{
  const yaw=-.085
  const mount={x:7.2*Math.sin(yaw),y:2.65,z:-7.2*Math.cos(yaw),fov:65}
  const start=frame('chase',0,mount),end=frame('chase',1,mount)
  const angle=(c:typeof start)=>Math.atan2(c.x,-c.z)
  close(angle(start),yaw)
  close(start.fov,65)
  close((start.y-start.aimY)/7.2,(2.65-1.25)/12.2)
  let previous=yaw
  for(let i=1;i<=60;i++){
    const c=frame('chase',i/60,mount)
    assert(angle(c)>previous && angle(c)-previous<.08)
    const turn=(angle(c)-yaw)/(angle(end)-yaw)
    const drop=(start.y-c.y)/(start.y-end.y)
    close((1-turn)**2+drop**2,1)
    previous=angle(c)
  }
})

test('cockpit clears the door, hood tracks the fender, chase stays behind the tail',()=>{
  const cockpit=frame('cockpit',.2),hood=frame('hood',.2),chase=frame('chase',.2)
  assert(cockpit.x>1 && cockpit.z<.1)
  assert(hood.x>1 && hood.z>1)
  assert(chase.z<-6)
  assert(frame('hood',1).x>0 && frame('cockpit',1).x>0)
  for(const d of [EDGE[0]+1,EDGE[1]-1]){
    for(const {from} of PAUSE_MOVES){
      const c=showcaseShot({...car,d},16/9,{...home,from,progress:1})
      assert(d-c.x>EDGE[0] && d-c.x<EDGE[1])
    }
  }
})

test('bonnet camera stays on the exit side of the car all the way to the front quarter',()=>{
  for(const model of specs.keys())for(const d of [EDGE[0]+1,...LANES,EDGE[1]-1]){
    const at=(progress:number)=>showcaseShot({model,d},16/9,{...home,from:'hood',progress},mounts.hood)
    const side=Math.sign(at(.25).x)
    for(let i=30;i<=120;i++){
      const {x,z}=at(i/120)
      assert(x*side>specs[model].halfWidth && z>0)
      assert(d-x>EDGE[0] && d-x<EDGE[1])
    }
    const end=at(1)
    assert(side*end.x>specs[model].halfWidth*2 && end.z>specs[model].halfLength)
  }
})

test('each model fits the frame after pullback, between the panels at rest',()=>{
  for(const model of specs.keys())for(const aspect of [390/844,1,4/3,16/9,21/9]){
    const portrait=aspect<=1
    const {halfWidth,halfLength}=specs[model]
    for(const {from} of PAUSE_MOVES)for(const d of LANES){
      for(let i=from==='chase'?0:38;i<=60;i++){
        const c=showcaseShot({model,d},aspect,{from,portrait,front:true,detail:false,progress:i/60},mounts[from])
        const {x,z,offsetX,fov}=c
        const r=Math.hypot(x,z),halfPlane=Math.tan(fov*Math.PI/360)*aspect
        for(const dx of [-halfWidth,halfWidth])for(const dz of [-halfLength,halfLength]){
          const u=.5-offsetX+(dx*z-dz*x)/(r*r-dx*x-dz*z)/(2*halfPlane)
          assert(u>.02 && u<.98)
          if(!portrait && i===60)assert(u>.3 && u<.78)
        }
      }
    }
  }
})

test('all cars fit between the wider panels in Settings and Change Car',()=>{
  for(const model of specs.keys())for(const front of [true,false])for(const {from} of PAUSE_MOVES){
    const {halfWidth:w,halfLength:l}=specs[model]
    for(const detail of [false,true])for(const aspect of [390/844,1,4/3,16/9,21/9]){
      const portrait=aspect<=1,view={from,portrait,front,progress:1,detail:false}
      const p={...car,model}
      const normal=showcaseShot(p,aspect,view)
      const shot=showcaseShot(p,aspect,{...view,settings:!detail,detail})
      const {x,z,offsetX,fov}=shot
      if(detail)assert(Math.abs(x)>Math.abs(normal.x))
      else for(const key of ['x','y','z','aimX','aimY','aimZ'] as const)close(normal[key],shot[key])
      const r=Math.hypot(x,z),halfPlane=Math.tan(fov*Math.PI/360)*aspect
      for(const dx of [-w,w])for(const dz of [-l,l]){
        const u=.5-offsetX+(dx*z-dz*x)/(r*r-dx*x-dz*z)/(2*halfPlane)
        assert(portrait?u>.12 && u<.88:u>.25 && u<.56)
      }
    }
  }
})

test('the racing poster keeps the car in frame and clears the left controls from both sides',()=>{
  const poster={livery:'time',selection:0,reveal:1,view:'cockpit' as const}
  for(const model of specs.keys())for(const d of LANES)for(const {from} of PAUSE_MOVES){
    const {halfWidth:w,halfLength:l}=specs[model]
    for(const aspect of [1.05,4/3,16/9,21/9,32/9]){
      const car={model,d},shot={...home,from,poster,progress:1}
      const result=showcaseShot(car,aspect,shot)
      assert.deepEqual(result,showcaseShot(car,aspect,shot,mounts[from]))
      const {x,z,offsetX,fov}=result
      const r=Math.hypot(x,z),halfPlane=Math.tan(fov*Math.PI/360)*aspect
      const corners=[]
      for(const dx of [-w,w])for(const dz of [-l,l]){
        corners.push(.5-offsetX+(dx*z-dz*x)/(r*r-dx*x-dz*z)/(2*halfPlane))
      }
      assert(Math.max(...corners)<.99)
      assert(Math.min(...corners)>(x>0?.18:.33))
      const start=showcaseShot(car,aspect,{...shot,progress:0},mounts[from])
      close(start.offsetX,0)
      close(start.offsetY,0)
      close(start.fov,mounts[from].fov)
    }
  }
})

test('Play, instant front and submenu views settle without requiring a live driving camera',()=>{
  for(const {from} of PAUSE_MOVES)for(const detail of [true,false])for(const front of [true,false]){
    const shot={from,front,detail,portrait:false,progress:1}
    const cut=showcaseShot(car,16/9,shot)
    const settled=showcaseShot(car,16/9,shot,mounts[from])
    for(const key of ['x','y','z','aimX','aimY','aimZ','offsetX','offsetY','fov'] as const)close(cut[key],settled[key])
    assert(front?cut.z>0:cut.z<0)
    if(detail)assert(cut.offsetX>0)
  }
})
