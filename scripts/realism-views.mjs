// Fixed-scene visual regression fixtures for the five small realism changes.
// The unit tests cover the math; these captures check the actual shader/rig
// integration on a reproducible frame without driving or collecting audio.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { chromium } from 'playwright'
import { road, shoreline, CROSSINGS, TUNNEL } from '../src/road.ts'

const label = process.argv[2] || 'review'
assert(/^[\w.-]+$/.test(label) && label !== '.' && label !== '..', 'Use a single directory name')
const quality = process.env.QUALITY || 'low'
assert(['low','medium','high','native'].includes(quality))
const width = Number(process.env.WIDTH || 1280), height = Number(process.env.HEIGHT || 800)
assert(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0)
const origin = process.env.ORIGIN || 'http://127.0.0.1:4173'
const out = join(process.env.OUT_DIR || 'artifacts/realism', label + '-' + quality)
const baseline = process.env.BASELINE_DIR
const tick = 240
const npc = (id,s,d) => ({id,model:0,s,d,yaw:0,speed:24,brake:0,signal:0,signalTicks:0,highSpeed:false})
const shot = (id,s,cam,extra={}) => ({id,s,cam,speed:24,d:7.3,yaw:0,traffic:[],...extra})
const all = [
  // Actual tunnel strips start at 2105 + n*12.5. Look along the
  // installed strips, and then shift the eye by half a fixture interval.
  shot('tunnel-under-strip',2292.5,2),
  shot('tunnel-between-strips',2298.75,2),
  // A pole exists at 1368. The crossing at 1420 suppresses the 1418 pole.
  // A hood view 15 m earlier includes the relevant projected road pool.
  shot('outdoor-real-pool',1353,2),
  shot('outdoor-omitted-pool',1403,2),
  // Only speed changes within each pair: time, pose and empty road agree.
  // Upper-screen crops exclude the instruments that legitimately change.
  shot('mirror-wet-parked',32,0,{speed:0}),
  shot('mirror-wet-fast',32,0,{speed:55}),
  shot('mirror-dry-parked',2360,0,{speed:0}),
  shot('mirror-dry-fast',2360,0,{speed:55}),
  // Both sides of city blocks from the lane facing the nearest facades.
  shot('facade-short-and-tall-right',1125,1,{d:11,yaw:-.55}),
  shot('facade-short-and-tall-left',1640,1,{d:3.6,yaw:.55}),
  // Same model and paint (IDs divisible by 13), under and after the bridge,
  // all in one frame. Player remains outside shade.
  shot('bridge-traffic',622,2,{traffic:[npc(13,645,7.3),npc(26,661,11)]}),
  shot('bridge-player-before',631,1),
  shot('bridge-player-under',645,1),
  shot('bridge-player-after',659,1),
  // Road bends noticeably near 1614 m. Keep traffic absent to avoid
  // confusing the footprint with emitter streaks from other vehicles.
  shot('beam-bend-aligned',1614,2),
  shot('beam-bend-turned',1614,2,{yaw:.23}),
  shot('beam-opposite-heading',5114,2)
]
const wanted = process.env.CASES?.split(',').filter(Boolean)
const cases = wanted ? all.filter(c=>wanted.some(w=>c.id.startsWith(w))) : all
assert(cases.length, 'No matching cases')
// Assert the landmarks and controls used in the fixture design. Also useful
// as a browser-independent smoke check in a compute-only environment.
const byId=id=>all.find(c=>c.id===id)
assert.equal(new Set(all.map(c=>c.id)).size,all.length)
assert(all.every(c=>c.s>=0 && c.s<7000 && c.traffic.every(a=>a.s>=0 && a.s<7000)))
assert.equal((byId('tunnel-under-strip').s-TUNNEL[0]-5)%12.5,0)
assert.equal(byId('tunnel-between-strips').s-byId('tunnel-under-strip').s,6.25)
assert(CROSSINGS.some(s=>Math.abs(s-(byId('outdoor-omitted-pool').s+15))<9))
assert(!CROSSINGS.some(s=>Math.abs(s-(byId('outdoor-real-pool').s+15))<9))
for(const surface of ['wet','dry']) {
  const a=byId('mirror-'+surface+'-parked'), b=byId('mirror-'+surface+'-fast')
  for(const key of ['s','d','yaw','cam'])assert.equal(a[key],b[key])
  assert.equal(a.traffic.length+b.traffic.length,0)
  assert((surface==='wet') === (road(a.s,a.d).wet>.28))
  assert(a.speed===0 && b.speed>=40)
}
assert(shoreline(Math.floor(byId('facade-short-and-tall-right').s/500),1).city)
assert(shoreline(Math.floor(byId('facade-short-and-tall-left').s/500),-1).city)
const traffic=byId('bridge-traffic')
assert(traffic.traffic[0].s===645 && traffic.traffic[1].s>657 && traffic.s<633)
assert(traffic.traffic[0].id%13===traffic.traffic[1].id%13)
assert(Math.abs(road(1614).curvature)>.001 && Math.abs(road(5114).curvature)>.001)
if(process.env.LIST_CASES==='1'){
  console.table(cases.map(({id,s,cam,speed,yaw,traffic})=>({id,s,cam,speed,yaw,actors:traffic.length})))
  process.exit(0)
}
await mkdir(out,{recursive:true})
if(baseline){
  // Guard before launching Chrome or writing even a failure report. A symlink
  // or Windows junction can give the same baseline directory two spellings.
  const [source,destination]=await Promise.all([realpath(baseline),realpath(out)])
  assert(relative(source,destination)!=='','BASELINE_DIR and the capture output must be different directories')
}

