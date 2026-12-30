# No Hesi engineering record

Updated 2026-12-30. The playable build centers on a single free-drive loop. Development priority is handling, visibility, spatial cues and frame consistency before expanding the route.

![Approaching the North Quay rail bridge](rail.jpg)

## Simulation boundary

The dependency chain for a headless host is `road.ts`, `types.ts`, `dynamics.ts` and `sim.ts`. They have no renderer, DOM, audio, device, wall-clock or network dependencies. Coordinates are metres along a 7,000 m loop and metres right of its centerline. At the origin, +Z is forward, +X is left, +Y is up. The road table integrates tangents at metre spacing with opposite half-lap headings. Distance tests wrap at the seam. Grade, cross slope and a wetness field are shared by the simulation and presentation.

```ts
import {createSim} from './src/sim.ts'

const sim = createSim(43)
const before = JSON.stringify(sim.snapshot())
const command = {tick: 1, steer: 0, throttle: 1, brake: 0, handbrake: false, analog: false}
sim.step(command)
const frame = sim.read()
sim.restore(JSON.parse(before))
sim.step(command)
```

Each command moves state from tick n−1 to tick n. The core rejects gaps and duplicates. Reset and player model selection are optional command fields. Changes of car are previewed during pause and committed at the next simulation tick. Reset retains the selected model. Snapshots include all actors, drive and wheel states, traffic plans and the tick. The seed initializes the traffic layout before tick 1. Player ID 0 and traffic IDs 1–484 stay stable across laps. The smaller render frame includes nearby traffic only. Never use it as a restore point.

The browser worker samples the latest input at the simulation boundary and assigns the next tick. It steps at 120 Hz, publishes the latest completed frame after catch-up, and rebases the local wall clock after a stall over 200 ms. Main-thread presentation interpolates the two most recent player poses and estimates traffic position over the remaining fractional tick. Focus loss requests pause. The test hook can queue a finite, tick-indexed input recording while paused. The worker consumes the recording at the same tick boundary as live controls and returns to live input when the recording ends. Tests cover JSON restoration, collision replay and two presentation rates in the same JS engine. Independent browsers and processor architectures may round differently.

For a future authoritative session, put the same core behind a server clock, validate per-player commands and preserve accepted tick indices. An initial snapshot plus ordered inputs is the replay contract. Add sequence acknowledgements and a bounded history of local predictions, then reconcile by restoring a snapshot and replaying unacknowledged commands. Interpolate traffic from authoritative frame pairs. Introduce a versioned wire format and network tests before enabling remote peers. Networking and live rollback are absent from this build.

## Handling decisions

A custom road-relative solver keeps a small, serializable state for a continuous road without junctions or jumps. Its assumptions are visible in [dynamics.ts](../src/dynamics.ts).

- The 1,680 kg fictional sedan has a 2.86 m wheelbase, 1.60 m track, eight forward ratios, timed shifts, reverse, boost lag, aerodynamic drag and a 44/56 front/rear drive split. Viscous torque transfer opposes unequal half-shaft speeds.
- Vela R weighs 1,430 kg. It uses a 2.64 m wheelbase, a rear-only limited slip drive, a naturally aspirated torque curve and seven speeds. The 911 uses a 2.452 m wheelbase measured from the mesh, a modeled 1,640 kg mass and 31/69 torque distribution. These are simulation calibrations. The 911 loads on demand. The original door pose, body orientation and combined wheels are rebuilt offline in [the vehicle importer](../scripts/flat-six.mjs).
- Each contact tracks tread speed and brake modulation. The solver evaluates steer geometry, local velocity, slip angle, longitudinal slip, combined tire demand and normal load. Thirteen bisections couple the nonlinear longitudinal force to wheel inertia per wheel. Grip varies with wetness. Damped pitch and roll approximate load transfer.
- Speed-sensitive steering eases the heading back toward the road tangent. Traction reduction, ABS and yaw stabilization help keyboard control. The rear handbrake locks both rear wheels and relaxes steering assistance.
- Traffic drivers plan against nearby vehicles at 10 Hz with following gaps, relative speed, braking and lane reservations. Traffic movement and player contact checks run at 120 Hz. The seven traffic bodies use different sizes and masses. Drivers reserve the destination lane and activate their indicator three quarters of a second before initiating lateral motion. Oriented rectangles, separation along contact normals, tangential impulses and yaw response handle player contact and barriers.

Limitations include simplified driver intentions, possible overlap between traffic vehicles after severe crashes, planar contacts, no body deformation, no tire temperature or wear, and no independent vertical suspension travel. Tuning has not been validated against physical vehicle telemetry. Gamepad rumble is optional. Wheel calibration and true steering torque feedback remain open.

## Rendering and sound

The [lamp renderer](../src/lamps.ts) uses the seven traffic models' original light meshes. Red and green channels of a mask control running and brake light intensity. The blue channel identifies the headlights. The Corolla, Passat and M4 have separate patterns projected onto their lens surfaces. Brake and turn signals travel with each instance. The 911 uses its own lower lenses and spoiler light. On the other nine models a shared draw places center lamps on the rear glass or deck. Reflections use the camera's position relative to each lamp and the road wetness. They are approximate on changes of grade.

