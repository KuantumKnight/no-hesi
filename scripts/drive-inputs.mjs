// The recorder and paired benchmarks use the same tick-indexed route.
export function capturePlan(selected){
  const schedule=selected?[
    [0,'W',1],[2.5,'D',1],[3.41,'D',0],[3.5,'C',1],[3.58,'C',0],
    [5.25,'A',1],[5.4,'W',0],[5.86,'A',0],[7.58,'C',1],[7.65,'C',0],
    [8.64,'A',1],[9.32,'A',0],[9.57,'C',1],[9.64,'C',0],[10.63,'W',1]
  ]:[
    [0,'W',1],[2.5,'D',1],[3.26,'D',0],[3.35,'C',1],[3.43,'C',0],
    [5.4,'W',0],[5.46,'A',1],[6.05,'A',0],[7.58,'C',1],[7.65,'C',0],
    [8.55,'A',1],[9.18,'A',0],[9.57,'C',1],[9.64,'C',0],[10.63,'W',1]
  ]

  // Queue only driving inputs. Camera buttons stay in the presentation.
  // This preserves the steering pulses when frame intervals vary.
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
