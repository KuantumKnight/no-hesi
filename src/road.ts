export const LENGTH = 7000
export const LANES = [3.6, 7.3, 11]
export const TUNNEL = [2100, 2720]
export const CROSSINGS = [645, 1420, 3310, 3355, 4200, 5010, 5880]
export function districtName(s: number) {
  if(s < 1000 || s >= 6250) return 'North Quay'
  if(s < TUNNEL[0]) return 'West Terminal'
  if(s < TUNNEL[1]) return 'Breakwater Tunnel'
  return s < 4300 ? 'Signal Hill' : 'South Basin'
}
export function shoreline(block:number,side:number) {
  const port=side<0 && [0,1,6,7,12,13].includes(block)
  const city=side>0 ? [1,2,3,5,6,8,9,10,13].includes(block) : [3,4,5,8,9,10].includes(block)
  return {port,city,distance:port?80:city?14:30}
}
export const wrap = (s: number) => s - Math.floor(s / LENGTH) * LENGTH
export const distance = (s: number, origin: number) => wrap(s - origin + LENGTH / 2) - LENGTH / 2

// Integrate heading rather than fitting splines, so s stays in metres. Opposite
// half-laps have opposite tangents, closing the loop with no discontinuity.
const k = 2 * Math.PI / LENGTH
const path = new Float64Array((LENGTH + 1) * 8)
function angle(s: number) {
  const a = s * k
  return -a + .414 * Math.sin(2*a) + .064 * (Math.cos(6*a)-1) + .017 * Math.sin(10*a)
}
let x = 0, z = 0
for (let s=0; s<=LENGTH; s++) {
  const a = s*k
  const curvature = angle(s+.5)-angle(s-.5)
  const y = 17 - 3.6*Math.cos(a) + 3.2*Math.sin(3*a) - 1.95*Math.sin(6*a)
  const grade = k*(3.6*Math.sin(a) + 9.6*Math.cos(3*a) - 11.7*Math.cos(6*a))
  const bank = -curvature*23
  const cover = Math.min(1,Math.max(0,Math.min(s-2100,2720-s)/40))
  const wet = (1-cover)*(.56+.18*Math.cos(5*a)+.1*Math.sin(17*a))
  path.set([x,y,z,angle(s),grade,bank,curvature,wet],s*8)
  x+=Math.sin(angle(s+.5))
  z+=Math.cos(angle(s+.5))
}

export function road(s: number, d=0) {
  s = wrap(s)
  const base = Math.floor(s)
  const t = s-base
  const i = base*8
  const sample = (j: number) => path[i+j]+(path[i+j+8]-path[i+j])*t
  const yaw = sample(3), bank = sample(5)
  return { x:sample(0)-Math.cos(yaw)*d, y:sample(1)-Math.sin(bank)*d, z:sample(2)+Math.sin(yaw)*d,
    yaw, grade:sample(4), bank, curvature:sample(6), wet:sample(7) }
}
