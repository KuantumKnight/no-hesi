import {test} from 'node:test'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {BRIDGES,localStops,parkingBays,road,ROUTES} from './road.ts'
import {bridgeDetails,bridgeRig} from './metroBridge.ts'
import {avenueTrees,metroClearance,plazaSites,streetGrade} from './metroClearance.ts'
import {metroDetails,plazaFurniture} from './metroDetails.ts'
import {berths,hoists,portStructures} from './metroHarbor.ts'
import {districtRoofs,metroSkyline,officeTexture} from './metroSkyline.ts'

const clearance=metroClearance()

test('side-street parking excludes dips and crests even when the central gradient vanishes',()=>{
  assert.ok(streetGrade((x,z)=>20+.022*x-.01*z,3,10)<.036)
  for(const sign of [-1,1]){
    assert.ok(streetGrade(x=>20+sign*.31*Math.abs(x),0,0)>.3)
    assert.ok(streetGrade((_,z)=>20+sign*.2*Math.max(0,z),0,0)>.19)
  }
})

test('plaza furniture clears ramps, cross streets, parking, shop canopies and lamp masts',()=>{
  const ground=()=>19.3
  const open=plazaSites(ground,clearance,[])
  const building={x:open[0].x,z:open[0].z,w:27,l:22,turn:.14}
  const mast:[number,number,number]=[open.at(-1)!.x,19.3,open.at(-1)!.z]
  const sites=plazaSites(ground,clearance,[building],[mast])
  assert.ok(sites.length>0 && sites.length<=open.length-2)
  assert.equal(plazaSites(()=>0,clearance,[]).length,0)
  const batches=metroDetails(),scene=new T.Scene()
  const plants=plazaFurniture(batches,sites,false)
  assert.ok(plants.length>sites.length)
  for(const p of plants)assert.ok(Math.abs(p.y-20.24)<.001)
  batches.finish(scene,uniform(0),[],false)
  const matrix=new T.Matrix4(),p=new T.Vector3()
  for(const mesh of scene.children as T.InstancedMesh[])for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix)
    for(const u of [-.5,.5])for(const v of [-.5,.5]){
      p.set(u,0,v).applyMatrix4(matrix)
      assert.ok(clearance(p.x,p.z)>.1)
      assert.ok(Math.hypot(p.x-mast[0],p.z-mast[2])>1)
      const x=p.x-building.x,z=p.z-building.z,c=Math.cos(building.turn),s=Math.sin(building.turn)
      assert.ok(Math.abs(x*c-z*s)>building.w/2+2 || Math.abs(x*s+z*c)>building.l/2+2)
    }
  }
})

test('avenue tree beds fit the sidewalk and clear the crossings, turn and parking entrance',()=>{
  const trees=avenueTrees()
  assert.ok(trees.some(t=>t.d<0) && trees.some(t=>t.d>0))
  for(const {s,d,route} of trees){
    assert.ok(d-.56>15.4 && d+.56<18.15 || d-.56>-1.75 && d+.56<1)
    const scale=road(s,0,route).scale
    for(const stop of localStops)if(stop.route===route)assert.ok(Math.abs((s-stop.s)*scale-12)>24)
    for(const bay of parkingBays)if(bay.route===route)assert.ok(Math.abs(s-bay.s)>80)
    for(const exit of ROUTES)if(exit.entry===route)assert.ok(s<exit.from || s>exit.from+exit.ramp)
  }
})

test('scenery leaves each deck, pull-off and local intersection open',()=>{
  function open(s:number,route:number,d:number){
    const {x,z}=road(s,d,route)
    assert.ok(clearance(x,z)<0,`gap in road reservation at ${route}/${s}/${d}`)
  }
  for(const [i,r] of ROUTES.entries())for(let s=r.from;s<r.to;s+=3.5){
    open(s,i+1,.35)
    open(s,i+1,r.local?18.15:15.4)
  }
  for(const {s,route} of parkingBays)for(let a=-80;a<=80;a+=5)open(s+a,route,31)
  for(const {s,route} of localStops)if(route!==12){
    const station=s+12/road(s,0,route).scale
    for(let d=-48;d<=1;d+=4)open(station,route,d)
  }
})

