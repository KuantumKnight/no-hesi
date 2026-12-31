import * as T from 'three/webgpu'
import {cameraPosition,exp,float,max,mix,output,positionWorld,smoothstep,uniform,vec3,vec4} from 'three/tsl'
import {sunDirection} from './landscape.ts'
import type {Sky} from './suns.ts'

// Air between the eye and the scene. It is thicker near the sea, scatters blue
// out of distant light first, and glows around the sun.
const moods={
  day:{haze:0xa9c3da,sun:0xfff0d6,density:.000085,glow:.5},
  sunset:{haze:0x8d7f8e,sun:0xff9a4e,density:.000125,glow:.95},
  night:{haze:0x0a1120,sun:0x25324d,density:.00013,glow:.25}
}
export function atmosphere(scene:T.Scene){
  const haze=uniform(new T.Color()),sun=uniform(new T.Color()),density=uniform(0),glow=uniform(0)
  const ray=positionWorld.sub(cameraPosition),range=ray.length(),direction=ray.div(range.max(.01))
  // Exact optical depth of an atmosphere that thins with height.
  const FALL=1/520,rise=ray.y.mul(FALL),flat=rise.abs().lessThan(.002)
  const mean=flat.select(float(1),exp(rise.negate()).oneMinus().div(flat.select(float(1),rise)))
  const depth=range.mul(density).mul(exp(cameraPosition.y.max(0).mul(-FALL))).mul(mean)
  // Red light carries further than blue.
  const clear=exp(vec3(.72,1,1.42).mul(depth).negate())
  const toward=max(direction.dot(sunDirection),0),halo=toward.pow(6).mul(.35).add(toward.pow(48).mul(.65)).mul(glow)
  const air=mix(haze,sun,halo.min(1)).mul(smoothstep(-900,300,positionWorld.y).mul(.06).add(.94))
  scene.fogNode=vec4(output.rgb.mul(clear).add(air.mul(clear.oneMinus())),output.a)
  return {setSky(sky:Sky,rain=0){
    const m=moods[sky]
    haze.value.set(m.haze).lerp(new T.Color({day:0x8e989f,sunset:0x6f6769,night:0x0b0f17}[sky]),rain)
    sun.value.set(m.sun);density.value=m.density*(1+3.6*rain+17*rain**6);glow.value=m.glow*(1-rain)
  }}
}
