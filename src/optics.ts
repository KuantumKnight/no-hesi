import * as T from 'three/webgpu'
import { float, mix, normalView, output, vec4, mrt, pass, sample, roughness, packNormalToRGB, unpackRGBToNormal, smoothstep } from 'three/tsl'
import { ssr } from 'three/addons/tsl/display/SSRNode.js'
import { ao } from 'three/addons/tsl/display/GTAONode.js'

export function optics(renderer:T.WebGPURenderer,scene:T.Scene,camera:T.PerspectiveCamera) {
  const pipeline = new T.RenderPipeline(renderer)
  // Resolve the current frame once. Reused traffic slots have no stable motion history.
  // RX-8 and Supra glass load the multisampled color again in a second pass.
  const base = pass(scene,camera,{samples:4})
  const targets=mrt({output,normalRough:vec4(packNormalToRGB(normalView),roughness)})
  // Preserve the road normals beneath translucent spray and light sprites.
  targets.setBlendMode('normalRough',targets.getBlendMode('output'))
  base.setMRT(targets)
  base.getTexture('normalRough').type=T.UnsignedByteType
  const lit=base.getTextureNode('output'), depth=base.getTextureNode('depth')
  const packed=base.getTextureNode('normalRough')
  const n=sample(uv=>unpackRGBToNormal(packed.sample(uv)))
  const shade=ao(depth,n,camera)
  shade.radius.value=.52
  shade.samples.value=8
  shade.thickness.value=.37
  const weight=smoothstep(.18,.6,packed.a).oneMinus().mul(smoothstep(.56,.95,n.y)).mul(.34)
  // Skip rays outside the wet-surface mask and soften low-resolution hits on smooth asphalt.
  const reflect=ssr(lit,depth,n,{camera,roughnessNode:packed.a.max(.47),metalnessNode:weight,reflectNonMetals:false})
  reflect.maxDistance.value=14
  reflect.thickness.value=.45
  reflect.quality.value=.75
  const ambient=mix(float(.52),float(1),shade.r)
  const combined=lit.rgb.mul(float(1).sub(weight.mul(reflect.a))).add(reflect.rgb.mul(weight)).mul(ambient)
  pipeline.outputNode=vec4(combined,lit.a)
  function render(resolution:number){
    shade.resolutionScale=reflect.resolutionScale=.5*resolution
    pipeline.render()
  }
  function release(){
    // Resize drops the large attachments without forcing shader recompilation on re-entry.
    base.setSize(64,64)
    shade.setSize(64,64)
    reflect.setSize(64,64)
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
