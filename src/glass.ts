import * as T from 'three/webgpu'
import {Fn,If,abs,acos,atan,dFdx,dFdy,exp,float,floor,fract,hash,max,min,mix,mrt,normalGeometry,positionGeometry,screenUV,sin,smoothstep,step,uniform,varying,vec2,vec3,vec4,velocity,viewportMipTexture,texture} from 'three/tsl'
import {rainClock} from './weather.ts'
import {blades,wipers as motor} from './wipers.ts'

// Rain on the glass, seen from the driver's seat. Every drop is a small lens
// over the finished picture of the road, so it shows the real scene bent and
// upside down, with the lamps and cars that are actually out there.
type F=T.Node<'float'>
type V=T.Node<'vec2'>
// Where the blades are, which way they are going, how fast in rad/s, and how
// much water they have gathered so far on this stroke.
const arm=uniform(0),heading=uniform(1),rate=uniform(0),load=uniform(0)
const swing=uniform(0),period=uniform(1.1),pause=uniform(0),soaked=uniform(0),pouring=uniform(0)
const wetness=uniform(0),glare=uniform(1),falls=uniform(0),streams=uniform(0),blown=uniform(0),slip=uniform(0),climb=uniform(0)
let last=0
// The compact preset draws multisampled, which cannot be read back halfway
// through. Its drops bend the frame before instead.
export const before=new T.FramebufferTexture(4,4)
before.type=T.HalfFloatType
before.minFilter=before.magFilter=T.LinearFilter
export function keepFrame(renderer:T.WebGPURenderer){
  const {width,height}=renderer.domElement
  if(before.image.width!==width || before.image.height!==height){
    before.dispose()
    before.image.width=width;before.image.height=height
    before.needsUpdate=true
  }
  renderer.copyFramebufferToTexture(before)
}
export const glassIsWet=()=>wetness.value>.02
// `soaking` is the spray thrown up by a car close ahead, 0 to 1.
export function setGlass(wet:number,soaking:number,light:number,speed:number,time:number){
  const dt=Math.min(.1,Math.max(0,time-last))
  last=time
  soaked.value+=(soaking*Number(wet>0)-soaked.value)*(1-Math.exp(-dt/.5))
  motor.update(wet,soaked.value,speed,dt)
  swing.value=motor.phase;period.value=motor.period;pause.value=motor.held
  pouring.value=Math.min(1.3,wet+.4*soaked.value)
  const upwards=motor.phase<.5,lift=(1-Math.cos(motor.phase*Math.PI*2))/2
  arm.value=angleAt(motor.phase);heading.value=upwards?1:-1
  rate.value=ARC*Math.PI/motor.period*Math.abs(Math.sin(motor.phase*Math.PI*2))
  load.value=motor.phase?Math.min(1.2,(upwards?lift:1-lift)*(.35+pouring.value)):0
  // Glass wets within a couple of seconds and dries over about ten.
  const target=wet>0?1:0
  wetness.value+=(target-wetness.value)*(1-Math.exp(-dt/(target>wetness.value?1.1:5)))
  glare.value=light
  const wind=T.MathUtils.smoothstep(speed,11,31)
  blown.value+=(wind-blown.value)*(1-Math.exp(-dt/.8))
  // Water runs down at rest and is driven back over the car at speed.
  // In between, gravity and wind cancel out and the drops hang still.
  falls.value=(falls.value+dt*.05*(1-wind)**2)%4000
  // Air rushing past the doors carries the beads there back much sooner.
  slip.value=(slip.value+dt*T.MathUtils.smoothstep(speed,6,30)*(.1+.62*Math.min(1.4,speed/45)))%900
  // On the raked windscreen gravity holds them until the wind is stronger.
  climb.value=(climb.value+dt*T.MathUtils.smoothstep(speed,13,33)*(.05+.42*Math.min(1.4,speed/45)))%900
  streams.value=(streams.value+dt*wind**2*(.05+.30*Math.min(1.4,speed/45)))%900
}

const ARC=1.43,REST=.05
const angleAt=(phase:number)=>REST+ARC*(1-Math.cos(phase*Math.PI*2))/2

