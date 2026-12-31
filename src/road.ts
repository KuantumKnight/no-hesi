// The road network. One 30 km loop with connecting roads that leave
// and rejoin on the right. Everything is addressed by station s along the main
// loop, metres right of the centerline d, and a route: 0 for the loop or n for
// branch n. Branches share a range of stations with their parent road. Each
// `scale` says how many real metres pass per station.
export const LENGTH = 30000
export const LANES = [3.6, 7.3, 11]
export const EDGE = [1, 15.4] as const // drivable limits of one carriageway
const FORK = 340, SEPARATION = 42, NOSE = 14.6

export const wrap = (s: number) => s - Math.floor(s / LENGTH) * LENGTH
export const distance = (s: number, origin: number) => wrap(s - origin + LENGTH / 2) - LENGTH / 2

type Point = readonly [east: number, north: number, height: number, name?: string]
// Kilometres east and north, metres above the sea.
const loop: Point[] = [
  [-5.05,3.25,62,'expressway'], [-5.32,2.45,55], [-5.2,1.6,58], [-4.72,.85,56], [-4.36,.2,54],
  [-4.3,-.4,56,'westBridge'], [-4.28,-1.08,63], [-4.26,-1.75,56,'island'],
  [-4.4,-2.45,44], [-4.3,-3.2,36], [-3.75,-3.82,40], [-2.95,-3.98,46], [-2.2,-3.68,50], [-1.66,-3.12,54],
  [-1.22,-2.62,57,'eastBridge'], [-.62,-2.02,66], [-.02,-1.42,56,'city'],
  [.55,-1,30], [1.2,-.74,15], [2,-.62,11,'downtown'], [2.85,-.5,11], [3.65,-.25,14], [4.4,.22,20,'industrial'],
  [5.02,.9,24], [5.24,1.7,30], [4.95,2.45,42], [4.3,2.92,56,'foothills'],
  [3.55,2.98,64], [2.85,2.78,66,'river'], [2.3,2.62,68], [1.65,2.6,78,'cliff'],
  [.95,2.78,92], [.2,2.72,102], [-.55,2.46,106], [-1.25,2.42,104,'tunnel'],
  [-1.95,2.6,98], [-2.6,2.98,90], [-3.15,3.45,82,'northcoast'], [-3.75,3.86,76], [-4.45,3.88,68]
]
interface Branch {
  name:string,from:string|number,to:string|number,shiftFrom?:number,shiftTo?:number,
  round:number,points:Point[],entry?:number,rejoin?:number,limit?:number,local?:boolean,ramp?:number,lead?:number
}
const branches: Branch[] = [
  {name:'Rocha Summit',from:'island',shiftFrom:120,to:'eastBridge',shiftTo:-90,round:190,points:[
    [-4.72,-3.02,74],[-4.7,-3.62,98],[-4.15,-4.2,118],[-3.3,-4.5,124],[-2.5,-4.32,104],[-2,-3.82,80]]},
  {name:'Harbor Front',from:'city',shiftFrom:140,to:'industrial',shiftTo:1500,round:200,points:[
    [1.15,-1.24,27],[1.95,-1.38,30],[2.8,-1.36,31],[3.65,-1.12,31],[4.42,-.66,29],[5,-.08,28],[5.24,.62,27]]},
  {name:'Alpine Pass',from:'foothills',shiftFrom:-1330,to:'northcoast',shiftTo:1150,round:150,points:[
    [5.16,3.2,105],[4.95,3.85,175],[4.3,4.2,245],[3.6,3.98,305],[3.05,3.78,345],[2.5,4.1,395],[2.15,4.75,440],
    [1.55,5.12,475],[.85,4.98,498],[.35,4.5,490],[-.2,4.22,455],[-.8,4.4,405],[-1.2,4.92,350],[-1.75,5.2,290],
    [-2.35,4.98,225],[-2.75,4.45,160]]},
  // Route IDs are permanent. Parent routes are built before their connectors.
  {name:'West Coast Viaduct',from:1330,to:3410,round:135,lead:160,points:[
    [-5.67,1.13,55],[-5.92,.8,49],[-5.48,.32,48],[-4.94,.48,51]]},
  {name:'Metropolitan Express',from:13000,to:16800,round:154,lead:215,points:[
    [1.62,-.80,41],[2.23,-.88,49],[2.76,-.67,47],[3.28,-.71,42],[3.73,-.26,36]]},
  {name:'Port Connector',from:14200,to:15800,entry:5,rejoin:2,ramp:240,lead:128,round:95,points:[
    [2.92,-1.21,51],[3.1,-1.62,48],[3.44,-1.54,38]]},
  {name:'Riverside Bypass',from:19600,to:22500,round:130,lead:195,points:[
    [4.05,3.26,74],[3.54,3.46,90],[3.11,3.04,74],[2.52,2.87,78]]},
  {name:'Mountain Link',from:23800,to:27200,rejoin:3,round:158,lead:240,points:[
    [-.36,2.86,119],[-.55,3.68,172],[-1.08,4.10,202],[-1.31,5.32,267],[-1.72,5.48,281]]},
  {name:'Lighthouse Road',entry:1,rejoin:1,from:6140,to:7920,local:true,limit:11,round:60,points:[
    [-4.98,-3.29,54],[-4.94,-3.72,49],[-4.92,-3.96,46],[-4.65,-4.28,41],[-4.35,-4.61,63],[-4.05,-4.33,98]]},
  {name:'Downtown Avenue',from:13460,to:15280,local:true,limit:13,round:48,points:[
    [1.65,-.74,21],[1.74,-.91,21],[2.16,-.88,21],[2.27,-.68,21],[2.62,-.69,21]]},
  {name:'Marina Boulevard',entry:2,rejoin:2,from:13300,to:15300,local:true,limit:11,round:59,points:[
    [1.65,-1.55,20],[1.79,-1.81,17],[2.18,-1.84,17],[2.68,-1.81,17],[2.98,-1.51,19],[3.04,-1.32,24]]},
  {name:'Quay Avenue',entry:10,rejoin:11,from:13920,to:14640,local:true,limit:11,round:43,ramp:140,lead:55,points:[
    [2.22,-1.09,22],[2.15,-1.58,8],[2.32,-2.02,8],[2.52,-2.03,10]]}
]

