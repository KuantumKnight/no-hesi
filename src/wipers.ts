// Real wiper equipment for the five cars, in the order of `specs`. Blade
// lengths in metres come from parts listings and fitment guides:
//  - G82 M4: 24 in driver, 19 in (475 mm) passenger. Some guides say 18 in.
//  - RX-8: 20 in and 18 in (508 and 457 mm).
//  - GR Supra A90: 22 in and 21 in (550 and 530 mm).
//  - 911 (992): 530 mm driver, 580 mm passenger, the longer blade.
// `inner` is the bare radius between the pivot and the blade, estimated.
export const blades=[
  {driver:.6,passenger:.475,inner:.12},
  {driver:.6,passenger:.475,inner:.12},
  {driver:.508,passenger:.457,inner:.11},
  {driver:.55,passenger:.53,inner:.1},
  {driver:.53,passenger:.58,inner:.11}
] as const

// Full cycles per minute. US rule FMVSS 104 asks for one speed of at least 45,
// another of at least 20 and 15 between them. A certified car was measured at
// about 53 on low and 81 on high, which is used here for all five.
export const LOW=53,HIGH=81
export type Mode='off'|'interval'|'low'|'high'

// What a rain sensor would choose. At a standstill the wipers drop one speed,
// as BMW's owner's manuals describe.
export function chooseMode(rain:number,soaking:number,speed:number):Mode {
  if(rain<.02 && soaking<.02)return 'off'
  const demand=rain+.4*soaking+.14*Math.min(1,speed/40)
  const level=demand<.6?1:demand<.98?2:3
  return (['interval','interval','low','high'] as const)[speed<1.5?level-1:level]
}

// The motor. Phase runs 0 to 1 over a full cycle, parked at 0. Speed changes
// and pauses only happen at the park position, like the real mechanism.
export function createWipers(){
  let mode:Mode='off',phase=0,held=0,beats=0,drying=0
  return {
    get phase(){return phase},get held(){return held},get mode(){return mode},
    get period(){return 60/(mode==='high'?HIGH:LOW)},
    // Counts every time the blades turn round, for the sound.
    get beats(){return beats},
    update(rain:number,soaking:number,speed:number,dt:number){
      const wanted=chooseMode(rain,soaking,speed)
      if(phase===0){
        drying=wanted==='off'?drying+dt:0
        // Two last wipes clear the glass after the rain stops.
        if(wanted!=='off')mode=wanted
        else if(mode!=='off')mode=drying>3?'off':'interval'
        const pause=mode==='interval'?4.2-3.4*Math.min(1,(rain+.4*soaking)/.6):0
        if(mode==='off' || held<pause && (held+=dt)<pause){if(mode==='off')held+=dt;return}
      }
      const next=phase+dt/this.period
      if(phase<.5 && next>=.5)beats++
      if(next>=1){beats++;phase=0;held=0}
      else phase=next
    }}
}
// The one set on the player's car, shared by the glass and the sound.
export const wipers=createWipers()