export function rainGlass(player:T.Object3D,windows:readonly T.Material[],eye:T.Vector3,economy:boolean,model:number){
  player.updateMatrixWorld(true)
  const back=player.matrixWorld.clone().invert(),panes:T.BufferGeometry[]=[]
  player.traverse(node=>{
    const mesh=node as T.Mesh
    if(!mesh.isMesh || !windows.includes(mesh.material as T.Material))return
    const g=mesh.geometry.clone()
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(back,mesh.matrixWorld))
    panes.push(g)
  })
  // Foot and head of the windscreen on the centre line.
  const foot=new T.Vector3(0,0,-9),head=new T.Vector3(0,-9,0)
  for(const g of panes){
    const p=g.getAttribute('position'),n=g.getAttribute('normal')
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      if(z<eye.z+.2 || Math.abs(n.getY(i))<.3 || Math.abs(x)>.4 || y<eye.y-.45)continue
      // The most forward point. Sensor covers can hang lower than the edge.
      if(z>foot.z)foot.set(0,y,z)
      if(y>head.y)head.set(0,y,z)
    }
  }
  // How far the lower edge falls back, and rises or drops, towards the pillars.
  const border=new Map<number,[number,number]>()
  for(const g of panes){
    const p=g.getAttribute('position')
    for(let i=0;i<p.count;i++){
      const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i),bin=Math.round(x*12)
      if(x>.68 || y<foot.y-.09 || y>foot.y+.09 || z<foot.z-.4 || z>foot.z+.02)continue
      const old=border.get(bin)
      if(!old || z>old[1])border.set(bin,[y,z])
    }
  }
  let top=0,rise2=0,sum=0
  for(const [bin,[y,z]] of border){const q=(bin/12)**2;top+=q*(foot.z-z);rise2+=q*(y-foot.y);sum+=q*q}
  const recede=sum?Math.max(.05,top/sum):.3,lift=sum?rise2/sum:0
  const side=Math.sign(eye.x)||1,p=varying(positionGeometry),n=varying(normalGeometry)
  // A door window leans too, but it faces sideways where a windscreen does not.
  const screen=smoothstep(eye.z+.1,eye.z+.25,p.z).mul(step(.25,abs(n.y))).mul(step(abs(n.x),.72))
  const rise=vec2(p.y.sub(foot.y),p.z.sub(foot.z)).length()
  const uv:V=mix(vec2(p.z,p.y),vec2(p.x,rise),screen).toVar() // metres across and up the glass
  const right=dFdx(uv).toVar(),down=dFdy(uv).negate().toVar(),spanX=vec2(right.x,down.x).length().max(1e-6),spanY=vec2(right.y,down.y).length().max(1e-6),pixel=spanX.mul(spanY).sqrt().toVar()
  // Glass seen at an angle squashes flat marks, but a bead stands up from it and
  // still looks round. Stretch each one back by as much as the view squeezes it.
  const round=vec2(spanY.div(spanX).clamp(.34,1),spanX.div(spanY).clamp(.5,1)).toVar(),slant=round.x.mul(round.y).toVar()
  // Turn a direction on the glass into one on the screen.
  const onScreen=(v:V)=>vec2(v.dot(right.div(right.length().max(1e-6))),v.dot(down.div(down.length().max(1e-6))))

  // Tandem wipers, both sweeping up towards the driver's pillar.
  const {driver,passenger,inner}=blades[model],lengths=[driver,passenger],reaches=lengths.map(l=>l+inner)
  const pivots=[eye.x+side*.17,-side*Math.max(.02,.7-reaches[1])]
  // Seconds since a blade last crossed this angle, and which way it was going.
  const since=(turn:F)=>{
    const first=acos(float(1).sub(turn.sub(REST).div(ARC).clamp(0,1).mul(2))).div(Math.PI*2)
    // A pause at the park position only counts for glass not yet wiped since.
    const back=swing.add(first),returned=step(1,back)
    const up=swing.sub(first).mod(1).mul(period),down=back.sub(returned).mul(period).add(pause.mul(returned.oneMinus()))
    return {age:min(up,down),way:up.lessThan(down).select(float(1),float(-1))}
  }
  // The blade is straight and the glass is curved. Project what the driver sees
  // onto the blade's own plane, so its water always sits right against it.
  const up=head.clone().sub(foot).normalize(),across=new T.Vector3(-side,0,0),facingOut=new T.Vector3().crossVectors(across,up)
  const mounts=pivots.map(x=>foot.clone().addScaledVector(up,-.045).add(new T.Vector3(x,x*x*lift,-x*x*recede)))
  const seat=.006*(facingOut.y<0?-1:1)
  const sweep=(mount:T.Vector3,reach:number)=>{
    const on=mount.clone().addScaledVector(facingOut,seat),view=p.sub(vec3(eye.x,eye.y,eye.z)),normal=vec3(facingOut.x,facingOut.y,facingOut.z)
    const hit=view.mul(float(on.clone().sub(eye).dot(facingOut)).div(view.dot(normal))).add(vec3(eye.x-on.x,eye.y-on.y,eye.z-on.z))
    const from=vec2(hit.dot(vec3(across.x,across.y,across.z)),hit.dot(vec3(up.x,up.y,up.z))),range=from.length(),turn=atan(from.y,from.x)
    const inside=smoothstep(reach+.004,reach-.004,range).mul(step(inner,range)).mul(smoothstep(REST-.02,REST+.01,turn)).mul(smoothstep(REST+ARC+.02,REST+ARC,turn)).mul(screen)
    const {age}=since(turn)
    // Unit vectors along the glass: with the stroke, and out towards the tip.
    const out=vec2(from.x.mul(-side),from.y).div(range.max(.01)),along=vec2(from.y.mul(side),from.x).div(range.max(.01))
    return {inside,range,age,turn,out,along,reach}
  }
  const a=sweep(mounts[0],reaches[0]),b=sweep(mounts[1],reaches[1])
  const age=min(mix(float(9),a.age,a.inside),mix(float(9),b.age,b.inside)).toVar()
  const swept=max(a.inside,b.inside).toVar(),arc=mix(b.range,a.range,a.inside)

  // Each layer yields a lens tilt and how much of the pixel it covers.
  interface Water {tilt:V,mask:F}
  const over=(under:Water,top:Water):Water=>({tilt:mix(under.tilt.mul(under.mask),top.tilt,top.mask),mask:max(under.mask,top.mask)})
  const keyOf=(id:V,seed:number)=>id.x.add(700).mod(1400).add(id.y.add(700).mod(1400).mul(1400)).add(seed)
  // Beads travel back along the doors and up the windscreen. Work in metres
  // against that direction and across it. Long cells leave space to stretch.
  const wide=mix(float(2.3),float(1.7),screen).toVar(),path=mix(uv,vec2(uv.y.negate(),uv.x),screen).toVar()
  const facing=mix(round,round.yx,screen).toVar()
  // Beads that land, grow, hold still and are wiped or replaced.
  function beads(size:number,seed:number,share:number,largest:number,slide=0,flankSize=1):Water {
    // At speed the wind drags every bead along the glass, each row
    // at its own pace. Water clings and lets go, so none of them glides evenly.
    const row=floor(path.y.div(size).add(seed*.137)),pace=hash(row.add(seed+7700)).mul(.55).add(.45).mul(slide)
    const run=mix(slip,climb,screen).mul(pace),moved=run.add(sin(run.mul(26).add(row.mul(2.4))).mul(.024))
    const cell=vec2(path.x.add(moved).div(wide),path.y).div(size).add(seed*.137),id=floor(cell),key=keyOf(id,seed)
    const r=(k:number)=>hash(key.add(k*7919))
    const life=fract(rainClock.mul(r(1).mul(.05).add(.05)).add(r(2)))
    // A moving bead is drawn out, with its tail towards the front of the car.
    // Leave each one room for its full outline, so no cell edge can slice it.
    const dragged=blown.mul(smoothstep(0,.35,pace)),base=r(7).pow(1.4).mul(largest-.1).add(.1).mul(slant.mul(.45).add(.55)).mul(dragged.mul(.34).oneMinus()).mul(mix(float(flankSize),float(1),screen))
    const room=vec2(base.mul(1.22).div(facing.x.mul(mix(float(1),float(.36),dragged))).div(wide),base.mul(1.22).div(facing.y)).min(.5)
    const spot=fract(cell).sub(mix(room,room.oneMinus(),vec2(r(3),r(4)))).mul(vec2(wide,1)).mul(facing)
    const at=vec2(spot.x.mul(mix(float(1),spot.x.greaterThan(0).select(float(.36),float(.95)),dragged)),spot.y).toVar()
    // Surface tension never makes a perfect circle.
    const spin=r(5).mul(6.28),lobes=sin(atan(at.y,at.x).mul(2).add(spin)).mul(.13).add(sin(atan(at.y,at.x).mul(3).add(spin.mul(1.7))).mul(.07)).add(1)
    const filled=age.mul(pouring.mul(1.5).add(.3)),grown=smoothstep(0,.05,life).mul(smoothstep(1,.9,life)).mul(smoothstep(r(6).mul(.8),r(6).mul(.8).add(.22),filled))
    const radius=base.mul(grown).mul(lobes).max(.0001)
    const q=at.div(radius),edge=q.length(),soft=pixel.div(size).div(radius).mul(1.7).add(.22)
    const mask=smoothstep(1,float(1).sub(soft).max(0),edge).mul(step(r(8),pouring.mul(.55).add(.45).mul(share).mul(mix(mix(float(1.5),float(.95),blown),mix(float(1.65),float(1.4),blown),screen)))).mul(smoothstep(.004,.02,radius)).mul(smoothstep(.3,.1,pixel.div(size)))
    // Never steeper than the rim, or a soft edge would look across the cabin.
    const lean=q.div(edge.max(1))
    return {tilt:mix(lean,vec2(lean.y,lean.x.negate()),screen),mask}
  }
  // Heavier drops that run, dragging a wet track that breaks up into beads.
  function rivulets(along:F,across:F,flow:F,heading:V,sideways:V,seed:number,strength:F):Water {
    const width=.05,column=floor(across.div(width)),lane=hash(column.add(seed+400)),length=.34
    const moved=along.sub(flow.mul(lane.mul(.9).add(.55))).div(length).add(lane.mul(17)),row=floor(moved)
    const key=column.add(300).add(row.add(6000).mod(12000).mul(601)).add(seed),r=(k:number)=>hash(key.add(k*6131))
    // The path belongs to the glass, so each drop follows a fixed crooked line.
    const bend=sin(along.mul(31).add(lane.mul(40))).mul(.0042).add(sin(along.mul(77).add(lane.mul(90))).mul(.0016))
    const x=across.sub(column.add(.5).mul(width)).sub(lane.sub(.5).mul(.024)).sub(bend)
    const behind=float(.86).sub(fract(moved)).mul(length),here=step(r(1),pouring.mul(.6).add(.08)).mul(smoothstep(.22,.42,slant)).mul(strength).mul(smoothstep(.05,.5,age))
    const size=r(2).mul(.0036).add(.0044),stretch=behind.greaterThan(0).select(float(.42),float(.95))
    const q=vec2(x.div(size),behind.mul(stretch).div(size)),edge=q.length(),soft=pixel.div(size).mul(1.8).add(.35)
    const headMask=smoothstep(1,float(1).sub(soft).max(0),edge)
    const thin=size.mul(.55).mul(smoothstep(length*.8,0,behind)),line=x.div(thin.max(.0002))
    const beaded=smoothstep(-.35,.5,sin(along.mul(430).add(lane.mul(200)))).mul(smoothstep(.02,.16,behind)).oneMinus().mul(.75).add(.25)
    const tail=smoothstep(1,float(1).sub(pixel.div(thin.max(.0002)).add(.2)).max(0),abs(line)).mul(step(0,behind)).mul(smoothstep(length*.8,length*.3,behind)).mul(beaded).mul(.85)
    const tilt=mix(sideways.mul(line.clamp(-1,1)).mul(.7),sideways.mul(q.x).add(heading.mul(q.y.negate())).div(edge.max(1)),headMask)
    return {tilt,mask:max(headMask,tail).mul(here)}
  }
  // What the rubber does to the water: a ridge piled up ahead of it, thicker
  // towards the tip, which spills off the end. A line stays where it turns
  // round, and a beaded rim along the edge of the wiped area.
  type Sweep=ReturnType<typeof sweep>
  // Churned water is full of air and catches the light, so it reads as pale.
  let froth:F=float(0)
  function carried({range,turn,out,along,reach}:Sweep):Water {
    const ragged=sin(range.mul(97).add(sin(range.mul(41)).mul(2)).add(rainClock.mul(7))).mul(.1).add(sin(range.mul(23).sub(rainClock.mul(4))).mul(.16)).add(sin(range.mul(310)).mul(.035)).add(1)
    const far=range.div(reach).clamp(0,1),ahead=turn.sub(arm).mul(heading).mul(range)
    const width=load.mul(far.mul(far).mul(.036).add(.006)).mul(ragged).add(.0012),q=ahead.div(width)
    const span=smoothstep(inner,inner+.03,range).mul(smoothstep(float(reach).add(width.mul(.7)),float(reach).sub(.004),range)).mul(screen)
    const moving=smoothstep(.15,.8,rate),ridge=smoothstep(1,.72,q).mul(step(-.1,q)).mul(span).mul(moving).mul(smoothstep(0,.12,load))
    // Steep in front, sloping back to the rubber.
    let wet:Water={tilt:along.mul(heading).mul(q.mul(1.7).sub(.55).clamp(-1,1)).add(out.mul(sin(range.mul(150)).mul(.25))),mask:ridge.mul(.95)}
    froth=froth.add(ridge.mul(smoothstep(.1,.85,q).mul(.75).add(.25)).mul(far))
    // The line left at the top of the stroke. It breaks up and sags.
    const gone=swing.sub(.5).mod(1).mul(period),sag=gone.mul(gone).mul(.012).mul(blown.oneMinus())
    const line=turn.sub(REST+ARC).mul(range).add(sag).add(sin(range.mul(63)).mul(.0014)),thick=sin(range.mul(330)).mul(sin(range.mul(119).add(1.3))).mul(gone.min(1)).add(1).mul(.003).mul(far.mul(.6).add(.5))
    const lineMask=smoothstep(thick.add(pixel),thick.mul(.3),abs(line)).mul(span).mul(smoothstep(1.1,.2,gone)).mul(pouring.min(1))
      .mul(mix(float(1),smoothstep(-.1,.5,sin(range.mul(390).add(sin(range.mul(57)).mul(3)))),smoothstep(.03,.22,gone)))
    froth=froth.add(lineMask.mul(smoothstep(.3,0,gone)).mul(.5))
    wet=over(wet,{tilt:along.mul(line.div(thick).clamp(-1,1)),mask:lineMask.mul(.85)})
    const on=screen.mul(smoothstep(REST-.01,REST+.06,turn)).mul(smoothstep(REST+ARC+.03,REST+ARC-.02,turn))
    const bead=sin(turn.mul(reach*260)).mul(sin(turn.mul(reach*97).add(2))).mul(.6).add(.75).max(.15).mul(.0034),rim=range.sub(reach+.003)
    wet=over(wet,{tilt:out.mul(rim.div(bead).clamp(-1,1)),mask:smoothstep(bead.add(pixel),bead.mul(.35),abs(rim)).mul(on).mul(pouring.min(1)).mul(.8)})
    // Thrown water travels 4–128 mm beyond the tip. Even the longest
    // stretched bead adds at most 5.8 / 0.2 = 29 mm. Skip those layers
    // across the rest of the windscreen and on every door window.
    const layers=economy?3:5
    const result=Fn(()=>{
      const base=vec3(wet.tilt,wet.mask).toVar()
      // An empty layer still premultiplies the underlying tilt by its mask.
      let empty=base.xy
      for(let k=0;k<layers;k++)empty=empty.mul(base.z)
      const water=vec3(empty,base.z).toVar()
      If(on.greaterThan(0).and(range.greaterThan(reach-.03)).and(range.lessThan(reach+.16)),()=>{
        let spray:Water={tilt:base.xy,mask:base.z}
        for(let k=0;k<layers;k++){
          const cell=.058,id=floor(turn.div(cell).add(k*.37)),key=id.add(k*41+reach*900),r=(n:number)=>hash(key.add(n*613).add(500))
          const middle=id.sub(k*.37).add(r(1).mul(.5).add(.25)).mul(cell),{age:t,way}=since(middle),went=exp(t.mul(-9)).oneMinus()
          const x=turn.sub(middle).mul(range).sub(way.mul(went).mul(r(2)).mul(.009)),y=range.sub(reach+.004).sub(went.mul(r(3).mul(.11).add(.014)))
          const size=r(4).mul(.0036).add(.0022),fast=exp(t.mul(-7)),p2=vec2(x,y.mul(mix(float(1),y.greaterThan(0).select(float(.8),float(.2)),fast))).div(size),edge=p2.length()
          const shown=step(r(5),pouring.mul(.9).add(.12)).mul(smoothstep(r(6).mul(.7).add(.55),.25,t)).mul(on)
          spray=over(spray,{tilt:along.mul(p2.x).add(out.mul(p2.y)).div(edge.max(1)),mask:smoothstep(1,float(1).sub(pixel.div(size).mul(1.7).add(.25)).max(0),edge).mul(shown)})
        }
        water.assign(vec3(spray.tilt,spray.mask))
      })
      return water
    })().toVar()
    return {tilt:result.xy,mask:result.z}
  }
  let water=beads(.0062,9001,.8,.34,.3)
  water=over(water,beads(.0125,5003,.7,.4,.9))
  if(!economy)water=over(water,beads(.0098,7013,.55,.4,.55))
  water=over(water,beads(.027,1009,.55,.36,1.5,.62))
  // At rest water runs down every pane. In the wind it climbs the windscreen
  // and streaks backwards along the side windows.
  water=over(water,rivulets(uv.y.negate(),uv.x,falls,vec2(0,-1),vec2(1,0),11,wetness.mul(blown.oneMinus())))
  const back2=mix(vec2(-1,0),vec2(0,1),screen),flank=mix(vec2(0,1),vec2(1,0),screen)
  water=over(water,rivulets(uv.dot(back2),uv.dot(flank).add(mix(uv.x.mul(-.16),float(0),screen)),streams,back2,flank,23,wetness.mul(blown)))
  // Drops striking the glass: a ring that bursts outwards and is gone.
  if(!economy){
    const size=.062,beat=rainClock.mul(3.1),cell=uv.div(size),id=floor(cell),key0=keyOf(id,31),wave=floor(beat.add(hash(key0))),key=key0.add(wave.mul(17.3)),age0=fract(beat.add(hash(key0)))
    const at=fract(cell).sub(vec2(hash(key.add(1)),hash(key.add(2))).mul(.5).add(.25)).mul(size),range=at.length().max(1e-5),turn=atan(at.y,at.x)
    const reach=hash(key.add(3)).mul(.008).add(.005).mul(age0.sqrt()),spokes=sin(turn.mul(9).add(hash(key.add(4)).mul(6.3))).mul(.22).add(1)
    const ring=smoothstep(float(.0021).add(pixel),0,abs(range.sub(reach.mul(spokes)))).mul(smoothstep(.55,.1,age0)).mul(step(hash(key.add(5)),pouring.mul(blown.mul(.45).add(.12))))
    water=over(water,{tilt:at.div(range).mul(.8),mask:ring.mul(.8)})
  }
  for(const w of [a,b])water=over(water,carried(w))
  const tilt=water.tilt.toVar(),drop=water.mask.mul(smoothstep(0,.3,wetness)).toVar()

  // The blade leaves a thin film in fine arcs that clears in half a second.
  const foam=vec3(.8,.87,.95).mul(glare.mul(.62).max(.02).sub(.012)),frothy=froth.clamp(0,1).mul(smoothstep(0,.3,wetness)).toVar()
  const grain=hash(floor(arc.mul(420)).add(33)).mul(.6).add(hash(floor(arc.mul(95)).add(7)).mul(.6))
  const smear=exp(age.mul(-3.4)).mul(smoothstep(.03,.12,age)).mul(swept).mul(smoothstep(.35,1.1,grain))
  const film=mix(soaked.mul(.3).add(.6),smoothstep(.25,1.6,age).mul(.34).add(smear.mul(.8)),swept).mul(wetness).toVar()
  const bend=onScreen(tilt).mul(vec2(-.26,-.5)).mul(drop)
    .add(onScreen(vec2(1,0)).mul(smear.mul(grain.sub(.6)).mul(.006)))
  const at=screenUV.add(bend).clamp(.003,.997)
  // The eye is focused on the road, so drops are always a little soft.
  const look=(q:V,level:F)=>economy?texture(before,q).rgb:vec4(viewportMipTexture(q,level) as T.Node<'vec4'>).rgb
  const plain=look(screenUV,film.mul(3.1).max(drop.mul(1.2))).toVar(),bent=look(at,mix(film.mul(3.1),float(1.3),drop)).toVar()
  // Water never blocks light. What a drop bends into view may be darker than
  // the scene behind it, but the pillars inside the car must not show in it.
  const high=onScreen(tilt).y.negate()
  const lens=max(bent,plain.mul(.6)).min(plain.mul(economy?1.12:1.5).add(glare.oneMinus().max(0).mul(economy?.05:.32).add(.015))).mul(mix(float(economy?.97:1.03),float(.93),smoothstep(.5,1,tilt.length())))
    .add(vec3(.8,.88,1).mul(glare).mul(smoothstep(.45,.1,onScreen(tilt).sub(vec2(-.28,-.34)).length())).mul(economy?.03:.1))
    .add(plain.mul(smoothstep(.1,.95,high).mul(-.42).add(smoothstep(.05,.8,high.negate()).mul(.36))))
    // Beside the roof lining every ray may land on black trim.
    .max(plain.mul(.64))
  const hazed=economy?vec3(.62,.68,.74).mul(glare):mix(mix(plain,bent,smear.min(1)),vec3(.62,.68,.74).mul(glare),film.mul(.07))
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,fog:false})
  // Each pane is a sheet, so no second back-to-front draw is needed.
  material.forceSinglePass=true
  // The compact preset blends over the picture. Weigh the haze and the drop by
  // what each one covers, or the soft rim of every drop turns into a pale ring.
  // Its picture of the road is a frame old and already holds this very drop, so
  // never read the spot the drop sits on: it would darken again every frame.
  // Take only the bent view, and let the live scene show through instead.
  const shaded=bent.mul(smoothstep(.1,.95,high).mul(-.3).add(smoothstep(.05,.8,high.negate()).mul(.25)).add(1))
    .add(vec3(.8,.88,1).mul(glare).mul(smoothstep(.45,.1,onScreen(tilt).sub(vec2(-.28,-.34)).length())).mul(.04))
  const cover=drop.mul(mix(float(.16),float(.6),smoothstep(.004,.09,bent.dot(vec3(.3,.6,.1)))))
  const veil=film.mul(.07).mul(drop.oneMinus())
  material.colorNode=economy?hazed.mul(veil).add(shaded.mul(cover)).div(veil.add(cover).max(1e-4)).mul(frothy.mul(.4).oneMinus()).add(foam.mul(frothy.mul(.4))):mix(mix(hazed,lens,drop.mul(.92)),foam,frothy.mul(.42))
  material.opacityNode=economy?veil.add(cover).mul(smoothstep(0,.12,wetness)):smoothstep(0,.12,wetness)
  // Drops ride with the car. The road between them keeps its own motion.
  material.mrtNode=mrt({normalRough:vec4(0),velocity:vec4(velocity,0,step(.4,drop))})
  const meshes:T.Object3D[]=panes.map(g=>{
    const mesh=new T.Mesh(g,material)
    mesh.visible=false
    mesh.renderOrder=8
    mesh.layers.set(3)
    player.add(mesh)
    return mesh
  })

  // The wipers themselves: arm, carrier and rubber, just outside the glass.
  const out=new T.Vector3().crossVectors(across,up).multiplyScalar(side>0?-1:1)
  if(out.y<0)out.negate()
  const satin=new T.MeshStandardMaterial({color:0x0b0c0d,roughness:.42,metalness:.35})
  // The eye sees a moving blade as a smear, wider and thinner towards the tip.
  // Parts fade by how far they travel in a fiftieth of a second, and a fan
  // around them carries what they lose.
  const smeared=(width:number)=>float(width).div(positionGeometry.x.max(0).mul(rate).mul(.02).add(width))
  const passing=(color:number,roughness:number,width:number,layer=1)=>{
    const m=new T.MeshStandardNodeMaterial({color,roughness,metalness:.3,transparent:true})
    m.opacityNode=smeared(width).pow(layer)
    m.mrtNode=mrt({normalRough:vec4(0),velocity:vec4(0)})
    return m
  }
  const sweeping=passing(0x0b0c0d,.42,.026),rubber=passing(0x050505,.75,.02,3),fittings=passing(0x0b0c0d,.42,.026,3)
  const fanned=new T.MeshBasicNodeMaterial({color:0x08090a,transparent:true,depthWrite:false,side:T.DoubleSide})
  fanned.forceSinglePass=true
  {
    const r=positionGeometry.x.max(.01),blur=r.mul(rate).mul(.02),q=positionGeometry.y.abs().div(blur.mul(.5).add(.012))
    fanned.opacityNode=smoothstep(1,0,q).mul(smeared(.026)).mul(smeared(.026).oneMinus()).mul(2.4).min(.62)
    fanned.mrtNode=mrt({normalRough:vec4(0),velocity:vec4(0)})
  }
  const wipers=reaches.map((reach,k)=>{
    const group=new T.Group(),sweepers=new T.Group()
    const outside=new T.Vector3().crossVectors(across,up).dot(out)<0?-1:1
    group.matrixAutoUpdate=true
    const rod=(from:number,to:number,offset:number,lift:number,wide:number,thick:number,mat:T.Material)=>{
      // Baked in place, so each point knows how far out it is.
      const mesh=new T.Mesh(new T.BoxGeometry(to-from,wide,thick,8).translate((from+to)/2,offset,lift*outside),mat)
      mesh.renderOrder=10
      sweepers.add(mesh)
    }
    const middle=inner+lengths[k]*.5
    rod(inner,reach,0,.005,.0045,.011,rubber)
    // A flat beam blade: a low spoiler, thickest over the arm.
    rod(inner+.004,reach-.004,0,.0145,.013,.006,sweeping)
    rod(middle-lengths[k]*.3,middle+lengths[k]*.3,.0015,.019,.0095,.005,fittings)
    rod(middle-.038,middle+.038,0,.021,.022,.011,fittings)
    // The arm runs beside the blade and meets it in the middle.
    rod(-.012,.085,-.012,.026,.026,.014,fittings)
    rod(.075,middle*.7,-.012,.029,.017,.008,fittings)
    rod(middle*.68,middle,-.007,.03,.012,.006,fittings)
    const smear=new T.Mesh(new T.PlaneGeometry(reach-.03,.2,10,1).translate((reach+.03)/2,0,.012*outside),fanned)
    smear.renderOrder=9
    sweepers.add(smear)
    group.add(sweepers)
    const basis=new T.Matrix4().makeBasis(across,up,new T.Vector3().crossVectors(across,up))
    group.quaternion.setFromRotationMatrix(basis)
    group.position.copy(mounts[k])
    // The spindle and its cap, standing up through the cowl.
    const spindle=new T.Mesh(new T.CylinderGeometry(.014,.019,.05,16).rotateX(Math.PI/2),satin),cap=new T.Mesh(new T.SphereGeometry(.0155,14,8).scale(1,1,.55),satin)
    const high=outside
    spindle.position.z=.012*high
    cap.position.z=.036*high
    group.add(spindle,cap)
    group.visible=false
    player.add(group)
    meshes.push(group)
    return sweepers
  })
  // The black plastic cowl between glass and bonnet hides the mechanism.
  const profile=[[-.02,-.035],[.002,.004],[.022,.011],[.075,.008],[.115,-.012],[.13,-.07]],across0:number[]=[],faces:number[]=[],STEPS=28
  for(let i=0;i<=STEPS;i++){
    const x=(i/STEPS*2-1)*.76
    for(const [z,y] of profile)across0.push(x,foot.y+x*x*lift+y,foot.z-x*x*recede+z)
    if(i)for(let j=1;j<profile.length;j++){
      const a=(i-1)*profile.length+j,b=i*profile.length+j
      faces.push(a-1,a,b-1,a,b,b-1)
    }
  }
  const panel=new T.BufferGeometry()
  panel.setAttribute('position',new T.Float32BufferAttribute(across0,3))
  panel.setIndex(faces)
  panel.computeVertexNormals()
  const cowl=new T.Mesh(panel,new T.MeshStandardMaterial({color:0x0d0e0f,roughness:.78,side:T.DoubleSide}))
  cowl.visible=false
  player.add(cowl)
  meshes.push(cowl)
  return (on:boolean)=>{
    for(const mesh of meshes)mesh.visible=on
    if(on)for(const w of wipers)w.rotation.z=angleAt(motor.phase)
  }
}
