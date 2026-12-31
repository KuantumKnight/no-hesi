import test from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,Group,Mesh,MeshStandardMaterial} from 'three/webgpu'
import {advance,newCar,specs} from './dynamics.ts'
import {createSim,slipstream} from './sim.ts'
import {distance,LANES,LENGTH,road} from './road.ts'
import {createRoadFeel,roadHeight} from './roadFeel.ts'
import {bakeParts,mergeParts} from './mergeParts.ts'

const flat={...road(0),curvature:0,grade:0,bank:0,wet:0}
const coast={throttle:0,brake:0,steer:0,handbrake:false,analog:false}
const gas={...coast,throttle:1}
const manual={...coast,manual:true}

test('engine braking is stronger in a lower gear at the same road speed',()=>{
  for(const model of specs.keys()){
    const lost=[2,3,4].map(gear=>{
      const car=newCar(0,7.3,22,model)
      car.pose.gear=gear
      for(let i=0;i<120;i++)advance(car,manual,flat)
      assert.equal(car.pose.gear,gear)
      return 22-car.pose.speed
    })
    assert(lost[0]>lost[1]*1.15 && lost[1]>lost[2]*1.05)
    assert(lost[0]<4,'Lifting off must not feel like braking')
  }
})

test('manual shifts move one gear per request, refuse a money shift and bounce on the limiter',()=>{
  for(const [model,spec] of specs.entries()){
    const car=newCar(0,7.3,30,model)
    car.pose.gear=4
    advance(car,{...manual,shift:1},flat)
    assert.equal(car.pose.gear,5)
    for(let i=0;i<60;i++)advance(car,manual,flat)
    assert.equal(car.pose.gear,5)
    for(let i=0;i<8;i++)advance(car,{...manual,shift:-1},flat)
    const {gear}=car.pose
    assert(gear>=1 && car.pose.speed*spec.GEARS[gear]*spec.RPM<spec.limit)

    const held=newCar(0,7.3,8,model)
    held.pose.gear=1
    const revs:number[]=[]
    for(let i=0;i<900;i++){
      advance(held,{...gas,manual:true},flat)
      if(i>600)revs.push(held.pose.rpm)
    }
    assert.equal(held.pose.gear,1)
    const high=Math.max(...revs),low=Math.min(...revs)
    assert(high<=spec.limit+100 && high>spec.limit-200)
    assert(high-low>120,'Expected a limiter bounce')
  }
})

test('a missing manual flag keeps the automatic, and shift requests do nothing there',()=>{
  const plain=newCar(0,7.3,20),pressed=newCar(0,7.3,20)
  for(let i=0;i<400;i++){
    advance(plain,gas,flat)
    advance(pressed,{...gas,manual:false,shift:1},flat)
  }
  assert.deepEqual(plain,pressed)
  assert(plain.pose.gear>1)
})

test('manual input replays exactly from a snapshot and old saves gain the new state',()=>{
  const sim=createSim(43)
  const play=()=>{
    for(let i=0;i<240;i++)sim.step({...gas,manual:true,shift:i%70===0?1:0,steer:i>100&&i<140?1:0,tick:sim.tick+1})
    return sim.snapshot()
  }
  const start=JSON.stringify(sim.snapshot())
  const first=play()
  sim.restore(JSON.parse(start))
  assert.deepEqual(play(),first)
  const old=JSON.parse(start)
  for(const key of ['limiter','turn','yawGoal'])delete old.car[key]
  for(const wheel of old.car.wheels)delete wheel.angle
  sim.restore(old)
  assert.deepEqual(play(),first)
})

test('a key press moves the car sideways at once and clears a lane in under a second',()=>{
  for(const model of specs.keys())for(const kmh of [110,150,220]){
    const car=newCar(0,0,kmh/3.6,model)
    const input={...coast,throttle:.25,steer:1,laneChangeSensitivity:1.75}
    for(let i=0;i<36;i++)advance(car,input,{...flat,wet:.55})
    assert(car.pose.d>.2,'Slow initial response')
    for(let i=36;i<116;i++)advance(car,input,{...flat,wet:.55})
    assert(car.pose.d>3.4,'Slow lane change')
    // Reversing the key has to swing the nose back just as promptly.
    const turning=Math.sign(car.spin)
    for(let i=0;i<18;i++)advance(car,{...input,steer:-1},{...flat,wet:.55})
    assert(Math.sign(car.spin)===-turning)
  }
})

