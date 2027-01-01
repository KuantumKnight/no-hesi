// Scale the preset's linear dimensions. 60 Hz is a deadline, never a frame cap.
const budget=1000/60
const full=16, minimum=12, windowMs=500

export function createResolution(){
  let responsive=false
  let level=full, settle=0, overloaded=0, healthy=0
  let probeAge=Infinity, probeDelay=0, failedLevel=0
  let frames=0, elapsed=0, worst=0, late=0, busy=0
  let gpu=0, gpuSamples=0, gpuAge=0

  function clearWindow(){
    frames=elapsed=worst=late=busy=0
  }

  function clearHistory(){
    clearWindow()
    overloaded=healthy=gpu=gpuSamples=gpuAge=0
  }

  function reset(performancePreset=false){
    responsive=performancePreset
    level=full
    settle=0
    probeAge=Infinity
    probeDelay=failedLevel=0
    clearHistory()
  }

  function resize(next:number){
    // Let in-flight submissions and allocation work clear before sampling again.
    settle=350
    if(next<level && probeAge<2000){
      probeDelay=level===failedLevel?Math.min(20000,probeDelay*2):5000
      failedLevel=level
    }
    probeAge=next>level?0:Infinity
    level=next
    clearHistory()
  }

  // Pass a GPU duration only when a new timestamp result arrives. The controller
  // also works on browsers without timestamps and never waits for the device.
  function sample(intervalMs:number,cpuMs:number,gpuMs?:number){
    if(!(intervalMs>0) || intervalMs>250){
      clearHistory()
      return level/full
    }
    const dt=Math.min(intervalMs,2*budget)
    if(settle>0){
      settle-=dt
      return level/full
    }
    gpuAge+=dt
    if(gpuAge>1200)gpuSamples=0
    if(gpuMs!==undefined && gpuMs>0 && Number.isFinite(gpuMs)){
      gpu+=(Math.min(gpuMs,2*budget)-gpu)/Math.min(++gpuSamples,6)
      gpuAge=0
    }
    frames++
    elapsed+=dt
    worst=Math.max(worst,dt)
    if(dt>budget+1)late++
    if(cpuMs>budget*.9)busy++
    // On integrated graphics a new stretch of forest can fill the GPU
    // almost immediately. Check a short window for repeated misses before
    // the normal half-second sample. Never react to a single shader hitch.
    if(responsive && level>minimum && elapsed>=175 && frames>=7 && late>=4 &&
      busy<frames/2 && (elapsed-worst)/(frames-1)>budget &&
      (!gpuSamples || gpu>budget*.8)){
      resize(Math.max(minimum,level-2))
      return level/full
    }
    if(elapsed<windowMs)return level/full

    // Ignore the worst hitch in every window. Count persistent misses as well
    // as average load, since fast frames can hide a regular long mirror pass.
    const mean=(elapsed-worst)/(frames-1)
    const misses=Math.max(0,late-1)/(frames-1)
    const timed=gpuSamples>=2
    const cpuBound=busy>=frames/2 && (!timed || gpu<budget)
    const pressure=mean>budget+.6 || (misses>=.15 && mean>budget*.8) ||
      (responsive && misses>=.1 && mean>budget*.75)
    // A new low device time warrants waiting for the next sample before
    // compromising image quality, even on a sparse timing stream.
    const slow=pressure && !cpuBound && !(gpuSamples>0 && gpu<budget*.7)
    overloaded=slow?overloaded+1:0
    probeAge+=elapsed
    if(level>minimum && slow && (responsive || overloaded>=2 || mean>budget*1.3)){
      // Pixel cost grows with area. Bound each cut to two steps so a short
      // spike in traffic cannot take a full-resolution scene to the floor.
      const estimate=Math.round(level*Math.sqrt(budget*.96/mean))
      resize(Math.max(minimum,level-2,Math.min(level-1,estimate)))
    }else{
      const clean=mean<=budget+.4 && misses<.04
      const spare=timed?gpu*((level+1)/level)**2<budget*.94:mean<budget*.85
      healthy=clean && (!timed || spare)?healthy+elapsed:0
      // At a vsync ceiling, intervals alone cannot tell us how much room is
      // left. Probe slowly and back off after a failed increase.
      if(healthy>2000 && level>=failedLevel)failedLevel=0
      const backoff=level+1===failedLevel?probeDelay:0
      if(level<full && healthy>=Math.max(spare?1500:2500,backoff))resize(level+1)
    }
    clearWindow()
    return level/full
  }
  return {sample,reset,get scale(){return level/full}}
}
