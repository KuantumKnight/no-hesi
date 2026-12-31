import { advance, clamp, DT, specs, newCar, type Car } from './dynamics.ts'
import { parkingBays, apart, distance, EDGE, follow, fork, green, isLocal, LANES, LENGTH, localMetres, localStops, phase, rightEdge, road, ROUTES, transfer, wrap } from './road.ts'
import { temperaments, variety } from './temperament.ts'
import type { CarPose, Player, TickInput, TrafficPose, Frame } from './types.ts'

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
  // Quick drivers on the left, careful ones and trucks on the right.
  [1,7,5,1,7,0,1,5],
  [0,1,3,0,6,5,0,3,1,2,6],
  [2,8,4,0,6,8,2,3,4,8,6]
]
const fastModels = [9,10]
const fastSignalTicks=42
const raceBraking=9.6
// Racers inside this range of a quick player race that player.
const DUEL=650, DUEL_TOP=84
// A repeatable coin toss for one driver at one moment.
const chance=(id:number,at:number)=>{
  let h=Math.imul(id^0x9e3779b9,0x85ebca6b)^Math.imul(at+0x632be5ab,0xc2b2ae35)
  h=Math.imul(h^h>>>15,0x2c1b3c6d)
  return ((h^h>>>13)>>>0)/4294967296
}
// Traffic holds its line. Being fast is no reason for anyone to move: only a
// car sitting on the bumper, or a flash of headlights, puts them under pressure.
const CLOSE=26
// Seconds of tailgating before a driver reacts. Stubborn ones take longer.
const nerve=(a:{id:number,model:number})=>1.1+2.2*(1-temperaments[a.model].obey)+.6*chance(a.id,1)
// Seconds a driver keeps looking for a safe gap after agreeing to move.
const LOOKING=7
// Drivers hold their lane but press on when somebody quick fills the mirror.
const PRESS=1.4

// Traffic lives within 4.3 km of the player. A car that falls out of one end
// comes back in at the other, far beyond sight.
export const BUBBLE = 8600
const WAVE = 80

// Ahead of a quick player, commuters drift into a rhythm: two cars abreast with
// the middle open, then one in the middle with both sides open. The pattern
// rolls along at RHYTHM m/s, so it depends on nothing but the tick.
const BARS = 300, BAR = LENGTH / BARS, RHYTHM = 26
const FORM = [-70, 560] // metres ahead of the player
// Lane changes inside the pattern happen this far off, by this share of drivers.
const SORT = 170, MIX = .3
// Where a lane's car belongs in one bar. Bars vary a little, and so do drivers.
export function beat(bar: number, lane: number) {
  const n = ((bar % BARS) + BARS) % BARS
  return (bar + (lane === 1 ? .5 : 0) + (chance(n, 7) - .5)*.16) * BAR + (chance(n*3 + lane, 11) - .5)*5
}
// How far each commuter near the player is from its place, and its lane.
function rhythm(cars: Traffic[], p: Player, tick: number) {
  const places = new Map<Traffic, {off: number, to: number}>()
  const taken = LANES.map(() => new Set<number>()), spare: {a: Traffic, bar: number}[] = []
  if (isLocal(p.route) || p.speed*Math.cos(p.yaw) < 24) return places
  const origin = RHYTHM*tick*DT
  // Nobody leaves the player's own lane just because they are coming.
  const mine = LANES.findIndex(d => Math.abs(d - p.d) < 1.9)
  for (let lane = 0; lane < 3; lane++) {
    const line = cars.filter(a => a.dir > 0 && a.lane === lane && !a.highSpeed && (a.route ?? 0) === (p.route ?? 0))
      .map(a => ({a, ahead: distance(a.s, p.s)})).filter(({ahead}) => ahead > FORM[0] && ahead < FORM[1]).sort((a, b) => a.ahead - b.ahead)
    let last = -Infinity
    for (const {a, ahead} of line) {
      const at = p.s + ahead - origin
      // One car to a place. The next driver back takes the next one along.
      const bar = Math.max(last + 1, Math.round(at/BAR - (lane === 1 ? .5 : 0)))
      last = bar
      taken[lane].add(bar)
      places.set(a, {off: beat(bar, lane) - at, to: lane})
      // Crowded out of the nearest place, and far enough off to sort it out.
      if (beat(bar, lane) - at > BAR*.6 && ahead > SORT && lane !== mine) spare.push({a, bar: Math.round(at/BAR)})
    }
  }
  // Spare drivers fill a hole in the next lane instead of queueing.
  for (const {a, bar} of spare) for (const lane of [a.lane - 1, a.lane + 1]) {
    if (!taken[lane] || taken[lane].has(bar) || (!lane && !temperaments[a.model].farLeft)) continue
    taken[lane].add(bar)
    places.get(a)!.to = lane
    break
  }
  // Now and then somebody changes lanes for their own reasons, always far
  // enough ahead to be read, so no two gaps come up quite the same.
  for (const [a, place] of places) {
    const ahead = distance(a.s, p.s), mood = Math.floor(tick/1440 + a.id*.37)
    if (place.to !== a.lane || a.lane === mine || ahead < SORT || chance(a.id*3 + a.lane, mood) > MIX) continue
    const lane = a.lane === 1 ? (chance(a.id, mood) < .5 && temperaments[a.model].farLeft ? 0 : 2) : 1
    place.to = lane
  }
  return places
}