The simulation publishes smoothed slip per wheel. The [skid renderer](../src/skidMarks.ts) uses the same speed weighting as the screech sound. It lays down rubber at the player car's wheel contacts and follows road grade and banking. One indexed mesh holds at most 2,048 segments. New marks can replace the oldest ones during sustained slides. Otherwise they fade between 22 and 32 seconds of simulation time. They are local visual history and have no effect on traction.

Three.js WebGPURenderer drives the scene. [The rendering pass](../src/optics.ts) combines scene color, depth, motion vectors and packed normals/roughness. High uses half-resolution ground-truth ambient occlusion and screen-space reflections, temporal reconstruction and capped motion blur. HDR environment lighting and exposure vary through the tunnel transition. The [pavement shader](../src/pavement.ts) samples scanned asphalt and uses metric coordinates for shoulder hatching, worn markings, surface wetness, tire tracks, structural shade and a steered headlight footprint. Contact shadows use small textured meshes. Spray, flares and contact shadows use zero alpha in the packed normal and roughness attachment with output blending enabled. This keeps billboard rectangles out of wet reflections. See [Three.js MRTNode](https://github.com/mrdoob/three.js/blob/r188/src/nodes/core/MRTNode.js#L55-L56) and [the WebGPU pipeline](https://github.com/mrdoob/three.js/blob/r188/src/renderers/webgpu/utils/WebGPUPipelineUtils.js#L131-L160). The material system approximates light transport.

The 200 m road sections and 500 m districts are visibility culled. Repeated fixtures are instanced in spatial cells. Traffic uses three levels of detail. The first transition is at 46 m in front or 28 m in mirrors. The second follows projected width and field of view. Each camera builds its own visible instance ranges. The [integrated graphics report](integrated.md) covers the cockpit, texture, camera and upload changes. Cars fade into atmospheric fog at a distance. Geometry stays resident in this slice. Each nearby traffic car has independently transformed wheels. The player's four wheels turn at individual simulated tread speeds. Three mirrors share one wide rear pass with separate crops. The cockpit allows a spring return glance with Q/E, mouse drag or the right stick. Filtered chassis pitch and roll shift the eye position and stabilize the horizon. The gauge and map texture updates at up to 24 Hz. The moving-map shoreline and overpasses follow the route table. Side streets are schematic.

Audio uses four sample banks across three RPM bands, pitch and constant-power blending, five panned pass-by voices with relative-velocity pitch shifts, filtered cabin sound and convolution in the tunnel. The [audio code](../src/audio.ts) creates the context on the first start gesture. It suspends on pause. The gameplay recorder takes its audio track from the final volume bus.

## Visual review and next steps

![Breakwater Tunnel cockpit inspection](breakwater.jpg)

Comparison with stills from [Dashcam Roadshow's Tokyo–Yokohama expressway drive](https://www.youtube.com/watch?v=SRGW9bQJmXg) highlighted missing depth cues along the shoulder and empty overpasses. The next iteration added rail trusses, hatched work areas, amber advisories and material joints. Route inspections also identified stray buildings in the HDR background, uniform tunnel walls, missing registration plates and a stationary map during location jumps. The current code addresses each. These screenshots are fixed-location renderer checks. The gameplay clip uses an uninterrupted worker-driven run.

Remaining work in priority order follows.

1. After [verifying car resource release](intel/memory-parked.json), measure memory after repeated High and sky changes. Profile the remaining Native frame spikes on the Intel GPU. The active 911 already uses GPU-compressed textures on compatible integrated devices. Test a smaller delivery format against local DDS before network distribution. Repeat the high preset test in a visible window under sustained load. Separate GPU stalls from main-thread and compositor stalls. Measure cold and warm navigation. Budget an entire lap and test device-loss recovery.
2. Improve the repetitive urban facades and the transition between traffic detail levels. Add independent mirror projections, true local cast shadows and less uniform lamp spill. Check for reflection loss at screen edges and temporal ghosts on quick camera cuts.
3. Validate controls and vibration with hardware. Add wheel mappings, suspension travel and tire relaxation data, and record obstacle-avoidance, steady-state circle and high-speed lane-change telemetry. Expand traffic reactions to multi-car contacts.
4. Extend the two HDR environments and existing tire spray into evolving weather. Animate precipitation, wipers and spray together with a deterministic road water model, then check braking and visibility again. Obtain additional freely redistributable recordings as listed in [the asset notes](assets.md).
5. Stream district assets with a measured GPU memory budget before extending the route. Record and compare cross-engine replays before introducing transport or a second player.

The current build has three drivable cars, seven traffic models, two lighting scenarios, one route and three cameras. WebGPU on Chrome is the validated path. Other browser backends and handheld controls remain unverified.

Vehicle models by [vinish.dev](https://vinish.dev/free-3d-models/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), adapted as recorded in the [registry](../assets/registry.json).
