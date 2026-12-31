# Measurement record

The [photographic study and performance check](photographic-references.md#performance-check) covers the updated architecture, street lighting, scenery, vehicle finishes and their cost on both adapters.

[Meridian Coast road network](meridian-network.md#downtown-avenue-measurements) covers the Downtown Avenue runs on both adapters, the resolution changes during each drive and the limits of this sample.

[Frame pacing, distant clarity and integrated GPU results](frame-pacing.md) covers the traffic update, matched production runs, camera comparisons and remaining limits.

The current build uses MSAA on High and temporal upscaling on Ultra. Older entries describe their respective branches at the time of measurement.

## Road tessellation, motion blur and FPS

Tests ran on 2026-12-31 using headless Chrome 159, WebGPU, the Winged M4 and a 12-second cockpit replay. Two runs per version used the same tick-indexed inputs, reversing the order on the second pass. Ultra also had a third pair after the memory change below. FPS is the mean across each set of runs. Each p95 frame interval is in milliseconds. The baseline is `0df8ac7`. The updated version used Auto blur. Each test finished without impacts or browser errors. [Individual runs and GPU timing samples](motion-bench.json) include the resolution range during measurement.

| GPU and preset | Output | FPS before → after | p95 before → after |
| --- | ---: | ---: | ---: |
| RTX 5070 Laptop High | 2560 × 1400 | 101.7 → 106.8 | 16.7, 12.6 → 12.6, 13.4 |
| RTX 5070 Laptop Ultra | 2737 × 1497 | 78.8 → 76.2 | 16.7, 16.7, 20.8 → 20.8, 16.7, 16.7 |
| Intel Xe-LPG Performance | Adaptive | 72.0 → 74.6 | 29.1, 20.8 → 25.0, 20.9 |
| Intel Xe-LPG Native | 1920 × 1200 | 47.6 → 50.1 | 37.5, 33.3 → 33.4, 33.4 |

High, Native and Ultra stayed at full scale during the measured windows. Performance used the existing controller at a 1920 × 1200 viewport. The old build rendered between 960 × 600 and 1280 × 800 across the runs. The updated build rendered between 1200 × 750 and 1280 × 800. This makes Performance a check of the adaptive experience. Only the other rows match pixel counts.

The small differences between versions overlap the variation between runs on High and Native. A separate pair of instrumented runs measured mean GPU time of 7.93 → 8.62 ms on High and 20.21 → 19.80 ms on Native. High now applies Subtle blur by default. Ultra lost FPS in the first two pairs and gained in the third (74.6 → 77.2 FPS). These observations are too short to promise a stable frame rate or attribute the differences to any one change.

### Geometry and image checks

Across the generated road, divider, rail and snowbank meshes, triangle totals went from 937,630 to 665,730 with every section near, or 384,916 with every section distant. Actual drives mix both levels. Vertex and index arrays went from 33.13 to 18.96 MiB including both index ranges. The counts exclude tunnel liners, retaining walls, props and the rest of the world. Grass vertex slots fell from 558,800 to 448,256 on the dedicated GPU and from 28,800 to 23,808 on Intel. The new static coordinates consume about 367 and 23 KiB respectively. Only cells outside the full fade circle were removed.

Seven matched High views covered stations 32, 5290, 6220, 17810, 21940, 25600 and 29065. Inspection caught an uneven rail at 29065. The road tests now check its grade and every fork join. The [198 km/h comparison](motion-comparison.jpg) shows Off above Strong. At 1600 × 900 on High, over 16,000 roadside pixels changed by more than 12 summed RGB levels in a 310 × 130 crop. None crossed that threshold in the 248 × 98 instrument crop. Ultra has temporal jitter, with mean absolute instrument differences under 1.5 levels per channel. The FPS display matched the independently collected browser frame intervals on both adapters. The checks also cover pause, saved settings, disabling speed effects and rain.

### Ultra memory and reproduction

After the first two runs, removing the unused depth attachment from the HDR color composite reduced requested GPU resources from 1015.35 to 999.72 MiB at fixed resolution. The only changed allocation was one 2737 × 1497 depth32float texture, 15.63 MiB. Three Native → Ultra cycles returned to 935.88 → 999.84 MiB every time. This counts resource requests minus explicit disposals. Driver overhead and physical VRAM residency are outside the measurement.

On the final build, two separate instrumented Ultra replays at 2737 × 1497 with fixed resolution both averaged 74.4 FPS. Mean GPU time was 13.01 ms with blur Off and 12.98 ms with Natural. Both p95 frame intervals were 16.8 ms. This pair did not resolve a measurable difference between the settings. Repeat with `FIXED=1`, `TIMESTAMPS=1` and `BLUR=off` or `BLUR=natural`.

Run `node scripts/bench.mjs` against a production preview with `CAR=wing`, `TAPE=1`, `TIMESTAMPS=0`, `WIDTH=2560`, `HEIGHT=1400` and `QUALITY=high` or `ultra`. For Intel set `DEFAULT_GPU=1`, `WIDTH=1920`, `HEIGHT=1200` and `QUALITY=low` or `native`. For GPU timing use `TIMESTAMPS=1` separately. For memory run `node scripts/memory.mjs ultra` with `QUALITY=ultra`, `FLAGS=&resolution=fixed` and `SWAPS=1`. Run `node scripts/motion.mjs` once per GPU to repeat the image and settings checks.

## Meridian Coast rendering, 2026-12-31

The same 12-second 911 cockpit replay ran twice on each production build, with the order reversed on the second pass. Chrome used a 1600 × 900 viewport on the project laptop. Adaptive resolution was off. Each row compares the same internal resolution, tree density, traffic, shadow map and mirror settings. FPS and GPU time are means of the two runs. The last column shows both 95th-percentile frame intervals in milliseconds.

| GPU and preset | Render size | FPS before → after | GPU ms before → after | p95 before → after |
| --- | ---: | ---: | ---: | ---: |
| RTX 5070 Laptop High | 1600 × 900 | 65.9 → 82.6 | 12.71 → 10.31 | 20.8, 20.8 → 16.7, 16.7 |
| RTX 5070 Laptop Ultra | 2000 × 1125 | 69.4 → 78.7 | 14.07 → 12.00 | 16.8, 20.7 → 20.8, 16.7 |
| Intel Performance | 1349 × 759 | 59.2 → 82.3 | 15.69 → 11.37 | 29.1, 29.2 → 16.7, 20.8 |

High dropped from 141 to 38 frames over 20 ms across the two runs. Intel dropped from 371 to 95, with no frames above 33.34 ms compared with 24 previously. Ultra varied from 72.9 to 84.4 FPS after the changes. It had 101 frames over 20 ms compared with 79 previously, so its average gain did not consistently improve frame pacing.

A separate 210-frame moving cockpit sample averaged 361 → 256 draw calls and 3.34 → 1.63 million triangles per frame. The renderer now batches plants by view and simplifies distant rocks and terrain. Nine of ten matched High screenshots scored above 0.995 SSIM. The alpine view scored 0.966 with moving snow and small changes to the distant ridge. The Intel allocation check at 1920 × 1200 measured 561.66 → 558.72 MiB in requested buffers and textures.

To repeat, run `node scripts/bench.mjs` against each production preview with `ORIGIN` set to its URL, `WIDTH=1600`, `HEIGHT=900`, `CAR=911`, `FIXED=1` and `TAPE=1`. Set `QUALITY` to `high`, `ultra` or `low`, with `DEFAULT_GPU=1` only for Intel. Save the JSON output from each run separately.

After the paired runs, a separate High replay on Rocha Summit (`start=6220&route=1`) exposed a hitch near 6443 m. The houses first appeared in the mirror there. Compiling their shaders and the chevrons during loading removed this hitch in the repeat test. The original build averaged 96.4 FPS with a 145.8 ms worst frame. The optimized build before preloading peaked at 120.8 ms. The final build averaged 115.9 FPS with a 16.7 ms worst frame. The garage became ready in 13.0 s on that run, versus 12.4 s on the original.

Measurements from the project laptop on 2026-12-30 and 2026-12-31. The target is consistent sub-16.7 ms frames. RTX results vary substantially between runs. Use the distribution and the long frames to judge playability.

## Rear license plates · 2026-12-31

The [custom plates](plates.png) and [traffic comparison](traffic-plates.jpg) are crops from High at 1920 × 1080. The plate checks switch through five garage cars and 11 traffic bodies at both High and Performance. They verify the visible custom mesh or traffic texture slot, capture the two silver plates and two traffic examples in the tunnel, and exercise the garage shortcut. The driving check also verifies a frozen simulation tick and the original camera on release from pause. The separate tunnel brake check compares left, middle and right lamp pixels for all 16 models.

The [two frame-time samples](plate-bench.json) use the Winged M4 in cockpit view with the same 12-second input sequence on the production preview. Both ran in headless Chrome 159.0.8154.113 without GPU timestamp queries. Times are in milliseconds. The scene column gives the final drawing buffer size. Each run completed with zero contacts and zero browser errors.

| Adapter and preset | Viewport | Scene | Mean FPS | p95 | p99 | Worst | Over 16.7 ms |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| RTX 5070 Laptop, High | 2560 × 1400 | 2560 × 1400 | 188.4 | 8.4 | 8.4 | 75.0 | 6 / 2259 |
| Intel, Performance | 1920 × 1200 | 1280 × 800 | 122.1 | 12.6 | 20.9 | 66.5 | 42 / 1465 |

These short drives measure the whole game. They do not isolate the cost of a plate or measure the parked close-up. To repeat, set `CAR=wing`, `TAPE=1`, `TIMESTAMPS=0`, `WIDTH` and `HEIGHT` as above, then run `npm run bench`. Use `QUALITY=high` for the RTX and `DEFAULT_GPU=1` with `QUALITY=low` for Intel.

## High preset clarity

The [moving cockpit comparison](high-clarity.png) shows the previous High setting above the current one. These are unscaled crops from two drives at 2560 × 1400 in the Winged M4, taken at slightly different positions. Look at the North Quay lettering, crane cables, van plate and tire edges. A separate paused comparison with an identical pose confirmed that High and Native now resolve the sign at the same size. The new High setting uses 4× MSAA and retains ambient occlusion and wet pavement reflections.

The [run summaries](clarity.json) cover the same 12 seconds of scripted inputs on the production preview in headless Chrome 159.0.8154.113. The table reports frame intervals in milliseconds. The two profiled rows also collected GPU timestamps. All five runs completed without impacts or browser errors.

| Adapter and preset | Scene pixels | Mean FPS | p95 | p99 | Worst | Frames over 16.7 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| RTX 5070 Laptop, High | 2560 × 1400 | 148.7 | 8.4 | 12.5 | 45.7 | 1 |
| RTX 5070 Laptop, High repeat | 2560 × 1400 | 171.1 | 8.4 | 8.5 | 45.8 | 1 |
| RTX 5070 Laptop, High profiled | 2560 × 1400 | 138.0 | 8.6 | 12.5 | 45.8 | 3 |
| Intel Xe-LPG, High profiled | 1280 × 800 | 62.6 | 25.0 | 29.2 | 37.5 | 317 |
| Intel Xe-LPG, Performance | 1280 × 800 | 91.0 | 16.8 | 25.0 | 33.4 | 77 |

GPU time averaged 7.1 ms on the RTX, with a 10.2 ms p95. The effect buffers finished at 1280 × 700. Intel High averaged 15.5 ms of GPU time with a 19.7 ms p95. It reduced both effects to 480 × 300 and retained the full scene. Performance used a 1920 × 1200 viewport with its usual pixel budget. Intel still missed the 60 FPS target on individual frames.

A separate allocation check stepped from High to Native and back three times at 2560 × 1400. High initially requested 690.42 MiB of buffers and textures. Returning to High retained 881.91 MiB before releasing the forward renderer’s unused framebuffer. After that change, each return measured 690.50 MiB. Native measured 589.51 MiB every time. These figures track allocations minus explicit destruction and exclude driver overhead. The automated check after driving measured 690.71 MiB on each return to High, with one full-size multisampled HDR buffer. Repeat it with `HIGH=1` and `SWAPS=1` using `node scripts/memory.mjs clarity`.

The lighting check also covered 2559 × 1402 with 1280 × 701 effect buffers and 2560 × 1400 with the effects reduced to 960 × 525. The tunnel view at 2360 m produced identical pixels with and without the directional shadow map. The tunnel lamp check switched through all 11 traffic cars and five playable cars. It caught an invalid attachment load when rendering the RX-8 and Supra. Retaining the multisampled color for their transmissive materials fixed the problem.

Earlier tuning runs in the same file include a 1116.4 ms Intel Performance stall with no corresponding long task. The repeat peaked at 41.6 ms. An earlier RTX High run averaged 116.9 FPS with a 25 ms p95. Short, headless runs cannot establish sustained display pacing. Results below this section predate this version of High.

To repeat, run `node scripts/bench.mjs` with `CAR=wing`, `TAPE=1`, `QUALITY=high`, `WIDTH=2560`, `HEIGHT=1400` and `TIMESTAMPS=0`. Use `TIMESTAMPS=1` for GPU profiling. For the integrated GPU set `DEFAULT_GPU=1` and use 1280 × 800 on High or 1920 × 1200 on `QUALITY=low`. Check the adapter in the resulting file.

## Earlier measurements

## Steering, traffic and scoring

Steering now favors immediate response over road-car realism. Tires grip 32% better sideways than along the tread, and two assists start the car rotating and moving sideways while the tires load up. Acceleration and braking are unchanged. The Winged M4 at 150 km/h, 175% sensitivity, wetness 0.55 and quarter throttle, holding a key:

| | Previous build | Current |
| --- | ---: | ---: |
| Turn rate reaches 63% | 175 ms | 83 ms |
| Sideways movement after 0.3 s | 0.04 m | 0.26 m |
| Time to move 3.5 m | 1.37 s | 0.92 s |

Traffic was measured with a scripted driver who weaves at up to 180 km/h, for one minute on each of four seeds. The driver is a consistent yardstick, not a person.

| | Previous build | New steering only | Steering and traffic |
| --- | ---: | ---: | ---: |
| Average speed | 126 km/h | 134 km/h | 164 km/h |
| Time held up below 137 km/h | 57% | 53% | 9% |
| Passes per minute | 19 | 24 | 41 |

Drivers ahead move over while there is still room, stay put once the player is close, and open a gap when three run abreast. Close-pass scoring reads published frames only and never affects the simulation. The benchmark input tape was retimed again, so compare its runs only with others from this build onward. The handling tables below describe earlier builds.

## Car feel and draw calls

Rear-drive launches were limited by a single friction circle, holding the M4 Competition at 5.8 m/s² on full boost. Driven tires now have a wider longitudinal limit under power, tuned per car. Dry 0 to 100 km/h fell from 5.08 to 4.13 s in the Competition, 4.58 to 3.63 s in the Supra and 5.12 to 4.93 s in the RX-8. The all-wheel-drive cars are unchanged. These are tuning targets and have not been checked against vehicle telemetry. Engine braking now follows engine speed and gear, cornering force builds over a rolling distance, and roll stiffness and downforce balance differ by car.

Alternating five-second runs used the same 911 input tape at fixed resolution. Free memory was between 0.9 and 1.5 GB, so frame rates varied widely between runs. Draw counts are the reliable comparison.

| Per frame | Before | After |
| --- | ---: | ---: |
| Draw calls, RTX High | 323 | 248 |
| Draw calls, Intel Performance | 267 | 221 |
| CPU submission, RTX High, one pair | 10.5 ms | 9.1 ms |

Intel frame pacing did not measurably improve: p95 stayed at about 21 ms. Frames that upload the dashboard are the slowest there. The navigation map now redraws at half the dial rate. Two shaders used to compile during driving on High, with frames of up to 96 ms. They now compile while loading, and the same check peaked at 13 ms.

Production car models are packed without loss, from 184.0 to 110.2 MB. Each packed vertex buffer and texture is decoded and compared with its source during the build.

## Steering and racing traffic

The [handling measurements](handling.json) compare the new controls and traffic against revision `5755127`. Reproduce the simulation with `node scripts/steering.mjs` and `node scripts/traffic.mjs`. The [Aventador pass](racer-pass.jpg) is a replayed frame from a seed 43 coast at tick 3672. Run `node scripts/handling.mjs` against the production preview to capture the pass and exercise live keyboard, simulated gamepad, reversal and release in Chrome.

### Steering

**Lane change sensitivity** now defaults to 175% for new players. The limit on requested lateral acceleration rises above 100% while the driver steers. The original limit still applies on release. The following distances are for the Winged M4 coasting from 150 km/h on a straight at wetness 0.55, measured 288 ticks after releasing the key.

| Key press | Original 100% | Previous maximum 150% | New default 175% | New maximum 250% |
| --- | ---: | ---: | ---: | ---: |
| 24 ticks (0.2 s) | 0.95 m | 1.37 m | 1.83 m | 2.78 m |
| 48 ticks (0.4 s) | 2.06 m | 3.04 m | 3.56 m | 4.45 m |

Distance varies with speed and grip. The earlier comparisons below use the original 100% setting, also used for input tapes without a sensitivity value.

Each car coasts from 85, 150 and 220 km/h on a flat straight at wetness 0.55. A full right key press lasts 80 ticks at 120 Hz, followed by 288 ticks of neutral. Final lateral movement ranged from 3.60 to 3.81 m across the 15 cases. A separate trial holds half right stick for three seconds.

| Winged M4 starting at 150 km/h | Previous | Current |
| --- | ---: | ---: |
| Lateral movement at key release | 0.39 m | 0.47 m |
| Lateral movement 2.4 s later | 3.42 m | 3.68 m |
| Largest one-tick change in steering wheel velocity | 357.4 °/s | 68.8 °/s |
| Yaw rate after holding half stick | 0.025 °/s | 3.13 °/s |

All 64 automated tests passed. The Chrome route check captured 13 views. The three reference comparisons scored 0.990, 0.961 and 0.998 against the unchanged 0.94 threshold. The scripted test driver also completed a 7.025 km lap with each car without player impact. These traces measure the response to repeatable inputs. Physical gamepad feel still needs a hands-on check.

### Race pace

The high-speed group now contains 16 of the 480 cars, eight per direction. Each racer has a 35% higher cruise target than the equivalent previous slot. From 79.2 km/h on an empty road, the first E46 reached 232.1 km/h after 15 seconds, up from 172.0 km/h. The first commuter reached 130.1 km/h in both runs.

In the full loop, both directions were sampled at 4 Hz over 90 seconds per seed with no player input. The seven layouts used seeds 43 (the playable drive), 1, 19, 73, 81, 112 and 124. The original traffic and the new traffic used the same seeds.

| Measure | Previous | Current |
| --- | ---: | ---: |
| Mean racer speed on the playable drive | 126.6 km/h | 176.9 km/h (+39.7%) |
| Mean racer speed across all seven layouts | 125.8 km/h | 166.0 km/h (+32.0%) |
| Lane changes per racer per minute | 1.31 | 2.27 |
| Passes per racer per minute | 18.79 | 42.92 |

The mean speed increase per layout ranged from 29.5% to 39.7%. A pass counts when a racer moves ahead of another car on the same carriageway with lateral clearance, including passes without changing lanes. The sampled length and width checks found no racer overlaps with other NPCs in the new runs. Sampling can miss brief contacts and does not account for vehicle rotation.

With the first set of passing rules, the same 35% increase in cruise target yielded only 27.5% more speed in traffic. Raising cruise targets to 40% above baseline still left racers in queues and produced seven overlap samples. The final calibration keeps the 35% target, looks farther ahead and gives ordinary traffic more time to yield.

### Frame timing

Headless Chrome 159, WebGPU, scripted 911 input, 12 seconds per adapter. Both runs finished with zero player impacts and no browser errors. These are frame intervals at the browser, with no GPU timestamp queries.

| Profile | Output | Average FPS | p95 | p99 | Longest |
| --- | ---: | ---: | ---: | ---: | ---: |
| Intel Graphics, Performance | 1280 × 800 | 94.0 | 20.8 ms | 20.9 ms | 29.2 ms |
| RTX 5070 Laptop, High | 1920 × 1200 | 101.8 | 12.6 ms | 12.7 ms | 20.8 ms |

Both profiles held full scale. Intel exceeded the 16.7 ms frame budget at the 95th percentile. High stayed within budget through the 99th percentile with occasional longer frames. Compare profiles on their own terms since the two resolutions and effects differ. These short captures cannot establish sustained performance.

The separate [local video](../artifacts/No-Hesi-911.mp4) captures 12.12 seconds at 1440 × 900 with sound, a peak of 176.8 km/h and zero player impacts. Its 60 FPS timeline repeats frames from 470 source frames, with a longest source gap of 70 ms. The capture is for visual inspection. Use the runs above for timing.

## Adaptive resolution, frame pacing and daylight

The following captures and timing runs predate the steering and traffic changes.

The [run summaries](lighting-performance.json) cover the Porsche 911 cockpit in headless Chrome 159.0.8154.113 at 1920 × 1200, with WebGPU, live audio, sunset and moving shadows. Timing uses browser frame intervals. The display's physical presentation interval can differ. The average is 1,000 divided by the mean interval in milliseconds. The 95th and 99th percentiles describe the slower end of the frame distribution.

### Normal driving

These runs used 30 seconds of keyboard input following 3.2 seconds of warm-up. Both runs stayed at full preset resolution. There were two contacts in each run. The view measured GPU work periodically in the background. The browser reported no main-thread long tasks in the timed windows.

| GPU and preset | Scene | FPS | Median ms | p95 ms | p99 ms | Max ms | Over 20 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Intel Xe-LPG Performance | 1280 × 800 | 88.7 | 12.4 | 20.8 | 24.9 | 33.4 | 157 / 2662 |
| RTX 5070 Laptop High | 1920 × 1200 | 97.1 | 8.4 | 12.6 | 16.6 | 45.8 | 3 / 2913 |

The Intel run had 480 mirror refreshes, only two coinciding with a gauge upload. The 18-second pre-change drive had 44 overlaps among 292 mirror refreshes. Its Intel p99 was 29.1 ms, and it averaged 83.9 FPS. The prior RTX run averaged 106.4 FPS with a 12.5 ms p95. Their duration, driver path and contact counts differed from the current runs. These figures provide context for the cost of the extra lighting work. The remaining Intel slow frames rule out a locked 60 FPS claim.

GPU timings came from **separate 12-second runs** with per-frame timestamp queries. Intel GPU p50 / p95 were 9.83 / 12.98 ms, with an 82.90 ms GPU maximum and a 104.5 ms browser frame. RTX GPU p50 / p95 were 10.29 / 13.96 ms with a 17.04 ms GPU maximum, but the longest browser frame was 395.8 ms. Neither long browser gap repeated in the 30-second runs. The data do not establish a cause.

### Repeatable stress test

The comparison runs used the [same 911 input tape](../scripts/drive-inputs.mjs) beginning at simulation tick 600, with the camera held in the cockpit. The measurement ends on the frame that reaches tick 2040. The actual first and last observed ticks are in the JSON. The controller can react during the five seconds before measurement. Each row is one run on Intel. Changes are relative to the preset's pixel budget. The High output remains 1920 × 1200.

| Preset | Mode | Final scene | FPS | Median ms | p95 ms | p99 ms | Max ms | Over 20 ms |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Balanced | Fixed | 1600 × 1000 | 64.8 | 16.6 | 25.0 | 29.2 | 33.4 | 107 / 778 |
| Balanced | Adaptive | 1500 × 938 | 68.7 | 12.6 | 24.9 | 29.2 | 41.6 | 74 / 824 |
| High | Fixed | 1920 × 1200 | 31.2 | 33.3 | 37.5 | 37.5 | 37.6 | 373 / 374 |
| High | Adaptive | 1440 × 900 | 42.4 | 25.0 | 29.2 | 29.4 | 41.6 | 457 / 509 |
| Performance | Adaptive, sun shadows off | 1280 × 800 | 94.2 | 8.4 | 20.8 | 20.9 | 29.2 | 100 / 1129 |
| Performance | Adaptive | 1280 × 800 | 87.1 | 12.4 | 20.8 | 25.0 | 37.6 | 84 / 1044 |

The Balanced run stepped down one level, retried full resolution, then returned to 93.75%. Frames over 20 ms fell from 13.8% to 9.0%, while p95 changed little. High on Intel reached the 75% floor during warm-up. That reduced p95 by 8.3 ms, but the full postprocessing stack still exceeded the 60 Hz budget. Keep Performance as the Intel default. In that preset the enabled depth pass cost about 0.86 ms in mean browser frame interval in this pair. It kept the same p95. The off run counted zero new sun passes and the on run counted 1,042. The toggle retains the visibility shader and depth allocation. Run-to-run variation and browser scheduling contribute to all these deltas.

### Visual checks and reproduction

The [before and after capture](lighting-comparison.jpg) shows the North Quay rail crossing at 555 m. The lower frame includes the truss, railing and road shadows. Reviewing all 13 locations revealed a brighter sun stripe at the start and the new shadows at the crossing. Similarity with the previous images was 0.93956 at the start, 0.938816 at the crossing and 0.941758 in the tunnel. After reviewing these differences, the new captures replaced the three references. All three repeated at SSIM 1.0 with the original 0.94 acceptance threshold.

The lighting check captured eight stationary cameras with the sun map enabled and disabled. On Performance the enclosed road produced identical pixels. At the time, temporal jitter on High changed pixels even in a parked view. Both paths checked for one real depth pass per newly selected outdoor view across twelve parked frames, zero in the tunnel and zero while disabled. The script also inspected actual input and history sizes at 100%, 93.75%, 87.5%, 81.25%, 75% and back to 100%. In High at the floor the color and scene buffers were 960 × 600 with 1280 × 800 history and output. Brake lamp comparisons covered all 16 models on Intel.

Run `npm run build` and `npm run preview -- --port 4173` first. In a second PowerShell session, set `$env:CAR='911'`, `$env:TIMESTAMPS='0'` and `$env:SECONDS='30'`. Set `$env:DEFAULT_GPU='1'` and `$env:QUALITY='low'` for Intel Performance or use `'0'` and `'high'` for NVIDIA High, then run `npm run bench`. The test fails if the selected high-performance browser does not use NVIDIA on this workstation. Check the recorded adapter when using the default GPU. Set `$env:TAPE='1'` for the 12-second comparison and run once with `$env:FIXED='1'` and once with `$env:FIXED='0'`. Use `$env:SHADOWS='0'` to disable the sun pass. Full GPU timing uses `$env:TIMESTAMPS='1'`. Change the preset with `QUALITY` and use `medium` for Balanced.

Run `node scripts/lighting.mjs` on the default adapter and repeat with `$env:HIGH='1'` for High. Use `$env:ORIGIN='http://127.0.0.1:4173'` with `node scripts/locations.mjs` and `node scripts/check.mjs` to check the production build. The latter covers camera modes, Native, fixed and adaptive switching, shadow toggling, reset, pause and resume. The original lighting recording uses a fixed buffer and the same steering inputs. The final 12.13-second video reached 176.9 km/h with zero contacts. Its 60 FPS encode repeats some of the 473 source frames. The longest source frame gap was 59 ms. All 39 automated tests passed.

## Five-car garage and 11 traffic models

The [measurement data](fleet-performance.json) covers the local production build in headless Chrome 159.0.8154.113. The timed runs used the cockpit, sunset, live audio and a 1920 × 1200 viewport. Performance rendered at 1280 × 800 on Intel Xe-LPG. High rendered at 1920 × 1200 on the RTX 5070 Laptop GPU. The following 20-second tests omit GPU timestamps. Frame intervals are in ms. Scripted steering and throttle produced three to four contacts per run.

| Car | Preset | Frames | Avg FPS | p50 | p95 | p99 | Max | Frames over 16.7 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Porsche 911 | Intel Performance | 1751 | 87.5 | 12.4 | 20.9 | 25.0 | 37.5 | 316 |
| M4 Winged | Intel Performance | 1938 | 96.9 | 8.4 | 20.8 | 25.0 | 41.6 | 269 |
| Porsche 911 | RTX High | 2155 | 107.7 | 8.4 | 12.5 | 12.6 | 50.0 | 8 |
| M4 Winged | RTX High | 2429 | 121.4 | 8.3 | 12.5 | 12.6 | 41.7 | 3 |
| 911 with cargo markings | Intel Performance | 1844 | 92.1 | 8.4 | 20.8 | 25.0 | 37.5 | 304 |
| 911 with cargo markings | RTX High | 2183 | 109.1 | 8.4 | 12.5 | 12.6 | 41.6 | 9 |

The final two rows repeated the 911 test after adding markings to commercial traffic. Both runs included four contacts. The garage test separately checked paint choices, changes of car, throttle, reset, three views and resume on all five cars on Intel. Brake checks passed on all 16 cars at North Quay on Intel Performance and again at 2,290 m on NVIDIA High. On Intel, applying the brakes left the forward views of all 11 NPC models unchanged.

A separate 17-second Intel 911 run with WebGPU timestamps measured 9.6 ms median GPU time and 13.9 ms at p95. Browser intervals also include scheduling and CPU work. The 911's two Intel runs before sharing transforms averaged 39.2 and 46.0 FPS. A further run with shared transforms averaged 69.4 FPS. After skipping redundant paint and light uploads, the first run without timestamp queries averaged 87.5 FPS. These runs are sensitive to load, scheduling and the resulting driving path. They do not establish a causal FPS gain or a sustained 60 FPS floor.

The repeatable comparison is in GPU queue traffic. At 0, 555 and 2,360 m, the same paused chase poses ran for 12 frames each after warmup. Across 36 frames, vertex buffer writes fell from 3,516 to 2,292 when matrices were shared, then to 1,068 when repeated colors and saturated lamp states were skipped. Bytes written fell from 814,848 to 612,384. Repeating with the cargo markings used 629,664 bytes with the same 1,068 writes. This measures the whole scene with stationary cars. Moving cars change their light and color data more frequently. A separate camera check matched the reviewed opening, rail bridge and tunnel images at SSIM 1.0 after both optimizations.

The Intel allocation test switched through all five cars. The 911 returned to 273.38 MiB of requested GPU resource payload at Performance after both visits to Balanced. The corresponding Balanced figure was 599.01 MiB. The figures exclude driver overhead and decoded data in JavaScript memory.

### Reproduce the garage checks

Start the production preview on port 4173. Set `CAR` to `911` or `wing`, `SECONDS=20` and `TIMESTAMPS=0`. Use `DEFAULT_GPU=1` and `QUALITY=low` on Intel, or `DEFAULT_GPU=0` and `QUALITY=high` for NVIDIA. Run `node scripts/bench.mjs`. For buffer counters set `UPLOADS=1` and `SWAPS=1` and run `node scripts/memory.mjs fleet-final` separately. For [simulation results](#simulation), run `node scripts/telemetry.mjs` and `node scripts/lap.mjs`.

With `CAR=911` and `DEFAULT_GPU=0`, `npm run record` captured a [12.1 s drive](../artifacts/No-Hesi-911.mp4) on the development laptop. The worker played tick-indexed steering and throttle from tick 600. The pass peaked at 176.94 km/h with zero impact. Chrome delivered 547 video frames after warmup with a maximum gap of 75 ms. FFmpeg exported 726 frames at 60 fps, including repeats, at 1440 × 900. AAC audio measured −18.4 dB mean and −4.0 dB peak. The video shows cockpit, chase and hood views.

## Archive of previous vehicle builds

The browser measurements in this archive predate the five-car garage. Current simulation results follow the archive.

### Brake lights and skid marks

`node scripts/lights.mjs` compared the left, center and right stop lamps on all three playable cars and seven traffic models. All ten passed at North Quay on Intel Performance and in Breakwater Tunnel on NVIDIA High (`HIGH=1`, `STATION=2290`). The Intel pass also compared each oncoming traffic car with brakes on and off. The front images were identical after blocking stray emission through gaps in the simplified bodies. Temporal jitter on High at the time prevented an exact front image comparison.

With the lamp and skid changes, the [30-second Performance run](intel/lamps.json) on Intel Xe-LPG averaged 107.6 FPS at 1280 × 800 in headless Chrome. Median frame interval was 8.3 ms, p95 was 16.8 ms and p99 was 25.0 ms. The [drive trace](intel/lamps.csv) covers the 911 cockpit benchmark with audio and no GPU timestamps. This run preceded the final fix for light leaking through the front body. The handbrake slide was checked separately in chase view.

After the front lighting fix, a [23-second GPU profile](intel/lamps-gpu.json) averaged 71.6 FPS with a GPU median of 9.37 ms and p95 of 14.35 ms. A [30-second cockpit repeat](intel/lamps-repeat.json) without timestamp queries averaged 34.2 FPS with a 58.4 ms p95 frame interval. Steady 60 FPS remains unverified.

To check the variability, [four back-to-back chase runs](intel/lamps-chase.json) used the same 911 input tape, 1280 × 800 Intel Performance, a three-second warm-up and 12 seconds of timed driving. Starting with zero-based input 0, throttle was held through 704, the brake from 705 to 752, the handbrake from 975 to 1045 and left steering from 1001 to 1044. Throttle resumed at 1281. The prior build averaged 111.4 and 59.9 FPS on the first and fourth passes. The two intervening runs on this build averaged 100.5 and 77.2 FPS. This spread prevents attributing a precise performance cost to the effects.

### Integrated graphics

See [the Intel optimization report](integrated.md) for the current Performance build, including matched 911 runs, GPU allocation estimates, image comparisons and the sustained drive. For the Intel recording set `$env:DEFAULT_GPU='1'` and `$env:CAR='911'` before `npm run record`. The 19-second warm-up includes a paused encoder test followed by five seconds of real-time driving. The following entries describe earlier revisions.

### Imported 911 and expanded traffic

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

### Earlier browser measurements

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

### Interpretation

The first run with the new rail truss showed a 212.4 ms hitch at 2,096 m. Warming the tunnel and rear-camera materials did not establish a consistent 60 FPS floor. In the instrumented repeat, stalls longer than 33.34 ms occurred between 2.41 and 55.83 seconds, away from the tunnel. The GPU time p95 was 9.11 ms, p99 was 43.25 ms, and CPU submission p99 was 12.5 ms. [NVIDIA system samples](power.csv) show changing core frequency and utilization across that period. Samples are one second apart, in local time UTC+05:30, and span startup and most of the run. They cannot assign a cause to individual frames. The displayed values are for the entire GPU. The [route trace](benchmark.csv) records simulation distance, lateral offset, km/h and gear.

With GPU timestamps off the [same scripted route](frames.csv) completed 10,801 simulation ticks with one detected contact and zero intervals longer than 33.34 ms. A single comparison does not isolate query overhead from other system activity. Repeat this configuration over a full lap, both in the foreground and after the machine has been under sustained load, before making a performance guarantee.

### Reproduction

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
| BMW M4 Winged | 0 | 3.033 s | 2.567 s | 35.77 m |
| BMW M4 Winged | 0.8 | 3.592 s | 3.192 s | 44.09 m |
| 2021 BMW M4 Competition | 0 | 4.133 s | 2.717 s | 38.09 m |
| 2021 BMW M4 Competition | 0.8 | 5.300 s | 3.433 s | 47.52 m |
| Pandem Mazda RX-8 | 0 | 4.925 s | 2.600 s | 36.29 m |
| Pandem Mazda RX-8 | 0.8 | 6.125 s | 3.208 s | 44.05 m |
| VeilSide GR Supra | 0 | 3.633 s | 2.558 s | 35.70 m |
| VeilSide GR Supra | 0.8 | 4.717 s | 3.175 s | 43.79 m |
| Porsche 911 | 0 | 3.125 s | 2.608 s | 36.51 m |
| Porsche 911 | 0.8 | 3.692 s | 3.233 s | 44.70 m |

A headless controller held a center-lane following gap for a full loop in the [winged M4](lap.json), [M4 Competition](lap-1.json), [RX-8](lap-2.json), [Supra](lap-3.json) and [911](lap-4.json). All five passed through the tunnel and completed 7,025 m with zero player impact. Each run included 480 unique traffic IDs and 16 racers. Repeat with `MODEL` set to 0 through 4 in the same order. The timed browser benchmark uses different steering and throttle inputs.

## Archived capture and regression checks

`npm run record` uses Chrome MediaRecorder and the final Web Audio mix. Install FFmpeg and ffprobe for recording and image comparison. The standard recorder discards four seconds of encoder lead-in and exports `artifacts/No-Hesi.mp4` with a constant 60 fps timeline. Source frame cadence varies. An earlier 1440×900 Strata run used live controls, peaked at 154.9 km/h and registered zero impact. There were 696 source frames after lead-in, with a longest source gap of 139 ms. The MP4 has 727 video frames, 12.12 s of video and 12.23 s of audio. FFmpeg volume detection reported −19.4 dB mean and −4.4 dB peak. Audio level is a signal check only.

For the 911, set `$env:CAR='911'` before `npm run record`. The 1440 × 900 [local recording](../artifacts/Saltline-911.mp4) uses the production driver, scripted key presses and original game mix. The first pass on the sedan's timings made contact. Revised steering windows produced a clean pass peaking at 174.34 km/h. There were 573 source frames after lead-in, with a longest gap of 113 ms. The MP4 contains 727 H.264 frames over 12.12 s and 12.18 s of AAC audio. Mean level was −18.0 dB and peak was −4.6 dB. A 60 fps export can contain repeated frames.

After the three new traffic imports, the 0, 555 and 2,360 m checks returned 0.971056, 0.966612 and 0.979617 against the original baseline images. The sky test switched environments on the menu and while paused. It observed one request for the overcast HDR across two selections. The car check covered the two selectable alternatives, throttle, reset, all three cameras and a switch back to Strata.

`node scripts/locations.mjs` uses paused presentation copies with nearby traffic shifted to each test point. It captures thirteen views and compares three fixed baselines with FFmpeg SSIM. A value below 0.94 flags a change for manual review. The threshold is a regression guard. It cannot measure photorealism. The separate driving script checks controls, audio state, pause, reset, quality switching and rendering without moving the camera to test locations.