test('the wake is strongest close behind, fades to the side and raises top-end acceleration',()=>{
  const sim=createSim(43),scene=sim.snapshot()
  const p=newCar(1000,LANES[1],60).pose
  const van={...scene.cars[0],dir:1,model:3,lane:1,s:1012,d:LANES[1],speed:58}
  const near=slipstream(p,[van]),far=slipstream(p,[{...van,s:1035}])
  assert(near>.6 && far>0 && far<near)
  assert.equal(slipstream(p,[{...van,d:LANES[2]}]),0)
  assert.equal(slipstream(p,[{...van,s:985}]),0)
  assert.equal(slipstream(p,[{...van,dir:-1}]),0)
  assert(slipstream({...p,s:LENGTH-6},[{...van,s:6}])>.6)
  const clean=newCar(0,7.3,60),towed=newCar(0,7.3,60)
  for(let i=0;i<240;i++){advance(clean,gas,flat);advance(towed,gas,flat,near)}
  assert(towed.pose.speed>clean.pose.speed+.3)
})

test('the road surface is continuous at the seam and body motion stays small, finite and resets on a jump',()=>{
  assert(Math.abs(roadHeight(0,7.3)-roadHeight(LENGTH,7.3))<1e-9)
  for(const hz of [30,60,144])for(const speed of [15,40,72]){
    const feel=createRoadFeel()
    let peak=0,s=LENGTH-300
    for(let i=0;i<hz*20;i++){
      s=(s+speed/hz)%LENGTH
      const {heave,pitch}=feel.update(s,7.3,1/hz,1.4,2.8)
      assert(Number.isFinite(heave+pitch))
      peak=Math.max(peak,Math.abs(heave))
      // The driver's eye must stay inside the cockpit culling margin.
      assert(Math.abs(heave)<.02 && Math.abs(pitch)<.02)
    }
    assert(peak>.0008)
    assert.deepEqual({...feel.update(s+500,7.3,1/hz,1.4,2.8)},{heave:0,pitch:0})
  }
})

test('merging joins only matching opaque siblings and keeps every triangle',()=>{
  const paint=new MeshStandardMaterial(),glass=new MeshStandardMaterial({transparent:true})
  const root=new Group(),body=new Group(),wheel=new Group()
  root.add(body,wheel)
  const moved=new Mesh(new BoxGeometry(),paint)
  moved.position.x=1
  body.add(new Mesh(new BoxGeometry(),paint),new Mesh(new BoxGeometry(),paint),moved,
    new Mesh(new BoxGeometry(),glass),new Mesh(new BoxGeometry(),glass))
  wheel.add(new Mesh(new BoxGeometry(),paint))
  for(const group of [body,wheel])for(const mesh of group.children as Mesh[])mesh.geometry.clearGroups()
  const triangles=()=>{
    let n=0
    root.traverse(node=>{if(node instanceof Mesh)n+=node.geometry.index!.count/3})
    return n
  }
  const before=triangles()
  assert.equal(mergeParts(root),1)
  assert.equal(triangles(),before)
  assert.equal(body.children.length,4)
  assert.equal(wheel.children.length,1)
})

test('baked props keep world positions with one geometry per finish',()=>{
  const steel=new MeshStandardMaterial(),glow=new MeshStandardMaterial(),root=new Group()
  const add=(mat:MeshStandardMaterial,x:number)=>{
    const mesh=new Mesh(new BoxGeometry(),mat)
    mesh.position.x=x
    root.add(mesh)
  }
  add(steel,-4);add(steel,6);add(glow,1)
  const parts=bakeParts(root)
  assert.equal(parts.length,2)
  const {geometry}=parts.find(p=>p.material===steel)!
  geometry.computeBoundingBox()
  assert.deepEqual([geometry.boundingBox!.min.x,geometry.boundingBox!.max.x],[-4.5,6.5])
  assert.equal(geometry.index!.count,72)
})

