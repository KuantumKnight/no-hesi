# Measurement record

Captured 2026-12-30 on the project laptop. The target is consistent sub-16.7 ms frames. RTX results vary substantially between runs. Use the distribution and the long frames to judge playability.

## Brake lights and skid marks

`node scripts/lights.mjs` compared the left, center and right stop lamps on all three playable cars and seven traffic models. All ten passed at North Quay on Intel Performance and in Breakwater Tunnel on NVIDIA High (`HIGH=1`, `STATION=2290`). The Intel pass also compared each oncoming traffic car with brakes on and off. The front images were identical after blocking stray emission through gaps in the simplified bodies. High uses temporal jitter, so it skips the exact front image comparison.

With the lamp and skid changes, the [30-second Performance run](intel/lamps.json) on Intel Xe-LPG averaged 107.6 FPS at 1280 × 800 in headless Chrome. Median frame interval was 8.3 ms, p95 was 16.8 ms and p99 was 25.0 ms. The [drive trace](intel/lamps.csv) covers the 911 cockpit benchmark with audio and no GPU timestamps. This run preceded the final fix for light leaking through the front body. The handbrake slide was checked separately in chase view.

After the front lighting fix, a [23-second GPU profile](intel/lamps-gpu.json) averaged 71.6 FPS with a GPU median of 9.37 ms and p95 of 14.35 ms. A [30-second cockpit repeat](intel/lamps-repeat.json) without timestamp queries averaged 34.2 FPS with a 58.4 ms p95 frame interval. Steady 60 FPS remains unverified.

To check the variability, [four back-to-back chase runs](intel/lamps-chase.json) used the same 911 input tape, 1280 × 800 Intel Performance, a three-second warm-up and 12 seconds of timed driving. Starting with zero-based input 0, throttle was held through 704, the brake from 705 to 752, the handbrake from 975 to 1045 and left steering from 1001 to 1044. Throttle resumed at 1281. The prior build averaged 111.4 and 59.9 FPS on the first and fourth passes. The two intervening runs on this build averaged 100.5 and 77.2 FPS. This spread prevents attributing a precise performance cost to the effects.

## Integrated graphics

See [the Intel optimization report](integrated.md) for the current Performance build, including matched 911 runs, GPU allocation estimates, image comparisons and the sustained drive. For the Intel recording set `$env:DEFAULT_GPU='1'` and `$env:CAR='911'` before `npm run record`. The 19-second warm-up includes a paused encoder test followed by five seconds of real-time driving. The following entries describe earlier revisions.

## Imported 911 and expanded traffic

The [90-second 911 test](911-benchmark.json) used the player cockpit, seven traffic models, sunset and High in headless Chrome 159.0.8154.113 with NVIDIA WebGPU on the RTX 5070 Laptop GPU. The render target and viewport were both 1920 × 1200. The full [input run trace](911-benchmark.csv) includes three traffic contacts. This run preceded the cosmetic rear plate change.

| Frames | Mean FPS | Median | p95 | p99 | Maximum | Over 16.7 ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 15,558 | 172.86 | 4.2 ms | 12.5 ms | 16.6 ms | 37.5 ms | 80 |

These are browser frame intervals with GPU timestamps disabled. The visible display refresh, sustained performance and other browser configurations can differ. Navigation to the enabled drive button took 18.90 s on this run. The 38.38 MB 911 is fetched only on selection or direct navigation to `?car=911`. Reproduce from PowerShell with the production preview running on port 4173.

```powershell
$env:CAR='911'
$env:SECONDS='90'
$env:TIMESTAMPS='0'
npm run bench
```

A separate [30-second run with GPU timestamp queries](911-gpu.json) on the build with the rear plate averaged 105.1 FPS. Frame p95 was 12.6 ms and p99 was 16.6 ms. The longest interval was 20.9 ms. Seventeen of 3,153 frames exceeded 16.7 ms. GPU p50, p95 and p99 measured 3.47, 11.08 and 13.96 ms over 3,152 samples. The [route](911-gpu.csv) included one contact. Startup took 13.92 s. The different route duration and machine state preclude attributing the FPS difference to profiling alone. Reproduce with `$env:SECONDS='30'` and `$env:TIMESTAMPS='1'` before `npm run bench`.

