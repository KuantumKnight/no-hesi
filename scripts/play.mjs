// Isolated Chrome process. A new tab in an existing Chrome process would
// inherit its GPU choice. Closing the window shuts down the local server.
import {preview} from 'vite'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'

const verify=process.argv.includes('--check')
const integrated=process.argv.includes('--integrated')
const server=await preview({preview:{host:'127.0.0.1',port:0,open:false}})
let context
try{
  const url=server.resolvedUrls.local[0]
  context=await chromium.launchPersistentContext('',{
    channel:'chrome',headless:verify,viewport:null,
    args:integrated?['--start-maximized']:['--force-high-performance-gpu','--start-maximized'],
    ignoreDefaultArgs:['--enable-automation']
  })
  const page=context.pages()[0]??await context.newPage()
  const location=new URL(url)
  if(integrated)location.searchParams.set('gpu','integrated')
  if(verify)location.searchParams.set('test','frames')
  await page.goto(location.href)
  if(verify){
    await page.waitForFunction(()=>!document.querySelector('#drive').disabled,{},{timeout:60000})
    await page.click('#drive')
    await page.keyboard.down('w')
    await page.waitForFunction(()=>driveTest.state().frame.player.speed>26&&driveTest.state().audio==='running')
    const state=await page.evaluate(()=>({
      backend:driveTest.backend,device:driveTest.vendor,quality:document.querySelector('#quality').value,
      speed:driveTest.state().frame.player.speed*3.6
    }))
    console.log(state)
    assert.equal(state.device,integrated?'intel':'nvidia')
    assert.equal(state.quality,integrated?'low':'high')
  }else{
    server.printUrls()
    console.log('Close the driving window to exit.')
    await new Promise(resolve=>page.once('close',resolve))
  }
}finally{
  await context?.close()
  await server.close()
}
