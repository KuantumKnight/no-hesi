import type { DriverInput, Player } from './types.ts'
import type { road } from './road.ts'

export const DT = 1 / 120
const G = 9.81

// Fictional calibrations. Geometry follows the hubs of the source meshes.
// FRONT is the distance from the centre of mass to the front axle.
export const specs = [
  {
    MASS:1680, INERTIA:2800, CG:.51, TRACK:1.6, FRONT:1.32, WHEELBASE:2.86,
    halfLength:2.405, halfWidth:.96, frontRadius:.345, RADIUS:.345,
    GEARS:[-3.48,4.95,3.18,2.2,1.72,1.32,1,.82,.65], FINAL:3.32,
    frontDrive:.44, shiftTime:.19, limit:7250, aero:.11, drag:.405, grip:1.115,
    brakeFront:8050, brakeRear:4350, pitchGain:.005, rollGain:.008
  },
  {
    MASS:1430, INERTIA:2100, CG:.43, TRACK:1.655, FRONT:1.49, WHEELBASE:2.64,
    halfLength:2.225, halfWidth:.995, frontRadius:.33, RADIUS:.355,
    GEARS:[-3.14,3.71,2.42,1.78,1.38,1.10,.88,.71], FINAL:3.84,
    frontDrive:0, shiftTime:.115, limit:8000, aero:.43, drag:.383, grip:1.16,
    brakeFront:7350, brakeRear:5250, pitchGain:.0035, rollGain:.0058
  },
  {
    MASS:1640, INERTIA:2460, CG:.455, TRACK:1.565, FRONT:1.49, WHEELBASE:2.452,
    halfLength:2.268, halfWidth:.953, frontRadius:.336, RADIUS:.354,
    GEARS:[-3.55,4.89,3.17,2.15,1.65,1.33,1.08,.87,.70], FINAL:3.02,
    frontDrive:.31, shiftTime:.108, limit:7350, aero:.36, drag:.391, grip:1.165,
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
  const pose: Player = {
    id: 0, model, s, d, speed, yaw: 0, steer: 0, throttle: 0, brake: 0,
    tread: [speed,speed,speed,speed], wheelSlip: [0,0,0,0],
    gear: 5, rpm: speed * GEARS[5] * RPM, roll: 0, pitch: 0, slip: 0, impact: 0
  }
  return {
    pose, lateral: 0, spin: 0, boost: 0, shift: 0, reverseTime: 0, pitchRate: 0, rollRate: 0,
    wheels: Array.from({ length: 4 }, () => ({ speed, abs: 1 }))
  }
}

export type Car = ReturnType<typeof newCar>

function drivetrain(car: Car, input: DriverInput) {
  const p = car.pose
  const speed = Math.abs(p.speed)
  const {GEARS, RPM, RADIUS, FINAL, frontDrive, shiftTime, limit} = specs[p.model]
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
    if (gear < GEARS.length - 1 && GEARS[gear] * speed * RPM > target) gear++
    while (gear > 1 && speed * GEARS[gear - 1] * RPM < target * .82) gear--
    if (gear !== p.gear) {
      car.shift = shiftTime
      p.gear = gear
    }
  }
  car.shift = Math.max(0, car.shift - DT)
  const ratio = GEARS[Math.max(0, p.gear)]
  const wheelSpeed = frontDrive ? car.wheels.reduce((total, w) => total + w.speed, 0) * .25
    : (car.wheels[2].speed + car.wheels[3].speed) * .5
  const rpm = Math.max(850 + 1650 * p.throttle, wheelSpeed * ratio * RPM)
  p.rpm = approach(p.rpm, Math.min(limit + 100, rpm), p.model ? 26000 : 17500)
  const spool = p.model===1 ? 0 : p.throttle * clamp((p.rpm - 1100) / 1300, 0, 1)
  car.boost += (spool - car.boost) * (spool > car.boost ? 4 : 9) * DT
  const torque = p.model===2 ? (372+414*car.boost) * clamp(1-(p.rpm-5100)/6400,.59,1)
    : p.model===1 ? 552 - 205 * ((p.rpm - 6050) / 5200) ** 2
    : (290 + 252 * car.boost) * clamp(1 - (p.rpm - 5200) / 8900, .65, 1)
  const cutoff = reverse ? clamp((14 - speed) / 2, 0, 1) : clamp((limit - rpm) / 250, 0, 1)
  const drive = torque * p.throttle * ratio * FINAL * .92 / RADIUS * cutoff * clamp(1 - car.shift * (p.model ? 8 : 6), .18, 1)
  const coast = -Math.tanh(p.speed / 3) * (1 - p.throttle) * (150 + Math.abs(ratio) * 135)
  return { pull: drive + coast, brake }
}

function steering(car: Car, input: DriverInput, curvature: number) {
  const p = car.pose
  const speed = Math.abs(p.speed)
  const {WHEELBASE} = specs[p.model]
  const gain = WHEELBASE / Math.max(speed ** 2, 30) + UNDERSTEER
  const steer = input.steer * (input.analog ? .65 + .35 * Math.abs(input.steer) : 1)
  // Feed forward the road bend and ease back to its tangent on release. No lane position target.
  const assist = clamp((p.speed - 6) / 7, 0, 1) * (input.handbrake ? 0 : 1)
  const bend = curvature * speed ** 2 / (1 + p.d * curvature)
  const heading = clamp(((p.yaw + .36 * (car.spin - curvature * speed)) * speed + car.lateral) * 2.7, -9, 9)
  const turn = -steer * 9.5 + assist * (bend - heading * (1 - .64 * Math.abs(steer)))
  const angle = clamp(gain * clamp(turn, -11, 11), -.54, .54)
  const rate = input.analog ? 19 : Math.abs(angle) > Math.abs(p.steer) ? 8 : 14
  p.steer = approach(p.steer, p.steer + (angle - p.steer) * rate * DT, 2.5)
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
    const angle = front ? Math.atan2(Math.tan(p.steer), 1 - y * Math.tan(p.steer) / WHEELBASE) : 0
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
    const traction = clamp(1.55 - Math.abs(ratio) * 3, .6, 1)
    const transferForce = (front ? frontBias : rearBias) * Math.sign(y)
    const drive = pull * (front ? frontDrive : 1 - frontDrive) * .5 * traction - transferForce
    const free = wheel.speed + WHEEL_K * drive
    // Solve the combined-slip brush curve and wheel inertia together, including lock-up.
    const fy = -load * (front ? 9.2 : 11.8) * Math.atan2(vy, denom)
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
