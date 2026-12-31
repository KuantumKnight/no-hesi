import * as T from 'three/webgpu'
import { float, int, mix, normalView, output, velocity, vec4, vec2, mrt, pass, sample, roughness, packNormalToRGB, unpackRGBToNormal, smoothstep, uniform, convertToTexture } from 'three/tsl'
import { ssr } from 'three/addons/tsl/display/SSRNode.js'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { taau } from 'three/addons/tsl/display/TAAUNode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js'

export function optics(renderer:T.WebGPURenderer,scene:T.Scene,camera:T.PerspectiveCamera) {
  const pipeline = new T.RenderPipeline(renderer)
  const base = pass(scene,camera,{samples:0})
  const targets=mrt({output,velocity,normalRough:vec4(packNormalToRGB(normalView),roughness)})
  // Preserve the road normals beneath translucent spray and light sprites.
  targets.setBlendMode('normalRough',targets.getBlendMode('output'))
  // Rain and mist can also leave the motion beneath them untouched.
  targets.setBlendMode('velocity',targets.getBlendMode('output'))
  base.setMRT(targets)
  base.getTexture('normalRough').type=T.UnsignedByteType
  const lit=base.getTextureNode('output'), depth=base.getTextureNode('depth')
  const packed=base.getTextureNode('normalRough'), motion=base.getTextureNode('velocity')
  const n=sample(uv=>unpackRGBToNormal(packed.sample(uv)))
  const shade=ao(depth,n,camera)
  shade.resolutionScale=.5
  shade.radius.value=.52
  shade.samples.value=8
  shade.thickness.value=.37
  const reflect=ssr(lit,depth,n,{camera,roughnessNode:packed.a,reflectNonMetals:true})
  reflect.resolutionScale=.5
  reflect.maxDistance.value=14
  reflect.thickness.value=.45
  reflect.quality.value=.48
  reflect.blurQuality=1
  const weight=smoothstep(.6,.18,packed.a).mul(smoothstep(.56,.95,n.y)).mul(.34)
  const ambient=mix(float(.52),float(1),shade.r)
  const combined=lit.rgb.mul(float(1).sub(weight.mul(reflect.a))).add(reflect.rgb.mul(weight)).mul(ambient)
  // Keep color, depth and motion on the same sample grid. Reconstruct
  // into a stable, full-size history even when the input resolution changes.
  const beauty=convertToTexture(vec4(combined,lit.a))
  const stable=taau(beauty,depth,motion,camera)
  const scale=uniform(0)
  const picture=motionBlur(stable.getTextureNode(),motion.xy.mul(vec2(.5,-.5)).mul(scale).clamp(-.0028,.0028),int(5))
  // Light scatters in the lens around lamps, glints and the bright sky.
  const halo=bloom(stable.getTextureNode().min(7),.07,.5,2.2)
  halo.setResolutionScale(.25)
  pipeline.outputNode=picture.add(vec4(halo.rgb,0))
  let lastScale=1
  function render(blur:number,resolution:number){
    if(resolution!==lastScale){
      base.setResolutionScale(resolution)
      beauty.setResolutionScale(resolution)
      shade.resolutionScale=reflect.resolutionScale=.5*resolution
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
  return {render,sizes}
}
