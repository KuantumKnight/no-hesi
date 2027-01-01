// Test-only device instrumentation. Count requested payload sizes, never
// retain resource handles or include the sampler in timed benchmark runs.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {writeFile,mkdir} from 'node:fs/promises'

const ultra=process.env.QUALITY==='ultra'
const high=ultra || process.env.HIGH==='1'
const preset=ultra?'ultra':high?'high':'low'
const browser=await chromium.launch({channel:'chrome',headless:true,args:high?['--force-high-performance-gpu']:[]})
const label=process.argv[2]??'after'
const errors=[]
try{
  const page=await browser.newPage({viewport:high?{width:2560,height:1400}:{width:1920,height:1200}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,255))})
  await page.addInitScript(()=>{
    const allocations=new WeakMap(), bins={}
    let bytes=0,peak=0
    const save=(handle,key,size)=>{
      const bin=bins[key]??={key,count:0,bytes:0}
      allocations.set(handle,{bin,size})
      bin.count++
      bin.bytes+=size
      bytes+=size
      peak=Math.max(peak,bytes)
    }
    const device=GPUDevice.prototype
    const texture=device.createTexture, buffer=device.createBuffer
    device.createTexture=function(desc){
      const t=texture.call(this,desc)
      const {width:w,height:h,sampleCount:s,depthOrArrayLayers:d,format:f,mipLevelCount:m}=t
      const bpp={rgba16float:8,rgba32float:16,rg16float:4,rg8unorm:2,r8unorm:1,depth16unorm:2}[f]??4
      let n=0
      for(let i=0;i<m;i++){
        const x=Math.max(1,w>>i), y=Math.max(1,h>>i)
        n+=f.startsWith('bc')?Math.ceil(x/4)*Math.ceil(y/4)*(/^bc[14]/.test(f)?8:16):x*y*bpp
      }
      save(t,[f,w+'x'+h,d+' layers',s+' samples',m+' levels'].join(' '),n*s*d)
      return t
    }
    device.createBuffer=function(desc){
      const b=buffer.call(this,desc)
      save(b,'buffers',b.size)
      return b
    }
    for(const proto of [GPUTexture.prototype,GPUBuffer.prototype]){
      const destroy=proto.destroy
      proto.destroy=function(){
        const record=allocations.get(this)
        if(record){
          record.bin.count--
          record.bin.bytes-=record.size
          bytes-=record.size
          allocations.delete(this)
        }
        return destroy.call(this)
      }
    }
    window.allocated=()=>({bytes,peak,breakdown:Object.values(bins).sort((a,b)=>b.bytes-a.bytes)})
  })
  const origin=process.env.ORIGIN||'http://127.0.0.1:4173'
  await page.goto(origin+'/?test=frames&car='+(high?'wing&quality='+preset:'911')+(process.env.FLAGS||''))
  await page.waitForFunction(()=>!document.querySelector('#drive').disabled,{},{timeout:95000})
  if(process.env.UPLOADS==='1'){
    // The driving view is paused. Measure repeated passes with identical poses,
    // avoiding the cost of creating buffers, texture warm-up or screenshots.
    const results=await page.evaluate(async()=>{
      const rows=[]
      for(const station of [0,555,2360]){
        await driveTest.inspect(station,1)
        const proto=GPUQueue.prototype, write=proto.writeBuffer
        let calls=0,bytes=0
        proto.writeBuffer=function(buffer,offset,data,start=0,count){
          if(buffer.usage & GPUBufferUsage.VERTEX){
            const unit=data.BYTES_PER_ELEMENT??1
            calls++
            bytes+=count===undefined ? data.byteLength-start*unit : count*unit
          }
          return write.apply(this,arguments)
        }
        try{
          await driveTest.inspect(station,1)
          rows.push({station,calls,bytes})
        }finally{proto.writeBuffer=write}
      }
      return rows
    })
    console.table(results)
    await mkdir('artifacts',{recursive:true})
    await writeFile('artifacts/uploads-'+label+'.json',JSON.stringify(results,null,2)+'\n')
    await page.reload()
    await page.waitForFunction(()=>!document.querySelector('#drive').disabled,{},{timeout:95000})
  }
  await page.click('#drive')
  await page.waitForFunction(()=>driveTest.state().frame.tick>185)
  const stats=await page.evaluate(()=>({
    captured:new Date().toISOString(),vendor:driveTest.vendor,profile:document.querySelector('#quality').value,
    pixels:[document.querySelector('canvas').width,document.querySelector('canvas').height],...allocated()
  }))
  if(process.env.SWAPS==='1'){
    await page.keyboard.press('Escape')
    await page.click('#config')
    stats.swaps=[]
    const changes=high?['native',preset,'native',preset,'native',preset].map(value=>['quality',value])
      :[['quality','medium'],['quality','low'],['car','0'],['car','1'],['car','2'],['car','3'],['car','4'],['quality','medium'],['quality','low']]
    for(const [control,value] of changes){
      await page.click(control==='car'?'#drivingTab':'#displayTab')
      await page.selectOption('#'+control,value)
      await page.waitForFunction(()=>!document.querySelector('#drive').disabled)
      await page.evaluate(async()=>{for(let n=0;n<15;n++)await new Promise(requestAnimationFrame)})
      const {bytes,breakdown}=await page.evaluate(()=>allocated())
      if(high){
        const hdr=breakdown.find(b=>b.key.startsWith('rgba16float 2560x1400 1 layers 4 samples'))
        assert.equal(hdr?.count??0,value==='ultra'?0:1,'Unexpected number of full-size multisample HDR buffers on '+value)
      }
      stats.swaps.push({control,value,bytes,MiB:+(bytes/1048576).toFixed(2)})
    }
    console.table(stats.swaps)
    // Render the final car on a moving road after all resources have been reused.
    await page.click('#drive')
    await page.waitForFunction(()=>driveTest.state().frame.tick>360)
    await page.screenshot({path:'artifacts/memory-'+label+'.jpg',quality:94})
  }
  if(!high)assert.equal(stats.vendor,'intel')
  assert.equal(stats.profile,preset)
  assert.equal(errors.length,0,errors.join('\n'))
  await mkdir('artifacts',{recursive:true})
  await writeFile('artifacts/memory-'+label+'.json',JSON.stringify(stats,null,2)+'\n')
  const mib=n=>+(n/1048576).toFixed(2)
  console.log('Requested MiB excluding explicitly destroyed resources',mib(stats.bytes),'peak',mib(stats.peak))
  console.table(stats.breakdown.slice(0,16).map(t=>({key:t.key,count:t.count,MiB:mib(t.bytes)})))
}finally{await browser.close()}
