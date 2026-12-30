import { advance, clamp, DT, specs, newCar, type Car } from './dynamics.ts'
import { distance, LANES, LENGTH, road, wrap } from './road.ts'
import type { CarPose, TickInput, TrafficPose, Frame } from './types.ts'

// Model order also identifies the renderer's batches and light signatures.
export const trafficModels = [
  { id:'e180', length:4.52, width:1.78, mass:1310 },
  { id:'passat', length:4.78, width:1.84, mass:1520 },
  { id:'prius', length:4.47, width:1.76, mass:1400 },
  { id:'express', length:5.68, width:2.01, mass:2820 },
  { id:'npr', length:6.64, width:2.49, mass:4710 },
  { id:'e30', length:4.36, width:1.74, mass:1240 },
  { id:'focus', length:4.39, width:1.85, mass:1470 },
  { id:'g63', length:4.92, width:1.98, mass:2570 },
  { id:'190e', length:4.45, width:1.72, mass:1360 },
  { id:'aventador', length:4.94, width:2.10, mass:1650 },
  { id:'e46', length:4.67, width:1.93, mass:1420 }
]
const commuters = [
  [0,1,1,5,6,6,7,8],
  [0,6,1,7,8,2,0,5,3,1,2],
  [0,0,1,2,2,3,3,4,6,7,8]
]
const fastModels = [9,10]

interface Traffic extends TrafficPose {
  dir: number
  lane: number
  cruise: number
  accel: number
  drift: number
  wait: number
}

