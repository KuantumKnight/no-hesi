// Drive the production mixer on the Web Audio render clock with the real drivetrain.
// Only write private PCM to a temporary directory outside the checkout.
import {chromium} from 'playwright'
import {writeFile,mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {specs} from '../src/dynamics.ts'

const output=await mkdtemp(join(tmpdir(),'nohesi-trace-'))
console.log(output)
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage()
  await page.route('**/trace.html',route=>route.fulfill({contentType:'text/html',body:'<title>Exhaust check</title>'}))
  await page.route('**/src/**',async route=>{
    const path=new URL(route.request().url()).pathname
    await route.fulfill({response:await route.fetch({url:(process.env.ORIGIN??'http://127.0.0.1:5173')+path})})
  })
  if(process.env.DRY)await page.route(/\/sound\/(wind|road|pass|skid|tunnel)\.mp3$/,route=>route.abort())
  await page.goto('http://127.0.0.1:'+(process.env.NOHESI_PORT??4195)+'/trace.html')
  const installed=await page.evaluate(async()=>[...await (await import('/src/recordings.ts')).availableBanks()])
  for(const [model,{id}] of specs.entries()){
    if(!installed.includes(id))continue
    if(process.env.ONLY && process.env.ONLY!==id)continue
    const {trace,data}=await page.evaluate(async model=>{
      const {DriveAudio}=await import('/src/audio.ts')
      const {advance,newCar}=await import('/src/dynamics.ts')
      const {road}=await import('/src/road.ts')
      const car=newCar(0,7.3,0,model)
      const p=car.pose,frame={player:p,traffic:[]}
      const hz=48000,seconds=21,trace=[]
      let held
      const ctx=new OfflineAudioContext(2,hz*seconds,hz)
      // Use the same Web Audio nodes, but advance time only between frames.
      const resume=ctx.resume.bind(ctx)
      ctx.resume=async()=>{}
      window.AudioContext=class{constructor(){return ctx}}
      const audio=new DriveAudio()
      audio.setPreview(true)
      await audio.start()
      audio.update(frame,false)
      if(model){
        const until=performance.now()+8000
        while(!audio.mix.recordings.voices.length){
          if(performance.now()>until)throw Error('Private bank failed to load')
          await new Promise(r=>setTimeout(r,25))
        }
      }
      let next=ctx.suspend(1/60)
      const rendered=ctx.startRendering()
      for(let i=1;i<seconds*60;i++){
        await next
        const t=i/60
        const throttle=t<1?0:t<10?1:t<12?.4:0
        for(let j=0;j<2;j++)advance(car,{steer:0,throttle,brake:t>12.5?1:0,handbrake:false},road(p.s,p.d))
        if(i===3*60)held={...p}
        // Repeat exactly one live pedal/RPM frame. A time-based pull would
        // continue sweeping through this interval.
        if(t>=18)Object.assign(p,held)
        if(i===16*60)audio.setVolume(0)
        if(i===17*60)audio.setVolume(.72)
        audio.update(frame,false)
        trace.push([ctx.currentTime,p.rpm,p.gear,p.throttle,audio.currentClip()])
        if(i+1<seconds*60)next=ctx.suspend((i+1)/60)
        await resume()
      }
      const pcm=(await rendered).getChannelData(0)
      const bytes=new Uint8Array(pcm.buffer)
      let binary=''
      for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384))
      return {trace,data:btoa(binary)}
    },model)
    await writeFile(join(output,id+'.f32'),Buffer.from(data,'base64'))
    await writeFile(join(output,id+'.json'),JSON.stringify(trace))
    console.log(id,trace.filter(([, ,gear],i)=>!i||gear!==trace[i-1][2]).map(([t,r,g])=>[t.toFixed(2),Math.round(r),g]),new Set(trace.map(x=>x[4])))
  }
}finally{await browser.close()}
