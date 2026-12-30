import * as T from 'three/webgpu'
import {specs} from './dynamics.ts'

// The Supra's wheels are modelled with their show stance: the tops lean in by
// this many degrees, front then rear. Spin about the leaning axle, not a level
// one, or the whole wheel swings from side to side as it turns.
const leans:Record<string,readonly [number,number]>={supra:[2.5,2.8]}
// These wide bodies leave their rear tires poking out when the car rolls.
const covered=new Set(['rx8','supra'])

export const hidesRearWheels=(model:number,mode:number)=>mode===1 && covered.has(specs[model].id)

const up=new T.Vector3(0,1,0),axle=new T.Vector3(),turn=new T.Quaternion()
export function poseWheel(target:T.Quaternion,model:number,corner:number,spin:number,steer:number){
  // Even corners are on the left, at +X.
  const lean=(leans[specs[model].id]?.[corner>>1]??0)*(corner%2?-1:1)*Math.PI/180
  axle.set(Math.cos(lean),Math.sin(lean),0)
  return target.setFromAxisAngle(up,steer).multiply(turn.setFromAxisAngle(axle,spin))
}