## Earlier browser measurements

The timed runs below used the production build served on loopback in installed Chrome 159.0.8154.113, headless, via Playwright. The test requests an NVIDIA GPU via a separate process, checks the adapter, starts from the menu and waits for audio plus 3.2 seconds of warm-up. The input script accelerates and changes lane during the timed interval. It can make contact with traffic. The 90-second runs pass the tunnel exit. They cover roughly 2.8 km. The elapsed simulation time and input arrival vary slightly with frame scheduling.

| Run | Seconds | Mean FPS | Frame p95 | Frame p99 | Longest | Over 16.7 ms / frames |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Initial RTX, High](baseline.json) | 30 | 155.9 | 12.4 | 37.5 | 150.0 | 129 / 4,677 |
| [RTX, spatial batches and cockpit warm-up](through-tunnel.json) | 90 | 137.5 | 12.5 | 12.6 | 341.6 | 21 / 12,375 |
| [RTX, trusses and plates](portal.json) | 90 | 111.3 | 12.6 | 16.7 | 212.4 | 153 / 10,020 |
| [RTX, tunnel warm-up](variable.json) | 90 | 65.0 | 62.5 | 112.5 | 312.4 | 736 / 5,849 |
| [RTX, repeat with system samples](benchmark.json) | 90 | 83.8 | 41.6 | 95.7 | 350.1 | 586 / 7,538 |
| [RTX, no GPU timestamp queries](frames.json) | 90 | 164.1 | 8.4 | 12.5 | 20.9 | 13 / 14,767 |
| [Intel, High](intel-high.json) | 12 | 16.3 | 183.4 | 329.1 | 495.7 | 197 / 197 |
| [Intel, Performance](intel-low.json) | 14 | 65.0 | 25.0 | 95.8 | 312.3 | 222 / 911 |

All frame times are milliseconds. Mean FPS is 1,000 divided by mean requestAnimationFrame interval, a measure of browser frame cadence. It does not measure monitor presentation or input latency. Percentiles use the lower indexed sample of sorted intervals. The time spent submitting the frame to the renderer is a separate CPU-side measure. When enabled, Three.js GPUTimer measures the render passes, including any rear pass, using asynchronous GPU timestamps. Outstanding or unsupported queries can reduce the GPU sample count. The normal game does not issue timing queries.

