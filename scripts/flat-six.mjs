// Convert the exact author-supplied Sketchfab hierarchy. Inputs remain untouched.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {compactPrimitive,prune,transformPrimitive,getBounds} from '@gltf-transform/functions'
import {Matrix4} from 'three'

const source=await readFile('3d model hunt-sarvesh/porsche_911_with_interior.glb')
const sha256=createHash('sha256').update(source).digest('hex')
assert.equal(sha256,'aef53d169d8778124bafea96b0385f2228493664cc1f231f9847cb35806c989f')
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc=await io.readBinary(source)
const root=doc.getRoot(),scene=root.listScenes()[0],nodes=root.listNodes()
const {source:url,title,author}=root.getAsset().extras
// Both door meshes use body coordinates. The driver side was posed open 45°.
assert.equal(nodes[114].getName(),'door_2')
nodes[114].setMatrix(nodes[81].getMatrix())
const basis=new Matrix4().makeRotationY(-Math.PI/2).setPosition(0,.16,2.29)
const groups=new Map()
function group(name,x=0,y=0,z=0,tilt=0) {
  const g=doc.createNode(name).setTranslation([x,y,z])
  g.setMesh(doc.createMesh(name))
  if(tilt)g.setRotation([Math.sin(tilt/2),0,0,Math.cos(tilt/2)])
  groups.set(name,g)
  scene.addChild(g)
}
group('Body')
group('Steering_Wheel',.34,.796,.257,.29)
for(const [i,side] of ['FL','FR','RL','RR'].entries()){
  const direction=i%2?-1:1
  const hub=i<2?[direction*.779,.349,1.252]:[direction*.785,.354,-1.20]
  group('Wheel_'+side,...hub)
  if(i<2)group('Brake_'+side,...hub)
}
const wheels=[42,44,45,61]
const steerMaterials=[15,38,40,51,53,63,72,73,74,76,77,80]
function classify(id,x,y,z) {
  if(wheels.includes(id) || id===23) {
    if(id===23)return z<0?'Body':x>0?'Brake_FL':'Brake_FR'
    return 'Wheel_'+(z>0?'F':'R')+(x>0?'L':'R')
  }
  if(steerMaterials.includes(id)){
    const height=y-.796
    const depth=z-.257-height*.30
    if((x-.34)**2+height**2<.207**2 && depth>-.076 && depth<.046)return 'Steering_Wheel'
  }
  return 'Body'
}
let before=0,after=0
for(const [id,n] of nodes.entries()){
  if(!n.getMesh())continue
  const world=basis.clone().multiply(new Matrix4().fromArray(n.getWorldMatrix()))
  for(const p of n.getMesh().listPrimitives()){
    transformPrimitive(p,world.toArray())
    const index=p.getIndices().getArray()
    const a=p.getAttribute('POSITION').getArray()
    const buckets=new Map()
    before+=index.length/3
    for(let i=0;i<index.length;i+=3){
      const v=index[i]*3,u=index[i+1]*3,w=index[i+2]*3
      const key=classify(id,(a[v]+a[u]+a[w])/3,(a[v+1]+a[u+1]+a[w+1])/3,(a[v+2]+a[u+2]+a[w+2])/3)
      if(!buckets.has(key))buckets.set(key,[])
      buckets.get(key).push(index[i],index[i+1],index[i+2])
    }
    for(const [key,tri] of buckets) {
      const g=groups.get(key)
      const part=p.clone()
      if(key!=='Body'||buckets.size>1){
        part.setIndices(p.getIndices().clone().setArray(new index.constructor(tri)))
        for(const semantic of p.listSemantics()){
          const attr=p.getAttribute(semantic)
          part.setAttribute(semantic,attr.clone().setArray(attr.getArray().slice()))
        }
        compactPrimitive(part)
        transformPrimitive(part,new Matrix4().fromArray(g.getWorldMatrix()).invert().toArray())
      }
      after+=part.getIndices().getCount()/3
      g.getMesh().addPrimitive(part)
    }
  }
}
assert.equal(before,after)
for(const n of nodes)n.dispose()
await doc.transform(prune())
for(const [name,g] of groups){
  const {min,max}=getBounds(g)
  console.log(name,min.map(n=>+n.toFixed(3)),max.map(n=>+n.toFixed(3)))
}
const file='cars/flat-six.glb'
await writeFile('public/'+file,await io.writeBinary(doc))
await writeFile('assets/flat-six.json',JSON.stringify({
  file,title,author,source:url,url,sourceSha256:sha256,
  license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
  modifications:'Closed the posed door, normalized axes and wheel centers, partitioned tires, calipers, steering and rims, adapted paint, lights, mirrors and cockpit displays. Supplied locally by the project owner.'
},null,2)+'\n')