// Uniform cubic B-spline. It never overshoots its control points, so tight
// layouts stay free of kinks and curvature is continuous everywhere.
function spline(points: readonly (readonly (number | string | undefined)[])[], steps: number) {
  const n = points.length, out: number[][] = []
  const at = (i: number) => points[(i % n + n) % n] as number[]
  for (let i = 0; i < n; i++) for (let k = 0; k < steps; k++) {
    const t = k / steps, u = 1 - t
    const w = [u*u*u/6, (3*t*t*t-6*t*t+4)/6, (-3*t*t*t+3*t*t+3*t+1)/6, t*t*t/6]
    out.push([0,1,2].map(j => w[0]*at(i-1)[j] + w[1]*at(i)[j] + w[2]*at(i+1)[j] + w[3]*at(i+2)[j]))
  }
  return out
}
// Resample to `count` equal steps along the ground. Also returns the length.
function even(line: number[][], count: number, closed: boolean) {
  const run = [0], points = closed ? [...line, line[0]] : line
  for (let i = 1; i < points.length; i++)
    run.push(run[i-1] + Math.hypot(points[i][0]-points[i-1][0], points[i][1]-points[i-1][1]))
  const total = run[run.length-1], out: number[][] = []
  for (let i = 0, j = 0; i <= count; i++) {
    const goal = total * i / count
    while (j < run.length - 2 && run[j+1] < goal) j++
    const t = Math.min(1, (goal - run[j]) / Math.max(1e-9, run[j+1] - run[j]))
    out.push([0,1,2].map(k => points[j][k] + (points[j+1][k] - points[j][k]) * t))
  }
  return {out, total}
}

