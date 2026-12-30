# Verify the car shadows

Start with the car that looks worst on your machine. The useful distinction is between the **long sun-cast silhouette** on the road and the **soft contact patch** directly beneath the tires. The latter deliberately stays when Sun shadows is off. Native screen resolution does not change the resolution of the sun's depth texture.

## Reproduce a quiet, fixed frame

Build and serve the revision you want to test. Keep this terminal running; use a second PowerShell terminal for the runner.

```powershell
npm ci
npm run build
npm run preview -- --port 4173 --strictPort
```

From the checkout containing the harness:

```powershell
$env:ORIGIN='http://127.0.0.1:4173'
$env:QUALITY='native'
$env:EXPECT_VENDOR='nvidia'
node scripts/shadow-views.mjs after-rtx
```

This quick run writes five pairs of lossless 1280×800 PNGs and a JSON report under `artifacts/shadow-views/after-rtx`. Use a **fresh label** each time; existing runs are never replaced. Chrome must be installed. Set `CHROME_PATH` for a specific executable or `HEADED=1` for a visible browser. The label alone does **not** identify the GPU. The report records the actual renderer backend, reported adapter, map diagnostics available in that build, viewport and scale. An unknown or software adapter is not RTX/Intel evidence.

To test a different **shadow** budget without changing screen resolution, set `$env:SHADOW_QUALITY='fine'` or `'performance'` and use a new label. Reset it to `'auto'` for normal operation. Fine requests a 2048×4096 map on either tier; auto requests 1024×2048 on economy and 2048×4096 otherwise; performance requests the old square-map budget and cheaper casters. Device limits may reduce actual dimensions. Check the rendered map/profile in `results.json` (`initial`), not just your requested value. Older builds don't implement this switch.

For all five player cars, all eleven traffic models and the controls:

```powershell
$env:CASES='all'
node scripts/shadow-views.mjs all-after-rtx
```

For exact IDs, set `LIST_CASES=1` and run the script without a label; **unset it before capturing**. `CASES` also accepts comma-separated prefixes, e.g. `player-911,traffic-npr,control-far-npr,control-empty`. Set `DEFAULT_GPU=1` and `EXPECT_VENDOR=intel` for an integrated-adapter run. The browser preference is a request, not confirmation of hardware selection. If the vendor assertion fails, inspect the report and your OS's graphics preference rather than calling it an Intel run.

**Before/after:** Serve the unchanged merge (`5755127`) from another checkout on a different port, e.g. 4174. Point the **same harness** at that URL and repeat with identical environment values and a fresh `before-rtx` label. Do not compare different adapters, browser versions, presets, or viewport scales. Use Native first; High/Fixed is a separate full-game check because post-processing affects its edges.

## Read the pairs

- Every outdoor pair uses station 155, the same camera for its group, zero speed, zero yaw and tick 240. The player really switches to the named rig (including its wheels); the traffic fixtures park one model 12 m ahead of a fixed hood camera. No randomly chosen traffic, moving wheels or adaptive scaling.
- View the PNGs at **100%**, not fit-to-window. On the pavement, compare one long slanted edge and the wheel/body junction. Compare the _same model and distance_ across revisions. A farther NPC occupies fewer screen pixels; comparing its contour to a close truck conflates perspective with a different caster. Use `control-far-npr` and `traffic-npr` to check this.
- If the coarse region vanishes in the **off** frame, inspect its projected silhouette, shadow-map sampling and temporal stability. If it remains in the **off** frame, a sun-map change cannot fix it. Inspect the contact patch, materials and geometry separately. Compare `control-empty` for unrelated road and building shadows. Don't equate "softer edge" or a changed-pixel count with higher quality.
- The runner checks one depth pass per parked outdoor **on** inspection (12 renders reuse it), zero for **off**, and zero in the enclosed tunnel even with shadows enabled. A successful list-only run checks fixture definitions, not rendered pixels. The report's identical-image flag is a sanity check, not a perceptual score.
- Drive past the same close vehicle slowly on High/Fixed too. Check for crawling edges during camera motion and a silhouette pop moving between distances. A stationary pair alone cannot prove either is absent.

## Check the cost, separately

With the same browser, viewport, power mode, GPU and game settings on both revisions, start with the existing reproducible tape:

```powershell
$env:CAR='911'; $env:QUALITY='high'; $env:FIXED='1'; $env:TAPE='1'; $env:TIMESTAMPS='0'
npm run bench
```

For Intel, set `DEFAULT_GPU=1` and `QUALITY=low`. Verify the **actual adapter** in the benchmark output. Archive each report before the next run (the existing bench reuses its output names). Run three baseline/candidate pairs, alternating revisions. Compare median run p95 and p99 frame time, stalls over 20 ms, ticks and shadow-pass count. Then do a separate matching pair with `TIMESTAMPS=1` for GPU time; don't combine its instrumented timings with the first set. Profiling and image capture are separate workloads. No visual or FPS improvement is established until the relevant GPU captures and timings are checked.
