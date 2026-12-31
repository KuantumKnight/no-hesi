# Frame pacing and distant clarity

Compared with `7c07903`, the first production build after PR #13. [Timing and allocation data](frame-pacing.json) includes sample counts, adapter identity, CPU submission and GPU timestamps.

## Fixed resolution

Each row compares two 12-second drives in separate Chrome 159.0.8154.113 processes. The viewport was 1920 × 1200. The Intel Xe-LPG used Performance at its existing 1280 × 800 target. The RTX 5070 Laptop GPU used High at 1920 × 1200 with 4× MSAA. Render scale stayed at 1. The worker ran the winged M4 on seed 43. The dry drive started at 0 m and the storm at 13,715 m. Both used 18% throttle beginning at tick 360, in cockpit view with sound on. No contacts were observed.

Each cell gives the original value followed by the updated value. Frame times are animation callback intervals in milliseconds. The GPU column comes from separate timestamp runs to keep query overhead out of the main figures.

| Drive | FPS | p95 | p99 | Worst | Frames over 20 ms | Mean GPU ms |
|---|---:|---:|---:|---:|---:|---:|
| Intel dry | 76.2 → 81.4 | 24.9 → 20.8 | 25.1 → 25.0 | 41.7 → 29.2 | 77/914 → 66/976 | 12.279 → 11.583 |
| Intel storm | 54.3 → 65.7 | 33.2 → 20.8 | 37.5 → 29.2 | 41.7 → 33.3 | 255/652 → 67/788 | 15.893 → 13.282 |
| RTX dry | 132.2 → 123.5 | 12.5 → 12.5 | 12.6 → 12.6 | 70.8 → 17.6 | 5/1585 → 0/1480 | 6.812 → 7.099 |

The biggest gain came in the storm, where the share of intervals over 20 ms fell from 39.1% to 8.5%. The RTX run traded some throughput for better edge coverage and a shorter worst frame. The timestamp pass also recorded a higher GPU cost on High. Startup includes shader preparation and panel uploads. Time to the Drive button on High went from 15.8 to 17.9 seconds in this pair.

These are short, headless WebGPU runs on one Windows laptop. They measure callback cadence. Display scanout can differ. A 60 Hz budget is 16.67 ms. Both Intel tests missed that deadline on some frames. An earlier adaptive trial had two severe stalls of 404 and 942 ms that did not recur in these comparisons. Their cause remains unconfirmed. Higher display resolutions, other adapters, extended thermal load, browser memory pressure and the whole map need separate runs.

## What changed

- The presentation clock samples up to eight worker snapshots at the animation timestamp. The extra 3 ms of margin trades a small increase in visual latency for steadier motion. Vehicle dynamics, input sampling and authoritative traffic still run at 120 Hz. The renderer follows stable traffic IDs through forks and handles the loop seam.
- The garage prepares all 16 racer plates and the cutout warning sign shadow shader. An instrumented replay of the original contact route showed 256 × 256 texture creation near the 37.5 and 45.9 ms stalls at 429 and 570 m. The same replay ended at 587.39 m on both builds. Its worst frame fell to 29.3 ms and the longest CPU submission fell from 45.0 to 13.3 ms. The new trace logged no pipeline creation, shader module creation, texture creation or buffers above 256 KiB while driving. The trace covers the synchronous methods wrapped in `scripts/pacing.mjs`.
- Solid city boxes use a separate depth batch covering the moving sun frustum plus a 24 m guard. Parked cars retain off-camera shadow casters. Ultra preserves stable instance slots for motion vectors. Forest cells keep their original trees and fade distances while using smaller spatial bounds.
- Dry or distant pavement skips rain wave calculations. Wiper spray runs only within the area those droplets can reach. The cockpit map draws nearby segments and staggers uploads with the gauges. The render pass keeps the multisample data needed for wet lens refraction and discards unused samples on dry frames.

## Matched camera checks

The upper crop is the original. The lower crop uses the updated renderer. Both images are unscaled crops taken after timing. Traffic can move between captures.

At 340 m, lane paint integrates coverage over the pixel footprint. Overhead signs use a finer mip while the text is large enough to resolve. Trees and grass use alpha-to-coverage on multisampled views.

![High preset road and sign comparison](pacing-clarity.png)

At 32 m, the integrated GPU uses four rotated texture taps on the dashboard. The small ticks and curves break up less without building a mip pyramid on every upload. Small text is still limited by output resolution.

![Performance preset dial comparison](pacing-dials.png)

## Reproduction

Use a production build and run one browser at a time. The script starts a local Vite preview and checks the actual WebGPU adapter. On this hybrid laptop plain Chrome selects Intel and the high-performance switch selects NVIDIA. On a different computer select only a matching scenario. Run the same script against a saved baseline directory to compare builds.

```powershell
npm test
npm run build
$env:FIXED='1'
$env:CAPTURE='1'
node scripts/pacing.mjs dist local intel,storm,nvidia
$env:CAPTURE='0'
$env:TIMESTAMPS='1'
node scripts/pacing.mjs dist timing intel,storm,nvidia
$env:TRACE='1'
node scripts/pacing.mjs dist allocations intel-tape
```

The files go under `artifacts/`. The stress tape retains the old steering pulses. Its sampled impact count can change with frame cadence. For clean overtakes the recorder and `TAPE=1` bench now hold the first left input longer. Two simulation tests check the winged M4 and 911 for contact on every tick. The browser bench retains its zero-contact assertion.

Next, compare repeated alternating runs on High, isolate the foliage coverage cost, and test long adaptive drives across the city and alpine pass. Track loading time and stalls under memory pressure alongside FPS.

Implementation references include [Three.js material coverage](https://threejs.org/docs/pages/Material.html) and [render target storage](https://threejs.org/docs/pages/RenderTarget.html). In the installed r188 source, see `src/materials/nodes/NodeMaterial.js` lines 902–929, `src/renderers/webgpu/WebGPUBackend.js` lines 967–1020 and 3270–3310, and `src/nodes/accessors/TextureNode.js` lines 863–871.
