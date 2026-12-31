// Exercise the live lighting batches at a fixed distance, in both states.
// Only the paused presentation frame is used. The worker never advances.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { trafficModels } from '../src/sim.ts'
import { specs } from '../src/dynamics.ts'

const origin=process.env.ORIGIN||'http://127.0.0.1:4173'
const directory='artifacts/lamps/'+(process.argv[2]||'review')
const high=process.env.HIGH==='1'
const station=Number(process.env.STATION||0)
const browser=await chromium.launch({channel:'chrome',headless:true,args:high?['--force-high-performance-gpu']:[]})
try{
  await mkdir(directory,{recursive:true})
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))})
  await page.goto(origin+'/?test=frames'+(high?'':'&gpu=integrated'))
  const ready=()=>page.waitForFunction(()=>!document.querySelector('#drive').disabled,{}, {timeout:90000})
  await ready()
  await page.waitForTimeout(450)
  const photo=(name,clip)=>page.screenshot({path:directory+'/'+name+'.png',clip})
  await photo('menu')
  console.log(await page.locator('#graphics').textContent(),await page.title())
  const fleet=trafficModels.length
  assert.equal(await page.locator('#car option').count(),specs.length)
  const failures=[]
  for(let model=0;model<fleet+specs.length;model++){
    const npc=model<fleet
    if(model>fleet){
      await page.evaluate(i=>{
        const select=document.querySelector('#car')
        select.value=String(i)
        select.dispatchEvent(new Event('change'))
      },model-fleet)
      await ready()
      await page.waitForTimeout(500)
      assert.equal(await page.locator('#car').inputValue(),String(model-fleet))
    }
    const inspect=async (brake,yaw=0)=>{
      await page.evaluate(async ({model,brake,station,yaw,npc,distance})=>{
        const {player:p,traffic}=driveTest.state().frame
        if(npc) {
          traffic.length=1
          Object.assign(traffic[0],{model,id:6,highSpeed:model===9||model===10,
            s:p.s+distance,d:p.d-.26,brake,speed:0,yaw,signal:0})
        }else traffic.length=0
        p.brake=brake
        p.speed=0
        await driveTest.inspect(station,npc?2:1)
      },{model,brake,station,yaw,npc,distance:npc?5+trafficModels[model].length*.5:0})
      const clip={x:318,y:npc?182:375,width:644,height:416}
      return photo((yaw?'front-':'car-')+model+'-'+brake,clip)
    }
    const frames=[await inspect(0),await inspect(1)]
    // Compare only the car, excluding the reflection and warm sunset.
    const counts=await page.evaluate(async frames=>{
      const c=new OffscreenCanvas(644,416).getContext('2d')
      const [off,on]=await Promise.all(frames.map(async data=>{
        const image=new Image()
        image.src='data:image/png;base64,'+data
        await image.decode()
        c.drawImage(image,0,0)
        return c.getImageData(0,0,644,416).data
      }))
      const pixels=[0,0,0]
      for(let y=10;y<300;y++)for(let x=90;x<555;x++){
        const i=(y*644+x)*4
        if(on[i]>155 && on[i]>on[i+1]+60 && on[i]+on[i+1]>off[i]+off[i+1]+32)
          pixels[x<272?0:x>372?2:1]++
      }
      return pixels
    },frames.map(b=>b.toString('base64')))
    console.log(model,counts)
    if(counts.some(n=>n<=6))failures.push({model,counts})
    // Check pixel equality on the forward path without reflections.
    if(npc && !high){
      const before=await inspect(0,Math.PI)
      assert.ok(before.equals(await inspect(1,Math.PI)),'Brake light leaked to front of model '+model)
    }
  }
  assert.equal(errors.length,0,errors[0])
  assert.deepEqual(failures,[],'Missing response on left, center or right stop lamps: '+JSON.stringify(failures))
  console.log(`Captured ${fleet} traffic cars and ${specs.length} player cars at rest and under braking.`)
}finally{await browser.close()}
