// Measure the transition a player sees, including the first seconds of sound.
// No test mode, pre-started audio, input tape or screenshots inside the sample.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright'

const browser=await chromium.launch({channel:'chrome',args:['--force-high-performance-gpu']})
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))})
  await page.goto((process.env.ORIGIN||'http://127.0.0.1:4187')+'/?start=13665&route=10')
  await page.waitForFunction(()=>!document.querySelector('#drive').disabled,null,{timeout:90000})
  assert.equal(await page.locator('#place option:checked').innerText(),'Downtown Avenue')
  await mkdir('artifacts/drive-map',{recursive:true})
  await page.screenshot({path:'artifacts/drive-map/real-menu.jpg',quality:93})
  await page.evaluate(()=>{
    const intervals=window.intervals=[]
    let last
    function sample(t){
      if(last)intervals.push(t-last)
      last=t
      if(intervals.length<1500)requestAnimationFrame(sample)
    }
    window.addEventListener('keydown',e=>{if(e.key==='Enter')requestAnimationFrame(sample)},{once:true})
  })
  await page.keyboard.press('Enter')
  await page.waitForSelector('#drive',{state:'hidden'})
  await page.keyboard.down('w')
  await page.waitForTimeout(1900)
  await page.keyboard.up('w')
  await page.waitForTimeout(2300)
  const intervals=await page.evaluate(()=>window.intervals)
  const sorted=intervals.toSorted((a,b)=>a-b)
  assert.ok(intervals.length)
  const result={n:intervals.length,max:sorted.at(-1),first:intervals.slice(0,8),
    median:sorted[Math.floor(intervals.length/2)],index:intervals.indexOf(sorted.at(-1)),
    over33:intervals.filter(t=>t>33.34).length}
  console.log(result)
  await writeFile('artifacts/meridian-audio-start.json',JSON.stringify(result))
  await page.screenshot({path:'artifacts/drive-map/real-run.jpg',quality:93})
  await page.keyboard.press('Escape')
  await page.waitForSelector('#drive',{state:'visible'})
  await page.keyboard.press('m')
  await page.waitForSelector('#atlas',{state:'visible'})
  assert.equal(await page.locator('#startList button').count(),27)
  assert.deepEqual(errors,[])
}finally{await browser.close()}
