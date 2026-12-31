import {Shape} from 'three/webgpu'

// Press tool profiles in a 42 × 86 cell, measured down from the top edge.
// The optional third coordinate is the corner setback for that bend.
type Corner=[number,number,number?]
const zero:Corner[]=[[0,0,13],[42,0,13],[42,86,13],[0,86,13]]
const counter:Corner[]=[[13,12,4],[29,12,4],[29,74,4],[13,74,4]]
const dies:Record<string,Corner[][]>={
  S:[[[0,0,13],[42,0,13],[42,23],[29,23],[29,12,3],[13,12,3],[13,28,4],[42,55,7],
    [42,86,13],[0,86,13],[0,63],[13,63],[13,74,3],[29,74,3],[29,60,4],[0,33,7]]],
  R:[[[0,0],[42,0,14],[42,46,13],[30,46],[43,86],[29,86],[16,46],[13,46],[13,86],[0,86]],
    [[13,12],[29,12,4],[29,34,4],[13,34]]],
  V:[[[0,0],[13,0],[21,60,.4],[29,0],[42,0],[29,86],[13,86]]],
  I:[[[2,0],[40,0],[40,11],[28,11],[28,75],[40,75],[40,86],[2,86],[2,75],[14,75],[14,11],[2,11]]],
  0:[zero,counter],
  1:[[[4,14],[19,0],[30,0],[30,74],[41,74],[41,86],[3,86],[3,74],[17,74],[17,18],[4,29]]],
  2:[[[0,0,13],[42,0,13],[42,32,7],[13,61,4],[13,74],[42,74],[42,86],[0,86],[0,56,7],
    [29,27,4],[29,12,3],[13,12,3],[13,23],[0,23]]],
  3:[[[0,0,12],[42,0,13],[42,36,6],[35,43],[42,50,6],[42,86,13],[0,86,12],[0,64],
    [13,64],[13,74,3],[29,74,3],[29,49,4],[13,49],[13,37],[29,37,4],[29,12,3],[13,12,3],[13,22],[0,22]]],
  4:[[[0,48,4],[17,0],[30,0],[13,48],[26,48],[26,28],[38,28],[38,48],[43,48],[43,60],
    [38,60],[38,86],[25,86],[25,60],[0,60]]],
  5:[[[0,0],[41,0],[41,12],[13,12],[13,34],[42,34,12],[42,86,13],[0,86,13],[0,63],[13,63],
    [13,74,3],[29,74,3],[29,46,4],[0,46]]],
  6:[[[0,34,6],[16,0],[31,0],[14,34],[42,34,13],[42,86,13],[0,86,13]],
    [[13,46,4],[29,46,4],[29,74,4],[13,74,4]]],
  7:[[[0,0],[42,0],[42,13],[19,86],[5,86],[29,12],[0,12]]],
  8:[[[0,0,13],[42,0,13],[42,36,6],[36,42],[42,48,6],[42,86,13],[0,86,13],[0,48,6],[6,42],[0,36,6]],
    [[13,12,4],[29,12,4],[29,36,4],[13,36,4]],[[13,48,4],[29,48,4],[29,74,4],[13,74,4]]]
}

export function contour(points:Corner[],dx=0,dy=0,sx=1,sy=1){
  const shape=new Shape()
  for(let i=0;i<points.length;i++){
    const [x,y,r=1.3]=points[i]
    const toward=(j:number)=>{
      const [a,b]=points[(i+j+points.length)%points.length]
      const k=Math.min(.485,r/Math.hypot(a-x,b-y))
      return [dx+(x+(a-x)*k)*sx,dy+(y+(b-y)*k)*sy] as const
    }
    if(i===0)shape.moveTo(...toward(-1))
    else shape.lineTo(...toward(-1))
    shape.quadraticCurveTo(dx+x*sx,dy+y*sy,...toward(1))
  }
  shape.closePath()
  return shape
}

export function stamp(serial:string,width:number,height:number,center=0){
  const step=width/(serial.length-1+.43-.165)
  let x=center-width/2
  const result:Shape[]=[]
  for(const key of serial){
    if(key===' '){x+=step*.43;continue}
    const turn=key==='9'
    const paths=dies[turn?'6':key].map(points=>contour(points,x+(turn?step*.835:0),
      height*(turn?-.5:.5),step*.835/42*(turn?-1:1),height/86*(turn?1:-1)))
    paths[0].holes.push(...paths.slice(1))
    result.push(paths[0])
    x+=step
  }
  return result
}