const STRIDE = 8 // x y z yaw grade bank curvature scale
const smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t*t*(3-2*t) }
// Turn positions into headings, slopes and curvature, one row per station.
function tabulate(points: number[][], closed: boolean) {
  const n = points.length - 1, table = new Float64Array((n + 1) * STRIDE)
  const get = (i: number) => closed ? points[((i % n) + n) % n] : points[Math.max(0, Math.min(n, i))]
  let last = 0
  for (let i = 0; i <= n; i++) {
    const a = get(i-3), b = get(i+3), dx = b[0]-a[0], dz = b[1]-a[1], flat = Math.hypot(dx, dz)
    let yaw = Math.atan2(dx, dz)
    if (i) yaw = last + Math.atan2(Math.sin(yaw-last), Math.cos(yaw-last))
    last = yaw
    const p = get(i), q = get(i+1), r = get(i-1)
    const scale = Math.hypot(q[0]-r[0], q[1]-r[1]) / (closed || (i && i < n) ? 2 : 1)
    table.set([p[0], p[2], p[1], yaw, (b[2]-a[2])/flat, 0, 0, scale], i*STRIDE)
  }
  // Average the curvature over a car's length or two before banking the road.
  const turn = closed ? table[n*STRIDE+3] - table[3] : 0, half = 14
  const yawAt = (i: number) => closed
    ? table[(((i % n) + n) % n)*STRIDE+3] + Math.floor(i/n)*turn : table[Math.max(0, Math.min(n, i))*STRIDE+3]
  let bend = Float64Array.from({length: n+1}, (_, i) => (yawAt(i+half) - yawAt(i-half)) / (2*half*table[i*STRIDE+7]))
  // The line is made of short straight pieces, which would leave a ripple in the
  // banking every ten metres or so: a washboard on the outside of a ramp.
  for (let pass = 0; pass < 3; pass++) {
    const R = 11, from = bend, value = (i: number) => from[closed ? ((i % n) + n) % n : Math.max(0, Math.min(n, i))]
    let sum = 0
    for (let j = -R; j <= R; j++) sum += value(j)
    bend = from.map((_, i) => {
      const mean = sum/(2*R+1)
      sum += value(i+R+1) - value(i-R)
      return mean
    })
  }
  for (let i = 0; i <= n; i++) {
    const curvature = bend[i]
    table[i*STRIDE+6] = curvature
    table[i*STRIDE+5] = Math.max(-.085, Math.min(.085, -curvature*23))
  }
  return table
}

const raw = even(spline(loop.map(p => [-p[0]*1000, p[1]*1000, p[2]]), 60), LENGTH, true)
export const WORLD_SCALE = LENGTH / raw.total
const main = raw.out.map(p => [p[0]*WORLD_SCALE, p[1]*WORLD_SCALE, p[2]])
const table = tabulate(main, true)

// Named stations: where the loop passes closest to a labelled control point.
const marks = new Map<string, number>()
{
  let from = 0
  for (const p of loop) if (p[3]) {
    let best = Infinity, at = 0
    for (let s = from; s < Math.min(LENGTH, from + 9000); s += 5) {
      const d = Math.hypot(main[s][0]+p[0]*1000*WORLD_SCALE, main[s][1]-p[1]*1000*WORLD_SCALE)
      if (d < best) { best = d; at = s }
    }
    marks.set(p[3], from = at)
  }
}
export const station = (name: string) => {
  const s = marks.get(name)
  if (s === undefined) throw Error('Unknown place '+name)
  return s
}