interface Traffic extends TrafficPose {
  dir: number
  lane: number
  cruise: number
  accel: number
  drift: number
  wait: number
  hurry?: boolean // Moving over for a faster player
  asked?: number // Recent headlight flashes from the player
  askedFor?: number // Seconds until those are forgotten
  aside?: number // Seconds left of trying to clear the lane
  refused?: number // Seconds left of deliberately staying put
  pressure?: number // Seconds the player has been on this car's bumper
  corner?: number // Metres along the side street, negative on entry, positive on exit
  indicating?: boolean // Distinguish route and intersection turns from lane changes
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
    // One of every three ten-car packs gets a racer. Nominate a slot and
    // draw its pace in every pack to keep the rest of the seeded fleet stable.
    let racePack=0
    for (let lane = 0; lane < 3; lane++) {
      const count = (dir > 0 ? [90, 80, 70] : [70, 80, 90])[lane]
      const gap = BUBBLE / count
      let fastSlot = 0
      for (let i = 0; i < count; i++) {
        if(i%10===0){
          const pick=random()*10
          fastSlot=i+Math.floor(pick)
          if(cars.length%30===0)racePack=Math.floor((pick%1)*3)
        }
        const highSpeed=i===fastSlot && Math.floor(cars.length/10)%3===racePack
        const choices=highSpeed?fastModels:commuters[lane]
        let slot=Math.floor(random()*choices.length)
        while(i && choices[slot]===cars[cars.length-1].model) slot=(slot+1)%choices.length
        const model=choices[slot]
        let s = gap * (i + .5 + (random() - .5) * .56)
        // Bunch each lane at a different point, so a thick patch in one lane
        // sits beside an opening in another and there is a line to find.
        s += WAVE * Math.sin(Math.PI*2*(s/BUBBLE*5 + lane/3))
        let speed = (dir > 0 ? [30, 27, 25] : [34, 27, 22])[lane] + 7 * (random() - .5)
        if (dir > 0) {
          if (!i) {
            s = [46, 82, 20][lane]
            speed = [31, 22, 19][lane]
          }
          if (i === count - 1) s = BUBBLE - [14, 55, 34][lane]
          if (i === 1) s = [151, 147, 116][lane]
        }
        const pace=i===fastSlot ? random() : 0
        const cruise=highSpeed ? (43+11*pace)*1.35 : Math.min(39.5,speed*temperaments[model].pace*variety(cars.length+1))
        // Enter a moving pack below free-flow speed, with room to brake.
        if(highSpeed)speed+=13
        cars.push({
          id: cars.length + 1, model, highSpeed, dir, lane, s: wrap(s > BUBBLE/2 ? s - BUBBLE : s), route: 0, d: dir * LANES[lane],
          speed, cruise, yaw: dir < 0 ? Math.PI : 0, brake: 0, drift: 0, accel: 0,
          wait: highSpeed ? random()*.55 : 3 + random() * 12,
          signal: 0, signalTicks: 0
        })
      }
    }
  }
  return cars
}

// Ask whoever is directly ahead to let the player by. Some need asking twice,
// some refuse, and racers take it as a challenge.
function flash(cars: Traffic[], p: Player, tick: number) {
  if (isLocal(p.route)) return
  let nearest: Traffic | undefined, gap = 140
  for (const a of cars) {
    if (a.dir < 0 || isLocal(a.route) || Math.abs(apart(p.s, p, a)) > 2) continue
    const ds = distance(a.s, p.s)
    if (ds > 0 && ds < gap) {
      gap = ds
      nearest = a
    }
  }
  if (!nearest) return
  nearest.asked = (nearest.asked ?? 0) + 1
  nearest.askedFor = 6
  const {flashes, react, obey} = temperaments[nearest.model]
  if (nearest.highSpeed || nearest.asked < flashes || nearest.aside || nearest.refused) return
  // Having made up their mind, a driver sticks to it for a while.
  // Being asked works better than being followed, but it is never certain.
  if (chance(nearest.id, tick) < .35 + .55*obey) nearest.aside = LOOKING + react
  else nearest.refused = 7
}

// Stations span different physical distances on each deck. Brake and turn
// in metres so all streets have the same clearance at the stop bar.
const streets = ROUTES.map(({local,from,to,ramp,limit,entry,rejoin},i) => {
  if (!local) return
  const route=i+1
  const stops = localStops.filter(stop=>stop.route===route).map(({s})=>({
    s, at:localMetres(s,route), scale:road(s,0,route).scale
  })).sort((a,b)=>a.s-b.s)
  return {route,from,to,ramp,limit,entry,rejoin,stops,first:stops[0],last:stops[stops.length-1]}
})
type Street = NonNullable<typeof streets[number]>
const branches = Array.from({length:ROUTES.length+1},(_,parent) =>
  ROUTES.flatMap((r,i)=>r.entry===parent ? [i+1] : []))
const streetExits = branches.map(routes=>routes.filter(isLocal))
const takesExit = (a:Traffic, route:number) => a.lane > 0 && (!a.highSpeed || !isLocal(route))
  && (route<=3 ? (a.id*7 + (route-1)*3) % 5 < 2 : chance(a.id,route+13)<.4)
const DECEL=2.8, SLOW_AT=55
const streetPace=(id:number,limit:number,rain:number)=>limit*(.9+.1*chance(id,4))*(1-.1*rain)

// The opposite lane connects two side streets and never extends onto a
// one-way ramp. Both turns are quarter circles tangent to the adjoining lanes.
const RADIUS = 9, ARC = Math.PI*RADIUS/2, PAD = 43 + LANES[0] - RADIUS, TURN = PAD + ARC
const INBOUND=12-2.4, OUTBOUND=12+2.4
function streetPosition(a:Traffic, street:Street) {
  const u = a.corner ?? 0
  if (!u) return localMetres(a.s,street.route)
  return u < 0 ? street.last.at+INBOUND-RADIUS-u : street.first.at+OUTBOUND+RADIUS-u
}
function cornerPose(a:Traffic, street:Street, u:number, enter=u<0) {
  const theta = Math.min(Math.abs(u),ARC)/RADIUS
  const stop = enter ? street.last : street.first
  const along = RADIUS*(1-Math.sin(theta))
  const delta = enter ? INBOUND-along : OUTBOUND+along
  const s = stop.s + delta/stop.scale
  a.s = s + (stop.at+delta-localMetres(s,street.route))/stop.scale
  a.d = LANES[0] - RADIUS*(1-Math.cos(theta)) - Math.max(0,Math.abs(u)-ARC)
  a.yaw = Math.PI + (enter ? theta : -theta)
  a.corner = u
}
function indicate(a:Traffic, direction:number) {
  if (a.signal && !a.indicating) return
  if (a.signal !== direction) a.signalTicks = 0
  a.signal = direction
  a.indicating = !!direction
}

