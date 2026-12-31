import { TUNNEL } from '../src/road.ts'
// Stationary camera comparisons keep sky, models and sun strength constant.
// Verify the scene and effect buffers separately on High.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
const high=process.env.HIGH==='1'
const origin=process.env.ORIGIN??'http://127.0.0.1:4173'
const tunnelMidpoint=Math.round((TUNNEL[0]+TUNNEL[1])/2)
const browser=await chromium.launch({channel:'chrome',headless:true,args:high?['--force-high-performance-gpu']:[]})
try{
  const folder='artifacts/lighting-'+(high?'high':'low')
  await mkdir(folder,{recursive:true})
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,270))})
  await page.goto(origin+'/?test=frames')
  await page.waitForFunction(()=>!document.querySelector('#drive').disabled,null,{timeout:75000})
  const actual=await page.locator('#quality').inputValue()
  const preset=high?'high':'low'
  if(actual!==preset){
    await page.click('#config')
    await page.click('#displayTab')
    await page.selectOption('#quality',preset)
    await page.waitForFunction(()=>!document.querySelector('#drive').disabled)
    await page.click('#config')
  }
  await page.click('#config')
  await page.click('#displayTab')
  await page.screenshot({path:folder+'/settings.jpg',quality:92})
  await page.click('#config')
  const info=()=>page.evaluate(()=>driveTest.resolution())
  const inspect=async(station,camera,on,scale=1)=>{
    await page.evaluate(async({station,camera,on,scale})=>{
      const cb=document.querySelector('#sunShadows')
      if(cb.checked!==on)cb.click()
      driveTest.setScale(scale)
      await driveTest.inspect(station,camera)
    },{station,camera,on,scale})
    return page.screenshot({path:folder+'/'+station+'-'+(on?'on':'off')+'-'+scale+'.png'})
  }
  const report={adapter:await page.evaluate(()=>driveTest.adapter),initial:await info(),pairs:[],sizes:[]}
  for(const [s,c] of [[0,-1],[32,0],[155,2],[603,1],[1725,1],[tunnelMidpoint,0],[3490,1],[4930,1]]){
    const start=(await info()).shadowPasses
    const off=await inspect(s,c,false)
    assert.equal((await info()).shadowPasses,start)
    const frames=[off,await inspect(s,c,true)]
    assert.equal((await info()).shadowPasses-start,s===tunnelMidpoint?0:1,'Expected a single map for the parked camera at '+s)
    const delta=await page.evaluate(async data=>{
      const ctx=new OffscreenCanvas(1280,800).getContext('2d',{willReadFrequently:true})
      const [off,on]=await Promise.all(data.map(async url=>{
        const img=new Image()
        img.src='data:image/png;base64,'+url
        await img.decode()
        ctx.drawImage(img,0,0)
        return ctx.getImageData(0,0,1280,800).data
      }))
      let dark=0,bright=0,max=0
      for(let j=0;j<off.length;j+=4){
        const diff=(off[j]+off[j+1]+off[j+2]-on[j]-on[j+1]-on[j+2])/3
        if(diff>5)dark++
        if(diff< -5)bright++
        max=Math.max(max,diff)
      }
      return {dark,bright,max}
    },frames.map(b=>b.toString('base64')))
    report.pairs.push({s,...delta})
    console.log(s,delta)
  }
  for(const scale of [1,.9375,.875,.8125,.75,1]){
    await inspect(615,0,true,scale)
    const {width,height,targets}=await info()
    assert.equal(width,1280*(high?1:scale))
    assert.equal(height,800*(high?1:scale))
    const buffer=await page.evaluate(()=>[document.querySelector('canvas').width,document.querySelector('canvas').height])
    assert.deepEqual(buffer,[width,height])
    if(high){
      const effects=[640*scale,400*scale]
      assert.deepEqual(targets,{scene:buffer,samples:4,ao:effects,ssr:effects})
    }
    report.sizes.push({scale,width,height,buffer,targets})
  }
  if(high){
    // Exercise preset changes and the former High pixel ceiling at laptop resolution.
    await page.setViewportSize({width:2560,height:1400})
    for(const preset of ['native','high']){
      await page.selectOption('#quality',preset,{force:true})
      await page.waitForFunction(()=>!document.querySelector('#drive').disabled)
      await inspect(48,0,true,preset==='high'?.75:1)
      const {width,height,targets}=await info()
      assert.deepEqual([width,height],[2560,1400])
      assert.equal(await page.locator('#resolution').isDisabled(),preset==='native')
      if(preset==='high'){
        assert.equal(await page.locator('#resolutionLabel').textContent(),'Effect resolution')
        assert.deepEqual(targets,{scene:[2560,1400],samples:4,ao:[960,525],ssr:[960,525]})
      }else assert.equal(targets,undefined)
    }
    // Odd physical widths must not lose a column in the scene or the effects.
    await page.setViewportSize({width:2559,height:1402})
    await page.waitForFunction(()=>driveTest.resolution().width===2559)
    await inspect(49,0,true)
    assert.deepEqual((await info()).targets,{scene:[2559,1402],samples:4,ao:[1280,701],ssr:[1280,701]})
  }
  assert.equal(errors.length,0,errors[0])
  await writeFile(folder+'/checks.json',JSON.stringify(report,null,2)+'\n')
  assert.equal(report.pairs.find(p=>p.s===tunnelMidpoint).max,0,'Sun affects enclosed road')
  assert(report.pairs.filter(p=>p.dark>5000 && p.dark>p.bright*3).length>=6,'No visible projected shadows')
}finally{await browser.close()}