The High canvas measured 1920×1200. The Performance canvas measured 1280×800. The RTX 5070 Laptop GPU reports Blackwell. Chrome selected Intel Xe-LPG by default on this hybrid system. The Windows launcher requests the discrete GPU in its own process. The renderer uses the initialized device to choose an initial preset, using the backend fields in [Three.js r188 WebGPUBackend.js, lines 90 and 294](https://github.com/mrdoob/three.js/blob/r188/src/renderers/webgpu/WebGPUBackend.js#L90-L294).

## Interpretation

The first run with the new rail truss showed a 212.4 ms hitch at 2,096 m. Warming the tunnel and rear-camera materials did not establish a consistent 60 FPS floor. In the instrumented repeat, stalls longer than 33.34 ms occurred between 2.41 and 55.83 seconds, away from the tunnel. The GPU time p95 was 9.11 ms, p99 was 43.25 ms, and CPU submission p99 was 12.5 ms. [NVIDIA system samples](power.csv) show changing core frequency and utilization across that period. Samples are one second apart, in local time UTC+05:30, and span startup and most of the run. They cannot assign a cause to individual frames. The displayed values are for the entire GPU. The [route trace](benchmark.csv) records simulation distance, lateral offset, km/h and gear.

With GPU timestamps off the [same scripted route](frames.csv) completed 10,801 simulation ticks with one detected contact and zero intervals longer than 33.34 ms. A single comparison does not isolate query overhead from other system activity. Repeat this configuration over a full lap, both in the foreground and after the machine has been under sustained load, before making a performance guarantee.

## Reproduction

Start the production preview, then in another terminal run the following. Omit the timestamp override to profile the GPU. The browser scripts accept `ORIGIN`. The benchmark also accepts `HEADED=1`, `DEFAULT_GPU=1`, and `QUALITY` set to `high`, `medium` or `low`.

```powershell
$env:SECONDS = '90'
node scripts/bench.mjs
$env:TIMESTAMPS = '0'
node scripts/bench.mjs
```

The single JavaScript entry bundle is about 1.0 MB minified, 281 kB gzipped. Vite warns about the chunk size. Initial loading includes parsing vehicle geometry, decoding the HDR panorama, generating districts and warming render passes. The uncompressed production tree is roughly 35 MB. No claim is made about remote startup time.

## Simulation

The [level test](dynamics.json) uses a fresh car on zero slope and curvature. A full throttle launch starts at rest. A separate full-brake test starts at exactly 100 km/h without driver reaction time. These are simulator measurements. Comparison with real vehicle telemetry remains outstanding.

| Car | Surface wetness | 0 to 100 km/h | 100 km/h to rest | Stopping distance |
| --- | ---: | ---: | ---: | ---: |
| Strata | 0 | 3.775 s | 2.717 s | 37.69 m |
| Strata | 0.8 | 4.183 s | 3.450 s | 47.65 m |
| Vela R | 0 | 4.058 s | 2.558 s | 35.69 m |
| Vela R | 0.8 | 5.258 s | 3.192 s | 44.04 m |
| 911 | 0 | 3.267 s | 2.600 s | 36.28 m |
| 911 | 0.8 | 3.742 s | 3.208 s | 44.49 m |

The [headless lap](lap.json) ran for 33,132 ticks or 276.10 simulated seconds with 484 unique traffic IDs. The test controller maintained a center-lane following gap. It crossed the seam after passing through the tunnel, logged 7,025.46 m, reached 109.67 km/h and registered no impact. Run `node scripts/lap.mjs` for the CSV and JSON report. This controller is used only for the test. Repeat with the environment variable `MODEL` set to 1 or 2. Both [Vela R](lap-1.json) and [911](lap-2.json) ran for 33,120 ticks and completed the 7 km circuit including the tunnel with no contact. The headless controller holds a following gap. The browser benchmark uses a separate timed keyboard script.

## Capture and regression checks

`npm run record` uses Chrome MediaRecorder and the final Web Audio mix. Install FFmpeg and ffprobe for recording and image comparison. The standard recorder discards four seconds of encoder lead-in and exports `artifacts/No-Hesi.mp4` with a constant 60 fps timeline. Source frame cadence varies. An earlier 1440×900 Strata run used live controls, peaked at 154.9 km/h and registered zero impact. There were 696 source frames after lead-in, with a longest source gap of 139 ms. The MP4 has 727 video frames, 12.12 s of video and 12.23 s of audio. FFmpeg volume detection reported −19.4 dB mean and −4.4 dB peak. Audio level is a signal check only.

For the 911, set `$env:CAR='911'` before `npm run record`. The 1440 × 900 [local recording](../artifacts/Saltline-911.mp4) uses the production driver, scripted key presses and original game mix. The first pass on the sedan's timings made contact. Revised steering windows produced a clean pass peaking at 174.34 km/h. There were 573 source frames after lead-in, with a longest gap of 113 ms. The MP4 contains 727 H.264 frames over 12.12 s and 12.18 s of AAC audio. Mean level was −18.0 dB and peak was −4.6 dB. A 60 fps export can contain repeated frames.

After the three new traffic imports, the 0, 555 and 2,360 m checks returned 0.971056, 0.966612 and 0.979617 against the original baseline images. The sky test switched environments on the menu and while paused. It observed one request for the overcast HDR across two selections. The car check covered the two selectable alternatives, throttle, reset, all three cameras and a switch back to Strata.

`node scripts/locations.mjs` uses paused presentation copies with nearby traffic shifted to each test point. It captures thirteen views and compares three fixed baselines with FFmpeg SSIM. A value below 0.94 flags a change for manual review. The threshold is a regression guard. It cannot measure photorealism. The separate driving script checks controls, audio state, pause, reset, quality switching and rendering without moving the camera to test locations.
