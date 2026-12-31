import * as T from 'three/webgpu'
import {attribute,Fn,float,int,mix,normalMap,positionWorld,texture,uv,vec2,vec3} from 'three/tsl'
import type {Terrain} from './landscape.ts'
import {road} from './road.ts'
import {roadExclusion} from './understory.ts'
import {rainfall} from './weather.ts'

type Point=[x:number,y:number,z:number,shade:number]

// Follow the actual graded slopes with broken, near-vertical rock faces.
// The two shelves overlap the height field, which still provides the ground
// beneath each slab and shows through between adjoining fractures.
export function rockCuts(terrain:Pick<Terrain,'height'>){
  let seed=19578
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const chunks:T.BufferGeometry[]=[]
  const blocked=roadExclusion()
  for(const [route,start,end,side] of [
    [0,-515,3370,-1],[0,22450,25480,1],
    [8,24240,25190,-1],[8,24240,25190,1],[8,25980,26750,1],
    [9,6430,7310,-1],[7,20150,21200,1],[7,20150,21200,-1],
    [0,6240,8880,1],[0,6390,8310,-1],[0,26830,27340,1]
  ]){
    const point=(s:number,d:number)=>road(s,route?8.2+(d-8.2)*side:d*side,route)
    const height=(s:number,d:number)=>{
      const p=point(s,d)
      return terrain.height(p.x,p.z)
    }
    for(let base=start;base<end;base+=256){
      const pos:number[]=[],tex:number[]=[],index:number[]=[],tint:number[]=[]
      function face(corners:Point[],brightness:number){
        const first=pos.length/3
        const [a,b,c]=corners
        // Project the scan along the face so texture density is preserved
        // on both the exposed front and the sides of each vertical joint.
        const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz)||1
        const top=Math.abs(c[1]-a[1])<.35*Math.hypot(c[0]-a[0],c[2]-a[2])
        for(const [x,y,z,shade] of corners){
          pos.push(x,y,z)
          tex.push((x*dx+z*dz)/len/10,top?(x*dz-z*dx)/len/10:y/10)
          tint.push(shade*brightness)
        }
        for(let k=2;k<corners.length;k++)index.push(first,first+k-1,first+k)
      }
      for(let tier=0;tier<3;tier++){
        for(let s=base;s<Math.min(base+256,end);){
          const width=((tier===2?2:6)+random()*(tier===2?4:12))*(route===9?.66:1)
          const span=route?width/road(s,8.2,route).scale:width
          const at=s+span*.5
          s+=span
          const near=[27,39,23][tier]+random()*[6,12,5][tier]+2*Math.sin(at*.053)
          const run=(tier===2?2.6:10)+random()*[10,19,4][tier]
          const foot=height(at,near),back=height(at,near+run),rise=back-foot
          if(rise<run*.55 || random()<(tier===2?.46:.11))continue
          const scale=.85+random()*.39
          const top=foot+Math.min(route===9?6:32,rise)*scale
          const lean=.1+random()*.29,slant=(random()-.5)*.53,tilt=(random()-.5)*.4
          const light=.69+random()*.45
          const bevel=.06+random()*.23
          const rim=[
            [-.59,.36],[-.46,bevel],[-.24,-random()*.08],[.41,random()*.16],
            [.55,.26],[.54,.86],[.18,1.23],[-.48,1.06]
          ]
          const knots=rim.map(()=>random()-.5)
          const ring=(t:number,inset:number,shade:number):Point[]=>rim.map(([u,v],k)=>{
            const h=foot+(top-foot)*t
            const x=at+span*(u+slant*(h-foot)/width+(random()-.5)*.065)
            const d=Math.max(22.4,near+run*(v*(1-t*lean)+t*lean+inset+(random()-.5)*.058))
            const p=point(x,d)
            const y=h+width*u*tilt+knots[k]*run*.23+(random()-.5)*run*.048
            return [p.x,y,p.z,shade*(v>.6?.74:1)]
          })
          const bottom=ring(-.56,.075,.4),lower=ring(.09,0,.79)
          const layers=[bottom,lower]
          if(tier!==2 && random()<.79){
            const t=random()*.32+.35
            // A narrow inset splits a large outcrop on its bedding plane.
            layers.push(ring(t-.033,0,.94),ring(t,.065,.44),ring(t+.034,.018,.86))
          }
          const crown=ring(1,.095,1)
          layers.push(ring(.87,-.012,1),crown)
          // Fractures occasionally face another deck on a close approach or
          // fork. Never leave a partial slab or a floating cap at a cut line.
          if(layers.some(layer=>layer.some(([x,,z])=>blocked(x,z,2.8))))continue
          for(let k=1;k<layers.length;k++){
            const lo=layers[k-1],hi=layers[k]
            for(let i=0;i<rim.length;i++){
              const j=(i+1)%rim.length
              face([lo[i],lo[j],hi[j],hi[i]],light)
            }
          }
          face(crown,light)
        }
      }
      if(!pos.length)continue
      const geometry=new T.BufferGeometry()
      geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
      geometry.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
      geometry.setAttribute('mineral',new T.Float32BufferAttribute(tint,1))
      geometry.setIndex(index)
      geometry.computeVertexNormals()
      geometry.computeBoundingSphere()
      chunks.push(geometry)
    }
  }
  return chunks
}

export function createOutcrops(scene:T.Object3D,terrain:Terrain,colors:T.DataArrayTexture,details:T.DataArrayTexture,
    shade:{sun:T.Node<'float'>,sky:T.Node<'float'>}){
  const material=new T.MeshStandardNodeMaterial({side:T.DoubleSide})
  const scan=texture(colors,uv()).depth(int(2)).rgb
  const granite=mix(vec3(scan.dot(vec3(.29,.55,.16))),scan,.25)
  const bump=texture(details,uv()).depth(int(2))
  const weather=texture(details,vec2(positionWorld.x.add(positionWorld.z).mul(.15),positionWorld.y.mul(.038))).depth(int(3)).b
  const mineral=attribute('mineral','float')
  const wet=rainfall.mul(weather.mul(.4).add(.15))
  material.colorNode=granite.mul(vec3(1.04,1.06,1.1)).mul(mineral).mul(weather.mul(.95).add(.45)).mul(wet.oneMinus())
  material.roughnessNode=bump.b.mul(.32).add(.61).sub(wet.mul(.75))
  material.normalNode=normalMap(bump,vec2(1.18))
  material.aoNode=shade.sky.mul(.65).add(.35).mul(mineral.min(1))
  material.receivedShadowNode=Fn(([live]:[T.Node<'float'>])=>float(live).mul(shade.sun)) as unknown as typeof material.receivedShadowNode
  const rocks=rockCuts(terrain).map(g=>{
    const mesh=new T.Mesh(g,material)
    mesh.castShadow=mesh.receiveShadow=true
    scene.add(mesh)
    return mesh
  })
  return (eye:T.Vector3)=>{
    for(const mesh of rocks)mesh.visible=mesh.geometry.boundingSphere!.distanceToPoint(eye)<1750
  }
}
