import type { DriverInput, Player } from './types.ts'
import {bayWidth,EDGE,isLocal,type road} from './road.ts'

export const DT = 1 / 120
const G = 9.81

// Simulation tunes using measured mesh hubs. FRONT is the distance from the
// centre of mass to the front axle. Torque samples are full-load Nm every 1000 rpm.
// rollFront is the front share of lateral load transfer and aeroFront of downforce.
// traction widens the driven tire's friction ellipse along the tread under power.
const m4Gears=[-3.478,5,3.2,2.143,1.72,1.313,1,.823,.64]
export const specs = [
  {
    id:'wing', name:'BMW M4 Winged', steeringRatio:13.1,
    MASS:1740, INERTIA:2820, CG:.47, TRACK:1.76, FRONT:1.38, WHEELBASE:2.88,
    halfLength:2.475, halfWidth:1.025, frontRadius:.343, RADIUS:.343,
    GEARS:m4Gears, FINAL:3.154, torque:[180,300,545,740,785,785,746,675,570],
    turbo:.55, spool:3.9, frontDrive:.34, shiftTime:.105, limit:7600,
    aero:.52, drag:.475, grip:1.19,
    rollFront:.55, aeroFront:.40, engineBrake:1, traction:1,
    brakeFront:8900, brakeRear:5850, pitchGain:.0039, rollGain:.0056
  },
  {
    id:'competition', name:'2021 BMW M4 Competition', steeringRatio:14.6,
    MASS:1725, INERTIA:2780, CG:.50, TRACK:1.62, FRONT:1.37, WHEELBASE:2.845,
    halfLength:2.395, halfWidth:.97, frontRadius:.344, RADIUS:.344,
    GEARS:m4Gears, FINAL:3.154, torque:[160,290,510,650,650,650,595,495,410],
    turbo:.49, spool:5.8, frontDrive:0, shiftTime:.155, limit:7200,
    aero:.13, drag:.423, grip:1.125,
    rollFront:.57, aeroFront:.46, engineBrake:1, traction:1.24,
    brakeFront:8600, brakeRear:4920, pitchGain:.0048, rollGain:.0073
  },
  {
    id:'rx8', name:'Pandem Mazda RX-8', steeringRatio:13.8,
    MASS:1375, INERTIA:1850, CG:.44, TRACK:1.668, FRONT:1.35, WHEELBASE:2.698,
    halfLength:2.32, halfWidth:.99, frontRadius:.319, RADIUS:.332,
    GEARS:[-3.603,3.815,2.26,1.536,1.177,1,.787], FINAL:4.777,
    torque:[95,132,169,215,254,291,312,305,285,250,195],
    turbo:0, spool:0, frontDrive:0, shiftTime:.19, limit:9000,
    aero:.34, drag:.437, grip:1.145,
    rollFront:.54, aeroFront:.45, engineBrake:.72, traction:1.06,
    brakeFront:6800, brakeRear:4300, pitchGain:.0038, rollGain:.0062
  },
  {
    id:'supra', name:'VeilSide GR Supra', steeringRatio:13.4,
    MASS:1535, INERTIA:2040, CG:.435, TRACK:1.76, FRONT:1.23, WHEELBASE:2.458,
    halfLength:2.255, halfWidth:1.06, frontRadius:.338, RADIUS:.345,
    GEARS:[-3.712,5.25,3.36,2.172,1.72,1.316,1,.822,.64], FINAL:3.154,
    torque:[175,310,510,695,710,710,668,583,480],
    turbo:.58, spool:3.1, frontDrive:0, shiftTime:.12, limit:7400,
    aero:.38, drag:.46, grip:1.175,
    rollFront:.56, aeroFront:.43, engineBrake:1, traction:1.24,
    brakeFront:7650, brakeRear:4880, pitchGain:.0043, rollGain:.0059
  },
  {
    id:'911', name:'Porsche 911', steeringRatio:12.5,
    MASS:1640, INERTIA:2460, CG:.455, TRACK:1.565, FRONT:1.49, WHEELBASE:2.452,
    halfLength:2.268, halfWidth:.953, frontRadius:.336, RADIUS:.354,
    GEARS:[-3.55,4.89,3.17,2.15,1.65,1.33,1.08,.87,.70], FINAL:3.02,
    torque:[786,786,786,786,786,786,675,553,463],
    turbo:414/786, spool:4, frontDrive:.31, shiftTime:.108, limit:7350,
    aero:.36, drag:.391, grip:1.165,
    rollFront:.59, aeroFront:.35, engineBrake:1.12, traction:1,
    brakeFront:8270, brakeRear:5990, pitchGain:.0041, rollGain:.0061
  }
].map(spec=>({...spec,
  REAR:spec.WHEELBASE-spec.FRONT,
  RPM:spec.FINAL*30/(Math.PI*spec.RADIUS),
  wheelResponse:[spec.frontRadius,spec.RADIUS].map(radius=>DT*radius**2/1.65)
}))
// Metres a tire rolls to build 63% of its cornering force, front and rear.
const RELAXATION = [.15,.46]
// Full-key cornering force at 100% sensitivity, the rate sideways speed eases
// away after release, and the strength of the wheel's yaw correction.
const TURN_FORCE = 7, SETTLE = 2.4, YAW_HOLD = .5
// Tuned for an immediate, planted response rather than road-car realism. Tires
// are stiff and grip better sideways than along the tread. TURN_IN rotates the
// chassis directly, like torque vectoring, and CARVE starts it moving sideways
// while the tires load up. Neither one acts under the handbrake.
const FRONT_STIFFNESS = 16, REAR_STIFFNESS = 21, SIDE_GRIP = 1.32
const TURN_IN = 18, CARVE = .8
const UNDERSTEER = (1 / FRONT_STIFFNESS - 1 / REAR_STIFFNESS) / G