test('a held key turns steadily, and the wheel neither unwinds early nor whips past center',()=>{
  const damp={...flat,wet:.55}
  for(const model of specs.keys())for(const kmh of [85,150])for(const sign of [-1,1]){
    const input={...coast,throttle:.25,laneChangeSensitivity:1.75}
    const held=newCar(0,0,kmh/3.6,model),wheel:number[]=[],yaw:number[]=[]
    for(let i=0;i<180;i++){
      advance(held,{...input,steer:sign},damp)
      wheel.push(-sign*held.pose.steer)
      yaw.push(-sign*held.spin)
    }
    const settled=wheel.slice(24)
    assert(Math.min(...settled)>Math.max(...wheel)*.6,'The wheel unwound under a held key')
    assert(Math.min(...yaw.slice(48))>Math.max(...yaw)*.68,'The turn sagged under a held key')

    const tap=newCar(0,0,kmh/3.6,model)
    let into=0,opposite=0
    for(let i=0;i<300;i++){
      advance(tap,{...input,steer:i<48?sign:0},damp)
      into=Math.max(into,-sign*tap.pose.steer)
      opposite=Math.max(opposite,sign*tap.pose.steer)
    }
    assert(opposite<into*.65)
    assert(Math.abs(tap.pose.yaw)<.02 && Math.abs(tap.pose.steer)<.01)
  }
})


test('a fast-lane driver who will not move over speeds up instead of blocking',()=>{
  const sim=createSim(43),scene=sim.snapshot()
  sim.restore({tick:0,car:newCar(1000,LANES[0],42),cars:[{...scene.cars[0],id:1,dir:1,model:7,highSpeed:false,lane:0,d:LANES[0],s:1070,yaw:0,wait:60,signal:0,signalTicks:0,drift:0,accel:0,speed:30,cruise:30}]})
  // Close in, then stay on the bumper.
  for(let i=0;i<120*9;i++){
    const [b]=sim.snapshot().cars,p=sim.read().player,push=(b.speed-p.speed)*.6+(b.s-p.s-15)*.3
    sim.step({...coast,throttle:Math.max(0,Math.min(1,.25+push)),brake:Math.max(0,Math.min(1,-push*.2)),tick:sim.tick+1})
    if(sim.snapshot().cars[0].lane)break
  }
  const [a]=sim.snapshot().cars
  assert.equal(a.lane,0)
  assert(a.speed>34)
})

test('rivals race the player, trade places and ignore the flash',()=>{
  const sim=createSim(43),scene=sim.snapshot()
  const racer=(over:object)=>({...scene.cars[0],dir:1,model:9,highSpeed:true,lane:1,d:LANES[1],yaw:0,wait:0,signal:0,signalTicks:0,drift:0,accel:0,speed:50,cruise:60,...over})
  // From behind, one closes on a player quicker than its own cruise.
  sim.restore({tick:0,car:newCar(1000,LANES[0],70),cars:[racer({s:900,speed:70})]})
  for(let i=0;i<240;i++)sim.step({...coast,throttle:.55,tick:sim.tick+1})
  assert(sim.snapshot().cars[0].speed>70)
  // In the player's lane it never lifts off to block, however often it is flashed.
  sim.restore({tick:0,car:newCar(1000,LANES[1],55),cars:[racer({s:1080,speed:55})]})
  let slowest=99
  for(let i=0;i<600;i++){sim.step({...coast,throttle:.3,flash:i%60<10,tick:sim.tick+1});slowest=Math.min(slowest,sim.snapshot().cars[0].speed)}
  assert.equal(sim.snapshot().cars[0].lane,1)
  assert(slowest>54)
})

test('rain and snow lengthen stops, and the car needs steering back with assist off',()=>{
  const stop=(path:object)=>{
    const car=newCar(0,7.3,100/3.6)
    for(let i=0;i<1600 && car.pose.speed>0;i++)advance(car,{...coast,brake:1},{...flat,...path})
    assert.equal(car.pose.speed,0)
    return car.pose.s
  }
  const dry=stop({}),rain=stop({wet:.85}),snow=stop({wet:.3,snow:1})
  assert(rain>dry*1.15 && snow>rain*1.2 && snow<dry*2)
  for(const model of specs.keys())for(const snow of [0,1]){
    const run=(assist?:boolean)=>{
      const car=newCar(0,7.3,150/3.6,model)
      for(let i=0;i<360;i++)advance(car,{...coast,throttle:.4,steer:i<50?1:0,assist},{...flat,snow})
      return car
    }
    assert(Math.abs(run().pose.yaw)<.02)
    const free=run(false)
    assert(free.pose.yaw<-.03 && Math.abs(free.spin)<.1,'Keeps its heading and does not spin')
    assert.deepEqual(run(true),run())
  }
})

