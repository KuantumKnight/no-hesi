// Distances in metres, velocities in m/s, angles in radians. Steering input is right-positive.
export interface DriverInput {
  steer: number
  throttle: number
  brake: number
  handbrake: boolean
  analog: boolean
}

// A command advances state n-1 to n. The same stream can feed a replay
// without a clock, a renderer or a browser.
export interface TickInput extends DriverInput {
  tick: number
  reset?: boolean
  model?: number
}

export interface CarPose {
  id: number
  model: number
  s: number
  d: number
  speed: number
  yaw: number // heading relative to the road, positive left, add PI when travelling against the route
  brake: number
}

export interface TrafficPose extends CarPose {
  highSpeed: boolean
  signal: number // -1 for left, +1 for right
  signalTicks: number
}

export interface Player extends CarPose {
  resetTick?: number // Most recent roadside reset, even when a renderer skips that tick
  tread: number[] // FL, FR, RL, RR speed in metres per second
  wheelSlip: number[] // Smoothed combined slip, in the same wheel order as tread
  rpm: number
  gear: number
  steer: number // front wheels, positive left
  throttle: number
  pitch: number // nose up
  roll: number // left side up
  slip: number
  impact: number
}

export interface Frame {
  tick: number
  player: Player
  traffic: TrafficPose[]
}