// Tire grip lost to standing water and to packed snow. The clearer wheel tracks
// are not modelled, so the figure sits between the two.
const SNOW = .42
const adhesion = (rubber: number, path: {wet: number, snow?: number}) => Math.max(.45, rubber - .315*path.wet - SNOW*(path.snow ?? 0))

export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi))
const approach = (x: number, goal: number, rate: number) => x + clamp(goal - x, -rate * DT, rate * DT)

// The sound mix uses peak slip. Rubber transfer uses each wheel separately.
export const tireScreech = (speed:number, slip:number) => slip * Math.min(1, Math.abs(speed) * 3.6 / 30)

export function newCar(s: number, d: number, speed = 85 / 3.6, model = 0) {
  const { GEARS, RPM } = specs[model]
  let gear=1
  while(gear<GEARS.length-1 && speed*GEARS[gear]*RPM>2650)gear++
  const pose: Player = {
    id: 0, model, s, d, speed, yaw: 0, steer: 0, throttle: 0, brake: 0,
    tread: [speed,speed,speed,speed], wheelSlip: [0,0,0,0],
    gear, rpm: Math.max(850,speed * GEARS[gear] * RPM), roll: 0, pitch: 0, slip: 0, impact: 0
  }
  return {
    pose, lateral: 0, spin: 0, steerRate: 0, turn: 0, yawGoal: 0, assist: 0, carve: 0, grab: 0, boost: 0, shift: 0, reverseTime: 0, brakeHeld: false, limiter: 0, pitchRate: 0, rollRate: 0,
    wheels: Array.from({ length: 4 }, () => ({ speed, abs: 1, angle: 0 }))
  }
}

export type Car = ReturnType<typeof newCar>