const gpuPreference=process.env.SOFTWARE_GPU==='1'?'software':
  process.env.DEFAULT_GPU==='1'?'low-power':'high-performance'
const launch = {
  headless: process.env.HEADED !== '1',
  ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}),
  args: process.env.SOFTWARE_GPU === '1'
    ? ['--enable-unsafe-webgpu','--use-angle=swiftshader']
    : process.env.DEFAULT_GPU === '1' ? [] : ['--force-high-performance-gpu']
}
let browser
const errors = [], warnings = []
const report = {browser:null,quality,width,height,tick,gpuPreference,adapter:null,backend:null,pixels:null,cases:[],pairs:[],errors,warnings}
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b)

// FFmpeg is optional unless comparing captures (the existing image check
// scripts already use it). Similarity is a diagnostic, not a gold-image gate:
// these changes intentionally alter the appearance.
// Project the winged M4's measured central mirror center/corners from
// driver.ts and the quiescent cockpit view's -0.113 pitch, 64° FOV. Crop
// only the inner part to avoid housing edges and the outside scene.
function mirrorCenterCrop(){
  const eye=[.378,1.123,-.155], pitch=-.113, f=Math.tan(64*Math.PI/360)
  const pts=[]
  for(const x of [-.121,.121])for(const y of [1.197-.030,1.197+.030]){
    const dx=x-eye[0],dy=y-eye[1],dz=.358-.022*(y-1.197)-eye[2]
    const X=-dx,Y=Math.cos(pitch)*dy-Math.sin(pitch)*dz,Z=-Math.sin(pitch)*dy-Math.cos(pitch)*dz
    pts.push([(1+X/(-Z*f*(width/height)))*width/2,(1-Y/(-Z*f))*height/2])
  }
  const axes=Array.from({length:2},(_,k)=>{
    const lo=Math.min(...pts.map(p=>p[k])),hi=Math.max(...pts.map(p=>p[k])),pad=(hi-lo)*.26
    return [Math.max(0,Math.ceil((lo+pad)/2)*2),Math.min(k?height:width,Math.floor((hi-pad)/2)*2)]
  })
  const [left,right]=axes[0],[top,bottom]=axes[1]
  return right-left>=8&&bottom-top>=8 ? [right-left,bottom-top,left,top] : null
}
const crop=mirrorCenterCrop()
report.mirrorCenterCrop=crop
function ssim(a,b,region=null){
  const args=['-hide_banner','-nostats','-threads','1','-filter_complex_threads','1','-i',a,'-i',b]
  const filter=region==='upper'?'iw:trunc(ih*.46/2)*2:0:0':Array.isArray(region)?region.join(':'):null
  if(filter)args.push('-filter_complex','[0:v]crop='+filter+'[a];[1:v]crop='+filter+'[b];[a][b]ssim')
  else args.push('-lavfi','ssim')
  args.push('-f','null','-')
  const result=spawnSync('ffmpeg',args,{encoding:'utf8'})
  if(result.error?.code==='ENOENT')return null
  assert(!result.error && result.status===0, result.stderr || String(result.error))
  const score=Number(result.stderr.match(/All:([\d.]+)/)?.[1])
  assert(Number.isFinite(score),'No FFmpeg SSIM result')
  return score
}