function streetPlan(a:Traffic, street:Street, nearby:Traffic[][], center:number, player:Player, rain:number, tick:number) {
  const {route,limit,first,last,from,to,ramp,entry,rejoin} = street
  const half = trafficModels[a.model].length*.5
  const at = streetPosition(a,street)
  const corner = a.corner ?? 0
  const split = fork(a.s,a.route)
  const exit = (to-a.s)/ramp
  const joining = a.dir>0 && exit<1 && !isLocal(rejoin)
  let target = streetPace(a.id,limit,rain)
  // Keep one braking curve across the route boundary, reaching local pace
  // as the deceleration lane separates from the expressway.
  const entering=a.dir>0 && at<SLOW_AT && !isLocal(entry)
  if (entering) target=Math.sqrt(target**2+2*DECEL*(SLOW_AT-at))
  if (joining) target += Math.max(0,a.cruise-target)*(1-exit)
  const scale=road(a.s,0,route).scale
  const bend = road(clamp(a.s + 14*a.dir/scale,from,to),0,route).curvature
  target = Math.min(target,Math.sqrt(3.4/Math.max(1e-5,Math.abs(bend))))
  const stopFor = (gap:number,speed = 0) => {
    // Bound the closing speed by the space to brake. In the final metre use
    // a creeping approach so even a queue of heavy vans comes fully to rest.
    const room = Math.max(0,gap-.18*a.speed)
    const safe = Math.sqrt(speed*speed + 6*room)
    target = Math.min(target,safe,speed + 1.3*room)
    if (gap < .12 && speed < .05) target = 0
  }
  for (const stop of street.stops) {
    if (a.dir<0 && stop===last) continue
    const gap = (stop.at-at)*a.dir - half - (a.dir<0 ? 24 : 0)
    if (gap < 0 || gap > 100 || green(stop.s,tick)) continue
    // Clear an amber only when already too close to stop comfortably.
    if (phase(stop.s,tick)<1920 && gap < a.speed*a.speed/9) continue
    stopFor(gap-.9)
  }
  if (a.dir<0) {
    const toTurn = at - (first.at+OUTBOUND+RADIUS)
    if (corner || toTurn < 34) target = Math.min(target,5.3)
    indicate(a,corner || toTurn<40 ? 1 : 0)
    // Side-street arrivals yield at the mouth until cross traffic has green.
    if (corner<0 && a.d+half < -7 && (phase(last.s,tick)<1920 || phase(last.s,tick)>2660)) stopFor(-7.5-a.d-half)
  } else {
    const turn = branches[route].some(exit=>takesExit(a,exit) && ROUTES[exit-1].from-a.s>0 && ROUTES[exit-1].from-a.s<38)
    indicate(a,exit<.72 ? -1 : turn || (a.s-from)<ramp*.6 ? 1 : 0)
  }
  const check = (b?:Traffic) => {
    const other = b ?? player
    if (Math.abs(other.s-a.s)>120) return
    const same = other.route===a.route
    const merging = split?.merging && split.offset<28 && (other.route??0)===rejoin && split.route===a.route
    if (!same && !merging && Math.abs(apart(a.s,a,other))>2.45) return
    if (same && (!b || a.dir>0) && Math.abs(other.d-a.d)>2.45) return
    if (merging && other.d < a.d-2.45) return
    const ds = !same ? (other.s-a.s)*scale*a.dir : b && a.dir<0 ? at-streetPosition(b,street)
      : (localMetres(other.s,route)-localMetres(a.s,route))*a.dir
    const speed = b ? b.speed : Math.max(0,player.speed*Math.cos(player.yaw)*a.dir)
    if (ds<=0) {
      // A faster vehicle is about to draw level on the receiving road.
      if (merging && ds>-12-(speed-a.speed)*2 && speed>a.speed) target = Math.min(target, a.speed*.65)
      return
    }
    const gap = ds-half-(b ? trafficModels[b.model].length*.5 : specs[player.model].halfLength)
    stopFor(gap-2.5,speed)
    target = Math.min(target, Math.max(0,(gap-2.5)*.65+speed*.27))
  }
  check()
  for (let i=center-1;i<=center+1;i++) for (const b of nearby[i]) if (b!==a) check(b)
  const gain=target>=a.speed ? 1.5 : entering ? 3 : 5
  a.accel = clamp((target-a.speed)*gain, -6.8,temperaments[a.model].accel)
  if (target===0 && a.speed<.2) a.accel=-a.speed*10
  a.brake = a.accel < (a.brake ? -.5 : -1.15) || a.speed<.4 ? 1 : 0
}

