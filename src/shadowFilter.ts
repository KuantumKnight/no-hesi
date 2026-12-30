import type { DirectionalLight } from 'three/webgpu'
import { int, mix, reference, renderGroup, texture, vec2 } from 'three/tsl'

type Filter = NonNullable<DirectionalLight['shadow']['filterNode']>
type Inputs = Parameters<Filter>[0]

const sizeUniform=(shadow:Inputs['shadow'])=>reference('mapSize','vec2',shadow).setGroup(renderGroup)
const sizes=new WeakMap<Inputs['shadow'],ReturnType<typeof sizeUniform>>()

// Element-wise arithmetic: both axes are evaluated together by the shader;
// the same coefficients can be checked against a scalar reference on the CPU.
type Arithmetic<T> = {add(n:T|number):T, sub(n:number):T, mul(n:number):T, div(n:T):T}
export function tentCoordinates<T extends Arithmetic<T>>(base:T,f:T){
  // For phase f in [0,1), weights over the four adjacent texels are
  // [1-f, 2-f, 1+f, f]. Each pair is one hardware bilinear lookup.
  const w0=f.mul(-2).add(3), w1=f.mul(2).add(1)
  return {
    lo:base.sub(.5).add(f.mul(-1).add(2).div(w0)),
    hi:base.add(1.5).add(f.div(w1)),
    blend:w1.mul(.25)
  }
}

// A separable [1,2,1] tent in shadow texels, bilinearly reconstructed between
// texel centres. Pair adjacent coefficients so four hardware-linear comparison
// samples reproduce nine bilinear taps. No screen-space noise or frame phase.
// Requires PCFShadowMap and TEXTURE_COMPARE; keep BasicShadowFilter otherwise.
export const tentShadowFilter = (({depthTexture,shadowCoord,shadow,depthLayer}:Inputs)=>{
  let size=sizes.get(shadow)
  if(!size){size=sizeUniform(shadow);sizes.set(shadow,size)}
  const texel=shadowCoord.xy.mul(size).sub(.5)
  const {lo:loTexel,hi:hiTexel,blend}=tentCoordinates(texel.floor(),texel.fract())
  const lo=loTexel.div(size), hi=hiTexel.div(size)
  const tap=(uv:typeof lo)=>{
    let depth=texture<'float'>(depthTexture,uv)
    if(depthTexture.isArrayTexture)depth=depth.depth(int(depthLayer))
    return depth.compare(shadowCoord.z)
  }
  return mix(mix(tap(lo),tap(vec2(hi.x,lo.y)),blend.x),
             mix(tap(vec2(lo.x,hi.y)),tap(hi),blend.x),blend.y)
}) satisfies Filter