test('traffic holds its line for a faster player and never pulls out in front of one',()=>{
  const sim=createSim(43),scene=sim.snapshot()
  const slow={...scene.cars[0],id:1,dir:1,model:0,highSpeed:false,lane:0,d:LANES[0],yaw:0,wait:0,signal:0,signalTicks:0,drift:0,accel:0,speed:30,cruise:30}
  const start=(cars:object[],lane=0,speed=50)=>{
    const car=newCar(1000,LANES[lane],speed)
    sim.restore({tick:0,car,cars:cars as typeof scene.cars})
  }
  // Arriving fast is not a reason to move, however polite the driver.
  for(const model of [0,2,8])for(const lane of [0,1]){
    start([{...slow,model,lane,d:LANES[lane],s:1240}],lane,55)
    while(distance(sim.snapshot().cars[0].s,sim.read().player.s)>45){
      sim.step({...gas,throttle:.4,tick:sim.tick+1})
      assert.equal(sim.snapshot().cars[0].lane,lane)
      if(sim.tick>1200)break
    }
  }
  // Stuck behind a truck with the player arriving fast in the next lane.
  start([{...slow,s:1090,lane:1,d:LANES[1],wait:0,cruise:33},{...slow,id:2,s:1112,lane:1,d:LANES[1],speed:18,cruise:18,wait:60}])
  for(let i=0;i<60;i++){
    sim.step({...gas,throttle:.3,tick:sim.tick+1})
    assert.notEqual(sim.snapshot().cars[0].lane,0)
  }
})

test('sitting on the bumper moves some drivers, and flashing moves more',()=>{
  const sim=createSim(43),scene=sim.snapshot()
  const moved=(flash:boolean)=>{
    let count=0
    for(let id=1;id<=40;id++){
      const a={...scene.cars[0],id,dir:1,model:[0,1,2,6][id%4],highSpeed:false,lane:0,d:LANES[0],yaw:0,s:1022,wait:3,signal:0,signalTicks:0,drift:0,accel:0,speed:33,cruise:33}
      sim.restore({tick:id*97,car:newCar(1000,LANES[0],33),cars:[a]})
      for(let i=0;i<120*7;i++){
        const [b]=sim.snapshot().cars,p=sim.read().player,gap=b.s-p.s
        if(b.lane){count++;break}
        const push=(b.speed-p.speed)*.6+(gap-19)*.12
        sim.step({...coast,throttle:Math.max(0,Math.min(1,.25+push)),brake:Math.max(0,Math.min(1,-push*.2)),flash:flash && i>60 && i%60<15,tick:sim.tick+1})
        if(i<100 && !flash)assert.equal(sim.snapshot().cars[0].lane,0)
      }
    }
    return count/40
  }
  const tail=moved(false),flash=moved(true)
  assert(tail>.15 && tail<.6,'tailgating '+tail)
  assert(flash>tail+.1 && flash<.95,'flashing '+flash)
})

test('three cars abreast ahead of the player open a gap without braking',()=>{
  const sim=createSim(43),scene=sim.snapshot()
  const cars=LANES.map((d,lane)=>({...scene.cars[0],id:lane+1,dir:1,model:0,highSpeed:false,lane,d,yaw:0,s:1130+lane,speed:25,cruise:25,wait:60,signal:0,signalTicks:0,drift:0,accel:0,brake:0}))
  sim.restore({tick:0,car:newCar(1000,LANES[1],25),cars})
  let braked=false
  for(let i=0;i<120*7;i++){
    sim.step({...gas,throttle:.12,tick:sim.tick+1})
    braked||=sim.snapshot().cars.some(a=>a.brake>0)
  }
  const s=sim.snapshot().cars.map(a=>a.s)
  assert(Math.max(...s)-Math.min(...s)>22)
  assert(!braked)
})