function plan(cars: Traffic[], player: Player, rain = 0, tick = 0) {
  // Index directions separately. A racer at maximum speed needs more
  // than one 150 m section to stop even on an empty straight.
  const count = Math.floor(LENGTH / 150)
  const buckets = () => Array.from({length:count}, () => [] as Traffic[])
  const forward = buckets(), oncoming = buckets()
  const section = (s: number) => Math.floor(s / LENGTH * count)
  for (const a of cars) {
    if (a.corner===TURN) {
      // Re-enter out of sight on the far cross street, one vehicle at a time.
      if (cars.some(b=>b!==a && b.route===a.route && (b.corner??0)<-TURN+18)) continue
      cornerPose(a,streets[a.route!-1]!, -TURN)
      a.speed=5.3
    }
    const sections = a.dir > 0 ? forward : oncoming
    sections[section(a.s)].push(a)
  }
  // A driver in the middle of a lane change is unpredictable. Hold still for them.
  const steady=LANES.findIndex(d=>Math.abs(player.d-d)<1)
  const pace=player.speed*Math.cos(player.yaw)
  // The two closest racers take the player on. The rest have their own race.
  const duel = pace>28 ? cars.filter(a=>a.highSpeed && a.dir>0 && (a.route??0)===(player.route??0) && Math.abs(distance(a.s,player.s))<DUEL)
    .sort((a,b)=>Math.abs(distance(a.s,player.s))-Math.abs(distance(b.s,player.s))).slice(0,2) : []
  const places = rhythm(cars, player, tick)
  const gap = [0,0,0], lead = [0,0,0], flank = [false,false,false], racing = [false,false,false], clear = [true,true,true], tight = [true,true,true]
  for (const a of cars) {
    if (a.corner===TURN) continue
    const sections = a.dir > 0 ? forward : oncoming
    const center = section(a.s)
    const street = streets[(a.route??0)-1]
    if (street) {
      streetPlan(a,street,sections,center,player,rain,tick)
      continue
    }
    // Reserve both lanes until the lane change is complete.
    const fast=a.highSpeed
    const mood=temperaments[a.model]
    const look=fast?400:390
    gap.fill(look)
    lead.fill(a.cruise)
    racing.fill(false)
    clear.fill(true)
    tight.fill(true)
    flank.fill(false)
    const length=trafficModels[a.model].length
    const lane = a.lane
    let yielding = false, courtesy = false
    const split = a.dir > 0 ? fork(a.s,a.route) : null
    // The driver has noticed the flash and is looking for a way out.
    const asked = !!a.aside && a.aside < LOOKING
    let manners = false, behindRacer = false, pressed = false
    // Distance ahead of the player along the road, negative when behind.
    const ahead=a.dir>0 && (a.route??0)===(player.route??0) ? distance(a.s,player.s) : -Infinity
    function check(b?: Traffic) {
      const other = b ?? player
      const ds = distance(other.s, a.s) * a.dir
      if (Math.abs(ds)>look) return
      // Side by side at an exit or merge, compare the two roads in one frame.
      // Before a merge, plan for the lane the other car is about to be in.
      const parallel = (other.route ?? 0) === (a.route ?? 0)
      const joining = split?.merging && split.offset < 34 && other.d <= EDGE[1] &&
        (other.route??0)===(split.route===a.route?split.parent:split.route)
      const beside = parallel || joining
        ? other.d : a.d + apart(a.s, a, other)
      if (!Number.isFinite(beside)) return
      const room = Math.abs(ds)-length*.5-(b?trafficModels[b.model].length*.5:specs[player.model].halfLength)
      const speed = b ? b.speed : player.speed * Math.cos(player.yaw)
      // Give commuters enough time to signal and clear a closing racer.
      // The player in between is the racer's problem, not theirs.
      if (!fast && parallel && b?.highSpeed && b.lane===lane && ds<0 && !(steady===lane && ahead>0 && ahead<-ds) && room<Math.max(145,(b.cruise-a.speed)*11)) yielding=behindRacer=true
      // Drop back in line for a quicker commuter waiting behind.
      if (!fast && parallel && b && !b.highSpeed && b.lane===lane && ds<0 && !(steady===lane && ahead>0 && ahead<200) && room<40 && b.cruise>a.cruise+1.5) manners=true
      if (!b && parallel && !fast && ds<0 && steady===lane && room<CLOSE && pace>a.speed-2.5) pressed=true
      if (b && parallel && !b.highSpeed && Math.abs(ds)<40) flank[b.lane]=true
      for (let j = 0; j < 3; j++) {
        if (!(parallel && b?.lane === j) && Math.abs(beside - a.dir * LANES[j]) > 2.45) continue
        if (ds > 0 && room < gap[j]) {
          gap[j] = room
          lead[j] = speed
          racing[j] = !!b?.highSpeed
        }
        // Check the closing distance on both sides of the merge. An empty
        // blind spot alone is insufficient when another racer is approaching.
        const closing=Math.max(0,ds>0?a.speed-speed:speed-a.speed)
        let safety:number
        if(fast){
          safety=ds>0 ? a.speed*.4+closing*(.45+closing/18)
            : speed*.4+closing*(1.35+closing/16)
        }else if(ds>0){
          safety=a.speed*.84+(a.speed-speed)*2.3
        }else{
          safety=b?.highSpeed ? speed+closing*(3.3+closing/18)
            : b ? speed*.8+(speed-a.speed)*2.7 : speed*.7+closing*5
        }
        if (room < Math.max(10,safety)) clear[j] = false
        // Making way on request, a driver settles for a smaller, still safe gap.
        if (room < Math.max(8,speed*.25+closing*(ds>0?1.5:2.6))) tight[j] = false
      }
    }
    if (a.dir > 0) check()
    const radius = Math.ceil(look * count / LENGTH)
    for (let i = -radius; i <= radius; i++) {
      const index = (center + i + count) % count
      for (const b of sections[index]) if (b !== a) check(b)
    }
    // Pressure builds while the player stays close and drains when they drop
    // back. A driver who has had enough either moves over or digs in.
    const built = a.pressure ?? 0
    a.pressure = pressed || built < 0 ? built + .1 : Math.max(0, built - .2)
    if (a.pressure > nerve(a) && !a.aside && !a.refused) {
      // Below zero: tailgating is ignored for a while, though a flash still counts.
      a.pressure = -5
      if (chance(a.id, tick) < .1 + .5*mood.obey) a.aside = LOOKING
    }
    // The through lanes keep flowing past an exit. Only the ramp itself
    // and cars beside its mouth need to hold their line for merging traffic.
    const onRamp = split && split.route===a.route
    const holdLine = onRamp || (split && split.offset<EDGE[1] && lane>0)
    const place = onRamp ? undefined : places.get(a)
    // Racers near the player have to weave as well. Nobody parts for them.
    if (place) yielding = behindRacer = false
    if (asked) yielding=courtesy=true
    // Commuters change lanes for a reason: a slower car close ahead, or
    // somebody faster behind. Otherwise they stay where they are.
    // Is lane j open, and does it actually get this driver past?
    const passes = (j: number) => clear[j] && (j>0 || mood.farLeft) && gap[j]>gap[lane]+12 &&
      (gap[j]>a.speed*4 || lead[j]>lead[lane]+1.5)
    // Racers near a quick player hunt them down from behind, then keep just
    // within reach in front, so the race stays close.
    const rival = duel.includes(a)
    // Each spell of a race is an attack or a breather, so the lead changes hands.
    const attack = rival && chance(a.id, Math.floor(tick/1080 + a.id*.37)) < .6
    // Never slow down in the player's own lane. That is a roadblock, not a race.
    const blocking = lane===steady && ahead>0 && ahead<240
    const goal = !rival ? a.cruise : ahead<0 ? clamp(pace+(attack || ahead<-160 ? 11 : 1), a.cruise*.8, DUEL_TOP)
      : clamp(pace + (attack || blocking ? (ahead<120 ? 6 : 1) : ahead<60 ? 0 : -5), blocking ? a.cruise : a.cruise*.86, DUEL_TOP)
    if (rival) a.wait = Math.min(a.wait, .5)
    const closing = gap[lane] < a.speed * mood.look && lead[lane] < goal - mood.urge
    // Hold still for a player closing in from behind, so the gap they picked stays put.
    const swap = place && !asked && place.to !== lane && clear[place.to]
    const committed = !fast && !yielding && !swap && (!!place ||
      lane===steady && pace>a.speed+3 && ahead>0 && ahead<Math.max(60,(pace-a.speed)*5))
    if (!committed && (a.wait <= 0 || (yielding && a.wait < 15)) && !a.signal && Math.abs(a.d * a.dir - LANES[lane]) < .2 && !holdLine) {
      if(asked && (tight[lane+1] || tight[lane-1])){
        a.lane+=tight[lane+1]?1:-1
      }else if(swap){
        a.lane=place.to
      }else if(fast && closing){
        // Compare the room ahead four seconds from now. A faster moving
        // queue can be a better overtaking line than a longer, slower gap.
        let best=gap[lane]+4*lead[lane]+4
        for(let j=lane-1;j<=lane+1;j+=2){
          // In a race, a gap that only just fits will do.
          if(!(rival ? tight[j] : clear[j]))continue
          const score=gap[j]+4*lead[j]
          if(score>best){
            a.lane=j
            best=score
          }
        }
      }else if(fast){
        if(lane===0 && clear[1] && gap[1]>a.speed*2.7)a.lane++
      }else if (yielding && (clear[lane + 1] || (behindRacer && tight[lane+1]))) a.lane++
      else if (yielding && lane>0 && clear[lane-1] && (!courtesy || ahead>95))a.lane--
      else if (!yielding && closing && passes(lane-1)) a.lane--
      else if (!yielding && closing && mood.undertake && passes(lane+1)) a.lane++
      else if (!yielding && !closing && manners && clear[lane+1] && gap[lane+1]>a.speed*1.2) a.lane++
      if (lane !== a.lane) {
        a.hurry = courtesy
        a.aside = 0
        a.wait = mood.patience + (fast ? .15 : .7)*(a.id%3)
        a.signal = Math.sign(a.lane - lane)
        a.signalTicks = 0
      }
    }
    // The player is indicating into this lane from just ahead. Leave a space.
    const merging = !fast && ahead<4 && ahead>-42 && Math.abs(player.signal ?? 0)===1 && steady>=0 && lane===steady+player.signal!
    // Three abreast is a wall. Ahead of the player the left lane pulls on and
    // the right lane eases off until there is a way through.
    let target = goal * (1 - .1*rain)
    if (place && !asked) target = (RHYTHM + clamp(place.off*.16, -5, 6)) * (a.route ? road(a.s, 0, a.route).scale : 1)
    else if (!fast && ahead>12 && ahead<450 && flank[(lane+1)%3] && flank[(lane+2)%3])
      target *= [1.34,1.08,.8][lane]
    else if (!fast && courtesy && !a.signal) target = Math.max(target,Math.min(pace,a.cruise*(asked?1.32:1.22)))
    // Drivers who will not move still feel the car behind and press on.
    if (!fast && !asked && lane===steady && ahead>0 && (place ? (a.pressure>.8 || a.pressure<0) && ahead<CLOSE+8 && pace>a.speed-3 : ahead<110 && pace>a.speed))
      target = Math.max(target, Math.min(pace+(place?3:0), a.cruise*PRESS))
    if (merging) target = Math.min(target,pace-2)
    let leaving=false
    if (a.dir>0 && !fast && (streetExits[a.route??0].length || a.indicating)) {
      const exit = streetExits[a.route??0].find(route=>{
        const r=ROUTES[route-1]
        return a.s<r.from && a.s>r.from-180 && takesExit(a,route)
      })
      if (exit) {
        const r=ROUTES[exit-1], left=localMetres(r.from,a.route)-localMetres(a.s,a.route)
        const approach=Math.sqrt(streetPace(a.id,r.limit,rain)**2+2*DECEL*(left+SLOW_AT))
        leaving=approach<target
        target = Math.min(target,approach)
        if (left<a.speed*2.7) indicate(a,1)
      } else if (a.indicating) indicate(a,0)
    }
    // Slow for a bend before reaching it. Racers carry more speed through.
    for (const reach of [0, 70]) {
      const {curvature} = road(a.s + reach*a.dir, 0, a.route)
      target = Math.min(target, Math.sqrt((fast ? 11 : 6) / Math.max(1e-5, Math.abs(curvature))))
    }
    // Opening a gap is a lift of the throttle, never a stab of the brakes.
    let accel = fast ? target - a.speed : leaving ? Math.max((target-a.speed)*3,-3.4) : Math.max(target-a.speed,-1)
    for (let j = 0; j < 3; j++) {
      if (a.lane !== j && Math.abs(a.d - a.dir * LANES[j]) > 2.45) continue
      const follow = 3 + a.speed * mood.headway * (1 + .2*rain)
      if(fast && racing[j]){
        // Another racer can stop as hard as we can. Leave one planning
        // interval and a reaction margin even when its brake lights are off.
        const safe=Math.sqrt(lead[j]**2+2*raceBraking*Math.max(0,gap[j]-3-.28*a.speed))
        accel=Math.min(accel,(safe-a.speed)*10)
      }
      if(fast && a.speed>lead[j]){
        // Keep a stopping margin while attacking slower traffic. Apply this
        // to the old lane as well until the car actually clears its leader.
        const closing=a.speed-lead[j]
        accel=Math.min(accel,(Math.sqrt(18*Math.max(0,gap[j]-6-.52*closing))-closing)*5)
      }
      // Carry speed through the pass when the old lane remains clear for
      // the entire lateral move. The braking envelope above still applies.
      if(fast && a.lane!==j && gap[j]>12+Math.max(0,a.speed-lead[j])*1.5)continue
      accel = Math.min(accel, (gap[j] - follow) * (fast?.37:.28) + (lead[j] - a.speed) * (fast?.78:.88))
    }
    a.accel = clamp(accel, fast ? -raceBraking : -8.2, mood.accel*(asked && !fast ? 1.4 : 1))
    // Lift off for small corrections. Brake lights mean real braking, and they
    // stay on until it ends instead of flickering.
    a.brake = a.accel < (a.brake ? -.7 : -1.7) || a.speed < .4 ? 1 : 0
  }
}

