// Compare key pulses and sustained stick deflection without traffic or a lane target.
import {advance,DT,newCar,specs} from '../src/dynamics.ts'
import {road} from '../src/road.ts'
import {mkdir,writeFile} from 'node:fs/promises'

const deg=180/Math.PI
const surface={...road(0),grade:0,bank:0,curvature:0,wet:.55}
const coast={throttle:0,brake:0,steer:0,handbrake:false,analog:false}
const trials=[]
for(const [model,spec] of specs.entries()){
  for(const speedKmh of [85,150,220]){
    const car=newCar(0,0,speedKmh/3.6,model)
    let atRelease=0,peak=0,counter=0,peakRateChange=0,maxD=0,prevRate=0
    for(let tick=0;tick<368;tick++){
      const prev=car.pose.steer
      advance(car,{...coast,steer:tick<80?1:0},surface)
      const angle=-car.pose.steer*spec.steeringRatio*deg
      const rate=(prev-car.pose.steer)*spec.steeringRatio*deg/DT
      peakRateChange=Math.max(peakRateChange,Math.abs(rate-prevRate))
      prevRate=rate
      peak=Math.max(peak,angle)
      if(tick===79)atRelease=car.pose.d
      if(tick>=80)counter=Math.max(counter,-angle)
      maxD=Math.max(maxD,car.pose.d)
    }
    const stick=newCar(0,0,speedKmh/3.6,model)
    for(let tick=0;tick<360;tick++)advance(stick,{...coast,steer:.5,analog:true},surface)
    trials.push({id:spec.id,speedKmh,atRelease,afterRelease:car.pose.d,maxD,peakWheelDeg:peak,
      oppositeWheelDeg:counter,peakRateChange,stickWheelDeg:-stick.pose.steer*spec.steeringRatio*deg,
      stickYawRateDeg:-stick.spin*deg})
  }
}
const out=JSON.stringify({dt:DT,wet:surface.wet,pressTicks:80,releaseTicks:288,stick:.5,stickTicks:360,trials},
  (_k,v)=>typeof v==='number'?+v.toFixed(5):v,2)+'\n'
await mkdir('artifacts',{recursive:true})
await writeFile('artifacts/steering-run.json',out)
console.table(JSON.parse(out).trials.filter(r=>r.speedKmh===150))