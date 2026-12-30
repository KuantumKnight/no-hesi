import type { DriverInput, Player } from './types.ts'
import type { road } from './road.ts'

export const DT = 1 / 120
const G = 9.81

// Simulation tunes using measured mesh hubs. FRONT is the distance from the
// centre of mass to the front axle. Torque samples are full-load Nm every 1000 rpm.
const m4Gears=[-3.478,5,3.2,2.143,1.72,1.313,1,.823,.64]
export const specs = [
  {
    id:'wing', name:'BMW M4 Winged', steeringRatio:13.1,
    MASS:1740, INERTIA:2820, CG:.47, TRACK:1.76, FRONT:1.38, WHEELBASE:2.88,
    halfLength:2.475, halfWidth:1.025, frontRadius:.343, RADIUS:.343,
    GEARS:m4Gears, FINAL:3.154, torque:[180,300,545,740,785,785,746,675,570],
    turbo:.55, spool:3.9, frontDrive:.34, shiftTime:.105, limit:7600,
    aero:.52, drag:.475, grip:1.19,
    brakeFront:8900, brakeRear:5850, pitchGain:.0039, rollGain:.0056
  },
  {
    id:'competition', name:'2021 BMW M4 Competition', steeringRatio:14.6,
    MASS:1725, INERTIA:2780, CG:.50, TRACK:1.62, FRONT:1.37, WHEELBASE:2.845,
    halfLength:2.395, halfWidth:.97, frontRadius:.344, RADIUS:.344,
    GEARS:m4Gears, FINAL:3.154, torque:[160,290,510,650,650,650,595,495,410],
    turbo:.49, spool:5.8, frontDrive:0, shiftTime:.155, limit:7200,
    aero:.13, drag:.423, grip:1.125,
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
    brakeFront:8270, brakeRear:5990, pitchGain:.0041, rollGain:.0061
  }
].map(spec=>({...spec,
  REAR:spec.WHEELBASE-spec.FRONT,
  RPM:spec.FINAL*30/(Math.PI*spec.RADIUS),
  wheelResponse:[spec.frontRadius,spec.RADIUS].map(radius=>DT*radius**2/1.65)
}))
const UNDERSTEER = (1 / 9.2 - 1 / 11.8) / G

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
    pose, lateral: 0, spin: 0, steerRate: 0, boost: 0, shift: 0, reverseTime: 0, pitchRate: 0, rollRate: 0,
    wheels: Array.from({ length: 4 }, () => ({ speed, abs: 1 }))
  }
}

export type Car = ReturnType<typeof newCar>

