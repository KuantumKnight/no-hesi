import test from 'node:test'
import assert from 'node:assert/strict'
import { DepthTexture, DirectionalLight, type Node } from 'three/webgpu'
import { vec3 } from 'three/tsl'
import { tentCoordinates, tentShadowFilter } from './shadowFilter.ts'

// The kernel is component-wise SIMD in the shader. Execute its coordinates
// with scalar arithmetic here, then emulate hardware comparison filtering.
class Lane {
  value:number
  constructor(value:number){this.value=value}
  add(n:Lane|number){return new Lane(this.value+(typeof n==='number'?n:n.value))}
  sub(n:number){return new Lane(this.value-n)}
  mul(n:number){return new Lane(this.value*n)}
  div(n:Lane){return new Lane(this.value/n.value)}
}
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t
const axis=(u:number,n:number)=>{
  const t=u*n-.5, b=Math.floor(t)
  const {lo,hi,blend}=tentCoordinates(new Lane(b),new Lane(t-b))
  return {lo:lo.value/n,hi:hi.value/n,blend:blend.value}
}

test('four linear comparisons equal the full nine-tap tent, including subtexel phases and clamped borders',()=>{
  // Deliberately rectangular. Values encode per-texel depth-comparison results.
  const w=19,h=23
  const field=(x:number,y:number)=>((7*x+13*y+(x*y)%7)%11)<4?0:1
  const texel=(x:number,y:number)=>field(Math.max(0,Math.min(w-1,x)),Math.max(0,Math.min(h-1,y)))
  const bilinear=(u:number,v:number)=>{
    const x=u*w-.5, y=v*h-.5, i=Math.floor(x),j=Math.floor(y)
    return lerp(lerp(texel(i,j),texel(i+1,j),x-i),lerp(texel(i,j+1),texel(i+1,j+1),x-i),y-j)
  }
  const phase=[0,.07,.25,.5,.75,.999999]
  for(const i of [-1,0,2,10,w-1])for(const j of [-1,0,3,13,h-1])
    for(const fx of phase)for(const fy of phase){
      const u=(i+.5+fx)/w,v=(j+.5+fy)/h
      const x=axis(u,w),y=axis(v,h)
      const paired=lerp(lerp(bilinear(x.lo,y.lo),bilinear(x.hi,y.lo),x.blend),
                        lerp(bilinear(x.lo,y.hi),bilinear(x.hi,y.hi),x.blend),y.blend)
      let reference=0
      for(const dx of [-1,0,1])for(const dy of [-1,0,1])
        reference+=bilinear(u+dx/w,v+dy/h)*(dx===0?2:1)*(dy===0?2:1)/16
      assert.ok(x.blend>0 && x.blend<1 && y.blend>0 && y.blend<1)
      assert.ok(Math.abs(reference-paired)<1e-12,'four-tap kernel changed at '+[u,v])
    }
})

test('TSL graph emits four comparisons against the receiver depth and carries the layer for array targets',()=>{
  const shadow=new DirectionalLight().shadow
  shadow.mapSize.set(2048,4096)
  const shadowCoord=vec3(.37,.41,.53)
  for(const layered of [false,true]){
    const depthTexture=new DepthTexture(32,24,undefined,undefined,undefined,undefined,
      undefined,undefined,undefined,undefined,layered?4:1)
    const output=tentShadowFilter({depthTexture,shadowCoord,shadow,depthLayer:2})
    const comparisons=new Set<Node>()
    output.traverse(node=>{
      if(!('compareNode' in node) || !node.compareNode || !('depthNode' in node))return
      assert.equal(node.compareNode,shadowCoord.z)
      if(layered)assert.equal((node.depthNode as {value:number}).value,2)
      else assert.equal(node.depthNode,null)
      comparisons.add(node)
    })
    assert.equal(comparisons.size,4)
    depthTexture.dispose()
  }
})
