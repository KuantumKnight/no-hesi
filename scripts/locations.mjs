import {chromium} from 'playwright'
import {mkdir} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
const references=new Map([[0,'public/north-quay.jpg'],[555,'docs/rail.jpg'],[2360,'docs/breakwater.jpg']])
const errors=[]
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--force-high-performance-gpu']})
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400))})
  page.on('pageerror',e=>errors.push(e.message))
  await mkdir('artifacts',{recursive:true})
  await page.goto((process.env.ORIGIN||'http://127.0.0.1:5173')+'/?test')
  await page.waitForFunction(()=>!document.querySelector('#drive').disabled,{},{timeout:45000})
  await page.screenshot({path:'artifacts/title.jpg',quality:94})
  for(const [spot,cam] of [[0,-1],[32,0],[380,0],[555,1],[615,0],[1000,2],[2050,1],[2360,0],[2670,1],[3150,2],[4500,1],[6250,1],[6995,0]]){
    await page.evaluate(([s,c])=>window.driveTest.inspect(s,c),[spot,cam])
    await page.waitForTimeout(150)
    await page.screenshot({path:'artifacts/view-'+spot+'.jpg',quality:93})
    const base=references.get(spot)
    if(!base){console.log(spot,cam);continue}
    const result=spawnSync('ffmpeg',['-hide_banner','-i',base,'-i','artifacts/view-'+spot+'.jpg',
      '-lavfi','ssim','-f','null','-'],{encoding:'utf8'})
    if(result.error)throw result.error
    const score=Number(result.stderr.match(/All:([0-9.]+)/)?.[1])
    console.log(spot,cam,{ssim:score})
    if(!(score>=.94))errors.push('Inspect the image at '+spot+' m, similarity '+score)
  }
  assert(!errors.length,errors.join('\n'))
}finally{await browser.close()}
