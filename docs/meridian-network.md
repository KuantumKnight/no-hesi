# Driving Meridian Coast

The [street and landscape study](photographic-references.md) pairs the in-game views with sources from Vancouver, Tokyo, Rotterdam, the Alps and the Norwegian coast.

Press **M** in the garage, or **Esc** then **M** on the road. Pick a marker or a name, choose **Set start**, then start or resume the drive. **Zoom in** separates the city markers. Blue squares are parking areas. The other starts put you in motion.

![The in-game map with Downtown Avenue selected. The coastal loop surrounds the island, port, river and mountains.](media/meridian-roads.webp)

## Three drives to try

- **City to waterfront.** Start on Downtown Avenue, stay right through the first light and steer right at the striped divider for Quay Avenue. Continue onto Marina Boulevard, then Harbor Front. Stay on Downtown Avenue at the fork to reach Downtown Garage instead.
- **The working port.** Take Metropolitan Express and exit onto Port Connector. Watch the crane spreaders over the container stacks on the approaches to Harbor Front.
- **The high road.** Start on Mountain Link for the rock gallery and the merge onto Alpine Pass. Choose Alpine Pass summit for the cableway, or Alpine Saddle to start parked in the mountains.

<p>
  <img src="media/downtown-night.webp" width="49%" alt="Street lighting and tower windows on Downtown Avenue at night.">
  <img src="media/cableway.webp" width="49%" alt="The cableway above the snowy road on Alpine Pass.">
</p>

## Road connections

The 30 km Route 33 loop and 12 branches measure **84.13 km** along their centerlines, including shared approaches. Routes 4–12 add 28.09 km by this measure. Lengths below are rounded individually. The route numbers also work in local preview URLs such as `/?start=13665&route=10`.

| ID | Road | From | Rejoins | km | Pull-offs |
| ---: | --- | --- | --- | ---: | --- |
| 1 | Rocha Summit | Route 33 | Route 33 | 6.29 | |
| 2 | Harbor Front | Route 33 | Route 33 | 6.98 | Freight Yard |
| 3 | Alpine Pass | Route 33 | Route 33 | 12.77 | Alpine Saddle |
| 4 | West Coast Viaduct | Route 33 | Route 33 | 3.36 | West Headland |
| 5 | Metropolitan Express | Route 33 | Route 33 | 3.94 | |
| 6 | Port Connector | Metropolitan Express | Harbor Front | 2.60 | |
| 7 | Riverside Bypass | Route 33 | Route 33 | 3.29 | River Overlook |
| 8 | Mountain Link | Route 33 | Alpine Pass | 4.91 | |
| 9 | Lighthouse Road | Rocha Summit | Rocha Summit | 3.07 | Rocha Lighthouse, Island Cove |
| 10 | Downtown Avenue | Route 33 | Route 33 | 2.01 | Downtown Garage |
| 11 | Marina Boulevard | Harbor Front | Harbor Front | 2.79 | Marina Pier |
| 12 | Quay Avenue | Downtown Avenue | Marina Boulevard | 2.12 | |

Choose any of the eight pull-offs to start at rest. Press **W** and steer left when the lane clears. On a local road or in a bay, **S** holds the car at a stop. Release it and press again to reverse.

### Local traffic

Commuters slow down on the approaches to routes 9–12. Their nominal speeds are 40 km/h on Lighthouse Road, Marina Boulevard and Quay Avenue, and 47 km/h on Downtown Avenue. Racers stay off the local streets. Keep right of the yellow line for oncoming traffic between intersections on routes 9–11. Quay Avenue carries traffic toward the marina only. Seven signals run on the simulation clock with 13 seconds green, three amber and nine red. Watch for stopped queues.

The four local streets and marked pull-offs are drivable. The short service streets used by cross traffic and the rest of the city blocks are scenery or NPC access roads. The map offers 27 starts. It does not plan a route to a chosen destination.

### How the roads fit together

[Road geometry](../src/road.ts) records an entry and rejoin road for each branch. Several roads can share a longitudinal station at different heights. The current road determines which ramp openings, boundaries and lane transfers apply. Travel distance and [cockpit guidance](../src/gauges.ts) use the measured length along each curve. The [map](../src/atlas.ts) samples this same network and terrain. The [simulation](../src/sim.ts) uses 120 Hz ticks for signaling, queue spacing and traffic decisions.

See the [metro and port](metro-scenery.md) and [coast and mountains](coastal-scenery.md) notes for geometry, asset provenance and inspection points.

## Downtown Avenue measurements

