# Integrated graphics

On Windows, start **Play No Hesi - Integrated.cmd**. It opens an isolated Chrome window and requests the low-power adapter without changing Windows settings. In **Settings → Display**, check the adapter, select **Performance** and **Adaptive · 60 FPS**, and enable **Show FPS** to see the driving counter. A browser can override the adapter request.

## Intel Core 7 240H • January 1, 2027

The [27 map starts](intel/route-pacing.csv) ran in headless Chrome 159.0.8154.113 on Windows. The game reported an Intel Gen-12LP WebGPU hardware adapter. The 1920 × 1200 viewport used the existing Performance render budget of 960 × 600 to 1280 × 800. Each start used the winged M4, dry weather, audio, reduced motion and four seconds of 35% throttle. The camera rotated between cockpit, chase and hood across starts. Each measurement included the first frames after pressing Play or Resume. The baseline was `fc15bf7`.

| Measure | Before | After |
| --- | ---: | ---: |
| Starts averaging at least 60 FPS | 25 / 27 | 27 / 27 |
| FPS across all sampled intervals | 90.5 | 96.0 |
| Lowest start average | 54.8 | 68.1 |
| 95th percentile frame time | 24.9 ms | 16.8 ms |
| 99th percentile frame time | 33.2 ms | 25.1 ms |
| Frames over 33.4 ms | 43 / 9,759 | 20 / 10,359 |
| Longest frame | 125 ms | 116.6 ms |

Riverside Bypass improved from 54.8 to 74.8 FPS and River Overlook from 59.5 to 71.4. Pacific Expressway dropped from 102.0 to 95.8. These short drives measure browser animation intervals. Load, temperature and memory pressure varied between runs. The averages include occasional hitches, and the test covers only the first stretch from each marker.

A separate 60-second drive started at 13,400 m with a 2560 × 1600 viewport. The renderer switched between 1280 × 800 and 1200 × 750. The car covered 2.34 km with keyboard steering, seven contacts, audio and the FPS counter active. The camera switched from cockpit to chase to hood at 20-second intervals. The [one-second samples](intel/drive-60s.csv) bottomed out at 69.8 FPS. Across all 4,827 intervals the average was 80.4 FPS, the 95th percentile was 24.8 ms and the worst interval was 66.7 ms. Nine intervals exceeded 33.4 ms.

### Cockpit replay

The winged M4 started at 0 m in dry weather and at 13,715 m in a storm. Each fresh browser ran three seconds of warm-up followed by nine seconds at 18% throttle. Both drives finished without contact or browser errors.

| Drive | Average FPS | 99th percentile | Frames over 20 ms | Final render width | Time to ready |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dry, before | 103.3 | 16.8 ms | 5 / 930 | 1280 px | 10.9 s |
| Dry, after | 99.3 | 16.9 ms | 7 / 893 | 1280 px | 13.7 s |
| Storm, before | 64.3 | 33.4 ms | 78 / 579 | 1120 px | 16.0 s |
| Storm, after | 74.5 | 25.2 ms | 40 / 669 | 1040 px | 21.1 s |

The storm run traded some resolution for steadier motion. Startup took longer in these samples, including the weather switch in the storm test. Each condition was measured once per build.

### What changed

- Integrated graphics resolve visible terrain depth before shading the landscape, skip texture layers with zero weight and cull off-camera road and building batches for each camera. Road pieces that can cast shadows into the scene stay available.
- The loading passes prepare road material variants for both the main camera and the mirrors. In a separate instrumented pass through nine starts, WebGPU created 11 new render pipelines during driving before the change and one afterward, at Alpine Pass summit. Tree shadow buffers grow with the nearby caster count.
- Adaptive Performance can react after 175 ms of repeated missed frames. It ignores isolated stalls and restores detail gradually. Pause uses the full preset resolution. Resume reapplies the previous driving scale before drawing the first frame.

### Repeat the measurements

Run these commands from the repository root with Chrome installed. The route test checks the actual adapter, preset, camera, audio and simulation progress. Results include raw intervals in `artifacts/intel-routes.json`. The second benchmark measures a cockpit cruise in dry weather and a storm in separate browsers.