export const signalDelay=(a:{highSpeed:boolean,hurry?:boolean,model:number})=>
  a.highSpeed || a.hurry ? fastSignalTicks : temperaments[a.model].signal

// A driver exiting from the middle lane has to cross the outside through
// lane. Check the entire crossover, including a car closing from behind.
function canExit(a:Traffic, street:Street, cars:Traffic[], player:Player){
  if (Math.abs(a.d-LANES[a.lane])>.6) return false
  if (a.lane===2) return true
  const scale=road(a.s,0,a.route).scale
  const seconds=clamp(55/Math.max(street.limit,a.speed-4),2,5)
  const blocked=(b:CarPose,speed:number)=>{
    if ((b.route??0)!==street.entry || b.d<a.d+1.8) return false
    const gap=(b.s-a.s)*scale
    const closing=gap>0 ? a.speed-speed : speed-street.limit
    return Math.abs(gap)<9+Math.max(0,closing)*seconds
  }
  if (blocked(player,player.speed*Math.cos(player.yaw))) return false
  for (const b of cars) {
    if (b.dir<0 || b===a || !blocked(b,b.speed)) continue
    if (b.s<street.from && b.lane===2 && takesExit(b,street.route) && Math.abs(b.d-LANES[2])<.6) continue
    return false
  }
  return true
}

