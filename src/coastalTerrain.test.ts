import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {road} from './road.ts'

test('both coastal rock scans ship with two smaller index sets sharing their original vertices',()=>{
  const file=readFileSync(new URL('../public/map/rocks.glb',import.meta.url))
  const glb=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)))
  for(const name of ['coast_rocks_05','coast_land_rocks_04']){
    const node=glb.nodes.find((n:{name:string})=>n.name===name)
    const part=glb.meshes[node.mesh].primitives[0]
    const vertices=glb.accessors[part.attributes.POSITION].count
    let previous=glb.accessors[part.indices].count
    assert.equal(node.extras.detail.length,2)
    for(const indices of node.extras.detail as number[][]){
      assert.ok(indices.length>0 && indices.length%3===0 && indices.length<previous)
      assert.ok(indices.every(i=>Number.isInteger(i) && i>=0 && i<vertices))
      previous=indices.length
    }
  }
})

// Read the shipped height field without a GPU. Use the same triangle diagonal
// as the full-detail landscape mesh, including at the start-line seam.
const grid=2048,count=grid*grid
const data=gunzipSync(readFileSync(new URL('../public/map/height.bin',import.meta.url)))
assert.equal(data.length,count*2)
const heights=new Float32Array(count)
for(let row=0,k=0;row<grid;row++)for(let col=0,sum=0;col<grid;col++,k++){
  sum=(sum+data[k]+256*data[k+count])&65535
  heights[k]=-60+1560*sum/65535
}

function aboveDeck(s:number,d:number){
  const p=road(s,d)
  const col=(-p.x-200)/7+1023.5,row=(p.z-600)/7+1023.5
  const i=Math.floor(col),j=Math.floor(row),u=col-i,v=row-j,k=j*grid+i
  const a=heights[k],b=heights[k+1],c=heights[k+grid],e=heights[k+grid+1]
  return (u+v<=1?a*(1-u-v)+b*u+c*v:e*(u+v-1)+b*(1-v)+c*(1-u))-p.y
}

for(const [name,start,end,side] of [
  ['Pacific Expressway',-480,3180,-1],
  ['Long Cliff',22500,25500,1]
] as const){
  test(name+' keeps the terrain below the deck and the rock cuts on the inland side',()=>{
    let cuts=0,total=0
    for(let s=start;s<=end;s+=2){
      for(const d of [-15.4,-13,-7,0,7,13,15.4]){
        assert.ok(aboveDeck(s,d)<0,'terrain intersects road at '+s+' m, offset '+d)
      }
      if(aboveDeck(s,side*75)>20 && aboveDeck(s,-side*75)<-15)cuts++
      total++
    }
    assert.ok(cuts>total*.5,'most of the corridor should frame a cliff and a drop')
  })
}
