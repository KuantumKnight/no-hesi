import {test} from 'node:test'
import assert from 'node:assert/strict'
import {districtRoofs} from './metroSkyline.ts'
import {bakeStreets,streetField} from './streetLight.ts'
import {contactOcclusion} from './vehicleShadows.ts'
import {road} from './road.ts'
import {SUNS} from './suns.ts'
import {cityGlow} from './atmosphere.ts'

test('night light spill fades above the city and stays off the open coast',()=>{
  assert.equal(cityGlow(-2260,22,-595),1)
  assert.equal(cityGlow(-2260,400,-595),0)
  const coast=road(2160,8,4),urban=road(14246,8,10)
  assert.equal(cityGlow(coast.x,coast.y,coast.z),0)
  assert.ok(cityGlow(urban.x,urban.y,urban.z)>.9)
  let previous=1
  for(let x=-2260;x<=2400;x+=12){
    const level=cityGlow(x,20,-595)
    assert.ok(level<=previous && previous-level<.011)
    previous=level
  }
})

const field=streetField(),{width,height,data}=field.image
const roofs=districtRoofs()
const x=-840,z=660
roofs.add(x,z,54,54,0,160,.4)
bakeStreets(field,roofs.map)
function sample(x:number,z:number,channel:number){
  const i=Math.floor((512-x)/4),j=Math.floor((z+1792)/4)
  return data![(j*width+i)*4+channel]
}

test('the same roof casts a longer shadow at sunset, on the correct side',()=>{
  for(const [index,sky] of (['day','sunset'] as const).entries()){
    const [sx,sy,sz]=SUNS[sky]
    const at=(h:number)=>sample(x-h*sx/sy,z-h*sz/sy,index)*2
    assert.ok(at(115)>=110)
    assert.equal(at(-140),0)
    assert.equal(at(230),0)
  }
  assert.equal(sample(x-470,z+150,0),0)
  assert.ok(sample(x-470,z+150,1)>40)
  assert.ok(sample(x+32,z,2)>30)
  assert.equal(sample(x+340,z,2),0)
})

test('the elevated highway blocks ambient light under the deck and leaves open map borders',()=>{
  const p=road(14246,8,5)
  assert.ok(p.y>24)
  assert.ok(Math.abs(sample(p.x,p.z,3)*2-p.y)<3)
  for(let i=0;i<width;i++)for(const j of [0,height-1])
    for(let channel=0;channel<4;channel++)assert.equal(data![(j*width+i)*4+channel],0)
  for(let j=0;j<height;j++)for(const i of [0,width-1])
    for(let channel=0;channel<4;channel++)assert.equal(data![(j*width+i)*4+channel],0)
})

test('tire contact darkens the sill locally with a smooth fade to transparent edges',()=>{
  const tire=contactOcclusion(.792,1.394)
  assert.ok(tire>.93)
  assert.ok(tire>contactOcclusion(.792,0)+.25)
  assert.ok(contactOcclusion(0,0)>contactOcclusion(1.15,0))
  for(let i=0;i<=32;i++)for(let j=0;j<=65;j++){
    const x=i*.05,z=j*.05,k=contactOcclusion(x,z)
    assert.ok(k>=0 && k<=1)
    assert.equal(contactOcclusion(-x,-z),k)
    if(i===32 || j===65)assert.equal(k,0)
  }
})
