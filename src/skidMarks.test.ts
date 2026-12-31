import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene,type Mesh} from 'three/webgpu'
import {newCar, tireScreech} from './dynamics.ts'
import {LENGTH, road, wrap,TUNNEL} from './road.ts'
import {createSim} from './sim.ts'
import {createSkidMarks} from './skidMarks.ts'

const coast={steer:0,handbrake:false,brake:0,throttle:0,analog:false}
const hubs=[.8,-.8,.8,-.8].map((x,i)=>({position:{x,z:i<2?1.43:-1.43}}))
function setup(){
  const scene=new Scene()
  const update=createSkidMarks(scene)
  const mesh=scene.children[0] as Mesh
  return {mesh,geometry:mesh.geometry,update}
}

test('coasting leaves clean asphalt and a handbrake lock marks only the rear tires',()=>{
  for(let model=0;model<3;model++){
    const {mesh,geometry,update}=setup()
    const sim=createSim()
    sim.restore({tick:0,car:newCar(0,7.3,24,model),cars:[]})
    for(let tick=1;tick<=120;tick++){
      sim.step({...coast,tick,handbrake:tick>60})
      update(sim.read(),hubs)
      if(tick<=60)assert.equal(mesh.visible,false)
    }
    const p=sim.read().player
    assert.ok(p.wheelSlip[0]===0 && p.wheelSlip[1]===0)
    assert.ok(p.wheelSlip[2]>.95 && p.wheelSlip[3]>.95)
    assert.equal(tireScreech(0,p.slip),0)
    assert.equal(tireScreech(p.speed,p.slip),Math.max(...p.wheelSlip))
    p.wheelSlip.fill(0)
    assert.ok(sim.read().player.wheelSlip[2]>.95)
    assert.ok(mesh.visible && geometry.drawRange.count>0)
    const pos=geometry.getAttribute('position')
    // Front contact patches would be ahead of s=12 when the lock starts.
    // Measure from the start line, along the road and to its right.
    const origin=road(0),along=(i:number)=>(pos.getX(i)-origin.x)*Math.sin(origin.yaw)+(pos.getZ(i)-origin.z)*Math.cos(origin.yaw)
    const right=(i:number)=>-(pos.getX(i)-origin.x)*Math.cos(origin.yaw)+(pos.getZ(i)-origin.z)*Math.sin(origin.yaw)
    for(const i of [0,4])assert.ok(along(i)>10 && along(i)<12)
    assert.ok(Math.abs((right(0)+right(1))/2-6.5)<.06)
    assert.ok(Math.abs((right(4)+right(5))/2-8.1)<.06)
  }
})

test('ribbons stay on the banked road through the lap seam and leave less rubber on wet asphalt',()=>{
  function sample(s:number){
    const {update,geometry}=setup()
    const player=newCar(s,7.3,30).pose
    player.wheelSlip[2]=1
    for(let tick=0;tick<=4;tick+=2){
      player.s=wrap(s+tick*.25)
      update({player,tick,traffic:[]},hubs)
    }
    assert.equal(geometry.drawRange.count,12)
    const pos=geometry.getAttribute('position')
    for(let i=0;i<2;i++)for(const get of ['getX','getY','getZ'] as const){
      assert.equal(pos[get](i+2),pos[get](i+4))
    }
    const ground=road(player.s-1.43/(1+6.5*road(player.s).curvature)/road(player.s).scale,6.5)
    const height=(pos.getY(6)+pos.getY(7))*.5
    assert.ok(height>ground.y && height<ground.y+.012)
    return geometry.getAttribute('ink').getZ(7)
  }
  assert.ok(sample(LENGTH-.25)<sample((TUNNEL[0]+TUNNEL[1])/2))
})

test('duplicate draws, roadside resets and model changes cannot bridge skid trails',()=>{
  const {update,geometry}=setup()
  const sim=createSim()
  sim.restore({tick:0,car:newCar(0,7.3),cars:[]})
  function hold(ticks:number,reset=false,model=0){
    for(let i=0;i<ticks;i++)sim.step({...coast,tick:sim.tick+1,handbrake:true,reset:reset&&i===0,model})
    update(sim.read(),hubs)
  }
  hold(10)
  hold(10)
  const before=geometry.drawRange.count
  assert.ok(before>0)
  hold(0)
  hold(10,true)
  hold(10,false,2)
  assert.equal(geometry.drawRange.count,before)
  hold(10,false,2)
  assert.ok(geometry.drawRange.count>before)
})

test('continuous slides wrap a bounded vertex buffer, then fade out on simulation time',()=>{
  const {mesh,geometry,update}=setup()
  const player=newCar(0,7.3,30).pose
  player.wheelSlip.fill(1)
  const vertices=geometry.getAttribute('position').count
  for(let tick=0;tick<1200;tick+=2){
    player.s=tick*.25
    update({player,tick,traffic:[]},hubs)
  }
  assert.equal(geometry.drawRange.count,vertices/4*6)
  assert.ok(geometry.drawRange.start>0)
  assert.ok(geometry.drawRange.start+geometry.drawRange.count<=geometry.getIndex()!.count)
  player.wheelSlip.fill(0)
  update({player,tick:6200,traffic:[]},hubs)
  assert.equal(geometry.drawRange.count,0)
  assert.equal(mesh.visible,false)
})
