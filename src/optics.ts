import * as T from 'three/webgpu'
import { Fn, If, float, uv, mix, normalView, output, velocity, vec4, vec2, mrt, pass, sample, roughness, packNormalToRGB, unpackRGBToNormal, smoothstep, uniform, convertToTexture } from 'three/tsl'
import { ssr } from 'three/addons/tsl/display/SSRNode.js'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { taau } from 'three/addons/tsl/display/TAAUNode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'

export function optics(renderer:T.WebGPURenderer,scene:T.Scene,camera:T.PerspectiveCamera,preset:string) {
  const ultra=preset==='ultra'
  const pipeline=new T.RenderPipeline(renderer)
  // High resolves each frame with MSAA. Only Ultra needs a motion history.
  const base=pass(scene,camera,{samples:ultra?0:4})
  const lit=base.getTextureNode('output'),depth=base.getTextureNode('depth')
  const previous=new T.Matrix4(),reproject=uniform(new T.Matrix4())
  const exposure=uniform(0),focus=uniform(0),size=uniform(new T.Vector2())
  function prepare(amount:number,mode:number,refracting:boolean){
    // Dry frames need the resolved image only. A wet windshield or lens
    // copies the viewport mid-pass and must load the samples again after it.
    base.renderTarget.storeMultisampledColorBuffer=refracting
    exposure.value=amount
    size.value.set(renderer.domElement.width,renderer.domElement.height)
    // Reject the cockpit, hood or chase car before doing any extra sampling.
    focus.value=mode===1?10:mode===2?1.65:2.7
    if(!ultra){
      reproject.value.copy(previous).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse)
      previous.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    }
  }
  // Reproject the world from depth on MSAA presets. Ultra already has an
  // object velocity buffer for TAA. Both paths integrate the same shutter.
  function streaks(input:T.TextureNode){
    const velocityMap=ultra?base.getTextureNode('velocity'):null
    return Fn(()=>{
      const p=uv(),z=depth.r
      const color=input.sample(p).rgb.toVar()
      const distance=base.getViewZNode().negate()
      If(exposure.greaterThan(0).and(distance.greaterThan(focus)),()=>{
        const ndc=p.mul(vec2(2,-2)).add(vec2(-1,1))
        const clip=reproject.mul(vec4(ndc,renderer.coordinateSystem===T.WebGPUCoordinateSystem?z:z.mul(2).sub(1),1))
        const delta=velocityMap?velocityMap.xy:ndc.sub(clip.xy.div(clip.w.max(.001)))
        // Limit the shutter at the frame edges and keep distant traffic readable.
        const fade=smoothstep(focus,focus.add(1.6),distance).mul(smoothstep(.04,.58,ndc.length()))
        const pixels=delta.mul(vec2(.5,-.5)).mul(size).mul(exposure).mul(fade).toVar()
        const length=pixels.length().toVar()
        If(length.greaterThan(.65),()=>{
          const step=pixels.div(size).mul(float(9).div(length).min(1)).mul(.25)
          const sum=color.toVar(),weight=float(1).toVar()
          for(const k of [-2,-1,1,2]){
            const at=p.add(step.mul(k))
            const other=depth.sample(at).level(float(0)).r
            // Refuse taps across silhouettes. Reversed Z is proportional to 1 / range.
            const tolerance=(renderer.reversedDepthBuffer?z:z.oneMinus()).max(.00001)
            const w=smoothstep(.045,.18,other.sub(z).abs().div(tolerance)).oneMinus()
            sum.addAssign(input.sample(at).level(float(0)).rgb.mul(w))
            weight.addAssign(w)
          }
          color.assign(sum.div(weight))
        })
      })
      return color
    })()
  }
  if(preset==='forward'){
    pipeline.outputNode=vec4(streaks(lit),lit.a)
    return {
      render(amount:number,_resolution:number,mode:number,refracting:boolean){prepare(amount,mode,refracting);pipeline.render()},
      sizes:()=>({scene:[base.renderTarget.width,base.renderTarget.height],samples:base.renderTarget.samples}),
      release(){base.setSize(64,64)}
    }
  }
  const normalRough=vec4(packNormalToRGB(normalView),roughness)
  const targets=ultra?mrt({output,velocity,normalRough}):mrt({output,normalRough})
  targets.setBlendMode('normalRough',targets.getBlendMode('output'))
  if(ultra)targets.setBlendMode('velocity',targets.getBlendMode('output'))
  base.setMRT(targets)
  // Keep velocity RGBA on Ultra. Transparent glass and rain blend using its source alpha.
  base.getTexture('normalRough').type=T.UnsignedByteType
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
  const combined=(ultra?lit.rgb:streaks(lit)).mul(float(1).sub(weight.mul(reflect.a))).add(reflect.rgb.mul(weight)).mul(ambient)
  function release(){
    base.setSize(64,64)
    shade.setSize(64,64)
    reflect.setSize(64,64)
  }
  if(!ultra){
    pipeline.outputNode=vec4(combined,lit.a)
    function render(blur:number,resolution:number,mode:number,refracting:boolean){
      prepare(blur,mode,refracting)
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
  // This full-screen composite only reads scene depth. No private depth attachment.
  const beauty=convertToTexture(vec4(combined,lit.a),null,null,{depthBuffer:false})
  const stable=taau(beauty,depth,motion,camera)
  // Extract bright sources from the stabilised HDR image before ACES.
  // A quarter-sized bloom chain avoids smearing fine details in motion.
  const resolved=stable.getTextureNode()
  const glare=bloom(resolved,.125,.31,1.18).setResolutionScale(.25)
  pipeline.outputNode=vec4(streaks(resolved).add(glare.rgb),1)
  let lastScale=0
  function render(blur:number,resolution:number,mode:number,refracting:boolean){
    if(resolution!==lastScale){
      base.setResolutionScale(resolution)
      beauty.setResolutionScale(resolution)
      shade.resolutionScale=reflect.resolutionScale=.65*resolution
      lastScale=resolution
    }
    prepare(blur,mode,refracting)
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
