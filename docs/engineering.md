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

- Player models 0 through 4 are the winged M4, 2021 M4 Competition, Pandem RX-8, VeilSide Supra and 911. The [simulation calibrations](../src/dynamics.ts) cover weight distribution, contact geometry, gearing, drive split, boost, torque, grip, braking and body motion. The winged M4 sends 34% of drive torque to the front and the 911 sends 31%. The other three are rear-drive. The rotary has six gears and runs to 9,000 RPM. All shifts are automatic. These indices replace the old three-car mapping. Earlier numeric replay files require migration.
- [The importer](../scripts/players.mjs) rebuilds steering assemblies, brake mounts and wheel pivots from each supplied mesh. [The 911 importer](../scripts/flat-six.mjs) also fixes the door pose. Each cockpit has its own eye position, mirror mapping, dynamic instruments and five body colors. The browser caches decoded cars for reselection and releases the inactive rig's GPU resources. The 911 keeps a compact model for Performance and Native.
- Each contact tracks tread speed and brake modulation. The solver evaluates steer geometry, local velocity, slip angle, longitudinal slip, combined tire demand and normal load. Thirteen bisections couple the nonlinear longitudinal force to wheel inertia per wheel. Grip varies with wetness. Damped pitch and roll approximate load transfer.
- Speed-sensitive steering eases the heading back toward the road tangent. Traction reduction, ABS and yaw stabilization help keyboard control. The rear handbrake locks both rear wheels and relaxes steering assistance.
- Traffic drivers plan against nearby vehicles at 10 Hz with following gaps, relative speed, braking and lane reservations. Traffic movement and player contact checks run at 120 Hz. The 11 traffic bodies have separate sizes and masses. A seeded selection assigns one fast car to every block of ten drivers in each lane. These 48 cars have shorter following times, stronger acceleration, a higher lateral speed limit and an open-road target of 43 to 54 m/s. Normal drivers can yield. Both groups brake for slower traffic and check lane reservations. Drivers reserve the destination lane and activate their indicator three quarters of a second before initiating lateral motion. Oriented rectangles, separation along contact normals, tangential impulses and yaw response handle player contact and barriers.

Limitations include simplified driver intentions, possible overlap between traffic vehicles after severe crashes, planar contacts, no body deformation, no tire temperature or wear, and no independent vertical suspension travel. Tuning has not been validated against physical vehicle telemetry. Gamepad rumble is optional. Wheel calibration and true steering torque feedback remain open.

## Rendering and sound

The [lamp renderer](../src/lamps.ts) fits model-specific rear masks and front optics to the 11 traffic shells. Brake, indicator and viewing direction travel with each instance. The five player cars use separate lens treatments and center stop lights. Reflections depend on camera position and road wetness. They are approximate on changes of grade.

The simulation publishes smoothed slip per wheel. The [skid renderer](../src/skidMarks.ts) uses the same speed weighting as the screech sound. It lays down rubber at the player car's wheel contacts and follows road grade and banking. One indexed mesh holds at most 2,048 segments. New marks can replace the oldest ones during sustained slides. Otherwise they fade between 22 and 32 seconds of simulation time. They are local visual history and have no effect on traction.

