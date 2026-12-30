// Offline review only. Allow only the validated GLBs and the local Three modules.
import {chromium} from 'playwright'
import {readFile} from 'node:fs/promises'
import {resolve,sep} from 'node:path'
const base='artifacts/inspection/'
const rows=JSON.parse(await readFile(base+'vehicles.json','utf8'))
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--force-high-performance-gpu']})
try{
  const page=await browser.newPage({viewport:{width:1152,height:Math.ceil(rows.length/2)*249}})
  page.on('pageerror',e=>console.error(e.message))
  await page.route('**/*',r=>{
    const path=new URL(r.request().url()).pathname
    if(path==='/')return r.fulfill({contentType:'text/html',body:`<!doctype html><style>body{margin:0;background:#354350;color:white;display:grid;grid-template-columns:repeat(2,1fr);font:15px system-ui}section{height:249px}p{margin:1px 14px}</style>
      <script type="importmap">{"imports":{"three":"/build/three.module.js","three/addons/":"/examples/jsm/"}}</script><body></body>`})
    if(path==='/env.hdr')return r.fulfill({path:'public/surface/sky.hdr'})
    if(/^\/\d+\.glb$/.test(path))return r.fulfill({path:'3d model hunt-sarvesh/'+rows[Number(path.slice(1,-4))].file})
    const module=resolve('node_modules/three','.'+path)
    if(module.startsWith(resolve('node_modules/three')+sep)&&module.endsWith('.js'))return r.fulfill({path:module,contentType:'application/javascript'})
    return r.abort()
  })
  await page.goto('http://127.0.0.1/')
  await page.evaluate(async rows=>{
    const T=await import('three')
    const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js')
    const {HDRLoader}=await import('three/addons/loaders/HDRLoader.js')
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(27,576/220,.01,60)
    const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
    r.setSize(576,220)
    r.toneMapping=T.ACESFilmicToneMapping
    r.toneMappingExposure=1.2
    scene.background=new T.Color(0x9299a0)
    scene.environment=await new HDRLoader().loadAsync('/env.hdr')
    scene.environment.mapping=T.EquirectangularReflectionMapping
    scene.add(new T.HemisphereLight(0xffffff,0xabb3be,1.55))
    const key=new T.DirectionalLight(0xffefd8,3.2)
    key.position.set(3,4,4)
    scene.add(key)
    const loader=new GLTFLoader()
    for(const [i,row] of rows.entries()){
      const car=(await loader.loadAsync('/'+i+'.glb')).scene
      const group=new T.Group()
      group.add(car)
      const box=new T.Box3().setFromObject(car,true)
      const size=box.getSize(new T.Vector3())
      const scale=4.6/Math.max(size.z,size.x)
      group.scale.setScalar(scale)
      group.position.copy(box.getCenter(new T.Vector3())).multiplyScalar(-scale)
      scene.add(group)
      for(const side of [1,-1]){
        camera.position.set(...(size.z>size.x?[3.7,1.72,4.8*side]:[4.8*side,1.72,3.7]))
        camera.lookAt(0,0,0)
        r.render(scene,camera)
        const section=document.createElement('section'),image=new Image(),text=document.createElement('p')
        image.src=r.domElement.toDataURL('image/jpeg',.94)
        await image.decode()
        text.textContent=row.credit.title+'  ·  '+row.triangles.toLocaleString()+' triangles'
        section.append(image,text)
        document.body.append(section)
      }
      scene.remove(group)
      car.traverse(n=>{
        if(!n.isMesh)return
        n.geometry.dispose()
        for(const m of [].concat(n.material)){
          for(const texture of Object.values(m))if(texture?.isTexture){texture.dispose();texture.image?.close?.()}
          m.dispose()
        }
      })
    }
    r.dispose()
  },rows)
  await page.screenshot({path:base+'cars.jpg',quality:94,fullPage:true})
  console.log('Reviewed',rows.length,'imported models')
}finally{await browser.close()}