// Some drivers in the right-hand lanes take the exit. Both roads coincide where
// a branch starts and ends, so changing over there never moves the car.
function steer(a: Traffic, before: number, cars:Traffic[], player:Player) {
  if (a.route) {
    const r = ROUTES[a.route-1]
    if (a.s>=r.to || a.s<r.from) {
      a.route = a.s>=r.to ? r.rejoin : r.entry
      indicate(a,0)
    }
  }
  for (const route of branches[a.route??0]) {
    const {from} = ROUTES[route-1]
    if (before < from && a.s >= from && a.s < from + 60 && takesExit(a,route)) {
      const street=streets[route-1]
      if (street && !canExit(a,street,cars,player)) {
        indicate(a,0)
        break
      }
      a.route = route
      break
    }
  }
}

// Keep the seeded fleet and model frequencies intact when a route changes.
// Opposing commuters drive only between two through intersections.
function chooseRoad(a:Traffic, s:number, preferred:number) {
  const fits = (route:number) => {
    const street=streets[route-1]
    if (a.dir<0) return street && !a.highSpeed && a.lane===0 && s>street.first.s+36 && s<street.last.s-35
    const r=ROUTES[route-1]
    if (street && (a.highSpeed || a.lane===0)) return false
    return s>r.from+r.ramp && s<r.to-r.ramp
  }
  if (preferred && fits(preferred) && (a.dir<0 || a.id%10<7)) return preferred
  let choice=0, count=0
  for (let route=1;route<=ROUTES.length;route++) {
    if (!fits(route)) continue
    count++
    if (chance(a.id,route+7)*count<1) choice=route
  }
  return a.dir<0 || a.id%10<3 ? choice : 0
}
function place(a:Traffic, s:number, route:number, tick:number) {
  const street=streets[route-1]
  if (street || isLocal(a.route)) {
    a.corner=0
    a.indicating=false
    a.d=LANES[a.lane]*(street ? 1 : a.dir)
    a.yaw=a.dir<0 ? Math.PI : 0
    a.signal=a.signalTicks=a.drift=a.accel=a.brake=0
    a.speed=street ? street.limit*.9 : a.cruise
    if (street) for (const stop of street.stops) {
      const gap=(stop.at-localMetres(s,route))*a.dir-(a.dir<0?24:0)-trafficModels[a.model].length*.5
      if (gap>=0 && !green(stop.s,tick)) a.speed=Math.min(a.speed,Math.sqrt(5*Math.max(0,gap-1)))
    }
  }
  a.s=s
  a.route=route
}

function recycle(cars: Traffic[], p: Player, tick:number) {
  for (const a of cars) {
    const ds = distance(a.s, p.s)
    if (Math.abs(ds) <= BUBBLE/2) continue
    const s = wrap(a.s - Math.sign(ds)*BUBBLE)
    // Slide along to a free space instead of landing on somebody.
    for (let shift = 0; shift < 400; shift += 36) {
      const spot = wrap(s + Math.sign(ds)*shift)
      const route=chooseRoad(a,spot,p.route??0)
      const d=LANES[a.lane]*(isLocal(route) ? 1 : a.dir)
      if (cars.some(b => b !== a && b.dir === a.dir && (b.route ?? 0) === route && Math.abs(b.d - d) < 2.6
        && Math.abs(distance(b.s, spot)) < 34)) continue
      place(a,spot,route,tick)
      break
    }
  }
}