function populate(seed: number) {
  let state = seed | 0 || 1
  function random() {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
  const cars: Traffic[] = []
  for (const dir of [1, -1]) {
    for (let lane = 0; lane < 3; lane++) {
      const count = [70, 80, 90][lane]
      const gap = LENGTH / count
      let fastSlot = 0
      for (let i = 0; i < count; i++) {
        // One seeded fast driver in each group of ten on both carriageways.
        if(i%10===0)fastSlot=i+Math.floor(random()*10)
        const highSpeed=i===fastSlot
        const choices=highSpeed?fastModels:commuters[lane]
        let slot=Math.floor(random()*choices.length)
        while(i && choices[slot]===cars[cars.length-1].model) slot=(slot+1)%choices.length
        const model=choices[slot]
        let s = gap * (i + .5 + (random() - .5) * .56)
        let speed = [34, 27, 22][lane] + 7 * (random() - .5)
        if (dir > 0) {
          if (!i) {
            s = [46, 82, 20][lane]
            speed = [31, 22, 19][lane]
          }
          if (i === count - 1) s = LENGTH - [14, 55, 34][lane]
          if (i === 1) s = [151, 147, 116][lane]
        }
        const cruise=highSpeed ? 43 + 11 * random() : speed
        if(highSpeed)speed+=9
        cars.push({
          id: cars.length + 1, model, highSpeed, dir, lane, s, d: dir * LANES[lane],
          speed, cruise, yaw: dir < 0 ? Math.PI : 0, brake: 0, drift: 0, accel: 0,
          wait: highSpeed ? random()*1.5 : 3 + random() * 12,
          signal: 0, signalTicks: 0
        })
      }
    }
  }
  return cars
}

function plan(cars: Traffic[], player: CarPose) {
  // Each driver only needs its own 150 m section and the two adjoining sections.
  const sections: Traffic[][] = Array.from({ length: Math.floor(LENGTH / 150) }, () => [])
  const section = (s: number) => Math.floor(s / LENGTH * sections.length)
  for (const a of cars) sections[section(a.s)].push(a)
  const gap = [0,0,0], lead = [0,0,0], clear = [true,true,true]
  for (const a of cars) {
    // Reserve both lanes until the lane change is complete.
    gap.fill(150)
    lead.fill(a.cruise)
    clear.fill(true)
    const fast=a.highSpeed
    const length=trafficModels[a.model].length
    const lane = a.lane
    let yielding = false
    function check(b?: Traffic) {
      const other = b ?? player
      const ds = distance(other.s, a.s) * a.dir
      if (Math.abs(ds)>150) return
      const room = Math.abs(ds)-length*.5-(b?trafficModels[b.model].length*.5:specs[player.model].halfLength)
      const speed = b ? b.speed : player.speed * Math.cos(player.yaw)
      if (!fast && b?.highSpeed && b.lane===lane && ds<0 && room<Math.max(60,(speed-a.speed)*5)) yielding=true
      for (let j = 0; j < 3; j++) {
        if (b?.lane !== j && Math.abs(other.d - a.dir * LANES[j]) > 2.45) continue
        if (ds > 0 && room < gap[j]) {
          gap[j] = room
          lead[j] = speed
        }
        const safety = ds>0 ? a.speed*(fast ? .82 : 1.12)+(a.speed-speed)*2.3 : speed+(speed-a.speed)*2.5
        if (room < Math.max(10,safety)) clear[j] = false
      }
    }
    if (a.dir > 0) check()
    for (let i = -1; i <= 1; i++) {
      const index = (section(a.s) + i + sections.length) % sections.length
      for (const b of sections[index]) if (b !== a && b.dir === a.dir) check(b)
    }
    const closing = gap[lane] < a.speed * (fast ? 3.8 : 2.2) && lead[lane] < a.cruise - 1
    if ((a.wait <= 0 || yielding && a.wait < 6) && !a.signal && Math.abs(a.d * a.dir - LANES[lane]) < .2) {
      // Fast drivers anticipate slower cars, then move back once clear of the pass.
      const passLeft = gap[lane - 1] > gap[lane] || fast && lead[lane - 1] > lead[lane] + 3
      const passRight = gap[lane + 1] > Math.max(48,gap[lane]*.7) && (!fast || lead[lane + 1]>lead[lane]+3)
      const returnRight = fast ? lane===0 && gap[1]>a.speed*2.7 : a.cruise < [30,25,0][lane]
      if (yielding && clear[lane + 1]) a.lane++
      else if (closing && clear[lane - 1] && passLeft) a.lane--
      else if (clear[lane + 1] && (closing ? passRight : returnRight)) a.lane++
      if (lane !== a.lane) {
        a.wait = fast ? 3 + a.id%3 : 7 + a.id % 8
        a.signal = Math.sign(a.lane - lane)
        a.signalTicks = 0
      }
    }
    let accel = a.cruise - a.speed
    for (let j = 0; j < 3; j++) {
      if (a.lane !== j && Math.abs(a.d - a.dir * LANES[j]) > 2.45) continue
      const follow = 3 + a.speed * (fast ? .86 : length>5 ? 1.55 : 1.2)
      accel = Math.min(accel, (gap[j] - follow) * .28 + (lead[j] - a.speed) * .88)
    }
    a.accel = clamp(accel, -8.2, fast ? 4.6 : length>5 ? 1.35 : 2.2)
    a.brake = a.accel < -.9 || a.speed < .4 ? 1 : 0
  }
}

function move(a: Traffic) {
  a.wait -= DT
  a.speed = Math.max(0, a.speed + a.accel * DT)
  a.s = wrap(a.s + a.speed * a.dir * DT)
  const offset=LANES[a.lane] * a.dir - a.d
  // Signal before leaving the lane. The planner reserves the new lane during this interval.
  if (a.signal && ++a.signalTicks>90 && Math.abs(offset)<.23) {
    a.signal=0
    a.signalTicks=0
  }
  const sideSpeed=a.highSpeed ? 2.15 : 1.42
  const desired = a.signal && a.signalTicks<=90 ? 0 : clamp(offset * (a.highSpeed ? 2 : 1.55), -sideSpeed, sideSpeed)
  a.drift += (desired - a.drift) * 4 * DT
  a.d = a.dir * clamp((a.d + a.drift * DT) * a.dir, 2.1, 14.3)
  a.yaw = (a.dir < 0 ? Math.PI : 0) - Math.atan2(a.drift * a.dir, Math.max(7, a.speed))
}

// Contact coordinates are longitudinal / left in the local road tangent.
function impulse(car: Car, nx: number, ny: number, rx: number, ry: number, depth: number, other?: Traffic) {
  const p = car.pose
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
  const vx = p.speed * c - car.lateral * s - car.spin * ry - (other?.speed ?? 0)
  const vy = p.speed * s + car.lateral * c + car.spin * rx + (other?.drift ?? 0)
  const normal = vx * nx + vy * ny
  const { MASS, INERTIA } = specs[p.model]
  const mass = other ? trafficModels[other.model].mass : Infinity
  const reduced = 1 / MASS + 1 / mass
  const push = (depth + .001) / reduced
  p.s += nx * push / MASS
  p.d -= ny * push / MASS
  if (other) {
    other.s = wrap(other.s - nx * push / mass)
    other.d += ny * push / mass
  }
  if (normal >= 0) return
  const arm = rx * ny - ry * nx
  const tangentArm = rx * nx + ry * ny
  const j = -1.12 * normal / (reduced + arm ** 2 / INERTIA)
  const drag = clamp((vx * ny - vy * nx) / (reduced + tangentArm ** 2 / INERTIA), -.32 * j, .32 * j)
  const x = j * nx - drag * ny, y = j * ny + drag * nx
  p.speed += (x * c + y * s) / MASS
  car.lateral += (y * c - x * s) / MASS
  car.spin = clamp(car.spin + (j * arm + drag * tangentArm) / INERTIA, -4, 4)
  p.impact = Math.max(p.impact, clamp(-normal / 13, 0, 1))
  if (other) {
    other.speed = Math.max(0, other.speed - x / mass)
    other.drift += y / mass
    other.brake = 1
  }
}

function collide(car: Car, other: Traffic) {
  const p = car.pose
  const dx = distance(p.s, other.s), dy = other.d - p.d
  if (Math.abs(dx) > 6.4 || Math.abs(dy) > 6.4) return
  const a = Math.cos(p.yaw), b = Math.sin(p.yaw)
  const c = Math.cos(other.yaw), d = Math.sin(other.yaw)
  const { length, width } = trafficModels[other.model]
  const { halfLength, halfWidth } = specs[p.model]
  let depth = Infinity, nx = 0, ny = 0
  // Separating axes of the two oriented chassis rectangles.
  for (const [x, y] of [[a, b], [-b, a], [c, d], [-d, c]]) {
    const radius = halfLength * Math.abs(x * a + y * b) + halfWidth * Math.abs(y * a - x * b)
      + .5 * (length * Math.abs(x * c + y * d) + width * Math.abs(y * c - x * d))
    const offset = dx * x + dy * y
    const overlap = radius - Math.abs(offset)
    if (overlap <= 0) return
    if (overlap < depth) {
      nx = x * Math.sign(offset || 1)
      ny = y * Math.sign(offset || 1)
      depth = overlap
    }
  }
  const u = clamp(-(dx * a + dy * b) / 2, -halfLength, halfLength)
  const v = clamp(-(dy * a - dx * b) / 2, -halfWidth, halfWidth)
  impulse(car, nx, ny, u * a - v * b, u * b + v * a, depth, other)
}

function barriers(car: Car) {
  const p = car.pose
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
  const { halfLength, halfWidth } = specs[p.model]
  const extent = Math.abs(s) * halfLength + Math.abs(c) * halfWidth
  const side = p.d < 8.2 ? -1 : 1
  const depth = extent - (side < 0 ? p.d - 1 : 15.4 - p.d)
  if (depth > 0) {
    const arm = -side * (clamp(s * 12, -1, 1) * halfLength * c - clamp(c * 12, -1, 1) * halfWidth * s)
    impulse(car, 0, side, arm, -side * extent, depth)
  }
}

interface Snapshot {
  tick: number
  car: Car
  cars: Traffic[]
}

export function createSim(seed = 1) {
  let tick = 0
  let car = newCar(0, LANES[1])
  let cars = populate(seed)
  return {
    get tick() { return tick },
    step(input: TickInput) {
      if (input.tick !== tick + 1) throw new RangeError('Expected tick '+(tick+1)+', received '+input.tick)
      // Commit menu swaps at a tick boundary, preserving pose and momentum.
      if(input.model !== undefined && input.model !== car.pose.model) {
        if(!Number.isInteger(input.model) || !specs[input.model]) throw RangeError('Unknown car')
        car.pose.model=input.model
        car.pose.rpm=Math.min(car.pose.rpm,specs[input.model].limit)
        car.pose.gear=Math.min(car.pose.gear,specs[input.model].GEARS.length-1)
        car.shift=car.boost=0
      }
      if(input.reset) this.reset()
      const p = car.pose
      if (tick % 12 === 0) plan(cars, p)
      advance(car, input, road(p.s))
      for (const a of cars) {
        move(a)
        if (a.dir > 0) collide(car, a)
      }
      barriers(car)
      p.s = wrap(p.s)
      tick++
    },
    read(): Frame {
      const traffic: TrafficPose[] = []
      for (const a of cars) {
        const ds = distance(a.s, car.pose.s)
        if (ds > 640 || ds < -230) continue
        const { id, model, highSpeed, s, d, speed, yaw, brake, signal, signalTicks } = a
        traffic.push({ id, model, highSpeed, s, d, speed, yaw, brake, signal, signalTicks })
      }
      const {pose} = car
      return { tick, player: { ...pose, tread:pose.tread.slice(), wheelSlip:pose.wheelSlip.slice() }, traffic }
    },
    snapshot(): Snapshot {
      return structuredClone({ tick, car, cars })
    },
    restore(snapshot: Snapshot) {
      ;({ tick, car, cars } = structuredClone(snapshot))
    },
    reset() {
      for (let i = 0; i < LENGTH; i += 10) {
        const s = wrap(car.pose.s + i)
        for (const lane of [1, 2, 0]) {
          if (cars.some(a => a.dir > 0 && (a.lane === lane || Math.abs(a.d - LANES[lane]) < 2.6)
            && Math.abs(distance(a.s, s) - 10) < 31)) continue
          car = newCar(s, LANES[lane], undefined, car.pose.model)
          car.pose.resetTick=tick+1
          return
        }
      }
    }
  }
}
