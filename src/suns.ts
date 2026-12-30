// Unit vectors towards the key light in each sky, in world space. The baked
// terrain shadows, the live shadow map and the sky dome must all agree.
export type Sky = 'day'|'sunset'|'night'
const unit = (east:number,up:number,north:number):readonly [number,number,number] => {
  const n = Math.hypot(east,up,north)
  return [-east/n, up/n, north/n]
}
export const SUNS:Record<Sky,readonly [number,number,number]> = {
  day: unit(-.62,.78,-.55),
  sunset: unit(-.93,.2,-.3),
  night: unit(.35,.7,-.6)
}