function drivetrain(car: Car, input: DriverInput) {
  const p = car.pose
  const speed = Math.abs(p.speed)
  const {GEARS, RPM, RADIUS, FINAL, frontDrive, shiftTime, limit, torque, turbo, spool, engineBrake} = specs[p.model]
  // In a street queue a continuous press holds the car at the light. Release
  // and press again from rest to reverse. Highway braking keeps its old feel.
  const parking=p.d>EDGE[1] && bayWidth(p.s,p.route)>0
  if(!(isLocal(p.route) || parking) || input.brake<=.05)car.brakeHeld=false
  else if(p.gear>0 && speed>.16)car.brakeHeld=true
  car.reverseTime = !car.brakeHeld && input.brake > .25 && speed < .45 && !input.throttle && !input.handbrake
    ? car.reverseTime + DT : 0
  if (car.reverseTime > .5) p.gear = -1
  if (p.gear < 0 && input.throttle && p.speed > -.45) p.gear = 1
  const reverse = p.gear < 0
  const throttle = reverse ? input.brake : input.throttle
  const brake = reverse ? input.throttle : input.brake
  p.brake = input.handbrake ? 1 : brake
  p.throttle = approach(p.throttle, brake ? 0 : throttle, throttle > p.throttle ? 6 : 11)
  const manual = !!input.manual
  if (!reverse && manual) {
    const gear = clamp(p.gear + Math.sign(input.shift ?? 0), 1, GEARS.length - 1)
    // Refuse a downshift that would drive the engine past its limiter.
    if (gear !== p.gear && (gear > p.gear || speed * GEARS[gear] * RPM < limit)) {
      car.shift = shiftTime
      p.gear = gear
    }
    if (speed < 1.5 && p.gear > 1) p.gear = 1
  } else if (!reverse && (car.shift <= 0 || speed < 3)) {
    const target = 2650 + p.throttle * (limit - 2950)
    let gear = p.gear
    // Upshift on engine speed even with tread slip, but never on a stationary rev.
    if (gear < GEARS.length - 1 && p.rpm >= target && GEARS[gear]*speed*RPM > target*.86) gear++
    while (gear > 1 && speed * GEARS[gear - 1] * RPM < target * .82) gear--
    if (gear !== p.gear) {
      car.shift = shiftTime
      p.gear = gear
    }
  }
  car.shift = Math.max(0, car.shift - DT)
  const ratio = GEARS[Math.max(0, p.gear)]
  const [fl,fr,rl,rr]=car.wheels
  const wheelSpeed = ((fl.speed+fr.speed)*frontDrive+(rl.speed+rr.speed)*(1-frontDrive))*.5
  const rpm = Math.max(850 + 1650 * p.throttle, wheelSpeed * ratio * RPM)
  // A held gear bounces off a hard fuel cut. The automatic eases into it.
  car.limiter = manual && !reverse && rpm >= limit - 20 && p.throttle > .1 && car.limiter <= 0
    ? .065 : Math.max(0, car.limiter - DT)
  const cut = car.limiter > .02
  // The throttle blips during a downshift, so revs rise to meet the lower gear.
  const match = car.shift > 0 && rpm > p.rpm ? 6.5 : 3.2
  p.rpm = approach(p.rpm, cut ? limit - 420 : Math.min(limit + 100, rpm), limit * match)
  const targetBoost = p.throttle * clamp((p.rpm - 1100) / 1300, 0, 1)
  car.boost += (targetBoost - car.boost) * (targetBoost > car.boost ? spool : 9) * DT
  p.boost = turbo ? car.boost : 0
  const k = Math.floor(p.rpm / 1000)
  const full = torque[k] + (torque[k+1]-torque[k]) * (p.rpm/1000 - k)
  const output = full * (1 - turbo * (1 - car.boost))
  const cutoff = reverse ? clamp((14 - speed) / 2, 0, 1) : manual ? Number(!cut && rpm < limit + 60) : clamp((limit - rpm) / 250, 0, 1)
  const drive = output * p.throttle * ratio * FINAL * .92 / RADIUS * cutoff * clamp(1 - car.shift / shiftTime, .18, 1)
  // Pumping and friction losses grow with engine speed, then multiply through
  // the gears. Ease them in through a shift while the clutch takes up.
  const friction = engineBrake * (20 + 52 * (p.rpm / limit) ** 1.35)
  const coast = -Math.tanh(p.speed / 3) * (1 - p.throttle) * (60 + friction * Math.abs(ratio) * FINAL / RADIUS)
    * clamp(1 - car.shift / shiftTime, .25, 1)
  return { pull: drive + coast, brake }
}

