import {specs} from './dynamics.ts'
import {LANES} from './road.ts'
import type {Player} from './types.ts'

// Same order as the Driving camera selector. Capture the choice on pause so
// changing the next driving view in Settings can't redirect a move in flight.
export const PAUSE_MOVES=[
  {from:'cockpit',duration:900,reveal:220},
  {from:'chase',duration:850,reveal:220},
  {from:'hood',duration:800,reveal:220}
] as const

export interface Showcase {
  from: typeof PAUSE_MOVES[number]['from']
  front: boolean
  progress: number
  portrait: boolean
  detail: boolean
  settings?: boolean
  poster?: {livery:string,selection:number,reveal:number,view:Showcase['from']|'launch'}
}
export interface CameraMount {
  x:number
  y:number
  z:number
  fov:number
}

const mix=(a:number,b:number,t:number)=>a+(b-a)*t
function ease(start:number,end:number,t:number){
  const u=Math.max(0,Math.min(1,(t-start)/(end-start)))
  return u*u*(3-2*u)
}

// A quarter ellipse in (turn, height). Start tangent to the vertical,
// finish tangent to the road. Ease in just enough to leave the driving
// camera at rest. No lift, overshoot or second dip at the end.
function descendingArc(progress:number,clear=0){
  const u=Math.max(0,(progress-clear)/(1-clear))
  const lead=.06
  const turn=ease(0,1,u*u*(1+lead)/(u+lead))
  return {turn,drop:Math.sqrt(turn*(2-turn))}
}