// Sideways distance from the loop to a branch near either end.
const spread = (along:number,span:number) => (span>=300?SEPARATION:32)*smooth(along/span)
export interface Alternate {
  name:string,from:number,to:number,length:number,entry:number,rejoin:number,local:boolean,limit:number,ramp:number
}
type Track=Alternate & {table:Float64Array,metres:Float64Array}
const alternates:Track[]=[]
function buildBranch(b:Branch):Track{
  const from=typeof b.from==='number'?b.from:station(b.from)+(b.shiftFrom??0)
  const to=typeof b.to==='number'?b.to:station(b.to)+(b.shiftTo??0)
  const entry=b.entry??0,rejoin=b.rejoin??0,local=b.local??false
  const ramp=b.ramp??(local?160:FORK),lead=b.lead??(local?86:330)
  const beside=(s:number,off:number,parent:number)=>{
    const track=alternates[parent-1],rows=track?.table??table,i=(s-(track?.from??0))*STRIDE
    return [rows[i]-Math.cos(rows[i+3])*off,rows[i+2]+Math.sin(rows[i+3])*off,rows[i+1]-Math.sin(rows[i+5])*off]
  }
  const start: number[][] = [], end: number[][] = []
  for (let i = 0; i <= ramp; i++) {
    start.push(beside(from+i,spread(i,ramp),entry))
    end.push(beside(to-ramp+i,spread(ramp-i,ramp),rejoin))
  }
  // Run straight on from both ramps, corner at the control points, then round
  // everything off. The straight run-ins keep the joints exactly in line.
  const heading = (from: number[], to: number[], metres: number) => {
    const dx = to[0]-from[0], dz = to[1]-from[1], dy = to[2]-from[2], n = Math.hypot(dx, dz)
    return [to[0]+dx/n*metres, to[1]+dz/n*metres, to[2]+dy/n*Math.min(metres, 120)]
  }
  const first = start[ramp], last = end[0]
  const corners = [heading(start[ramp-12], first, 900), first, heading(start[ramp-12], first, lead),
    ...b.points.map(p => [-p[0]*1000*WORLD_SCALE, p[1]*1000*WORLD_SCALE, p[2]]),
    heading(end[12], last, lead), last, heading(end[12], last, 900)]
  // Mirror the outer leads so they continue backwards out of the ramps.
  for (const [lead, pin] of [[corners[0], first], [corners[corners.length-1], last]])
    for (let k = 0; k < 3; k++) lead[k] = 2*pin[k] - lead[k]
  const dense: number[][] = [], STEP = 10
  let head = 0, tail = 0
  for (let i = 0; i < corners.length-1; i++) {
    const [p, q] = [corners[i], corners[i+1]], n = Math.max(1, Math.round(Math.hypot(q[0]-p[0], q[1]-p[1])/STEP))
    if (i === 1) head = dense.length
    if (i === corners.length-2) tail = dense.length
    for (let k = 0; k < n; k++) dense.push([0,1,2].map(j => p[j] + (q[j]-p[j])*k/n))
  }
  dense.push(corners[corners.length-1])
  const sigma = b.round/STEP, reach = Math.ceil(sigma*3)
  const weights = Array.from({length: 2*reach+1}, (_, i) => Math.exp(-.5*((i-reach)/sigma)**2))
  const rounded: number[][] = []
  for (let i = head; i <= tail; i++) {
    const sum = [0,0,0]
    let total = 0
    // Shrink the window symmetrically near the ends of the leads.
    const w = Math.min(reach, i, dense.length-1-i)
    for (let j = -w; j <= w; j++) {
      const weight = weights[j+reach]
      total += weight
      for (let k = 0; k < 3; k++) sum[k] += dense[i+j][k]*weight
    }
    // Ease from the straight run-in to the rounded line.
    const ease = smooth(Math.min(i-head, tail-i)*STEP/Math.min(320,lead))
    rounded.push(sum.map((v, k) => dense[i][k] + (v/total - dense[i][k])*ease))
  }
  const inner = even(rounded, to - from - 2*ramp, false)
  const points = [...start.slice(0, ramp), ...inner.out, ...end.slice(1)]
  // Ease the change of slope where each ramp hands over to the open road.
  for (let pass = 0; pass < 2; pass++) {
    const heights = points.map(p => p[2])
    for (const joint of [ramp, points.length-1-ramp]) for (let i = joint-60; i <= joint+60; i++) {
      let sum = 0
      for (let j = -14; j <= 14; j++) sum += heights[i+j]
      points[i] = [points[i][0], points[i][1], heights[i] + (sum/29 - heights[i])*smooth((60-Math.abs(i-joint))/30)]
    }
  }
  // The tighter connectors can span several metres per station. Filter the
  // changes of pace in XYZ together so grade and turning stay continuous.
  const connector=alternates.length>=3
  const easeAt=(i:number)=>smooth((Math.min(i,points.length-1-i)-ramp*.56)/(ramp*.39))
  if(connector)for(let pass=0;pass<4;pass++){
    const radius=Math.min(22,Math.round(ramp*.13))
    const sums=[0,0,0],source=points.slice()
    for(let i=0;i<points.length;i++){
      for(let k=0;k<3;k++)sums[k]+=source[i][k]-(source[i-2*radius-1]?.[k]??0)
      const at=i-radius
      if(at<radius)continue
      const weight=easeAt(at)
      if(weight)points[at]=source[at].map((v,k)=>v+(sums[k]/(radius*2+1)-v)*weight)
    }
  }
  // Share the loop's banking until the pavements part, so they meet flush.
  const rows = tabulate(points, false), end_ = rows.length/STRIDE - 1
  if(connector){
    // A centred finite difference becomes one-sided at each endpoint. Blend
    // back to the parent tangent at the final few samples of a short ramp.
    for(const [k,s,id,step] of [[0,from,entry,1],[end_,to,rejoin,-1]]){
      const parent=alternates[id-1]
      const angle=(parent?.table??table)[(s-(parent?.from??0))*STRIDE+3]-rows[k*STRIDE+3]
      const correction=Math.atan2(Math.sin(angle),Math.cos(angle))
      for(let j=0;j<14;j++)rows[(k+step*j)*STRIDE+3]+=correction*(1-smooth(j/14))
    }
    const cap=local?.013:.067
    for(let k=0;k<=end_;k++)rows[k*STRIDE+5]=cap*Math.tanh(-rows[k*STRIDE+6]*(local?3:16)/cap)
  }
  for (let i = 0; i <= ramp; i++) {
    const own = smooth((spread(i,ramp) - 17)/(ramp>=300?22:14))
    for (const [k, s] of [[i, from+i], [end_-i, to-i]]) {
      const at = k*STRIDE + 5
      // The branch points slightly away from the loop, so the loop's slope runs
      // across it. Read the loop's surface under the middle lane and tilt the
      // branch to match, or the two would step where one becomes the other.
      const px = rows[k*STRIDE] - Math.cos(rows[k*STRIDE+3])*7.5, pz = rows[k*STRIDE+2] + Math.sin(rows[k*STRIDE+3])*7.5
      let near = s, off = 0
      const parent=alternates[(k===i?entry:rejoin)-1],source=parent?.table??table
      const loopAt=(j:number)=>{
        const n=Math.floor(near),t=near-n,at=(n-(parent?.from??0))*STRIDE+j
        return source[at]*(1-t)+source[at+STRIDE]*t
      }
      for (let n = 0; n < 4; n++) {
        const dx = px - loopAt(0), dz = pz - loopAt(2), yaw = loopAt(3)
        near += (dx*Math.sin(yaw) + dz*Math.cos(yaw)) / loopAt(7)
        off = -dx*Math.cos(yaw) + dz*Math.sin(yaw)
      }
      const flush = Math.asin(Math.min(.99,Math.max(-.99,(rows[k*STRIDE+1] - loopAt(1) + Math.sin(loopAt(5))*off) / 7.5)))
      rows[at] = flush + (rows[at] - flush)*own
    }
  }
  if(connector)for(let pass=0;pass<3;pass++){
    const copy=rows.slice()
    for(let i=12;i<=end_-12;i++){
      let sum=0
      for(let j=i-12;j<=i+12;j++)sum+=copy[j*STRIDE+5]
      rows[i*STRIDE+5]+=(sum/25-rows[i*STRIDE+5])*Math.max(easeAt(i),Math.min(1,Math.min(i,end_-i)/50)*.35)
    }
  }
  const metres=new Float64Array(end_+1)
  for(let i=1;i<=end_;i++)metres[i]=metres[i-1]+(rows[i*STRIDE+7]+rows[(i-1)*STRIDE+7])*.5
  return {name: b.name, from, to, length: metres[end_], metres, table: rows,entry,rejoin,ramp,local,limit:b.limit??0}
}
for(const branch of branches)alternates.push(buildBranch(branch))
export const ROUTES: readonly Alternate[] = alternates

