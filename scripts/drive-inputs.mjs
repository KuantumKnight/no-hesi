// The recorder and paired benchmarks use the same tick-indexed route.
export function capturePlan(selected,{contact=false}={}){
  // In the denser traffic the short steering pulse ends behind car 71.
  // Keep that exact recording for comparing stalls under contact.
  const schedule=selected?[
    [0,'W',1],[2.65,'D',1],[2.97,'D',0],[3.5,'C',1],[3.58,'C',0],
    [4.95,'A',1],[contact?5.32:5.65,'A',0],[5.4,'W',0],[7.58,'C',1],[7.65,'C',0],
    [8.49,'A',1],[8.73,'A',0],[9.57,'C',1],[9.64,'C',0],[10.63,'W',1]
  ]:[
    [0,'W',1],[2.2,'D',1],[2.47,'D',0],[3.35,'C',1],[3.43,'C',0],
    [5.16,'A',1],[5.4,'W',0],[contact?5.45:5.82,'A',0],[7.58,'C',1],[7.65,'C',0],
    [8.4,'A',1],[8.62,'A',0],[9.57,'C',1],[9.64,'C',0],[10.63,'W',1]
  ]

  // Queue only driving inputs. Camera buttons stay in the presentation.
  // This preserves the steering pulses when frame intervals vary.
  schedule.sort((a,b)=>a[0]-b[0])
  const motion=schedule.filter(([,key])=>key!=='C')
  const keys={A:0,D:0,W:0}
  const inputs=Array.from({length:1500},(_,tick)=>{
    while(motion.length && Math.round(motion[0][0]*120)<=tick){
      const [,key,value]=motion.shift()
      keys[key]=value
    }
    return {throttle:keys.W,steer:keys.D-keys.A,brake:0,handbrake:false,analog:false}
  })
  return {schedule,inputs}
}