test('suspension lamps and cables meet the anchors and tower saddles',()=>{
  for(const {from,to} of BRIDGES){
    const {a,b,cableHeight}=bridgeRig(from,to)
    assert.equal(cableHeight(from),1.4)
    assert.equal(cableHeight(to),1.4)
    assert.equal(cableHeight(a),79.5)
    assert.equal(cableHeight(b),79.5)
    for(let s=from;s<to;s++)assert.ok(Math.abs(cableHeight(s+1)-cableHeight(s))<.55)
  }
  const trim=metroDetails(),scene=new T.Scene()
  bridgeDetails(trim)
  trim.finish(scene,uniform(0),[],true)
  assert.ok(scene.children.length>0)
  for(const mesh of scene.children as T.InstancedMesh[]){
    assert.ok(Number.isFinite(mesh.boundingSphere!.radius))
    assert.equal(mesh.geometry.getAttribute('fixtureLight').count,mesh.count)
  }
})

test('the reflected city records the highest roof at each world location, including rotated parcels',()=>{
  const {add,map}=districtRoofs()
  const {width,height,data}=map.image
  assert.ok(data instanceof Uint8Array)
  assert.equal(data.length,width*height*2)
  assert.ok(map.generateMipmaps)
  const sample=(x:number,z:number)=>{
    const k=2*(Math.floor((512-x)/8)+Math.floor(z/8+height*.5)*width)
    return [data[k]*2,data[k+1]]
  }
  add(-2412,-308,64,16,Math.PI*.5,202,.4)
  add(-2412,-308,76,76,0,26,.2)
  assert.deepEqual(sample(-2412,-308),[202,102])
  assert.deepEqual(sample(-2412,-284),[202,102])
  assert.deepEqual(sample(-2388,-308),[26,51])
  assert.deepEqual(sample(-2412,308),[0,0])
  assert.deepEqual(sample(-2412,-400),[0,0])
})

test('landmark glass uses prefiltered windows and closed, outward-facing roofs',()=>{
  const map=officeTexture()
  assert.equal(map.generateMipmaps,true)
  assert.equal(map.minFilter,T.LinearMipmapLinearFilter)
  const roofs=districtRoofs(),skyline=metroSkyline(metroDetails(),.14,roofs),scene=new T.Scene()
  let sites=0
  for(let i=0;i<40;i++)for(let j=-16;j<0;j++){
    const x=-(300+i*98*Math.cos(.14)-j*78*Math.sin(.14)),z=-300+i*98*Math.sin(.14)+j*78*Math.cos(.14)
    if(clearance(x,z)>49&&skyline.place(i,j,x,20,z))sites++
  }
  assert.equal(sites,14)
  assert.ok(roofs.map.image.data?.some((v,i)=>i%2===0 && v*2>=332))
  const warming=skyline.finish(scene,uniform(0))
  warming(true);warming(false)
  for(const mesh of scene.children as T.Mesh[]){
    assert.ok(mesh.frustumCulled)
    const g=mesh.geometry,n=g.getAttribute('normal')
    assert.ok(Number.isFinite(g.boundingSphere!.radius))
    let caps=0
    for(let k=0;k<n.count;k++){
      const normal=new T.Vector3().fromBufferAttribute(n,k)
      assert.ok(Math.abs(normal.length()-1)<1e-5)
      assert.ok(normal.y>-.5)
      if(normal.y>.5)caps++
    }
    assert.ok(caps>0)
  }
})

test('operating port keeps ship hulls and handling gantries clear of new roads',async()=>{
  const {cranes,ships}=berths(clearance)
  assert.equal(ships.length,5)
  assert.equal(cranes.length,10)
  for(const [x,,z] of ships)for(let i=-97;i<=97;i+=2)assert.ok(clearance(x+i,z)>14.5)
  const trim=metroDetails(),scene=new T.Scene(),matrix=new T.Matrix4()
  portStructures(trim,clearance,cranes,ships)
  trim.finish(scene,uniform(0),[],false)
  for(const mesh of scene.children as T.InstancedMesh[])for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix)
    for(const a of [-.5,.5])for(const b of [-.5,.5])for(const c of [-.5,.5]){
      const v=new T.Vector3(a,b,c).applyMatrix4(matrix)
      assert.ok(clearance(v.x,v.z)>0)
    }
  }
  const glb=await readFile(new URL('../public/map/quay-crane.glb',import.meta.url))
  const crane=await new GLTFLoader().parseAsync(new Uint8Array(glb).buffer,'')
  const moving=new T.Scene()
  hoists(moving,crane.scene,cranes,uniform(0),new T.Texture())
  assert.equal(moving.children.length,1)
  assert.equal((moving.children[0] as T.InstancedMesh).count,cranes.length)
  for(const part of ['rope','cab','spreader','trolley'])assert.equal(crane.scene.getObjectByName(part),undefined)
})