function move(a: Traffic, cars:Traffic[], player:Player) {
  if (a.corner===TURN) return
  a.wait -= DT
  if (a.aside) a.aside = Math.max(0, a.aside - DT)
  if (a.refused) a.refused = Math.max(0, a.refused - DT)
  if (a.askedFor) {
    a.askedFor = Math.max(0, a.askedFor - DT)
    if (!a.askedFor) a.asked = 0
  }
  a.speed = Math.max(0, a.speed + a.accel * DT)
  const street=streets[(a.route??0)-1]
  if (a.indicating) a.signalTicks++
  if (street && a.dir<0) {
    // Distance, position and heading share one parameter. Neither the tire
    // tracks nor the body jump as a car rounds the mouth of a side street.
    const step=a.speed*DT
    const toTurn = localMetres(a.s,street.route)-street.first.at-OUTBOUND-RADIUS
    if (a.corner || toTurn<=step) {
      const u = (a.corner || -toTurn)+step
      if ((a.corner??0)<0 && u>=0) {
        cornerPose(a,street,0,true)
        a.s-=u/street.last.scale
      } else cornerPose(a,street,Math.min(TURN,u))
      return
    }
  }
  const before = a.s
  a.s = wrap(a.s + a.speed * a.dir * DT / (a.route ? road(a.s, 0, a.route).scale : 1))
  if (a.dir > 0) steer(a, before,cars,player)
  const side=street ? 1 : a.dir
  const offset=LANES[a.lane] * side - a.d
  // Signal before leaving the lane. The planner reserves the new lane during this interval.
  const mood=temperaments[a.model]
  const delay=signalDelay(a)
  if (a.signal && !a.indicating && ++a.signalTicks>delay && Math.abs(offset)<.23) {
    a.signal=0
    a.signalTicks=0
  }
  const quick=a.highSpeed || !!a.hurry
  const sideSpeed=quick ? Math.max(3.1,mood.glide) : mood.glide
  const desired = a.signal && a.signalTicks<=delay ? 0 : clamp(offset * (quick ? 2.65 : mood.glide), -sideSpeed, sideSpeed)
  a.drift += (desired - a.drift) * 4 * DT
  a.d = side * clamp((a.d + a.drift * DT) * side, 2.1, 14.3)
  a.yaw = (a.dir < 0 ? Math.PI : 0) - Math.atan2(a.drift * a.dir, Math.max(7, a.speed))
}

// Contact coordinates are longitudinal / left in the local road tangent.
function impulse(car: Car, nx: number, ny: number, rx: number, ry: number, depth: number, other?: Traffic,
  heading=0, playerScale=1, otherScale=1) {
  const p = car.pose
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
  const along=Math.cos(heading), across=Math.sin(heading)
  const vx = p.speed * c - car.lateral * s - car.spin * ry - (other?.speed ?? 0)*along
  const vy = p.speed * s + car.lateral * c + car.spin * rx + (other?.drift ?? 0) - (other?.speed ?? 0)*across
  const normal = vx * nx + vy * ny
  const { MASS, INERTIA } = specs[p.model]
  const mass = other ? trafficModels[other.model].mass : Infinity
  const reduced = 1 / MASS + 1 / mass
  const push = (depth + .001) / reduced
  p.s += nx * push / MASS / playerScale
  p.d -= ny * push / MASS
  if (other) {
    other.s = wrap(other.s - nx * push / mass / otherScale)
    other.d += ny * push / mass
  }
  if (normal >= 0) return
  const arm = rx * ny - ry * nx
  const tangentArm = rx * nx + ry * ny
  const j = -1.12 * normal / (reduced + arm ** 2 / INERTIA)
  // A glancing touch slides along the panel. It costs speed and paint, not control.
  const glancing = Math.abs(nx) < .5 && Math.abs(normal) < 6
  const rub = glancing ? .12 : .32
  const drag = clamp((vx * ny - vy * nx) / (reduced + tangentArm ** 2 / INERTIA), -rub * j, rub * j)
  const x = j * nx - drag * ny, y = j * ny + drag * nx
  p.speed += (x * c + y * s) / MASS
  car.lateral += (y * c - x * s) / MASS
  const twist = (j * arm + drag * tangentArm) / INERTIA
  car.spin = clamp(car.spin + (glancing ? twist * .4 : twist), -4, 4)
  p.impact = Math.max(p.impact, clamp(-normal / 13, 0, 1))
  if (other) {
    other.speed = Math.max(0, other.speed - (x*along+y*across) / mass)
    other.drift += y / mass
    other.brake = 1
  }
}

function collide(car: Car, other: Traffic) {
  const p = car.pose
  let dx=distance(p.s,other.s)
  if (Math.abs(dx)>12) return
  let dy=apart(p.s,p,other)
  if (!Number.isFinite(dy)) return
  let yaw=other.yaw, heading=0, playerScale=1, otherScale=1
  if (p.route || other.route) {
    // The same station on a ramp and on its parent isn't necessarily the
    // same point. Project actual chassis centres into the player's road frame.
    const here=road(p.s,p.d,p.route), there=road(other.s,other.d,other.route)
    if (Math.abs(here.y-there.y)>2) return
    const x=here.x-there.x, z=here.z-there.z
    dx=x*Math.sin(here.yaw)+z*Math.cos(here.yaw)
    dy=x*Math.cos(here.yaw)-z*Math.sin(here.yaw)
    yaw+=there.yaw-here.yaw
    heading=other.corner ? yaw : there.yaw-here.yaw+(other.dir<0 ? Math.PI : 0)
    playerScale=here.scale
    otherScale=there.scale
  }
  if (Math.abs(dx) > 6.4 || Math.abs(dy) > 6.4) return
  const a = Math.cos(p.yaw), b = Math.sin(p.yaw)
  const c = Math.cos(yaw), d = Math.sin(yaw)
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
  impulse(car, nx, ny, u * a - v * b, u * b + v * a, depth, other,heading,playerScale,otherScale)
}