These are the road layout measurements before the later architecture pass. The [updated performance check](photographic-references.md#performance-check) includes the revised skyline, surfaces and night lighting, plus a longer fixed-resolution drive.

On 2026-12-31, headless Chrome 159.0.8154.113 ran the production build with WebGPU timestamp queries, the Winged M4, live traffic and a 1920 × 1200 viewport. Each run began on route 10 at station 14186 with three seconds of warm-up and ten seconds of measurement. Windows identified the discrete adapter as a GeForce RTX 5070 Laptop GPU. Each row is a single run over the same short stretch, with no collisions or browser errors. Different adaptive resolutions and run-to-run variation make these unsuitable for isolating the cost of a single feature.

| Run | Adapter and preset | Final scene pixels | Mean FPS | Frame p95 | Frames over 33.34 ms |
| --- | --- | ---: | ---: | ---: | ---: |
| Avenue | Intel Xe-LPG Performance | 1040 × 650 | 66.9 | 20.9 ms | 1 |
| Avenue | NVIDIA Blackwell High | 1920 × 1200 | 82.8 | 16.7 ms | 0 |
| Rails and markings | Intel Xe-LPG Performance | 1120 × 700 | 67.2 | 25.0 ms | 2 |
| Rails and markings | NVIDIA Blackwell High | 1920 × 1200 | 79.4 | 16.7 ms | 0 |
| Terrain fix | Intel Xe-LPG Performance | 960 × 600 | 65.9 | 25.0 ms | 0 |
| Terrain fix | NVIDIA Blackwell High | 1920 × 1200 | 83.3 | 16.7 ms | 0 |
| Street trees | Intel Xe-LPG Performance | 1120 × 700 | 65.1 | 25.0 ms | 4 |
| Street trees | NVIDIA Blackwell High | 1920 × 1200 | 85.1 | 16.7 ms | 0 |
| Final with audio preparation | Intel Xe-LPG Performance | 1200 × 750 | 65.3 | 25.0 ms | 1 |
| Final with audio preparation | NVIDIA Blackwell High | 1920 × 1200 | 87.1 | 16.7 ms | 0 |

High kept its full scene resolution throughout the final run. Performance started measurement at its 1280 × 800 target and stepped down to 1200 × 750. The worst frame took 62.5 ms on Intel at station 14288 and 25.0 ms on NVIDIA. The mean FPS does not guarantee a steady 60 FPS. [Captured data](meridian-performance.json) includes GPU timings, frame counts, resolution transitions and stalls.

### Starting a drive

A separate 1440 × 900 Chrome run at station 13665 measured the first 4.2 seconds after pressing Enter on the ordinary garage screen. The longest animation frame interval was 141.6 ms. An instrumented replay traced a 73 ms context creation and 125 ms of audio work in a single decoder callback. The game now creates a suspended mixer while loading and trims each sound as it finishes decoding. The original shared mix downloaded 4.7 MB of audio in the garage.

Two runs with this change measured maximum intervals of 33.3 and 33.4 ms. The median was 12.5 ms in all three runs. The [map test](../scripts/drive-map.mjs) also checks that audio is suspended in the garage, runs while playing and suspends on pause. The startup numbers measure browser animation callbacks and include the camera switch. They exclude the time waiting for the garage to load.

After integrating the drive menu from [PR #16](https://github.com/KuantumKnight/no-hesi/pull/16), two more [startup runs](../scripts/drive-start.mjs) on the same route measured 112.6 ms and 108.4 ms peaks. Each run had one interval above 33.34 ms within the first three frames. Median intervals were 16.6 ms and 12.6 ms. The cause of the remaining startup hitch is unconfirmed.

With the road surfaces and engine sounds from [PR #17](https://github.com/KuantumKnight/no-hesi/pull/17), the garage preloads the selected car’s 291 kB engine bank alongside 3.69 MB of shared road, wind, tire, traffic and tunnel audio. One startup run measured a median of 12.5 ms with one 87.5 ms interval in the first three frames. These short runs cannot isolate the effect of audio changes.

## Reproduce the checks

Run from the repository root in PowerShell. The route test drives each branch from its parent through the merge using steering and pedals with traffic disabled. All five vehicles completed all 12 runs each with zero impact. The automated test suite passed 182 checks after the architecture and lighting changes.

```powershell
npm run build
npm test
foreach ($n in 0..4) { $env:MODEL="$n"; node scripts/route-drive.mjs }
$env:ROUTE='10'
$env:START='14186'
$env:SECONDS='10'
$env:TIMESTAMPS='1'
node scripts/pacing.mjs dist meridian-audio intel,nvidia
```

For browser checks, run `npm run preview -- --port 4187 --strictPort` in another terminal. The map test checks four viewport sizes, drives the Downtown Avenue exit to Quay Avenue with traffic enabled, then uses the map and keyboard to drive from five starts. Set `SAVE_TURN=1` to record the turn with game audio. FFmpeg exports the MP4 to `artifacts/drive-map/quay.mp4`.

```powershell
$env:ORIGIN='http://127.0.0.1:4187'
node scripts/check.mjs
node scripts/drive-start.mjs
node scripts/drive-map.mjs
node scripts/map-tour.mjs
```

## Next checks

- Trace the Intel stall at station 14288 and repeat the test through the port and mountain junctions, including night and rain.
- Extend browser driving coverage from the Quay turn to longer consecutive merges with active traffic.
- Before opening more cross streets, add turning paths and intersection priority rules for those movements.
