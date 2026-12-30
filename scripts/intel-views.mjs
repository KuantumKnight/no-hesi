import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'

const label=process.argv[2]||'after'
const reference=process.argv[3]
const origin=process.env.ORIGIN || 'http://127.0.0.1:4173'
const dir='artifacts/intel/'+label
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
const errors=[],report=[]
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,220))})
  await page.goto(origin+'/?test=frames&car=911'+(process.env.FLAGS||''))
  await page.waitForFunction(()=>!document.querySelector('#drive').disabled,{},{timeout:90000})
  assert.equal(await page.evaluate(()=>driveTest.vendor),'intel')
  assert.equal(await page.inputValue('#quality'),'low')
  const shots=[[0,-1],[32,0],[32,1],[555,1],[1030,2],[2360,0],[2670,1],[4120,0],[6250,1],[6995,0]]
  for(const [spot,view] of shots){
    const frame=await page.evaluate(async ([spot,view])=>{
      await driveTest.inspect(spot,view)
      const {calls,triangles}=driveTest.state()
      return {calls,triangles}
    },[spot,view])
    const name=spot+'_'+view+'.png'
    const path=dir+'/'+name
    await page.screenshot({path})
    if(reference){
      const result=spawnSync('ffmpeg',['-hide_banner','-i','artifacts/intel/'+reference+'/'+name,'-i',path,'-lavfi','ssim','-f','null','-'],{encoding:'utf8'})
      const similarity=Number(result.stderr.match(/All:([0-9.]+)/)?.[1])
      assert(Number.isFinite(similarity),result.stderr)
      frame.ssim=similarity
    }
    report.push({spot,view,...frame})
  }
  await writeFile(dir+'/results.json',JSON.stringify({report,errors},null,2)+'\n')
  console.table(report)
  assert.equal(errors.length,0,errors.join('\n'))
  if(reference){
    for(const item of report)assert(item.ssim>=.99,'Inspect '+item.spot+' m camera '+item.view+' SSIM '+item.ssim)
  }
}finally{await browser.close()}