Three.js WebGPURenderer drives the scene. [The rendering pass](../src/optics.ts) combines scene color, depth, motion vectors and packed normals/roughness. High uses half-resolution ground-truth ambient occlusion and screen-space reflections, temporal reconstruction and capped motion blur. HDR environment lighting and exposure vary through the tunnel transition. The [pavement shader](../src/pavement.ts) samples scanned asphalt and uses metric coordinates for shoulder hatching, worn markings, surface wetness, tire tracks, structural shade and a steered headlight footprint. Contact shadows use small textured meshes. Spray, flares and contact shadows use zero alpha in the packed normal and roughness attachment with output blending enabled. This keeps billboard rectangles out of wet reflections. See [Three.js MRTNode](https://github.com/mrdoob/three.js/blob/r188/src/nodes/core/MRTNode.js#L55-L56) and [the WebGPU pipeline](https://github.com/mrdoob/three.js/blob/r188/src/renderers/webgpu/utils/WebGPUPipelineUtils.js#L131-L160). The material system approximates light transport.

The 200 m road sections and 500 m districts are visibility culled. Repeated fixtures are instanced in spatial cells. Traffic uses three levels of detail. The first transition is at 46 m in front or 28 m in mirrors. The second follows projected width and field of view. Each camera builds its own visible instance ranges. Each traffic body shares one transform buffer with its trim and lenses. Per-instance paint and lamp uploads skip unchanged float32 values. See the [Three.js instance attribute binding](https://github.com/mrdoob/three.js/blob/r188/src/nodes/accessors/Instance.js#L342-L369) and [attribute updates](https://github.com/mrdoob/three.js/blob/r188/src/renderers/common/Attributes.js#L155-L174). The [integrated graphics report](integrated.md) covers the cockpit, texture, camera and upload changes. Cars fade into atmospheric fog at a distance. Geometry stays resident in this slice. Each nearby traffic car has independently transformed wheels. The van door seams, reflective liftgate stripe and Seaway markings reuse space in the plate atlas and share its draw call. The player's four wheels turn at individual simulated tread speeds. Three mirrors share one wide rear pass with separate crops. The cockpit allows a spring return glance with Q/E, mouse drag or the right stick. Filtered chassis pitch and roll shift the eye position and stabilize the horizon. The gauge and map texture updates at up to 24 Hz. The moving-map shoreline and overpasses follow the route table. Side streets are schematic.

Audio uses four sample banks across three RPM bands, pitch and constant-power blending, five panned pass-by voices with relative-velocity pitch shifts, filtered cabin sound and convolution in the tunnel. The [audio code](../src/audio.ts) creates the context on the first start gesture. It suspends on pause. The gameplay recorder takes its audio track from the final volume bus.

### Adaptive rendering and pacing

[The controller](../src/resolution.ts) measures requestAnimationFrame intervals against a 16.67 ms target. It evaluates half-second windows, discards the worst hitch in each and checks both the average and the share of late frames. WebGPU timestamps, when available, run asynchronously about five times per second with one query pending at most. Low GPU times or persistent CPU saturation suppress unproductive cuts. The estimator uses the square root of the ratio of budget to elapsed time to adjust both dimensions. It can cut one or two sixteenths, never below 75% per axis, and waits 350 ms for a resize to settle. Recovery needs consecutive healthy windows, one step at a time. Failed attempts delay the next probe, up to 20 seconds.

On High, scene color, depth, normals and motion occupy the same input grid. Reflections and ambient occlusion run at half that grid's linear resolution. The [temporal upscaler](https://github.com/mrdoob/three.js/blob/r188/examples/jsm/tsl/display/TAAUNode.js#L342-L397) resolves into a full-output ping-pong history. Motion blur reads the resolve texture directly. On the forward paths the browser scales the multisampled canvas. UI elements remain at CSS resolution, and traffic detail still uses the preset's full height. Fixed and Native skip the controller. Recording selects Fixed so the captured track retains its initial dimensions.

The rear view schedules against a running deadline at 16 Hz in Performance and Native or 30 Hz otherwise. It favors frames without gauge uploads. The presentation interpolator accounts for multiple ticks in a worker publication and interpolates steering along with pose. The simulation stays at 120 Hz. Pausing clears the timing window. This controls rendering cost and work distribution. Browser scheduling, thermal limits and display presentation can still produce late frames.

### Moving sunlight and local illumination

[Daylight](../src/daylight.ts) aligns a fixed sun direction with the sunset panorama. It snaps the center of a road-following orthographic projection to the light's texel grid to limit shimmering, following [Microsoft's shadow mapping guidance](https://learn.microsoft.com/en-us/windows/win32/dxtecharts/common-techniques-to-improve-shadow-depth-maps). An edge ramp fades out the finite map. The integrated path uses a 1024² depth map and a hardware depth comparison. Other WebGPU devices use a 2048² map and [filtered samples](https://github.com/mrdoob/three.js/blob/r188/src/nodes/lighting/ShadowFilterNode.js#L72-L103). Overcast conditions soften the contrast. The road reuses the same visibility node to attenuate the reflected sky under blockers, an approximation for the broad sunset highlight.

Only [layer 2](https://github.com/mrdoob/three.js/blob/r188/src/nodes/lighting/ShadowNode.js#L694-L719) enters the depth pass. Roadside infrastructure shares existing geometry. [Player casters](../src/vehicleShadows.ts) combine opaque body geometry in a position-only mesh with clustered vertices. Four tire instances follow steering and suspension. Nearby traffic casts with its own instance list, including cars outside the main camera. The mirror uses the preceding map. The [explicit refresh](https://github.com/mrdoob/three.js/blob/r188/src/nodes/lighting/ShadowBaseNode.js#L273-L313) takes place on the main render, once per new pose in daylight. A parked pose reuses it. Disabled shadows and the enclosed tunnel skip ongoing depth passes. The toggle retains shader variants and the allocated map.

Three point lights follow fixed lamp and bridge locations, fading before reassignment. Sky fill drops beneath crossings. At the tunnel, exposure rises and overhead light pools take over. The lamps and headlight footprints do not have independent shadow maps. Contact shading remains under cars. Thin trim, glass, distant structures and reflections outside the camera view can differ from a physical light transport solution.

## Visual review and next steps

![Breakwater Tunnel cockpit inspection](breakwater.jpg)

Comparison with stills from [Dashcam Roadshow's Tokyo–Yokohama expressway drive](https://www.youtube.com/watch?v=SRGW9bQJmXg) highlighted missing depth cues along the shoulder and empty overpasses. The next iteration added rail trusses, hatched work areas, amber advisories and material joints. Route inspections also identified stray buildings in the HDR background, uniform tunnel walls, missing registration plates and a stationary map during location jumps. The current code addresses each. These screenshots are fixed-location renderer checks. The gameplay clip uses an uninterrupted worker-driven run.

Remaining work in priority order follows.

1. After [verifying car resource release](intel/memory-parked.json), measure memory after repeated High and sky changes. Profile the remaining Native frame spikes on the Intel GPU. The active 911 already uses GPU-compressed textures on compatible integrated devices. Test a smaller delivery format against local DDS before network distribution. Repeat the high preset test in a visible window under sustained load. Separate GPU stalls from main-thread and compositor stalls. Measure cold and warm navigation. Budget an entire lap and test device-loss recovery.
2. Improve the repetitive urban facades and the transition between traffic detail levels. Add independent mirror projections and evaluate headlight occlusion and local lamp shadows. Check for missing casters at the edge of the sun map. Check for reflection loss at screen edges and temporal ghosts on quick camera cuts.
3. Validate controls and vibration with hardware. Add wheel mappings, suspension travel and tire relaxation data, and record obstacle-avoidance, steady-state circle and high-speed lane-change telemetry. Expand traffic reactions to multi-car contacts.
4. Extend the two HDR environments and existing tire spray into evolving weather. Animate precipitation, wipers and spray together with a deterministic road water model, then check braking and visibility again. Obtain additional freely redistributable recordings as listed in [the asset notes](assets.md).
5. Stream district assets with a measured GPU memory budget before extending the route. Record and compare cross-engine replays before introducing transport or a second player.

The current build has five drivable cars, eleven traffic models, two lighting scenarios, one route and three cameras. WebGPU on Chrome is the validated path. Other browser backends and handheld controls remain unverified.

[Vehicle gallery](garage.jpg) and [source credits](../assets/registry.json). The downloadable models have mixed license terms. See [asset notes](assets.md) before distribution.