test('brake power shortens stops smoothly up to 2.5x, stays controllable and defaults to standard',()=>{
  for(const model of specs.keys())for(const wet of [0,.8]){
    const stop=(brakePower?:number,steer=0)=>{
      const car=newCar(0,7.3,150/3.6,model)
      let peakYaw=0
      for(let i=0;i<1400 && car.pose.speed>0;i++){
        advance(car,{...coast,brake:1,brakePower,steer},{...flat,wet})
        peakYaw=Math.max(peakYaw,Math.abs(car.pose.yaw))
      }
      assert.equal(car.pose.speed,0)
      return {metres:car.pose.s,peakYaw}
    }
    const base=stop().metres
    assert.equal(stop(1).metres,base)
    let last=base
    for(const power of [1.25,1.5,1.75,2,2.25,2.5]){
      const {metres,peakYaw}=stop(power)
      assert(metres<last-1)
      assert(peakYaw<.02,'Pulled to one side')
      last=metres
    }
    assert(last>base*.36 && last<base*.5)
    assert.equal(stop(9).metres,last)
    // No spin when braking hard with some lock on.
    const car=newCar(0,7.3,150/3.6,model)
    for(let i=0;i<90;i++)advance(car,{...coast,brake:1,brakePower:2.5,steer:i<40?1:0},{...flat,wet})
    assert(Math.abs(car.pose.yaw)<.5 && Math.abs(car.lateral)<4)
  }
})

test('flashing asks the car ahead to move, some drivers need asking twice, and nobody moves into danger',()=>{
  const sim=createSim(43),scene=sim.snapshot()
  const npc=(over:object)=>({...scene.cars[0],dir:1,model:0,highSpeed:false,lane:0,d:LANES[0],s:1050,yaw:0,wait:0,signal:0,signalTicks:0,drift:0,accel:0,speed:28,cruise:28,...over})
  const run=(cars:object[],flashes:number,ticks=360)=>{
    sim.restore({tick:0,car:newCar(1000,LANES[0],28),cars:cars as typeof scene.cars})
    for(let i=0;i<ticks;i++)sim.step({...coast,throttle:.12,flash:i%60<10 && i<flashes*60,tick:sim.tick+1})
    return sim.snapshot().cars[0]
  }
  assert.equal(run([npc({})],0).lane,0)
  // Compliance is a personality, never a certainty.
  const share=(model:number,flashes:number)=>{
    let moved=0
    for(let id=1;id<=120;id++)moved+=run([npc({id,model})],flashes,300).lane
    return moved/120
  }
  const corolla=share(0,1),prius=share(2,1),g63=7
  assert(corolla>.55 && corolla<.9,String(corolla))
  assert(prius>corolla && prius<1)
  assert.equal(share(g63,1),0)
  assert(share(g63,2)>.08 && share(g63,2)<.6)
  // A truck alongside: stay put rather than side-swipe it.
  for(let id=3;id<20;id++)assert.equal(run([npc({id}),npc({id:2,s:1051,lane:1,d:LANES[1],model:4})],1,150).lane,0)
})

test('commuters stay in lane on a clear road and pass only a slower car',()=>{
  const sim=createSim(43),scene=sim.snapshot()
  for(let model=0;model<9;model++){
    const npc=(over:object)=>({...scene.cars[0],dir:1,model,highSpeed:false,lane:1,d:LANES[1],s:3000,yaw:0,wait:0,signal:0,signalTicks:0,drift:0,accel:0,speed:28,cruise:28,...over})
    const settle=(cars:object[])=>{
      sim.restore({tick:0,car:newCar(0,LANES[1],20),cars:cars as typeof scene.cars})
      for(let i=0;i<1500;i++)sim.step({...coast,throttle:.1,tick:sim.tick+1})
      return sim.snapshot().cars[0].lane
    }
    assert.equal(settle([npc({})]),1)
    assert.equal(settle([npc({}),npc({id:2,s:3060,speed:30,cruise:30,model:0})]),1)
    // The truck never uses the fast lane, so it stays behind.
    assert.equal(settle([npc({}),npc({id:2,s:3060,speed:18,cruise:18,model:4,wait:99})]),model===4?1:0)
  }
})