// Ackermann geometry, in FL/FR/RL/RR order, shared with wheel and caliper poses.
export function wheelAngle(steer:number,corner:number,model:number) {
  if(corner>=2)return 0
  const {TRACK,WHEELBASE}=specs[model]
  const tangent=Math.tan(steer)
  return Math.atan2(tangent,1-(corner===0?.5:-.5)*TRACK*tangent/WHEELBASE)
}

function steering(car: Car, input: DriverInput, path: ReturnType<typeof road>) {
  const p=car.pose
  const {WHEELBASE,grip,frontDrive}=specs[p.model]
  const speed=Math.abs(p.speed)
  const gain=WHEELBASE/Math.max(speed*speed,30)+UNDERSTEER
  const raw=clamp(input.steer,-1,1)
  const steer=input.analog?raw*(.62+.38*Math.abs(raw)):raw
  const assist=input.handbrake?0:clamp((p.speed-2)/6,0,1)
  const bend=path.curvature*speed*speed/(1+p.d*path.curvature)
  const response=clamp(input.laneChangeSensitivity??1,.5,2.5)
  // The driver asks for a cornering force in m/s². It builds and fades
  // smoothly, then holds steady for as long as the key or stick is held.
  const slow=clamp((14-speed)/8,0,1)
  // Power tightens the line, most of all with driven front wheels.
  const power=1-(.1+.45*frontDrive)*p.throttle
  const goal=-steer*TURN_FORCE*(1-.35*slow)*power*response
  // Stay inside the tires' grip, so more input never turns into more slide.
  // Settings above the default may lean past it for a sharper, looser car.
  const reserve=adhesion(grip,path)*G*SIDE_GRIP
  if(input.assist===false){
    // The key or stick only sets the wheel angle. Nothing follows the bend,
    // lines the car up again or limits a slide.
    car.turn=car.yawGoal=car.carve=car.assist=car.grab=0
    const reach=clamp(gain*Math.min(reserve*.93,TURN_FORCE*1.25*response),0,.54)
    rack(car,clamp(-steer*(reach+(clamp(gain*8.6,0,.54)-reach)*(1-assist)),-.54,.54),30)
    return
  }
  car.turn+=(goal-car.turn)*(1-Math.exp(-DT/(raw===0?.085:input.analog?.06:.05)))
  // Once the request has faded, ease the remaining sideways speed away so the
  // car lines up with the road. This never opposes a turn being held.
  const drift=Math.sin(p.yaw)*speed+car.lateral*Math.cos(p.yaw)
  if(raw!==0){
    const most=reserve*(.86+.3*clamp((response-1.75)/.75,0,1))
    car.turn=clamp(car.turn,-most,most)
  }
  const free=(1-clamp(Math.abs(car.turn)/2.2,0,1))*(1-clamp(Math.abs(raw)*9,0,1))
  const settle=-clamp(drift*SETTLE,-11,11)*free*free*(3-2*free)
  const force=clamp(car.turn+settle,-reserve*1.16,reserve*1.16)
  // The wheel angle for this corner, plus a small correction when the chassis
  // rotates faster or slower than the angle calls for.
  car.yawGoal+=(force-car.yawGoal)*(1-Math.exp(-DT/.14))
  car.carve=(force+bend)*assist
  // Nothing can pull a car sideways across snow faster than its tires.
  car.grab=assist*(1-.75*(path.snow??0))
  car.assist=clamp(TURN_IN*((force+bend)/Math.max(speed,8)-car.spin),-2.2,2.2)*assist*(1-.45*(path.snow??0))
  const error=car.yawGoal+bend-car.spin*speed
  const direct=clamp(-steer*gain*8.6,-.54,.54)
  const target=direct+(clamp(gain*(force+bend+YAW_HOLD*error),-.54,.54)-direct)*assist
  rack(car,target,45)
}

// A damped steering rack carries angular velocity between 120 Hz ticks,
// including key releases and immediate reversals. Wheel travel is in rad.
function rack(car: Car, target: number, omega: number) {
  const p=car.pose
  const acceleration=omega*omega*(target-p.steer)-1.9*omega*car.steerRate
  const rateLimit=24/specs[p.model].steeringRatio
  car.steerRate=clamp(car.steerRate+clamp(acceleration,-40,40)*DT,-rateLimit,rateLimit)
  p.steer=clamp(p.steer+car.steerRate*DT,-.54,.54)
}

