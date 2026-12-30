import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {specs} from './dynamics.ts'
import {trafficModels} from './sim.ts'

type Asset={file:string,sourceSha256:string,source:string}
const manifest=(name:string)=>JSON.parse(readFileSync('assets/'+name+'.json','utf8'))
const registry:Asset[]=manifest('registry').filter((row:Asset)=>row.file.startsWith('cars/'))
const players=specs.map(({id})=>id==='911'?'flat-six':id)
const traffic=trafficModels.map(({id})=>id)

function model(name:string){
  const data=readFileSync('public/cars/'+name+'.glb')
  const glb=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)))
  const nodes=new Map<string,{mesh:number,extras?:{hubs:number[][]}}>()
  for(const n of glb.nodes)nodes.set(n.name,n)
  const triangles=(part:string)=>{
    const node=nodes.get(part)
    assert(node,name+' missing '+part)
    let total=0
    for(const p of glb.meshes[node.mesh].primitives){
      const count=glb.accessors[p.indices].count
      assert(count>0 && count%3===0)
      total+=count/3
    }
    return total
  }
  return {nodes,triangles,images:glb.images?.length??0}
}

test('each audited car has one role, including every shipping variant and no obsolete models',()=>{
  const primary=[...players,...traffic].map(id=>'cars/'+id+'.glb')
  const hashes=primary.map(file=>registry.find(row=>row.file===file)?.sourceSha256)
  assert.deepEqual(hashes.sort(),manifest('inspection').map((row:{sha256:string})=>row.sha256).sort())
  const files=[...primary,...players.map(id=>'cars/'+id+'-bc.glb'),'cars/flat-six-lite.glb','cars/horizon.glb']
  assert.deepEqual(registry.map(row=>row.file).sort(),files.sort())
  assert.deepEqual(readdirSync('public/cars').map(name=>'cars/'+name).sort(),files)
})

test('player models preserve steering, individual wheels and front brakes',()=>{
  for(const id of [...players,'flat-six-lite']){
    const {triangles,images}=model(id)
    assert(images>0)
    for(const part of ['Body','Steering_Wheel','Wheel_FL','Wheel_FR','Wheel_RL','Wheel_RR','Brake_FL','Brake_FR']){
      assert(triangles(part)>0)
    }
  }
})

test('each traffic slot has three decreasing exterior levels and four close-up wheels',()=>{
  const horizon=model('horizon')
  const sources=manifest('horizon').sources
  assert.equal(horizon.nodes.size,traffic.length*3)
  for(const [i,id] of traffic.entries()){
    const shell=model(id)
    assert.equal(sources[i].source,registry.find(row=>row.file==='cars/'+id+'.glb')?.source)
    assert.equal(shell.images,0)
    assert.equal(shell.nodes.size,7)
    assert.equal(shell.nodes.get('near_wheel')?.extras?.hubs.length,4)
    const parts=['paint','trim','lights']
    const sum=(asset:typeof shell,prefix:string)=>parts.reduce((total,k)=>total+asset.triangles(prefix+k),0)
    const near=sum(shell,'near_')+4*shell.triangles('near_wheel')
    const far=sum(shell,'far_')
    const distant=sum(horizon,i+'_')
    assert(near>far && far>distant,id+' LOD order')
  }
})
