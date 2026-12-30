import {distance,LENGTH} from './road.ts'

// Expansion joints share the pavement shader's spacing: one every 50 m,
// centered between the 50 m marks. Heights are in metres.
export const JOINT_SPACING=50
const waves=[[310,.0042,.3],[590,.0031,1.7],[1130,.0019,4.1],[2270,.0009,2.6]] as const
const k=2*Math.PI/LENGTH

// Whole numbers of waves per lap keep the surface continuous at the seam.
export function roadHeight(s:number,d:number){
  let height=0
  for(const [n,size,phase] of waves)height+=size*Math.sin(n*k*s+phase+d*.7)
  const joint=Math.abs(s-JOINT_SPACING*(Math.floor(s/JOINT_SPACING)+.5))
  return joint<.45?height+.011*Math.cos(joint/.45*Math.PI/2):height
}

// Joints passed while moving from one station to the next, in either direction.
export function jointsCrossed(from:number,to:number){
  const ds=distance(to,from)
  if(Math.abs(ds)>12)return 0
  const cell=(s:number)=>Math.floor(s/JOINT_SPACING+.5)
  return Math.abs(cell(from+ds)-cell(from))
}

// Each axle is a damped spring riding over the surface. This is presentation
// only, so replays, contacts and grip never depend on it.
export function createRoadFeel(){
  const axles=[{y:0,v:0},{y:0,v:0}]
  const out={heave:0,pitch:0}
  let last=0,ready=false
  function reset(){
    for(const axle of axles)axle.y=axle.v=0
    out.heave=out.pitch=0
    ready=false
  }
  function update(s:number,d:number,dt:number,front:number,wheelbase:number){
    const ds=distance(s,last)
    if(!ready || Math.abs(ds)>12){
      reset()
      ready=true
      last=s
      return out
    }
    // Hold the pose on a paused frame.
    if(dt<=0)return out
    const steps=Math.max(1,Math.ceil(dt*480)),h=dt/steps
    for(let i=1;i<=steps;i++){
      const at=last+ds*i/steps
      for(let j=0;j<2;j++){
        const axle=axles[j]
        const target=roadHeight(at+front-j*wheelbase,d)
        axle.v+=((target-axle.y)*330-13*axle.v)*h
        axle.y+=axle.v*h
      }
    }
    last=s
    out.heave=axles[0].y+(axles[1].y-axles[0].y)*front/wheelbase
    out.pitch=(axles[0].y-axles[1].y)/wheelbase
    return out
  }
  return {update,reset}
}
