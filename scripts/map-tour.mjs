// Run against a local preview. Each sample is [route, station, camera].
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {STARTS,ROUTES} from '../src/road.ts'

// The startup pass renders mirrors before the garage. Compare the right
// embankment with the same paused view after a full terrain buffer upload.
// A stale prefix of mirror tiles exposes bright water under Downtown Avenue.
async function checkTerrain(page){
  const crop=async()=> (await page.screenshot({clip:{x:810,y:278,width:630,height:200}})).toString('base64')
  const before=await crop()
  await page.evaluate(async()=>{
    let found=false
    driveTest.scene.traverse(mesh=>{
      const tiles=mesh.geometry?.attributes.node
      if(!tiles)return
      found=true
      tiles.clearUpdateRanges()
      tiles.needsUpdate=true
    })
    if(!found)throw Error('Missing terrain tile buffer')
    document.querySelector('#fov').dispatchEvent(new Event('input'))
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
  })
  const delta=await page.evaluate(async captures=>{
    const [a,b]=await Promise.all(captures.map(async data=>{
      const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0))
      const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}))
      const {width,height}=bitmap,ctx=new OffscreenCanvas(width,height).getContext('2d')
      ctx.drawImage(bitmap,0,0)
      bitmap.close()
      return ctx.getImageData(0,0,width,height).data
    }))
    let sum=0
    for(let i=0;i<a.length;i++)if(i%4!==3)sum+=Math.abs(a[i]-b[i])
    return sum/(a.length*.75)
  },[before,await crop()])
  console.log('Mean terrain colour difference on re-upload',delta.toFixed(3))
  if(delta>2)throw Error('Downtown ground changed after a full terrain upload')
}

const samples=[
  [0,1200,0],[4,1800],[4,2139],[1,6030],[9,6568],[9,6852],
  [0,13910],[5,13840],[5,14115],[6,14950],[10,13763],[10,14485],
  [11,13965],[11,14865],[12,14274],[12,14341],[7,21290],[8,24635],
  [3,23305],[3,24468],[2,16290],[0,11150]
]
const dir=process.env.OUT||'artifacts/map-tour',intel=process.env.GPU==='intel'
const shots=process.env.SHOTS?JSON.parse(process.env.SHOTS):samples
const browser=await chromium.launch({channel:'chrome',args:intel?[]:['--force-high-performance-gpu']})
try{
  const page=await browser.newPage({viewport:{width:1440,height:810}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))})
  const params=new URLSearchParams({test:'frames',quality:process.env.QUALITY||'high',car:process.env.CAR||'wing',start:'13665',route:'10',
    resolution:'fixed',gpu:intel?'integrated':'dedicated'})
  await page.goto((process.env.ORIGIN||'http://127.0.0.1:4187')+'/?'+params)
  const ready=()=>page.waitForFunction(()=>!document.querySelector('#drive').disabled,null,{timeout:90000})
  try{await ready()}catch(e){console.log(errors.slice(0,5),await page.locator('#status').textContent());throw e}
  const adapter=await page.evaluate(()=>driveTest.adapter)
  await checkTerrain(page)
  const options=await page.locator('#place option').allTextContents()
  for(const place of STARTS)if(!options.includes(place.name))throw Error('Missing start '+place.name)
  console.log(adapter,'starts',options.length)
  if(process.env.SKY || process.env.WEATHER){
    await page.click('#config')
    await page.click('#worldTab')
    for(const [id,value] of [['#sky',process.env.SKY],['#weather',process.env.WEATHER]])if(value){
      await page.selectOption(id,value)
      await ready()
    }
    await page.click('#config')
  }
  await mkdir(dir,{recursive:true})
  const captures=[]
  for(const [route,s,cam=2] of shots){
    await page.evaluate(([s,cam,r,v])=>driveTest.inspect(s,cam,r,v),[s,cam,route,ROUTES[route-1]?.local?10:23])
    const name=String(captures.length).padStart(2,'0')+'-'+route+'-'+s+'.jpg'
    await page.screenshot({path:dir+'/'+name,quality:92})
    captures.push({name,route,s,cam})
    console.log(name)
  }
  await writeFile(dir+'/report.json',JSON.stringify({adapter,errors,captures},null,2))
  if(errors.length)throw Error(errors.slice(0,3).join('\n'))
}finally{await browser.close()}
