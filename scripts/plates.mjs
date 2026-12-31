import { TUNNEL } from '../src/road.ts'
// Capture actual parked plates and the two moving-traffic registration styles.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright'
import {registration} from '../src/registrations.ts'
import {specs} from '../src/dynamics.ts'
import {trafficModels} from '../src/sim.ts'

const low=process.env.DEFAULT_GPU==='1'
const profile=low?'low':'high'
const output='artifacts/plates-'+profile
await mkdir(output,{recursive:true})
const tunnelMidpoint=Math.round((TUNNEL[0]+TUNNEL[1])/2)
const browser=await chromium.launch({channel:'chrome',headless:true,args:low?[]:['--force-high-performance-gpu']})
try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,490))})
  await page.goto((process.env.ORIGIN||'http://127.0.0.1:4173')+'/?test=frames&quality='+profile)
  const ready=async()=>{
    await page.waitForFunction(()=>!document.querySelector('#drive').disabled || document.body.classList.contains('failed'),null,{timeout:85000})
    if(await page.locator('#drive').isDisabled())throw Error(await page.locator('#status').textContent())
  }
  await ready()
  const check=()=>assert.equal(errors.length,0,errors[0])
  await page.keyboard.down('p')
  await page.waitForFunction(()=>document.querySelector('#menu').hidden)
  await page.evaluate(async()=>{for(let i=0;i<6;i++)await new Promise(requestAnimationFrame)})
  await page.screenshot({path:output+'/garage.png'})
  await page.keyboard.up('p')
  await page.waitForFunction(()=>!document.querySelector('#menu').hidden)
  assert.equal(await page.evaluate(()=>driveTest.state().playing),false)
  const capture=async(file,cam,s,serial)=>{
    const faces=await page.evaluate(async({cam,s,serial})=>{
      const {player,traffic}=driveTest.state().frame
      player.brake=player.speed=0
      if(cam!==2)traffic.length=0
      await driveTest.inspect(s,cam)
      const plates=[]
      let atlasSlot=0
      driveTest.scene.traverseVisible(node=>{
        if(node.name==='Traffic registrations'){
          const uv=node.geometry.attributes.uv
          atlasSlot=1+Math.floor(uv.getX(0)*16)+16*Math.floor((1-uv.getY(0))*32)
          if(node.geometry.drawRange.count<30)throw Error('Missing folded plate')
        }
        if(!node.name.startsWith('Plate '))return
        if(node.name!=='Plate '+serial)throw Error('Unexpected visible '+node.name)
        const {map,metalnessNode,roughnessNode}=node.material
        if(!map?.isCanvasTexture || !metalnessNode || !roughnessNode)throw Error('Missing finish on '+node.name)
        const {position,alloy}=node.geometry.attributes
        if(position.count!==alloy.count || position.count===0)throw Error('Invalid geometry on '+node.name)
        plates.push(position.count/3)
      })
      const expected=serial?0:traffic[0].id
      if(atlasSlot!==expected)throw Error('Expected registration cell '+expected+' but saw '+atlasSlot)
      return plates
    },{cam,s,serial})
    check()
    assert.equal(faces.length,serial?1:0)
    const clip=cam===3?{x:218,y:278,width:1484,height:524}:undefined
    await page.screenshot({path:output+'/'+file+'.png',clip})
    console.log(file,serial,faces[0]??'atlas')
  }
  for(const model of [0,3,1,2,4]){
    if(model!==0){
      await page.selectOption('#car',String(model),{force:true})
      await ready()
    }
    const id=specs[model].id,serial=registration(0,model)
    await capture(id,3,32,serial)
    await capture(id+'-chase',1,32,serial)
    if(model===0||model===3)await capture(id+'-tunnel',3,tunnelMidpoint,serial)
  }
  for(const model of trafficModels.keys()){
    const highSpeed=model===9||model===10,id=23+model
    await page.evaluate(({model,id,highSpeed,length})=>{
      const {player,traffic}=driveTest.state().frame
      traffic[0]={model,id,s:player.s+length*.5+3.1,d:player.d+.24,brake:0,yaw:0,speed:0,signal:0,signalTicks:0,highSpeed}
    },{model,id,highSpeed,length:trafficModels[model].length})
    const name=trafficModels[model].id
    const serial=highSpeed?registration(id,model,true):''
    await capture(name,2,32,serial)
    if(model===3||model===9)await capture(name+'-tunnel',2,tunnelMidpoint,serial)
  }
  check()
}finally{await browser.close()}
