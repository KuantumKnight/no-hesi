// How each kind of driver behaves. Speeds in m/s, times in seconds, in the
// same order as trafficModels. Racers keep their own logic in sim.ts.
export interface Temperament {
  id: string
  pace: number // multiplies the lane's usual cruising speed
  headway: number // following time to the car in front
  accel: number
  urge: number // how much slower the car in front must be to bother passing
  look: number // seconds ahead that a slower car is noticed
  patience: number // rest between lane changes
  signal: number // ticks of blinker before moving, at 120 Hz
  glide: number // sideways speed of a lane change
  react: number // delay before answering a headlight flash
  flashes: number // how many flashes it takes
  obey: number // how readily this driver moves over, asked or not
  undertake: boolean // will pass on the right when the left is shut
  farLeft: boolean // uses the fast lane at all
}
const base={undertake:false,farLeft:true}
export const temperaments:Temperament[]=[
  // Corolla: an ordinary commuter with good manners.
  {...base,id:'e180',pace:1,headway:1.2,accel:2.2,urge:3,look:2,patience:6,signal:84,glide:1.6,react:.4,flashes:1,obey:.7},
  // Passat: company car, brisk and tidy.
  {...base,id:'passat',pace:1.09,headway:1,accel:2.8,urge:2,look:2.5,patience:4.5,signal:66,glide:2,react:.25,flashes:1,obey:.55},
  // Prius: saves fuel, leaves long gaps, always lets people through.
  {...base,id:'prius',pace:.93,headway:1.6,accel:1.6,urge:5,look:2,patience:9,signal:102,glide:1.4,react:.3,flashes:1,obey:.8},
  // Express van: late for a delivery. Close behind and quick to dive across.
  {...base,id:'express',pace:1.07,headway:.85,accel:1.9,urge:2,look:2.4,patience:4,signal:54,glide:2.1,react:.5,flashes:2,obey:.35,undertake:true},
  // NPR truck: slow, patient and never in the fast lane.
  {...base,id:'npr',pace:.86,headway:1.9,accel:1.15,urge:5.5,look:2.6,patience:11,signal:108,glide:1.25,react:.7,flashes:1,obey:.6,farLeft:false},
  // E30: an enthusiast enjoying the road.
  {...base,id:'e30',pace:1.09,headway:.95,accel:3,urge:1.5,look:2.8,patience:3.5,signal:54,glide:2.4,react:.2,flashes:1,obey:.4,undertake:true},
  // Focus: a nervous new driver. Brakes early, signals for ages.
  {...base,id:'focus',pace:.97,headway:1.5,accel:1.9,urge:4,look:1.9,patience:8,signal:108,glide:1.4,react:.55,flashes:1,obey:.65},
  // G 63: owns the fast lane and needs asking twice.
  {...base,id:'g63',pace:1.12,headway:.9,accel:3.1,urge:1.5,look:2.8,patience:4,signal:48,glide:2.2,react:.6,flashes:2,obey:.22,undertake:true},
  // 190 E: a careful retiree in no hurry.
  {...base,id:'190e',pace:.89,headway:1.5,accel:1.5,urge:5.5,look:2,patience:10,signal:108,glide:1.3,react:.6,flashes:1,obey:.6},
  // Aventador and E46: the racers. They race you, and never move over.
  {...base,id:'aventador',pace:1,headway:.48,accel:7.8,urge:1,look:7,patience:2.1,signal:42,glide:3.1,react:.2,flashes:1,obey:0},
  {...base,id:'e46',pace:1,headway:.48,accel:7.8,urge:1,look:7,patience:1.5,signal:42,glide:3.5,react:.15,flashes:1,obey:0}
]
// A little variety between two drivers of the same model.
export const variety=(id:number)=>1+((id*37)%11-5)*.008