// Strength of the wake from the closest vehicle ahead. It fades smoothly with
// distance and offset, so pulling out to pass returns to clean air gradually.
export function slipstream(p: CarPose, cars: readonly (CarPose & {dir:number})[]) {
  if (p.speed < 12 || Math.cos(p.yaw) < .8 || isLocal(p.route)) return 0
  let draft = 0
  for (const a of cars) {
    if (a.dir < 0 || a.speed < 12) continue
    const ds=distance(a.s,p.s)
    if (ds<0 || ds>55 || isLocal(a.route)) continue
    const side = Math.abs(apart(p.s, p, a))
    if (side > 2.4) continue
    const { length, width } = trafficModels[a.model]
    const gap = ds - length * .5 - specs[p.model].halfLength
    if (gap < -1 || gap > 48) continue
    const across = clamp((2.4 - side) / 1.7, 0, 1)
    const size = clamp(width / 1.9, .9, 1.25)
    const near = clamp((48 - gap) / 40, 0, 1)
    draft = Math.max(draft, Math.min(1, size * near * near * across * across * (3 - 2 * across)))
  }
  return draft
}

const NOSE_AT = 14.6
function barriers(car: Car) {
  const p = car.pose
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
  const { halfLength, halfWidth } = specs[p.model]
  const extent = Math.abs(s) * halfLength + Math.abs(c) * halfWidth
  // Past the split a crash barrier divides the pavement. Take the nearer side.
  const split = fork(p.s,p.route)
  if (split && split.parent===(p.route??0) && split.offset >= NOSE_AT && !split.merging) {
    if (p.d > EDGE[1] + (split.offset - EDGE[1] + EDGE[0])*.5 && p.d < split.offset + EDGE[1] + 1)
      Object.assign(p, transfer(p, split.parent, split.route))
  }
  const left = EDGE[0], right = rightEdge(p.s,p.route)
  const side = p.d < (left + right)*.5 ? -1 : 1
  const depth = extent - (side < 0 ? p.d - left : right - p.d)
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
        car.shift=car.boost=car.limiter=0
      }
      if(input.reset) this.reset()
      const p = car.pose
      const signal = input.signal ?? 0, rain = clamp(input.rain ?? 0, 0, 1)
      p.signalTicks = signal && signal === p.signal ? (p.signalTicks ?? 0) + 1 : 0
      p.signal = signal
      if (input.flash && !p.flash) flash(cars, p, tick)
      p.flash = !!input.flash
      if (tick % 12 === 0) plan(cars, p, rain, tick)
      const path = road(p.s, 0, p.route)
      // Rain leaves the tunnel dry and falls as snow on the pass.
      if (rain && path.wet) path.wet = Math.max(path.wet, rain*.85*(1 - path.snow))
      advance(car, input, path, slipstream(p, cars))
      for (const a of cars) {
        move(a,cars,p)
        if (a.dir > 0 || isLocal(a.route)) collide(car, a)
      }
      barriers(car)
      p.s = wrap(p.s)
      const route = p.route ?? 0, next = follow(p.s, p.d, route).route
      if (next !== route) Object.assign(p, fork(p.s,route) ? transfer(p, route, next) : {route: next})
      p.route = next
      if (tick % 60 === 0) recycle(cars, p, tick)
      tick++
    },
    read(): Frame {
      const traffic: TrafficPose[] = []
      for (const a of cars) {
        const ds = distance(a.s, car.pose.s)
        if (ds > 640 || ds < -230 || a.corner===TURN) continue
        const { id, model, highSpeed, s, d, route, speed, yaw, brake, signal, signalTicks } = a
        traffic.push({ id, model, highSpeed, s, d, route, speed, yaw, brake, signal, signalTicks })
      }
      const {pose} = car
      return { tick, player: { ...pose, tread:pose.tread.slice(), wheelSlip:pose.wheelSlip.slice() }, traffic }
    },
    snapshot(): Snapshot {
      return structuredClone({ tick, car, cars })
    },
    restore(snapshot: Snapshot) {
      ;({ tick, car, cars } = structuredClone(snapshot))
      // Older saves predate the rack velocity state.
      car.steerRate??=0
      car.brakeHeld??=false
      // Saves from before the manual gearbox and tire relaxation.
      car.limiter??=0
      car.turn??=0
      car.yawGoal??=0
      car.assist??=0
      car.carve??=0
      car.grab??=0
      for(const wheel of car.wheels)wheel.angle??=0
    },
    // Move the whole scene to another place, traffic included.
    travel(s: number, route = 0) {
      const from = car.pose.s
      const destination=follow(s,LANES[1],route).route
      for (const a of cars) {
        const spot=wrap(a.s+s-from)
        place(a,spot,chooseRoad(a,spot,destination),tick)
      }
      const street=streets[destination-1]
      const parked=parkingBays.some(b=>b.route===destination && b.s===s)
      car = newCar(wrap(s), parked?20.3:LANES[1], parked?0:street?street.limit*.75:undefined, car.pose.model)
      car.pose.route = destination
      car.pose.resetTick = tick
    },
    reset() {
      const current=car.pose.route??0, street=streets[current-1]
      for (let i = 0; i < LENGTH; i += 10) {
        const offset=street && i<street.to-street.from ? (i%20===0 ? i/2 : -(i+10)/2) : i
        const s=wrap(car.pose.s+offset)
        if (street && i<street.to-street.from && (s<street.from+40 || s>street.to-40 ||
          street.stops.some(stop=>Math.abs(stop.at-localMetres(s,current))<40))) continue
        const route=follow(s,LANES[1],current).route
        for (const lane of (isLocal(route) ? [1,2] : [1,2,0])) {
          const candidate={route,d:LANES[lane]}
          if (cars.some(a=>a.dir>0 && Math.abs(distance(a.s,s)-10)<31 &&
            (Math.abs(apart(s,candidate,a))<2.6 || (a.route??0)===route && a.lane===lane))) continue
          car=newCar(s,LANES[lane],isLocal(route) ? ROUTES[route-1].limit*.7 : undefined,car.pose.model)
          car.pose.route = route
          car.pose.resetTick=tick+1
          return
        }
      }
    }
  }
}
