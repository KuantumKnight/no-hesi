import * as T from 'three/webgpu'
import { float, int, mix, normalView, output, velocity, vec4, vec2, mrt, pass, sample, roughness, packNormalToRGB, unpackRGBToNormal, smoothstep, uniform, convertToTexture } from 'three/tsl'
import { ssr } from 'three/addons/tsl/display/SSRNode.js'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { taau } from 'three/addons/tsl/display/TAAUNode.js'
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'

export function optics(renderer:T.WebGPURenderer,scene:T.Scene,camera:T.PerspectiveCamera,ultra:boolean) {
  const pipeline=new T.RenderPipeline(renderer)
  // High resolves each frame with MSAA. Only Ultra needs a motion history.
  const base=pass(scene,camera,{samples:ultra?0:4})
  const normalRough=vec4(packNormalToRGB(normalView),roughness)
  const targets=ultra?mrt({output,velocity,normalRough}):mrt({output,normalRough})
  targets.setBlendMode('normalRough',targets.getBlendMode('output'))
  if(ultra)targets.setBlendMode('velocity',targets.getBlendMode('output'))
  base.setMRT(targets)
  base.getTexture('normalRough').type=T.UnsignedByteType
  const lit=base.getTextureNode('output'), depth=base.getTextureNode('depth')
  const packed=base.getTextureNode('normalRough')
  const n=sample(uv=>unpackRGBToNormal(packed.sample(uv)))
  const shade=ao(depth,n,camera)
  shade.radius.value=ultra?.82:.52
  shade.samples.value=ultra?16:8
  shade.thickness.value=ultra?.46:.37
  const weight=smoothstep(.18,ultra?.65:.6,packed.a).oneMinus().mul(smoothstep(.56,.95,n.y)).mul(ultra?.52:.34)
  const reflective=packed.g.greaterThan(.74).and(packed.a.lessThan(.69)).select(1,0)
  const reflect=ssr(lit,depth,n,{camera,roughnessNode:ultra?packed.a:packed.a.max(.47),
    metalnessNode:ultra?reflective:weight,reflectNonMetals:false})
  reflect.maxDistance.value=ultra?36:14
  reflect.thickness.value=.45
  reflect.quality.value=.75
  if(ultra)reflect.blurQuality=1
  const ambient=mix(float(ultra?.44:.52),float(1),shade.r)
  const combined=lit.rgb.mul(float(1).sub(weight.mul(reflect.a))).add(reflect.rgb.mul(weight)).mul(ambient)
  function release(){
    base.setSize(64,64)
    shade.setSize(64,64)
    reflect.setSize(64,64)
  }
  if(!ultra){
    pipeline.outputNode=vec4(combined,lit.a)
    function render(_blur:number,resolution:number){
      shade.resolutionScale=reflect.resolutionScale=.5*resolution
      pipeline.render()
    }
    function sizes(){
      const {width,height,samples}=base.renderTarget
      const size=(texture:T.Texture)=>{
        const image=texture.image as {width:number,height:number}
        return [image.width,image.height]
      }
      return {scene:[width,height],samples,ao:size(shade.getTextureNode().value),ssr:size(reflect.getTextureNode().value)}
    }
    return {render,sizes,release}
  }
  const motion=base.getTextureNode('velocity')
  // Keep color, depth and motion on the same sample grid. Reconstruct
  // into a stable, full-size history even when the input resolution changes.
  const beauty=convertToTexture(vec4(combined,lit.a))
  const stable=taau(beauty,depth,motion,camera)
  const scale=uniform(0)
  // Extract bright sources from the stabilised HDR image before ACES.
  // A quarter-sized bloom chain avoids smearing fine details in motion.
  const resolved=stable.getTextureNode()
  const glare=bloom(resolved,.125,.31,1.18).setResolutionScale(.25)
  const image=motionBlur(resolved,motion.xy.mul(vec2(.5,-.5)).mul(scale).clamp(-.0028,.0028),int(5))
  pipeline.outputNode=vec4(image.rgb.add(glare.rgb),1)
  let lastScale=0
  function render(blur:number,resolution:number){
    if(resolution!==lastScale){
      base.setResolutionScale(resolution)
      beauty.setResolutionScale(resolution)
      shade.resolutionScale=reflect.resolutionScale=.65*resolution
      lastScale=resolution
    }
    scale.value=blur
    pipeline.render()
  }
  function sizes(){
    const size=({width,height}:{width:number,height:number})=>[width,height]
    return {scene:size(base.renderTarget),color:size(beauty.renderTarget!),
      history:size(stable.getTextureNode().value.image as {width:number,height:number})}
  }
  return {render,sizes,release(){
    release()
    stable.setSize(64,64)
    beauty.renderTarget?.setSize(64,64)
    glare.setSize(64,64)
  }}
}