try{
  browser=await chromium.launch(launch)
  report.browser=browser.version()
  const page = await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{
    if(e.type()==='error')errors.push(e.text().slice(0,500))
    if(e.type()==='warning')warnings.push(e.text().slice(0,500))
  })
  page.on('requestfailed',r=>errors.push(r.url()+': '+r.failure()?.errorText))
  page.on('response',r=>{if(r.url().startsWith(origin) && r.status()>=400)errors.push(r.status()+' '+r.url())})
  const url=new URL(origin)
  url.searchParams.set('test','frames')
  url.searchParams.set('car','wing')
  if(process.env.DEFAULT_GPU==='1' || process.env.SOFTWARE_GPU==='1')url.searchParams.set('gpu','integrated')
  if(quality==='native')url.searchParams.set('quality','native')
  await page.goto(url.href)
  const ready=async()=>{
    await page.waitForFunction(()=>!document.querySelector('#drive').disabled ||
      document.body.classList.contains('failed'),{},{timeout:120000})
    assert(!(await page.locator('#drive').isDisabled()),await page.locator('#status').textContent())
  }
  await ready()
  if(await page.inputValue('#quality')!==quality){
    await page.click('#config')
    await page.selectOption('#quality',quality)
    await ready()
    assert.equal(await page.inputValue('#quality'),quality)
    assert.equal(await page.locator('#status').textContent(),'')
    await page.click('#config')
  }
  await page.waitForTimeout(450)
  const info=await page.evaluate(()=>{
    const c=document.querySelector('#road')
    return {adapter:driveTest.adapter??(driveTest.vendor?{vendor:driveTest.vendor}:null),
      backend:driveTest.backend,pixels:[c.width,c.height]}
  })
  Object.assign(report,info)
  if(!report.adapter?.vendor)warnings.push('No GPU vendor was reported; the laptop adapter is unverified.')
  if(report.adapter?.fallback)warnings.push('The browser reports a fallback adapter; do not count this as laptop GPU coverage.')
  console.log('Requested GPU:',gpuPreference,'Reported adapter:',report.adapter,report.backend,quality,report.pixels)
  const ref=baseline?JSON.parse(await readFile(join(baseline,'results.json'),'utf8')):null
  if(ref){
    assert(ref.errors.length===0,'Baseline reported errors')
    for(const key of ['quality','width','height','tick','pixels','backend'])assert(same(report[key],ref[key]),'Baseline mismatch: '+key)
    if(!same(report.adapter,ref.adapter)||report.browser!==ref.browser)
      warnings.push('Baseline and current adapter/browser differ; SSIM includes backend variation.')
  }
  for(const c of cases){
    // driveTest.state() returns the current paused presentation frame, as in
    // scripts/lights.mjs. Set *all* changing fields, then inspect clones it.
    // Never start the worker; no dependence on wall-clock driving inputs.
    const state=await page.evaluate(async ({c,tick})=>{
      const before=driveTest.state()
      if(before.playing)throw Error('Unexpected live simulation')
      const frame=before.frame,p=frame.player
      frame.tick=tick
      Object.assign(p,{s:c.s,d:c.d,yaw:c.yaw,speed:c.speed,steer:0,throttle:0,brake:0,
        pitch:0,roll:0,slip:0,impact:0,rpm:2100,gear:4,tread:Array(4).fill(c.speed),wheelSlip:[0,0,0,0]})
      delete p.resetTick
      frame.traffic.splice(0,frame.traffic.length,...c.traffic)
      // A second inspection stabilizes the rear texture and High's temporal
      // history after a location/camera jump. No GPU timing is collected.
      // Identical input across baseline and candidate.
      await driveTest.inspect(c.s,c.cam)
      await driveTest.inspect(c.s,c.cam)
      const after=driveTest.state()
      if(after.playing || after.frame.tick!==tick ||
        after.frame.player.s!==c.s || after.frame.player.d!==c.d ||
        after.frame.traffic.length!==c.traffic.length)throw Error('Fixture was overwritten')
      return {calls:after.calls,triangles:after.triangles}
    },{c,tick})
    const filename=c.id+'.png',path=join(out,filename)
    const image=await page.screenshot({path,animations:'disabled'})
    assert.equal(image.toString('hex',0,8),'89504e470d0a1a0a')
    assert.equal(image.readUInt32BE(16),width)
    assert.equal(image.readUInt32BE(20),height)
    const row={...c,...state,filename}
    if(ref){
      const expected=ref.cases.find(x=>x.id===c.id)
      assert(expected && Object.keys(c).every(k=>same(c[k],expected[k])), 'Baseline fixture mismatch '+c.id)
      row.ssim=ssim(join(baseline,filename),path)
      if(row.ssim===null)throw Error('FFmpeg is required for BASELINE_DIR image comparison')
      if(c.id.startsWith('mirror-')){
        row.upperSsim=ssim(join(baseline,filename),path,'upper')
        if(crop)row.centerMirrorSsim=ssim(join(baseline,filename),path,crop)
      }
    }
    report.cases.push(row)
    console.log(c.id,state,ref?row.ssim:'captured')
    if(errors.length)throw Error(errors.join('\n'))
  }
  for(const surface of ['wet','dry']){
    const a=report.cases.find(c=>c.id==='mirror-'+surface+'-parked')
    const b=report.cases.find(c=>c.id==='mirror-'+surface+'-fast')
    if(a && b)report.pairs.push({surface,
      upperSsim:ssim(join(out,a.filename),join(out,b.filename),'upper'),
      centerMirrorSsim:crop?ssim(join(out,a.filename),join(out,b.filename),crop):null})
  }
  assert.equal(errors.length,0,errors.join('\n'))
} catch (e) {
  errors.push(String(e))
  throw e
} finally {
  await browser?.close()
  await writeFile(join(out,'results.json'),JSON.stringify(report,null,2)+'\n')
  console.table(report.pairs)
  console.log('Report: '+join(out,'results.json'))
}
