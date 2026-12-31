// Photograph the CC0 tree scans from eight sides into color and normal atlases.
// The grass and flower atlas uses the same camera:
// OUT=plant CW=192 CH=192 SPECS='[["grass_medium_01",1],["grass_medium_02",1],["flower_heliophila",0],["fern_02",0],["shrub_03",0],["nettle_plant",4]]' node scripts/bake-trees.mjs
import {createServer} from 'node:http'
import {readFile,writeFile} from 'node:fs/promises'
import {extname} from 'node:path'
import sharp from 'sharp'
import {chromium} from 'playwright'
const types={'.js':'text/javascript','.gltf':'model/gltf+json','.jpg':'image/jpeg','.png':'image/png'}
const page$=`<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><canvas></canvas><script type="module">
import * as T from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
window.bake=async(specs,cw,ch)=>{
 const r=new T.WebGLRenderer({canvas:document.querySelector('canvas'),alpha:true,antialias:false,preserveDrawingBuffer:true});const S=2
 r.setSize(cw*8*S,ch*specs.length*S,false);r.setClearColor(0,0);r.autoClear=false;r.outputColorSpace=T.SRGBColorSpace
 const info=[],roots=[]
 for(const [file,pick] of specs){const g=(await new GLTFLoader().loadAsync(file)).scene;g.updateMatrixWorld(true);const kids=g.children.map(c=>c.name);const root=g.children[pick%g.children.length];root.position.set(0,0,0);root.updateMatrixWorld(true);const scene=new T.Scene();scene.add(root);const b=new T.Box3().setFromObject(root);let tri=0;root.traverse(o=>{if(o.isMesh)tri+=o.geometry.index.count/3});info.push({file,kids,used:root.name,tri,size:b.getSize(new T.Vector3()).toArray(),min:b.min.toArray()});roots.push([scene,root,b])}
 const shots=[];for(const pass of ['color','normal']){r.clear();for(const [row,[scene,root,b]] of roots.entries()){
  const c=b.getCenter(new T.Vector3()),w=Math.max(Math.hypot(b.max.x-b.min.x,b.max.z-b.min.z)*.5,.1)*.92,h=b.max.y-b.min.y
  root.traverse(o=>{if(!o.isMesh)return;const m=o.userData.src??=o.material;o.material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{map:{value:m.map},am:{value:m.alphaMap||m.map}},vertexShader:'varying vec2 u;varying vec3 n;void main(){u=uv;n=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform sampler2D map;varying vec2 u;varying vec3 n;uniform vec3 rt,fw;void main(){vec4 t=texture2D(map,u);if(t.a<.35)discard;vec3 m=normalize(n);if(dot(m,fw)<0.)m=-m;'+(pass==='color'?'gl_FragColor=vec4(pow(t.rgb,vec3(1./2.2)),1.);':'gl_FragColor=vec4(dot(m,rt)*.5+.5,m.y*.5+.5,dot(m,fw)*.5+.5,1.);')+'}'});o.material.uniforms.rt={value:new T.Vector3()};o.material.uniforms.fw={value:new T.Vector3()}})
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2,cam=new T.OrthographicCamera(-w,w,h/2,-h/2,.1,400);const fw=new T.Vector3(Math.sin(a),0,Math.cos(a));cam.position.copy(c).addScaledVector(fw,150);cam.lookAt(c);cam.updateMatrixWorld();const rt=new T.Vector3(Math.cos(a),0,-Math.sin(a));root.traverse(o=>{if(o.isMesh){o.material.uniforms.rt.value.copy(rt);o.material.uniforms.fw.value.copy(fw)}});r.setViewport(i*cw*S/r.getPixelRatio(),(specs.length-1-row)*ch*S,cw*S,ch*S);r.render(scene,cam)}
  info[row].half=w;info[row].height=h}
  shots.push(r.domElement.toDataURL('image/png').split(',')[1])}
 return {info,shots}}
window.ready=true</script>`
const server=createServer(async(q,s)=>{const p=decodeURIComponent(q.url.split('?')[0]);if(p==='/'){s.setHeader('content-type','text/html');return s.end(page$)}try{const d=await readFile('.'+p);s.setHeader('content-type',types[extname(p)]??'application/octet-stream');s.end(d)}catch{s.statusCode=404;s.end()}}).listen(+(process.env.PORT??4499))
const browser=await chromium.launch({channel:'chrome',args:['--force-high-performance-gpu']})
try{
  const page=await browser.newPage();page.on('pageerror',e=>console.error(e.message));page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,300))})
  await page.goto('http://localhost:'+(process.env.PORT??4499)+'/');await page.waitForFunction(()=>window.ready)
  const understory=process.argv.includes('--understory'),prefix=understory?'understory':process.env.OUT??'tree'
  const root='/.tools/polyhaven/',CW=+(process.env.CW??(understory?256:192)),CH=+(process.env.CH??(understory?320:512))
  const plants=understory?[['fir_sapling_medium',0],['fir_sapling_medium',1],['fir_sapling',0],['shrub_03',1],['grass_medium_02',3],['fern_02',0]]:[['fir_tree_01',0],['fir_tree_01',1],['tree_small_02',0],['island_tree_01',0],['island_tree_02',0]]
  const specs=(process.env.SPECS?JSON.parse(process.env.SPECS):plants).map(([id,k])=>[root+id+'/'+id+'.gltf',k])
  const {info,shots}=await page.evaluate(([s,w,h])=>bake(s,w,h),[specs,CW,CH])
  console.log(JSON.stringify(info,null,0))
  const W=CW*8,H=CH*specs.length
  // Bleed foliage color into the transparent surround so mipmaps stay clean.
  for(const [k,name] of [prefix+'-color',...(prefix==='plant'?[]:[prefix+'-normal'])].entries()){
    const img=sharp(Buffer.from(shots[k],'base64')).resize(W,H,{kernel:'lanczos3'}).ensureAlpha(),{data}=await img.raw().toBuffer({resolveWithObject:true})
    const fill=await sharp(data,{raw:{width:W,height:H,channels:4}}).resize(W/16,H/16,{kernel:'cubic'}).resize(W,H,{kernel:'cubic'}).raw().toBuffer()
    for(let i=0;i<W*H;i++){const a=data[i*4+3]/255;for(let c=0;c<3;c++){const under=fill[i*4+3]>3?fill[i*4+c]:(k?128:60);data[i*4+c]=data[i*4+c]*a+under*(1-a)}}
    await sharp(data,{raw:{width:W,height:H,channels:4}}).webp({quality:88,alphaQuality:90,exact:true}).toFile('public/map/'+name+'.webp')
  }
  if(prefix==='tree'||understory)await writeFile(understory?'src/understory.json':'src/trees.json',JSON.stringify(info.map(i=>({half:+i.half.toFixed(3),height:+i.height.toFixed(3)}))))
  await sharp('public/map/'+prefix+'-color.webp').flatten({background:'#9bc'}).resize({width:900}).png().toFile('artifacts/'+prefix+'-preview.png')
}finally{await browser.close();server.close()}