function drivetrain(car: Car, input: DriverInput) {
  const p = car.pose
  const speed = Math.abs(p.speed)
  const {GEARS, RPM, RADIUS, FINAL, frontDrive, shiftTime, limit, torque, turbo, spool} = specs[p.model]
  car.reverseTime = input.brake > .25 && speed < .45 && !input.throttle && !input.handbrake
    ? car.reverseTime + DT : 0
  if (car.reverseTime > .5) p.gear = -1
  if (p.gear < 0 && input.throttle && p.speed > -.45) p.gear = 1
  const reverse = p.gear < 0
  const throttle = reverse ? input.brake : input.throttle
  const brake = reverse ? input.throttle : input.brake
  p.brake = input.handbrake ? 1 : brake
  p.throttle = approach(p.throttle, brake ? 0 : throttle, throttle > p.throttle ? 6 : 11)
  if (!reverse && (car.shift <= 0 || speed < 3)) {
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
  p.rpm = approach(p.rpm, Math.min(limit + 100, rpm), limit * 3.2)
  const targetBoost = p.throttle * clamp((p.rpm - 1100) / 1300, 0, 1)
  car.boost += (targetBoost - car.boost) * (targetBoost > car.boost ? spool : 9) * DT
  const k = Math.floor(p.rpm / 1000)
  const full = torque[k] + (torque[k+1]-torque[k]) * (p.rpm/1000 - k)
  const output = full * (1 - turbo * (1 - car.boost))
  const cutoff = reverse ? clamp((14 - speed) / 2, 0, 1) : clamp((limit - rpm) / 250, 0, 1)
  const drive = output * p.throttle * ratio * FINAL * .92 / RADIUS * cutoff * clamp(1 - car.shift / shiftTime, .18, 1)
  const coast = -Math.tanh(p.speed / 3) * (1 - p.throttle) * (150 + Math.abs(ratio) * 135)
  return { pull: drive + coast, brake }
}

// Ackermann geometry, in FL/FR/RL/RR order, shared with wheel and caliper poses.
export function wheelAngle(steer:number,corner:number,model:number) {
  if(corner>=2)return 0
  const {TRACK,WHEELBASE}=specs[model]
  const tangent=Math.tan(steer)
  return Math.atan2(tangent,1-(corner===0?.5:-.5)*TRACK*tangent/WHEELBASE)
}

function steering(car: Car, input: DriverInput, curvature: number) {
  const p=car.pose
  const {WHEELBASE,steeringRatio,frontDrive}=specs[p.model]
  const speed=Math.abs(p.speed)
  const gain=WHEELBASE/Math.max(speed*speed,30)+UNDERSTEER
  const raw=clamp(input.steer,-1,1)
  const steer=input.analog?raw*(.62+.38*Math.abs(raw)):raw
  const assist=input.handbrake?0:clamp((p.speed-2)/6,0,1)
  const bend=curvature*speed*speed/(1+p.d*curvature)
  // Turn demand is in lateral m/s². Feed forward the road curvature and
  // respond to yaw rate error so initial lock builds before the chassis rotates.
  const yawError=car.spin*speed-bend
  const drift=Math.sin(p.yaw)*speed+car.lateral*Math.cos(p.yaw)
  const slow=clamp((14-speed)/8,0,1)
  const command=-steer*(6.4-1.75*frontDrive*p.throttle-2.8*slow)
  // Limit the correction while the driver holds a turn. In particular, a
  // sustained partial stick must keep turning instead of being cancelled.
  const limit=Math.abs(command)*.27
  const held=-.86*yawError-clamp(drift*.84,-limit,limit)
  const recover=-clamp(drift*(2.7+.32*p.throttle)+.98*yawError,-7.4,7.4)
  const authority=clamp(Math.abs(raw)*9,0,1)
  const turn=1.86*command+recover+(held-recover)*authority
  const direct=clamp(-steer*gain*8.6,-.54,.54)
  const target=direct+(clamp(gain*clamp(bend+turn,-12,12),-.54,.54)-direct)*assist
  // A damped steering rack carries angular velocity between 120 Hz ticks,
  // including key releases and immediate reversals. Wheel travel is in rad.
  const omega=raw===0?21:input.analog?27:25
  const acceleration=omega*omega*(target-p.steer)-1.83*omega*car.steerRate
  const rateLimit=12/steeringRatio
  car.steerRate=clamp(car.steerRate+clamp(acceleration,-11,11)*DT,-rateLimit,rateLimit)
  p.steer=clamp(p.steer+car.steerRate*DT,-.54,.54)
}

// Body axes are forward and left. Each contact has a wheel speed in m/s at the tread.
export function advance(car: Car, input: DriverInput, path: ReturnType<typeof road>) {
  const p = car.pose
  const {MASS,INERTIA,FRONT,REAR,WHEELBASE,CG,TRACK,aero,drag,grip:rubber,
    frontDrive,wheelResponse,brakeFront,brakeRear,rollGain,pitchGain} = specs[p.model]
  const { pull, brake } = drivetrain(car, input)
  steering(car, input, path.curvature)
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
  const speed = p.speed
  const lateral = car.lateral
  const weight = MASS * G + aero * speed ** 2
  const frontLoad = weight * REAR / WHEELBASE - MASS * CG * p.pitch / (pitchGain * WHEELBASE)
  const transfer = MASS * CG * p.roll / (rollGain * TRACK)
  const grip = rubber - .315 * path.wet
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
      - Math.sign(y) * transfer * (front ? .56 : .44))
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
    const brakeForce = locked ? 11500 : brake * (front ? brakeFront : brakeRear) * wheel.abs
    // Reserve grip for cornering before a driven wheel spins up. Without
    // this the high-output rear-drive tunes fishtail through a normal pass.
    const fy = -load * (front ? 9.2 : 11.8) * Math.atan2(vy, denom)
    const capacity = Math.max(peak*.36,peak*.96-Math.abs(fy)*.59)
    const transferForce = (front ? frontBias : rearBias) * Math.sign(y)
    const drive = clamp(pull * (front ? frontDrive : 1 - frontDrive) * .5 - transferForce,-capacity,capacity)
    const free = wheel.speed + WHEEL_K * drive
    // Solve the combined-slip brush curve and wheel inertia together, including lock-up.
    let lo = -peak, hi = peak, long = 0, lat = 0
    for (let j = 0; j < 13; j++) {
      long = (lo + hi) / 2
      const next = free - WHEEL_K * long
      wheel.speed = next - clamp(next, -WHEEL_K * brakeForce, WHEEL_K * brakeForce)
      const fx = load * 17 * (wheel.speed - vx) / denom
      const demand = Math.sqrt(fx * fx + fy * fy) / peak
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
  const ax = forward / MASS, ay = left / MASS
  car.pitchRate += ((ax * pitchGain - p.pitch) * 154 - 18 * car.pitchRate) * DT
  car.rollRate += ((ay * rollGain - p.roll) * 128 - 16 * car.rollRate) * DT
  p.pitch += car.pitchRate * DT
  p.roll += car.rollRate * DT
  p.slip += (slip - p.slip) * 12 * DT
  p.impact = Math.max(0, p.impact - 2.7 * DT)
  const resist = drag * speed * Math.abs(speed) + 207 * Math.tanh(speed)
  const gx = -G * (path.grade * c + path.bank * s)
  const gy = -G * (path.bank * c - path.grade * s)
  // Stability control opposes excess yaw when the rear steps out.
  if (!input.handbrake && speed > 5) {
    const slide = Math.sign(lateral) * Math.max(0, Math.abs(lateral) - speed * .05)
    moment += clamp(slide * 2100 - car.spin * Math.min(3600, Math.abs(slide) * 2600), -5300, 5300)
  }
  car.spin += moment / INERTIA * DT
  p.speed += (ax + gx - resist / MASS + lateral * car.spin) * DT
  car.lateral += (ay + gy - speed * car.spin) * DT
  if (Math.abs(p.speed) < .16 && Math.abs(car.lateral) < .2 && !p.throttle && (brake || input.handbrake)) {
    p.speed = car.lateral = car.spin = 0
    for (const wheel of car.wheels) wheel.speed = 0
  }
  for(let i=0;i<4;i++)p.tread[i]=car.wheels[i].speed
  const ds = (p.speed * c - car.lateral * s) * DT / (1 + p.d * path.curvature)
  p.s += ds
  p.d -= (p.speed * s + car.lateral * c) * DT
  p.yaw += car.spin * DT - ds * path.curvature
  if (p.yaw > Math.PI) p.yaw -= Math.PI * 2
  if (p.yaw < -Math.PI) p.yaw += Math.PI * 2
}
