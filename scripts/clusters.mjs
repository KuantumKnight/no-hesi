// Run against the Vite development server. Use Chrome's actual canvas, font
// metrics without starting a worker or loading the world.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'

const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage()
  await page.goto((process.env.ORIGIN??'http://127.0.0.1:5173')+'/src/gauges.ts')
  const results=await page.evaluate(async()=>{
    const {dashboard}=await import('/src/gauges.ts')
    const {newCar,specs}=await import('/src/dynamics.ts')
    return specs.map(({id,limit},model)=>{
      const screen=dashboard(model)
      const map=screen.cluster.map
      const c=map.image.getContext('2d')
      const labels=[]
      const draw=c.fillText.bind(c)
      c.fillText=(text,x,y)=>{
        const point=c.getTransform().transformPoint({x,y})
        labels.push({text,x:point.x,y:point.y})
        draw(text,x,y)
      }
      const p=newCar(0,0,0,model).pose
      const frames=[]
      for(const [speed,rpm,gear] of [[0,850,1],[100,limit-320,2],[100,limit*.72,3],
          [212,limit,5],[212,limit+100,5],[-18,2200,-1],[0,850,0]]){
        Object.assign(p,{speed:speed/3.6,rpm,gear})
        labels.length=0
        const time=frames.length/5
        if(!screen.update(p,time)||screen.update(p,time+.001))throw Error(id+' refresh cadence')
        const gearLabel=gear<0?'R':gear===0?'N':(id==='competition'?'D':'')+gear
        if(!labels.some(l=>l.text===gearLabel))throw Error(id+' missing '+gearLabel)
        // The RX-8 draws its speed as seven-segment shapes, so follow the gear.
        const display=labels.find(l=>l.text===(id==='rx8'?gearLabel:String(Math.abs(speed))))
        if(!display)throw Error(id+' missing speed '+speed)
        frames.push({x:display.x,y:display.y})
      }
      p.gear=1
      if(!screen.update(p,1.35))throw Error(id+' stale gear')
      p.speed=55
      labels.length=0
      if(!screen.update(p,1.35)||id!=='rx8'&&!labels.some(l=>l.text==='198')||screen.update(p,1.35))
        throw Error(id+' stale or repeated fixed-frame inspection')
      return {id,position:frames[0],steady:frames.every(f=>Math.abs(f.x-frames[0].x)<1&&Math.abs(f.y-frames[0].y)<1)}
    })
  })
  assert.equal(results.length,5)
  assert.equal(new Set(results.map(r=>JSON.stringify(r.position))).size,5)
  assert(results.every(r=>r.steady))
  console.table(results.map(({id,position})=>({id,...position})))
}finally{await browser.close()}