// Body axes are forward and left. Each contact has a wheel speed in m/s at the tread.
export function advance(car: Car, input: DriverInput, path: ReturnType<typeof road>, draft = 0) {
  const p = car.pose
  const {MASS,INERTIA,FRONT,REAR,WHEELBASE,CG,TRACK,aero,drag,grip:rubber,
    frontDrive,wheelResponse,brakeFront,brakeRear,rollGain,pitchGain,rollFront,aeroFront,traction} = specs[p.model]
  const { pull, brake } = drivetrain(car, input)
  const brakePower = clamp(input.brakePower ?? 1, 1, 2.5)
  steering(car, input, path)
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
  const speed = p.speed
  const lateral = car.lateral
  // Air behind another car is slower. It cuts drag, and some downforce with it.
  p.draft = draft
  const downforce = aero * speed ** 2 * (1 - .45 * draft)
  const weight = MASS * G + downforce
  const frontLoad = MASS * G * REAR / WHEELBASE + downforce * aeroFront - MASS * CG * p.pitch / (pitchGain * WHEELBASE)
  const transfer = MASS * CG * p.roll / (rollGain * TRACK)
  const grip = adhesion(rubber, path)
  // A viscous limited-slip coupling moves equal and opposite torque between
  // the half shafts. Compute before integrating either side to avoid order bias.
  function bias(i:number,preload:number,fraction:number) {
    const limit=preload+Math.abs(pull)*fraction
    return clamp((car.wheels[i].speed-car.wheels[i+1].speed)*135,-limit,limit)
  }
  const frontBias=frontDrive ? bias(0,35,.055) : 0
  const rearBias=frontDrive ? bias(2,70,.095) : bias(2,115,.16)
  let forward = 0, left = 0, moment = 0, slip = 0
  for (let i = 0; i < 4; i++) {
    const front = i < 2
    const WHEEL_K = wheelResponse[front ? 0 : 1]
    const wheel = car.wheels[i]
    const x = front ? FRONT : -REAR
    const y = (i % 2 === 0 ? .5 : -.5) * TRACK
    const load = Math.max(180, (front ? frontLoad : weight - frontLoad) * .5
      - Math.sign(y) * transfer * (front ? rollFront : 1 - rollFront))
    const peak = grip * load * clamp(1.1 - load / 41000, .86, 1.08)
    const angle = wheelAngle(p.steer,i,p.model)
    const cos = Math.cos(angle), sin = Math.sin(angle)
    const u = speed - car.spin * y, v = lateral + car.spin * x
    const vx = u * cos + v * sin, vy = v * cos - u * sin
    const denom = Math.max(Math.abs(vx), 2.5)
    const ratio = (wheel.speed - vx) / denom
    const locked = !front && input.handbrake
    const brakingSlip = -ratio * Math.sign(vx)
    wheel.abs = approach(wheel.abs, brake && Math.abs(vx) > 2 && brakingSlip > .13 ? .1 : 1,
      brakingSlip > .13 ? 27 : 8)
    const brakeForce = locked ? 11500 : brake * (front ? brakeFront : brakeRear) * brakePower * wheel.abs
    // Reserve grip for cornering before a driven wheel spins up. Without
    // this the high-output rear-drive tunes fishtail through a normal pass.
    // The carcass has to roll before it deflects, so the slip angle lags the hub.
    wheel.angle += (Math.atan2(vy, denom) - wheel.angle) * (1 - Math.exp(-denom * DT / RELAXATION[front ? 0 : 1]))
    const fy = -load * (front ? FRONT_STIFFNESS : REAR_STIFFNESS) * wheel.angle
    // Standard brakes already reach the tires' limit. Extra power also raises
    // grip along the tread, at the same slip, so ABS works as before.
    const bite = brake && !locked ? 1 + (brakePower - 1) * Math.min(1, brake * 2) : 1
    const along = bite * (pull > 0 && (front ? frontDrive : 1 - frontDrive) ? traction : 1)
    const capacity = Math.max(peak*.36,peak*.96*along-Math.abs(fy)*.59)
    const transferForce = (front ? frontBias : rearBias) * Math.sign(y)
    const drive = clamp(pull * (front ? frontDrive : 1 - frontDrive) * .5 - transferForce,-capacity,capacity)
    const free = wheel.speed + WHEEL_K * drive
    // Solve the combined-slip brush curve and wheel inertia together, including lock-up.
    let lo = -peak * along, hi = peak * along, long = 0, lat = 0
    for (let j = 0; j < 13; j++) {
      long = (lo + hi) / 2
      const next = free - WHEEL_K * long
      wheel.speed = next - clamp(next, -WHEEL_K * brakeForce, WHEEL_K * brakeForce)
      const fx = load * 17 * bite * (wheel.speed - vx) / denom
      const demand = Math.sqrt((fx / along) ** 2 + (fy / SIDE_GRIP) ** 2) / peak
      const scale = demand < 3 ? 1 - demand / 3 + demand ** 2 / 27 : 1 / demand
      lat = fy * scale
      if (long < fx * scale) lo = long
      else hi = long
    }
    const f = long * cos - lat * sin, l = lat * cos + long * sin
    forward += f
    left += l
    moment += l * x - f * y
    const scrub = clamp((Math.hypot(ratio, vy / denom) - .10) * 3.6, 0, 1)
    p.wheelSlip[i] += (scrub - p.wheelSlip[i]) * 12 * DT
    slip = Math.max(slip, scrub)
  }
  const tires = left / MASS
  const ax = forward / MASS, ay = tires + clamp((car.carve - tires) * CARVE, -5, 5) * car.grab
  car.pitchRate += ((ax * pitchGain - p.pitch) * 154 - 18 * car.pitchRate) * DT
  car.rollRate += ((ay * rollGain - p.roll) * 128 - 16 * car.rollRate) * DT
  p.pitch += car.pitchRate * DT
  p.roll += car.rollRate * DT
  p.slip += (slip - p.slip) * 12 * DT
  p.impact = Math.max(0, p.impact - 2.7 * DT)
  const resist = drag * (1 - .42 * draft) * speed * Math.abs(speed) + 207 * Math.tanh(speed)
  const gx = -G * (path.grade * c + path.bank * s)
  const gy = -G * (path.bank * c - path.grade * s)
  // Stability control opposes excess yaw when the rear steps out. Its margin
  // clears the slip of a hard but settled corner, so a held turn stays even.
  if (!input.handbrake && speed > 5) {
    const slide = Math.sign(lateral) * Math.max(0, Math.abs(lateral) - speed * .09)
    moment += clamp(slide * 2100 - car.spin * Math.min(3600, Math.abs(slide) * 2600), -5300, 5300)
  }
  car.spin += (moment / INERTIA + car.assist) * DT
  p.speed += (ax + gx - resist / MASS + lateral * car.spin) * DT
  car.lateral += (ay + gy - speed * car.spin) * DT
  // Hold a stationary car on the lookout's grade until a pedal is pressed.
  const parked=Math.abs(speed)<.16 && p.d>EDGE[1] && bayWidth(p.s,p.route)>0
  if (Math.abs(p.speed) < .16 && Math.abs(car.lateral) < .2 && !p.throttle && (brake || input.handbrake || parked)) {
    p.speed = car.lateral = car.spin = 0
    for (const wheel of car.wheels) wheel.speed = wheel.angle = 0
  }
  for(let i=0;i<4;i++)p.tread[i]=car.wheels[i].speed
  // Real metres along the centerline, then stations. A branch packs more of
  // the first into each of the second.
  const travel = (p.speed * c - car.lateral * s) * DT / (1 + p.d * path.curvature)
  const ds = travel / path.scale
  p.s += ds
  p.d -= (p.speed * s + car.lateral * c) * DT
  p.yaw += car.spin * DT - travel * path.curvature
  if (p.yaw > Math.PI) p.yaw -= Math.PI * 2
  if (p.yaw < -Math.PI) p.yaw += Math.PI * 2
}
