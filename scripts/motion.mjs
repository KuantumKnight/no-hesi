// Production preview. Compare identical moving cameras without advancing the worker.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'

const integrated=process.env.DEFAULT_GPU==='1',profile=integrated?'low':'high'
const dir='artifacts/shutter-'+profile
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:integrated?[]:['--force-high-performance-gpu']})
try{
  const page=await browser.newPage({viewport:{width:1600,height:900},reducedMotion:'no-preference'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,420))})
  const origin=process.env.ORIGIN||'http://127.0.0.1:4173'
  const ready=async()=>{
    await page.waitForFunction(()=>!document.querySelector('#drive').disabled||document.body.classList.contains('failed'),null,{timeout:90000})
    assert.equal(await page.locator('#drive').isDisabled(),false,await page.textContent('#status'))
    assert.deepEqual(errors,[])
  }
  await page.goto(origin+'/?test=frames&quality='+profile+(integrated?'&gpu=integrated':''))
  await ready()
  console.log(await page.innerText('#graphics'))
  await page.click('#config')
  await page.click('#displayTab')
  const setting=page.locator('#motionBlur')
  assert.equal(await setting.inputValue(),'auto')
  assert.equal(await page.isChecked('#showFps'),false)
  await page.check('#showFps')
  await page.click('#soundTab')
  await page.uncheck('#motion')
  assert.equal(await setting.isDisabled(),true)
  await page.check('#motion')
  await page.click('#displayTab')
  await setting.selectOption('natural')
  await page.screenshot({path:dir+'/settings.png'})
  await page.click('#drive')
  await page.waitForFunction(()=>!document.querySelector('#fps').hidden)
  // Count the independent animation-frame intervals collected by the drive harness.
  const rate=await page.evaluate(()=>{
    const ms=driveTest.ms
    let n=0,dt=0
    while(n<ms.length && dt<500)dt+=ms[n++]
    return [Math.round(1000*n/dt),Number(document.querySelector('#fps b').textContent)]
  })
  console.log('Measured, displayed FPS',rate)
  assert.equal(rate[0],rate[1])
  await page.screenshot({path:dir+'/driving.png'})
  await page.keyboard.press('Escape')
  assert.equal(await page.isVisible('#fps'),false)
  await page.reload()
  await ready()
  assert.equal(await page.isChecked('#showFps'),true)
  assert.equal(await setting.inputValue(),'natural')
  await page.click('#config')
  await page.click('#displayTab')
  await page.uncheck('#showFps')
  await page.click('#drive')
  await page.waitForTimeout(800)
  assert.equal(await page.isVisible('#fps'),false)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  const set=async (id,value)=>{
    await page.selectOption('#'+id,value,{force:true})
    await ready()
  }
  const inspect=async (name,mode,amount,speed=55)=>{
    await set('motionBlur',amount)
    await page.evaluate(async({mode,speed})=>{
      const frame=driveTest.state().frame
      frame.traffic.length=0
      await driveTest.inspect(92,mode,0,speed)
    },{speed,mode})
    const frame=await page.screenshot({path:dir+'/'+name+'.png'})
    assert.deepEqual(errors,[])
    return frame.toString('base64')
  }
  for(const preset of integrated?['low','native']:['high','ultra','medium']){
    if(preset!==profile)await set('quality',preset)
    const off=await inspect(preset+'-off',0,'off')
    const on=await inspect(preset+'-on',0,'strong')
    const stats=await page.evaluate(async frames=>{
      const c=new OffscreenCanvas(1600,900).getContext('2d')
      const [a,b]=await Promise.all(frames.map(async src=>{
        const img=new Image()
        img.src='data:image/png;base64,'+src
        await img.decode()
        c.drawImage(img,0,0)
        return c.getImageData(0,0,1600,900).data
      }))
      function diff(x,y,w,h){
        let changed=0,total=0
        for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
          const k=(j*1600+i)*4,d=Math.abs(a[k]-b[k])+Math.abs(a[k+1]-b[k+1])+Math.abs(a[k+2]-b[k+2])
          total+=d
          if(d>12)changed++
        }
        return {changed,mean:total/(3*w*h)}
      }
      return {road:diff(0,173,310,130),instruments:diff(674,566,248,98)}
    },[off,on])
    console.log(preset,stats)
    assert(stats.road.changed>100,'No motion blur on '+preset)
    assert(stats.instruments.mean<1.5,'Instruments blurred on '+preset)
  }
  await set('weather','rain')
  await inspect('wet',2,'natural')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
