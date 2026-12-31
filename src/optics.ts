import * as T from 'three/webgpu'
import { float, int, mix, normalView, output, velocity, vec4, vec2, mrt, pass, sample, roughness, packNormalToRGB, unpackRGBToNormal, smoothstep, uniform, convertToTexture } from 'three/tsl'
import { ssr } from 'three/addons/tsl/display/SSRNode.js'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { taau } from 'three/addons/tsl/display/TAAUNode.js'
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'

export function optics(renderer:T.WebGPURenderer,scene:T.Scene,camera:T.PerspectiveCamera) {
  const pipeline = new T.RenderPipeline(renderer)
  const base = pass(scene,camera,{samples:0})
  const targets=mrt({output,velocity,normalRough:vec4(packNormalToRGB(normalView),roughness)})
  // Preserve the road normals beneath translucent spray and light sprites.
  targets.setBlendMode('normalRough',targets.getBlendMode('output'))
  base.setMRT(targets)
  base.getTexture('normalRough').type=T.UnsignedByteType
  const lit=base.getTextureNode('output'), depth=base.getTextureNode('depth')
  const packed=base.getTextureNode('normalRough'), motion=base.getTextureNode('velocity')
  const n=sample(uv=>unpackRGBToNormal(packed.sample(uv)))
  const shade=ao(depth,n,camera)
  shade.resolutionScale=.5
  shade.radius.value=.82
  shade.samples.value=12
  shade.thickness.value=.46
  // Skip ray marching where the composite weight is zero. Leave a small
  // margin for the reflection blur and filtered normals at wet edges.
  const reflective=packed.g.greaterThan(.74).and(packed.a.lessThan(.69)).select(1,0)
  const reflect=ssr(lit,depth,n,{camera,roughnessNode:packed.a,metalnessNode:reflective})
  reflect.resolutionScale=.5
  reflect.maxDistance.value=24
  reflect.thickness.value=.45
  reflect.quality.value=.57
  reflect.blurQuality=1
  const weight=smoothstep(.65,.18,packed.a).mul(smoothstep(.56,.95,n.y)).mul(.52)
  const ambient=mix(float(.44),float(1),shade.r)
  const combined=lit.rgb.mul(float(1).sub(weight.mul(reflect.a))).add(reflect.rgb.mul(weight)).mul(ambient)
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
  let lastScale=1
  let lastUltra=false
  function render(blur:number,resolution:number,ultra:boolean){
    if(resolution!==lastScale||lastUltra!==ultra){
      base.setResolutionScale(resolution)
      beauty.setResolutionScale(resolution)
      shade.resolutionScale=reflect.resolutionScale=(ultra?.65:.5)*resolution
      shade.samples.value=ultra?16:12
      reflect.quality.value=ultra?.75:.57
      reflect.maxDistance.value=ultra?36:24
      lastScale=resolution
      lastUltra=ultra
    }
    scale.value=blur
    pipeline.render()
  }
  function sizes(){
    const size=({width,height}:{width:number,height:number})=>[width,height]
    return {scene:size(base.renderTarget),color:size(beauty.renderTarget!),
      history:size(stable.getTextureNode().value.image as {width:number,height:number})}
  }
  return {render,sizes}
}