```powershell
npm run build
node scripts/intel-routes.mjs
$env:SECONDS = '9'
node scripts/pacing.mjs dist local intel,storm
```

To repeat the two river starts, use `node scripts/intel-routes.mjs dist rivers 13,25`. The default route test runs all starts in one browser, so previous drives can affect shader caches and starting resolution. For the visual check, ten fixed 911 views at 1280 × 800 gave a structural similarity of 1.000 at three decimal places against the baseline.

## Earlier results • December 30, 2026

For the adaptive resolution and sun shadow results, see [the measurement record](measurement.md). The comparison runs below predate that change.

The measurements below are from the previous vehicle lineup. See the [current garage tests](measurement.md) for the five-car build.

## How these results were measured

The machine has Intel Graphics Xe-LPG (0x7D67, driver 32.0.101.8991) and an RTX 5070 Laptop GPU. These runs used Intel WebGPU in headless Chrome 159.0.8154.113, a local production build, a 1920 × 1200 viewport, sunset, the 911 cockpit and working audio. The browser selected the Intel adapter without the discrete GPU launch switch. Each test waited for audio and another 3.2 seconds before collecting animation frame intervals. The driver script presses throttle and steering keys. Ticks are fixed at 120 Hz and the test takes input decisions on browser frames. Different browser schedules can produce different contacts. [The original route trace](intel/intel-before.csv) and [the optimized trace](intel/intel-sky.csv) show the actual inputs' effects.

Average FPS is 1,000 divided by mean browser frame interval. Percentiles are sorted intervals, in milliseconds. The threshold column counts the raw intervals strictly over 16.7 ms, including floating-point values that round to 16.7. This is browser cadence, which can differ from visible display presentation. Thermal state, other applications and GPU residency were uncontrolled. Compare multiple runs.

| Build and measurement | Seconds | FPS | Median | p95 | p99 | Max | >16.7 ms | Mean CPU submit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Original](intel/intel-before.json) | 30 | 64.7 | 16.6 | 29.2 | 33.4 | 54.2 | 39.5% | 4.54 |
| [Original repeat](intel/intel-before-r2.json) | 30 | 65.2 | 12.6 | 29.2 | 33.4 | 45.9 | 30.0% | 5.52 |
| [Optimized](intel/intel-sky.json) | 30 | 105.5 | 8.3 | 16.9 | 24.9 | 29.2 | 9.9% | 2.61 |
| [Optimized with car unloading](intel/intel-final.json) | 30 | 103.1 | 8.4 | 16.7 | 20.9 | 29.2 | 8.8% | 2.64 |
| [Through Breakwater Tunnel](intel/intel-sustained.json) | 100 | 111.5 | 8.3 | 16.8 | 20.9 | 33.4 | 6.4% | 2.60 |
| [Final build, sky last](intel/intel-drive.json) | 100 | 114.3 | 8.3 | 16.7 | 20.9 | 29.2 | 5.9% | 2.44 |
| [Native, original sky order](intel/intel-native.json) | 30 | 59.8 | 16.7 | 33.3 | 33.5 | 50.0 | 45.6% | 3.22 |
| [Native, sky last](intel/intel-dome-native.json) | 30 | 63.2 | 16.6 | 29.2 | 33.4 | 45.9 | 42.3% | 2.74 |
| [Native, final repeat](intel/intel-verified-native.json) | 30 | 62.6 | 16.6 | 29.2 | 33.4 | 45.9 | 41.5% | 3.12 |

