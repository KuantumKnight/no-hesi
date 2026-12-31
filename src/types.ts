// Distances in metres, velocities in m/s, angles in radians. Steering input is right-positive.
export interface DriverInput {
  steer: number
  laneChangeSensitivity?: number // 1 is the base response, also used by tapes without this field
  throttle: number
  brake: number
  brakePower?: number // 1 to 2.5 times the car's standard braking. Missing means 1
  handbrake: boolean
  assist?: boolean // Steering help: lane settling, bend following and yaw control. Missing means on
  rain?: number // 0 dry to 1 heavy, part of the input so a tape replays the same grip
  signal?: number // Blinkers: -1 left, 1 right, 2 hazards
  flash?: boolean // High beams held. Each new press asks the car ahead to move
  analog: boolean
  manual?: boolean // Hold the selected gear. Missing in older tapes, which stay automatic
  shift?: number // One-tick paddle request, +1 up or -1 down. Used only with manual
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
  route?: number // 0 or missing on the loop, n on branch n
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
  boost?: number // turbo pressure, 0 to 1
  pitch: number // nose up
  roll: number // left side up
  slip: number
  signal?: number
  signalTicks?: number // since the blinkers were switched on
  flash?: boolean
  draft?: number // 0 in clean air, towards 1 close behind another vehicle
  impact: number
}

export interface Frame {
  tick: number
  player: Player
  traffic: TrafficPose[]
}