// Station numbers are shared between routes. The odometer and turn guidance
// use actual arc length instead, particularly on the short cross-town link.
export function localMetres(s:number,route=0):number{
  const current=alternates[route-1]
  if(!current)return s
  const u=Math.max(0,Math.min(current.to-current.from,s-current.from))
  const k=Math.floor(u),t=u-k
  return current.metres[k]*(1-t)+(current.metres[k+1]??current.length)*t
}
export function junctionAhead(s:number,route=0):[name:string,metres:number,merging:boolean]{
  const current=alternates[route-1]
  let ahead=current?noses[route-1].merge:LENGTH+s
  let name=alternates[(current?.rejoin??0)-1]?.name??'Route 33',merging=!!current
  for(let i=0;i<alternates.length;i++){
    if(alternates[i].entry!==route)continue
    let turn=noses[i].exit
    if(turn<s && !current)turn+=LENGTH
    if(turn>=s && turn<ahead){
      ahead=turn
      name=alternates[i].name
      merging=false
    }
  }
  return [name,Math.max(0,localMetres(ahead,route)-localMetres(s,route)),merging]
}

const onBranch = (s: number, route: number) => {
  const alt = route > 0 ? alternates[route-1] : undefined
  return alt && s >= alt.from && s <= alt.to ? alt : undefined
}
export const isLocal=(route=0)=>!!alternates[route-1]?.local
export const localStops=[
  {route:9,s:6600},{route:9,s:7480},{route:10,s:13860},{route:10,s:14780},
  {route:11,s:13700},{route:11,s:14900},{route:12,s:14290}
]
export const phase=(s:number,tick:number)=>((tick+s*19)%3000+3000)%3000
export const green=(s:number,tick:number)=>phase(s,tick)<1560
export const parkingBays=[
  {route:4,s:2160,name:'West Headland'}, {route:9,s:6890,name:'Rocha Lighthouse'},
  {route:9,s:7240,name:'Island Cove'}, {route:10,s:14520,name:'Downtown Garage'},
  {route:11,s:14010,name:'Marina Pier'}, {route:2,s:16380,name:'Freight Yard'},
  {route:7,s:21320,name:'River Overlook'}, {route:3,s:24500,name:'Alpine Saddle'}
]
export function bayWidth(s:number,route=0){
  for(const bay of parkingBays)if(bay.route===route){
    const along=Math.abs(s-bay.s)
    if(along<80)return 15*smooth((80-along)/34)
  }
  return 0
}
// A station can span several decks. Each road sees only its own ramp mouths.
type Mouth={route:number,parent:number,merging:boolean,at:number,span:number}
const mouths:Mouth[][]=Array.from({length:alternates.length+1},()=>[])
export const noses=alternates.map(({from,to,entry,rejoin,ramp},i)=>{
  const route=i+1
  for(const merging of [false,true]){
    const parent=merging?rejoin:entry
    const m={route,parent,merging,at:merging?to:from,span:ramp}
    mouths[route].push(m)
    mouths[parent].push(m)
  }
  let along=0
  while(spread(along,ramp)<NOSE)along++
  return {exit:from+along,merge:to-along}
})
export function fork(s:number,route=0){
  s=wrap(s)
  for(const m of mouths[route]??[]){
    const delta=m.merging?m.at-s:s-m.at
    if(delta>=0&&delta<=m.span)return {route:m.route,parent:m.parent,offset:spread(delta,m.span),merging:m.merging}
  }
  return null
}
export function rightEdge(s:number,route=0){
  const split=fork(s,route)
  return EDGE[1]+(split && split.parent===route && split.offset<NOSE?split.offset:bayWidth(s,route))
}
export function follow(s:number,d:number,route:number):{d:number,route:number}{
  s=wrap(s)
  while(route && !onBranch(s,route)){
    const r=alternates[route-1]
    route=r?(s<r.from?r.entry:r.rejoin):0
  }
  const split=fork(s,route)
  if(!split)return {d,route}
  if(route===split.parent && split.offset>=NOSE && split.offset<NOSE+6 && d>EDGE[1]+.1 && !split.merging)
    return {d:d-split.offset,route:split.route}
  if(route===split.route && split.offset<NOSE && split.merging)return {d:d+split.offset,route:split.parent}
  return {d,route}
}
// Express the same place and heading on another road. The two run at a slight
// angle where they part, so station, offset and yaw all change a little.
export function transfer(at: {s: number, d: number, yaw: number}, from: number, to: number) {
  const here = road(at.s, at.d, from)
  let s = at.s, d = at.d
  for (let i = 0; i < 4; i++) {
    const q = road(s, 0, to), dx = here.x - q.x, dz = here.z - q.z
    s += (dx*Math.sin(q.yaw) + dz*Math.cos(q.yaw)) / q.scale
    d = -dx*Math.cos(q.yaw) + dz*Math.sin(q.yaw)
  }
  const yaw=at.yaw+here.yaw-road(s,0,to).yaw
  return {s:wrap(s),d,yaw:Math.atan2(Math.sin(yaw),Math.cos(yaw)),route:to}
}
// Lateral position measured from the loop, so cars on both roads compare
// correctly while they share pavement. Elsewhere the roads are unrelated.
export function apart(s: number, a: {d: number, route?: number}, b: {d: number, route?: number}) {
  const ra = a.route ?? 0, rb = b.route ?? 0
  if (ra === rb) return b.d - a.d
  const split = fork(s,ra)
  if(!split || split.offset>24 || (rb!==split.route && rb!==split.parent))return Infinity
  return b.d-a.d+(rb===split.route?split.offset:-split.offset)
}