The first six runs used the existing 1280 × 800 Performance target with 4× MSAA, half-float color and unchanged field of view. Native renders at device resolution, 1920 × 1200 in these runs, with the same compact 911 and forward lighting. High used temporal reconstruction, GTAO, SSR and motion blur during those tests. See the [current High measurements](measurement.md#high-preset-clarity). The [100-second trace](intel/intel-sustained.csv) ends at 3,118 m, past the 2,720 m tunnel exit. There were 12,001 simulation ticks, 11,156 browser frames and five detected impacts. The recorded 33.4 ms interval at 2,901 m occurred outside the tunnel. The [final 100-second repeat](intel/intel-drive.csv) took a different path through traffic and reached 2,664 m inside the tunnel after three impacts. It completed 12,001 ticks and 11,431 animation frames. No interval exceeded 29.2 ms and 669 exceeded 16.7 ms. A steady 60 FPS floor has not been established.

### Diagnostics and outliers

- An [18-second profile with asynchronous GPU timestamps](intel/intel-profile.json) yielded 1,948 GPU samples. GPU p50, p95 and p99 were 7.34, 9.76 and 12.85 ms. Browser p95 was 20.8 ms. These counters are disabled in ordinary play. Outstanding samples can span the warm-up boundary.
- The [original timestamp run](intel/intel-before-gpu.json) collapsed to 3.1 FPS. [An intermediate build](intel/intel-index.json) later dropped to 4.4 FPS without timestamps, in a period with roughly 1 GiB of free physical memory on the laptop. The [same build repeated](intel/intel-index-r2.json) at 93.7 FPS. Memory pressure is plausible. This was not an isolated experiment and the cause remains unproven. The final build needs a controlled low-memory test.
- Other development checkpoints were [camera culling](intel/intel-cull.json), [the first compact car](intel/intel-geometry.json), [opaque ordering and cached gauges](intel/intel-order.json) and [GPU block compression](intel/intel-blocks.json). The first compact car was rejected after checking the visor seam and clock. These different durations and configurations cannot isolate the cost of any single optimization.

## Memory and switching

[The allocation probe](../scripts/memory.mjs) wraps WebGPU texture and buffer creation in Playwright, counts the payload implied by size, layers, samples, format and mip levels, and subtracts explicitly destroyed resources. Depth24plus is counted at four bytes. The estimates exclude alignment, driver allocations, compositor surfaces, browser memory, decoded CPU images and automatic garbage collection. They describe API requests, not resident VRAM. The probe is separate from the timed runs.

| 911 Performance, drive started | Requested MiB |
| --- | ---: |
| [Original production build](intel/memory-before.json) | 724.74 |
| [Compact model and smaller working buffers](intel/memory-indexed.json) | 549.47 |
| [BC7 and BC4 textures](intel/memory-blocks.json) | 345.56 |
| [Direct sky panorama](intel/memory-sky.json) | 272.21 |

The last result was 62.4% below the original. Switching the 911 to Balanced, back to Performance, cycling through both other cars, then repeating the quality changes previously retained [536.16 MiB](intel/memory-cached.json). Disposing the parked model's device resources brought the [same final paused cockpit](intel/memory-parked.json) to 267.91 MiB. The initially visible menu exterior needs additional geometry and textures. Decoded CPU data stays cached so returning to a car avoids another network request. The full High post-processing chain has a separate lifetime.

## Visual checks

Open the local [interactive comparison](intel/compare.html) to drag a divider across North Quay, the rail crossing and the tunnel. Compare the [original cockpit](intel/cockpit-before.png) with the [optimized cockpit](intel/cockpit-sky.png). The [original counts](intel/views-before.json) and [final matched comparison](intel/views-final.json) cover the menu camera, all three driving cameras, the tunnel, a rail crossing and the loop seam. The FFmpeg SSIM range across ten 1280 × 800 images was 0.991201–0.997389. The [sky draw-order change](intel/views-dome.json) scored 1.000000 on all ten comparisons against that pass. SSIM measures still-image similarity. It cannot identify all detail losses, motion aliasing or distant mesh transitions. At 32 m the chase view went from 1,077,714 to 516,638 submitted triangles and from 260 to 232 draws. Chase excludes the periodic mirror pass.

![Optimized cockpit at North Quay](intel/cockpit-sky.png)

### Rendering decisions

- Camera frusta are evaluated separately for the mirror and primary pass. A conservative margin keeps visible spray and glows. A third traffic mesh level starts at a projected width of about 12 pixels. The mirror renders only the 576 × 136 rectangle used by the three mirrors within the former 768 × 192 projection. Its sampling density and refresh deadline are preserved. When possible the rear pass runs a little early between gauge updates.
- Static transforms are baked once. The opaque dashboard is drawn early. A guarded [index partition](../src/cabinRange.ts) retains triangles crossing the viewing cone and restores the whole body for wider glances and exterior cameras. Active instance ranges limit GPU writes. The [dashboard](../src/gauges.ts) packs the original texel density into half the area and caches its dial markings. CPU interpolation reuses traffic poses. Pass-by audio rejects distant actors before sorting.
- The Performance and Native 911 has 224,333 triangles versus 423,947. Close cockpit geometry is protected. Running gear, distant trim and some texture resolutions are simplified. The BC7 version uses 38.92 MB locally, versus 22.28 MB for the compact fallback and 38.38 MB for the full model. Native blocks reduce GPU memory at the cost of more local transfer than the compact fallback. The road retains 2K textures. Use `&blocks=off` to exercise the fallback. See [asset sources, licenses and rebuild steps](assets.md).
- The integrated path samples the HDR panorama directly, preserving the environment prefilter used by materials. The visible sky runs after the opaque world with depth testing. Relevant upstream code includes [Three.js r188 renderer options](https://github.com/mrdoob/three.js/blob/r188/src/renderers/common/Renderer.js#L139-L149), [sample count](https://github.com/mrdoob/three.js/blob/r188/src/renderers/common/Renderer.js#L380), [equirectangular coordinates](https://github.com/mrdoob/three.js/blob/r188/src/nodes/utils/EquirectUV.js#L6-L26), [background projection](https://github.com/mrdoob/three.js/blob/r188/src/renderers/common/Background.js#L89-L133), [glTF image loading](https://github.com/mrdoob/three.js/blob/r188/examples/jsm/loaders/GLTFLoader.js#L3347-L3396) and [WebGPU block format mapping](https://github.com/mrdoob/three.js/blob/r188/src/renderers/webgpu/utils/WebGPUTextureUtils.js#L1516-L1535).

## Gameplay capture

[The local Intel drive](../artifacts/Saltline-Intel.mp4) is a continuous real-time 911 pass. The test runner schedules driving inputs starting at tick 600 and triggers the camera key during the pass. No score, scripted vehicle motion or change to the physics solver is involved. A long encoder startup gap was trimmed before the controls begin. The capture reached 174.6 km/h with zero impact. The retained WebM segment contained 671 video packets with a maximum inter-frame gap of 40 ms. FFmpeg produced a 1280 × 800 H.264 file with a 60 fps timeline, 727 output video frames and AAC game audio. The export duplicates some source frames. Use the separate frame logs above for performance.

## Verification and remaining limits

The production build and 18 Node tests passed. The headless lap fixture completed just over 7,025 m with each car, no impacts and 484 distinct traffic IDs. These are simulation-only endurance runs. Browser checks covered both launchers, throttle, brakes, three cameras, side glances, reset, pause, model swaps, quality changes and sky changes. All 56 production files in the asset registry matched their hashes. The local image viewer was checked in Chrome with both camera selection and keyboard input.

The production JavaScript entry chunk is approximately 1.02 MB minified, including Three.js. Vite warns about its size. A future deployment should profile cold loading and network delivery. The local build keeps the shader code available for immediate quality changes. Intel laptop results cannot establish performance on older integrated devices.

## Repeat locally

Start the production preview on 4173 as described in the [README](../README.md). Run the following from another PowerShell terminal. The view comparison expects a local baseline captured with the older build. The PNGs in `artifacts/intel/before` are local to this workspace.

```powershell
$env:DEFAULT_GPU='1'
$env:CAR='911'
$env:QUALITY='low'
$env:SECONDS='100'
$env:TIMESTAMPS='0'
node scripts/bench.mjs
$env:QUALITY='native'
$env:SECONDS='30'
node scripts/bench.mjs
$env:SWAPS='1'
node scripts/memory.mjs repeat
node scripts/intel-views.mjs repeat before
node scripts/garage.mjs
node scripts/sky.mjs
node scripts/record.mjs
```

The original vehicles, cockpit conversion, traffic silhouettes and surface credits are listed in the [registry](../assets/registry.json). The 911 model is by [n.brizitskaya](https://sketchfab.com/3d-models/porsche-911-with-interior-877b1bc1739f4a2bb65d62fd7ffd9f75) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), with lighting, rigging, gauges, paint, texture encoding and geometry adapted for this drive.
