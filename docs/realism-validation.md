# Small realism changes: validation

The five corrections should preserve the existing route geometry, traffic seed,
driving model, and the graphics presets. The visual fixture driver
`scripts/realism-views.mjs` samples the actual game through its paused test hook.
Each case has an explicit station, lane, yaw, speed, camera, tick (240), and
controlled traffic list. It never starts gameplay or audio. It saves PNGs,
renderer/adapter metadata, and draw/triangle counters. A separate reference image
comparison is optional; it is not an automatic visual quality verdict.

## Reproduce

Run `npm test`, then `npm run build` and start `npm run preview -- --port 4173`.
In another terminal, run `node scripts/realism-views.mjs before` at the original
revision (copy the new script there) and `node scripts/realism-views.mjs after`
at the changed revision. Keep each build's preview server and baseline output
separate. Set `BASELINE_DIR=artifacts/realism/before-low` for the second capture
to compute SSIM using FFmpeg; use the actual path to the saved reference set.
The driver refuses to overwrite the baseline with a capture in the same directory.

Default preset is `low` (Performance) at 1280 × 800. Repeat on the RTX with
`QUALITY=high WIDTH=1920 HEIGHT=1200` and the corresponding baseline directory;
use `DEFAULT_GPU=1` with Performance to request the low-power adapter. A GPU
preference is not proof of which device Chrome used. In each `results.json`,
check `adapter.vendor`, `adapter.architecture`, and `adapter.fallback` before
calling the run NVIDIA or Intel coverage; a fallback or unidentified adapter
does not verify either laptop GPU. In PowerShell set the capture options as
environment variables, e.g. `$env:QUALITY='high'`. Use `ORIGIN` to select a local preview
URL, `OUT_DIR` to choose an output root, and `CASES=mirror,tunnel,bridge` to run
only the matching case prefixes. Linux Chromium: set `CHROME_PATH=/usr/bin/chromium`.
`SOFTWARE_GPU=1 DEFAULT_GPU=1` permits SwiftShader for a compile/smoke check; it
does **not** represent either laptop GPU or qualify as a performance measurement.
The report records errors and warnings; a successful run has no browser errors.
Use `LIST_CASES=1 node scripts/realism-views.mjs` (or set `$env:LIST_CASES='1'`
on PowerShell) to verify and list the fixture coordinates without a browser.

## What to compare

| Fixtures | Look for |
| --- | --- |
| `tunnel-under-strip`, `tunnel-between-strips` | Illuminated asphalt is registered to the 12.5 m fixture spacing. The midpoint is dimmer than the pool under a fixture. Look for abrupt changes at the transition too, when driving. |
| `outdoor-real-pool`, `outdoor-omitted-pool` | The normal pole at 1,368 m still illuminates its pavement; the omitted one at 1,418 m beside the 1,420 m crossing no longer casts its synthetic pool. Bridge-mounted lights may still illuminate the bridge area. |
| `mirror-wet-parked`, `mirror-wet-fast` | Difference in the actual mirrors behind the player's tires, not an opaque sheet over the mirror. Same pose, speed changed only. No other cars. |
| `mirror-dry-parked`, `mirror-dry-fast` | Negative control: the dry tunnel should not acquire the same wake. Compare mirror faces, not RPM/speed readouts. The JSON additionally reports SSIM over the top 46% and, when visible, a projected interior of the Wing's central mirror for each speed pair. Small changes can be localized; this is diagnostic only. |
| `facade-short-and-tall-*` | Office-window floors keep approximately believable dimensions on both tall and short buildings. Check tops/bottoms, horizontal continuity and absence of atlas bleed. Ground/containers/warehouse materials should retain their previous mappings. |
| `bridge-traffic`, `bridge-player-*` | The near two traffic cars use the same model/paint and only one is under the bridge. It should darken selectively, while its lights remain readable. On the player, inspect paint, cockpit, screen and running gear before/under/after. The entire scene should not dim together. |
| `beam-bend-aligned`, `beam-bend-turned`, `beam-opposite-heading` | Player's low beam points along its straight heading, not the curved centerline. Steering the player rotates the beam. At the corresponding bend half a lap later, the world heading is reversed but the beam still points forwards. No extra lights should appear behind the player. |

Exact still-image equality and the older SSIM cutoffs in `locations.mjs` or
`intel-views.mjs` are inappropriate for the intended visual edits. Review their
changed reference screenshots, keeping unrelated regressions as failures.
Use the existing `scripts/lights.mjs` brake-light sign-off for emitter leakage,
`scripts/check.mjs` for input and camera smoke checks, and `scripts/garage.mjs`
for car switching/painting. For perceived smoothness, run an identical recorded
input tape on both revisions through the entry-point browser and inspect tunnel
entry, a bridge pass, wet overtakes and a bend. Repeat `scripts/bench.mjs` for
the actual laptop adapters/presets; compare p50/p95/p99, long frames, draw work
and errors, not just mean FPS. Headless captures alone do not prove a runtime
speedup or visually correct motion.