// Landmarks. Bridges and tunnels are [from, to] on the loop.
export const BRIDGES = [
  {from: station('westBridge') - 60, to: station('island') - 60, name: 'Island Causeway'},
  {from: station('eastBridge') - 40, to: station('city') - 60, name: 'Rocha Strait Bridge'}
]
export const TUNNEL = [station('tunnel'), station('tunnel') + 1150] as const
// Streets that cross above the sunken downtown expressway.
export const CROSSINGS = [-150, 170, 480, 800, 1120, 1450].map(x => station('downtown') + x)

const places: [string, string][] = [
  ['expressway','Pacific Expressway'], ['westBridge','Island Causeway'], ['island','Isla de la Rocha'],
  ['eastBridge','Rocha Strait'], ['city','Metro Center'], ['industrial','Tuning District'], ['foothills','Riverside'],
  ['cliff','Long Cliff'], ['tunnel','Long Cliff Tunnel'], ['northcoast','North Coast']
]
export function districtName(s: number, route = 0) {
  s = wrap(s)
  const alt = onBranch(s, route)
  if (alt) return alt.name
  if (s >= TUNNEL[0] && s < TUNNEL[1]) return 'Long Cliff Tunnel'
  let name = places[places.length-1][1]
  for (const [key, label] of places) if (s >= station(key)) name = label
  return s < station('westBridge') ? 'Pacific Expressway' : name
}