// The position and look direction move independently until the camera
// clears the body. +X is the driver's left, +Z points down the hood.
export function showcaseShot(p:Pick<Player,'model'|'d'>,aspect:number,shot:Showcase,mount?:CameraMount){
  const {halfWidth:w,halfLength:l}=specs[p.model]
  const {portrait,front,detail,settings,from}=shot
  const t=front && mount?shot.progress:1
  const side=p.d>=LANES[1]-.15?1:-1
  const sidePanels=settings || detail
  const poster=shot.poster && !sidePanels && !portrait
  const reach=front||detail||poster?l*2.78:7.6
  // Each front view stops on the side with room to swing out. The bonnet
  // stops earliest, with the near headlight and flank still in view.
  const quarter={hood:.48,cockpit:.4,chase:.32}[from]
  const finish=side*(front?Math.PI-(detail?.62:quarter):detail?.56:poster?.44:0)
  const restingHeight={chase:.8,cockpit:.68,hood:.6}
  const low=front ? (detail?1.07:restingHeight[from]) : (detail?1.32:poster?1.02:2.68)

  let angle=finish,radius=reach,y=low,aimY=.77
  let x=reach*Math.sin(finish),z=-reach*Math.cos(finish)
  let handoff=1,drop=1
  if(t<1 && mount){
    // The two close cameras need a few frames of clearance over the door
    // or fender before they can drop below the beltline.
    const clearance={chase:0,cockpit:.12,hood:.15}
    const arc=descendingArc(t,clearance[from])
    drop=arc.drop
    y=mix(mount.y,low,drop)
    if(from==='chase'){
      // Drop directly from the chase mount and tuck in alongside the doors.
      angle=mix(Math.atan2(mount.x,-mount.z),finish,arc.turn)
      radius=mix(Math.hypot(mount.x,mount.z),reach,arc.turn)-1.38*Math.sin(Math.PI*arc.turn)
      x=radius*Math.sin(angle)
      z=-radius*Math.cos(angle)
      // Start on the actual chase ray (the normal target sits 5 m ahead).
      aimY=mix(mount.y+(1.25-mount.y)*7.2/12.2,.77,drop)
      handoff=ease(0,.1,t)
    }else if(from==='cockpit'){
      // Slip out through the side window and track the length of the flank.
      const out=ease(0,.52,t),arm=mix(5.25,reach,arc.turn)
      const bearing=mix(side*1.53,finish,arc.turn)
      x=mix(mount.x,arm*Math.sin(bearing),out)
      z=mix(mount.z,-arm*Math.cos(bearing),out)
      const focus=.83*l*(1-ease(.05,.6,t))
      angle=Math.atan2(x,focus-z)
      radius=Math.hypot(x,focus-z)
      handoff=ease(0,.21,t)
    }else{
      // Follow the hood seam out over the wheel and settle on this fender.
      const out=ease(0,.49,t)
      const bearing=mix(side*Math.PI/2,finish,arc.turn)
      const arm=mix(4.15,reach,ease(.24,.86,t))
      x=mix(mount.x,arm*Math.sin(bearing),out)
      z=mount.z*(1-ease(.25,.73,t))-arm*out*Math.cos(bearing)
      const nose=.9*l*(1-ease(.14,.62,t))
      angle=Math.atan2(x,nose-z)
      radius=Math.hypot(x,z-nose)
      handoff=ease(0,.15,t)
    }
  }

  // Fit the car's corners on the horizontal camera axis. Solve the final
  // lens once for the front framing, avoiding zoom pulses as the side passes.
  function bounds(yaw:number,distance:number){
    const sx=Math.sin(yaw),sz=-Math.cos(yaw)
    let left=Infinity,right=-Infinity
    for(const dx of [-w,w])for(const dz of [-l,l]){
      const projected=(dx*sz-dz*sx)/(distance-dx*sx-dz*sz)
      left=Math.min(left,projected)
      right=Math.max(right,projected)
    }
    return {span:(right-left)/(2*aspect),center:(right+left)/(4*aspect)}
  }
  const end=bounds(finish,reach)
  // Settings and Change Car share the same opening between the panels.
  // Move the car into it with the lens, preserving each view's angle.
  const facesLeft=front && Math.sin(finish)>0
  const width=poster ? Math.min(facesLeft ? .69 : .614, (facesLeft ? 1.23 : 1.09)/aspect) : sidePanels
    ? (portrait ? Math.min(.73,(front ? .36 : .31)/aspect) : Math.min(.30,.53/aspect))
    : (portrait ? Math.min(.88,.54/aspect) : Math.min(.36,.62/aspect))
  const startLens=Math.tan((mount?.fov??59)*Math.PI/360)
  const minLens=poster ? .213 : detail ? .255 : .37
  const target=!poster && !detail && !portrait && !front && !settings?Math.tan(59*Math.PI/360):Math.max(minLens,end.span/width)
  // Anticipate the extra width of the side view on tall screens. Fitting
  // individual corners every frame causes an abrupt lens change mid-turn.
  const sideDistance=from==='chase'?(7.2+reach)*.5-1.38:from==='cockpit'?5.25:5.05
  const sideLens=Math.max(startLens,l/((sideDistance-w)*aspect*.87))
  const open=from==='chase'?ease(0,.47,t):ease(.11,.46,t)
  const zoom=ease(.47,1,t)
  const tangent=t===1?target:mix(mix(startLens,sideLens,open),target,zoom)
  const framed=from==='chase'?ease(0,.16,t):ease(.38,.58,t)
  const current=t>=1?end:bounds(angle,Math.max(4.15,radius))
  // Let the nose cross the racing stripes while leaving the actions at left clear.
  const panelAxis=.5-.095*Math.min(1,(16/9)/aspect)
  const centerX=poster ? (facesLeft ? .608 : .65) : portrait ? .5 : sidePanels ? panelAxis : .517
  // With the nose facing right the roof is next to the E in RESUME.
  const centerY=poster ? (front ? .586 : .549) : sidePanels ? (portrait ? .192 : .57) : (portrait ? .371 : front ? .626 : .65)
  const offsetX=(.5-centerX)*zoom+current.center/tangent*framed*(portrait?1:zoom)
  const offsetY=(.5-centerY)*(from==='chase'?drop:ease(.32,.95,t))
  return {x,y,z,aimX:x-radius*Math.sin(angle),aimY,aimZ:z+radius*Math.cos(angle),
    handoff,offsetX,offsetY,fov:2*Math.atan(tangent)*180/Math.PI}
}
