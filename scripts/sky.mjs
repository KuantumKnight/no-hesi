import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'

const origin=process.env.ORIGIN??'http://127.0.0.1:4173'
const integrated=process.env.DEFAULT_GPU==='1'
const browser=await chromium.launch({channel:'chrome',headless:true,args:integrated?[]:['--force-high-performance-gpu']})
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:1344,height:840}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  let clouds=0
  page.on('response',r=>{if(r.url().endsWith('overcast.hdr')&&r.ok())clouds++})
  await mkdir('artifacts',{recursive:true})
  await page.goto(origin+'/?test=frames')
  const ready=()=>page.waitForFunction(()=>!document.querySelector('#drive').disabled,{},{timeout:60000})
  await ready()
  assert.equal(clouds,0)
  await page.click('#config')
  await page.selectOption('#sky','overcast')
  await ready()
  await page.click('#config')
  await page.waitForTimeout(900)
  const shot=label=>page.screenshot({path:'artifacts/'+(integrated?'intel-':'')+'sky-'+label+'.jpg',quality:94})
  await shot('menu')
  await page.click('#drive')
  await page.waitForFunction(()=>driveTest.state().audio==='running'&&driveTest.state().frame.tick>100)
  await shot('cockpit')
  await page.keyboard.press('c')
  await page.keyboard.down('w')
  await page.waitForTimeout(1300)
  await shot('chase')
  await page.keyboard.up('w')
  await page.keyboard.press('Escape')
  await page.click('#config')
  for (const sky of ['sunset','overcast']) {
    await page.selectOption('#sky',sky)
    await ready()
    await page.waitForTimeout(500)
    await shot(sky)
  }
  for(const s of [1200,2360,3110,4100,5500,6500]) {
    await page.evaluate(s=>driveTest.inspect(s,1),s)
    await shot(s)
  }
  assert.equal(clouds,1)
  assert(!errors.length,errors.join('\n'))
  console.log('Both skies loaded, switched and reused. HDR downloads:',clouds)
}finally{await browser.close()}