// Places to start from, clear of exits and merges.
export const STARTS: readonly {name:string,s:number,route:number}[] = [
  {name:'Pacific Expressway',s:0,route:0},{name:'Island Causeway',s:station('westBridge')-220,route:0},
  {name:'Rocha Summit',s:8180,route:1},{name:'Rocha Strait Bridge',s:station('eastBridge')+260,route:0},
  {name:'Downtown',s:station('downtown')-90,route:0},{name:'Harbor Front',s:alternates[1].from+900,route:2},
  {name:'Alpine Pass exit',s:alternates[2].from-900,route:0},{name:'Alpine Pass summit',s:23200,route:3},
  {name:'Long Cliff',s:station('cliff')+400,route:0},{name:'Long Cliff Tunnel',s:TUNNEL[0]-500,route:0},
  // Place each marker at a distinct stretch with a clear run before a bend.
  ...[1870,13710,14816,19985,24460,6345,13665,13505,14105].map((s,i)=>({name:alternates[i+3].name,s,route:i+4})),
  ...parkingBays
]

// 0 below the snow line, 1 high on the pass.
export const snowAt = (height: number) => smooth((height - 175) / 110)

export function road(s: number, d = 0, route = 0) {
  s = wrap(s)
  const alt = onBranch(s, route)
  const rows = alt ? alt.table : table, from = alt ? s - alt.from : s
  const base = Math.min(Math.floor(from), rows.length/STRIDE - 2), t = from - base, i = base*STRIDE
  const sample = (j: number) => rows[i+j] + (rows[i+j+8] - rows[i+j])*t
  const yaw = sample(3), bank = sample(5), y = sample(1)
  const covered = !alt && s > TUNNEL[0] && s < TUNNEL[1]
  const snow = alt ? snowAt(y) : 0
  // Dry by default. Meltwater dampens the pass and spray dampens the bridges.
  const wet = covered ? 0 : .04 + .3*snow + .05*Math.sin(s*.0021)**2
  return { x: sample(0) - Math.cos(yaw)*d, y: y - Math.sin(bank)*d, z: sample(2) + Math.sin(yaw)*d,
    yaw, grade: sample(4), bank, curvature: sample(6), scale: sample(7), wet, snow }
}
