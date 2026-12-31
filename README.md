# No Hesi

An original, browser-native highway drive around the Meridian Coast. One 30 km loop runs from the Pacific Expressway over two suspension bridges, around Isla de la Rocha, through downtown, along the Long Cliff and back through its tunnel. Three exits add another 26 km: **Rocha Summit** past the lighthouse, **Harbor Front** above the container port and the snowbound **Alpine Pass**. Thread traffic for points, build a combo and beat your own best run, or turn the score off and just drive. No timer or online leaderboard.

![The Meridian Coast](public/meridian.jpg)

Keep right to take an exit. Overhead signs announce each one 600 m ahead, the dash map shows the fork, and every branch leads back to the loop. **Start at** in Driving settings places you anywhere on the map. **Sky** switches between day, sunset and night. **Weather** controls rain independently. Rain reduces grip and triggers the wipers. On the Alpine Pass, rain turns to heavier snow.

![Driving into downtown during a storm](references/map-comparison/combined/downtown-storm.jpg)

Compare [eight in-game views](references/map-comparison/index.html) or browse [24 real drives](references/real-drives/index.html) by concept image. Both galleries work offline. The driving clips are visual references and stay outside the game build. A fresh checkout needs Git LFS to retrieve the clips and original concept images.

### Rebuild the map

The game loads finished files from `public/map`. To change the layout, edit `src/road.ts` and run these in order. The terrain step needs Python with NumPy, SciPy and Pillow, and takes about three minutes.

| Command | Purpose |
| --- | --- |
| `node scripts/map-check.mjs` | Print bend radii, gradients and clearances, and draw a plan |
| `node scripts/map-sources.mjs` | Download the CC0 Poly Haven sources, once |
| `node scripts/map-paths.mjs` then `python scripts/terrain.py` | Sculpt and erode the terrain around the roads |
| `python scripts/ranges.py` | Generate the distant mountain mesh, snow cover and lighting |
| `node scripts/map-textures.mjs`, `node scripts/bake-trees.mjs`, `node scripts/bake-trees.mjs --understory`, `node scripts/bake-rocks.mjs` | Pack ground and wall materials, trees, shrubs and rocks. The grass atlas command is at the top of `scripts/bake-trees.mjs` |
| `node scripts/registry.mjs` | Refresh hashes and in-game credits |

The bridge towers, rockfall posts, cranes, ship and lighthouse are Sculta models in `assets/`. Each tree uses one textured plane. Each plant keeps one of eight photographed views as you pass it. Trees fade individually over 110 m, and young firs, ferns, shrubs and grasses fade over 56 m. The mirror and the main view use the same distance from the car.

## Play

[Local garage](http://127.0.0.1:4173/) · [Start with the 911](http://127.0.0.1:4173/?car=911) · [All five cockpits](docs/garage.jpg)

These links use the local production preview on port 4173. The public build predates this garage.

On this Windows laptop, double-click **Play No Hesi.cmd** in the project directory. The launcher checks for installed dependencies, builds the game, starts a loopback server on a free port and opens an isolated Chrome window with the high-performance GPU requested. Close that window to exit. It leaves your usual browser profile and OS GPU settings alone. Node.js 24, npm and Google Chrome are the tested prerequisites.

For integrated graphics, double-click **Play No Hesi - Integrated.cmd** or run `npm run drive -- --integrated`. This uses the browser's default device with a low-power preference and selects Performance. The settings panel reports the adapter actually chosen. A direct link for the 911 is [the Intel drive](http://127.0.0.1:4173/?gpu=integrated&car=911) when the production preview is running on port 4173.

For a fresh checkout run `npm ci`, then `npm run drive`. Alternatively run `npm run dev` and use the local URL Vite prints. A production preview can be served with `npm run build` followed by `npm run preview -- --port 4173 --strictPort`. Serve the built `dist/` at the site root over HTTPS or localhost. Opening the HTML directly from disk will break module, worker and asset loading.

The default game uses the bundled audio. The [optional local exhaust preview](docs/private-audio.md) follows live RPM, throttle and gear changes with recordings you supply. No extra recordings are included.

Use the arrows below the car to browse and the swatches to change paint. Each car remembers its own color until you close or reload the page. Press **Esc** to change cars mid-drive. The sliders button also opens car selection, sky and graphics settings. Cars and the overcast sky load on demand.

Hold **P** in the garage or pause menu with settings closed to inspect the rear plate. Release to return. The Winged M4 wears **SRVS 33** and the Supra wears **SRI 46**. [Compare the two custom plates](docs/plates.png) or [see both traffic styles](docs/traffic-plates.jpg).

| Car | Driving tune | Local link |
| --- | --- | --- |
| BMW M4 Winged | 8-speed AWD, quicker shifts and rear-biased torque | [Winged](http://127.0.0.1:4173/?car=wing) |
| 2021 BMW M4 Competition | 8-speed RWD, more compliant and less downforce | [Competition](http://127.0.0.1:4173/?car=competition) |
| Pandem Mazda RX-8 | 6-speed RWD, 9,000 RPM rotary tune and right-hand drive | [RX-8](http://127.0.0.1:4173/?car=rx8) |
| VeilSide GR Supra | 8-speed RWD with turbo boost | [Supra](http://127.0.0.1:4173/?car=supra) |
| Porsche 911 | 8-speed AWD with rearward weight distribution | [911](http://127.0.0.1:4173/?car=911) |

One in 30 traffic cars is a racer. There are 16 Aventador and E46 drivers among 480 vehicles, eight on each carriageway. They accelerate into gaps, compare both passing lanes and target 209–262 km/h on open stretches. They slow for queues, and the other 464 drivers can yield. Local encounters depend on speed and traffic.

### Cockpit instruments

The digital speedometer reads road speed in km/h, including in reverse. Each tachometer follows engine RPM through downshifts and wheel slip. The automatic gearbox shows its current gear and switches to **R** in reverse.

| Car | Where to look |
| --- | --- |
| M4 Winged | Twin analog dials, digital speed and a yellow gear number below the shift lights. The lights fill from both ends as revs climb. |
| M4 Competition | Speed on the left, gear on the right and a counterclockwise rev scale. The navigation screen also shows RPM. |
| RX-8 | Digital speed inside the 10,000 RPM dial, gear in the right pod and a red RPM display above the vents. |
| GR Supra | Speed to the left of the rev arc and gear in the middle. The red sector continues beyond 7,000 to accommodate the game's 7,400 RPM tune. |
| 911 | Speed and gear inside the blue tachometer. The side screens estimate acceleration from chassis motion and power from the torque curve and throttle. |

The displays are drawn in code to fit the existing 3D models. The race trim, metric scales and shift cues follow the game tunes and reference interiors. The RX-8's fuel and temperature needles remain part of its original artwork.

### Controls

Open **Driving settings** and adjust **Lane change sensitivity** from 50% to 250%. The reset arrow selects the new default of 175%. At the starting speed, try a 0.4-second key press for about one lane. Holding the key clears a lane in under a second. Higher settings need shorter taps. Your browser keeps your previous setting across all five cars when local storage is available.

**Brake power** goes from 1× to 2×. At 2× the cars stop in roughly half the distance. It is also saved in your browser.

Choose **Start drive** once the cockpit is ready. The gearbox is automatic by default. Select 100% sensitivity for the gentlest standard response. Release early, allow for steering return and watch the mirrors. A held key or stick deflection keeps turning. On release, the wheel unwinds and the car settles toward the road heading without selecting a lane.

| Action | Keyboard | Standard gamepad |
| --- | --- | --- |
| Accelerate | W or ↑ | RT |
| Brake, then hold through a stop to reverse | S or ↓ | LT |
| Steer | A / D or ← / → | Left stick |
| Hold to look in the cockpit | Q / E or drag with the mouse | Right stick |
| Rear handbrake | Space | A |
| Signal left / right, press again to cancel | , / . | D-pad left / right |
| Hazard lights | H | D-pad down |
| Flash headlights | F | D-pad up |
| Shift down / up with the manual gearbox | Z / X | LB / RB |
| Cockpit, chase, hood | C | Y |
| Reposition in a clear lane | R | X |
| Start or resume | Enter | Start |
| Pause or resume | Esc | Start |
| Inspect rear plate while parked or paused | Hold P | — |

Press **C** once for the chase view. Brake with **S** to see the rear lamps brighten. At speed, hold **Space** briefly while turning to see the sliding tires leave marks. Each tire leaves its own trail, which fades as you drive.

Choose **Manual** under Driving settings to hold gears yourself. The engine bounces off its limiter, and a downshift that would over-rev is refused. The car returns to first at a stop. Close behind another vehicle, its slipstream reduces drag.

**Flash your headlights** to ask a slower driver to move over. Some drivers ignore the request. The delivery van and the G 63 need two flashes. The Aventador and E46 race you and hold their ground. Indicate to ask nearby traffic for space.

**Steering assist** helps you follow bends and recover from slides. Switch it off in Driving settings for full manual steering.

Traffic drivers have their own habits. The Prius saves fuel, the 190 E and trucks keep right, the Focus is nervous, and the E30, Passat and G 63 press on. Everyone moves over for a racer when there is room.

**Close-pass score** rewards tight, clean overtakes above 97 km/h. Close, razor-close and threaded passes raise a multiplier up to ×10, which lasts five seconds. Touching anything ends the run. Records stay in your browser.

**Speed and road motion** moves the body over bumps and expansion joints and widens the view by up to 6° above 100 km/h. It starts off if your system asks for reduced motion.

**Adaptive tessellation** adds detail to bends, banked sections and guardrails on every preset. It switches to simpler geometry in the distance. [See the rendering and performance checks](docs/measurement.md#road-tessellation-motion-blur-and-fps).

**Motion blur** in Driving settings offers Off, Subtle, Natural and Strong on every preset. Auto picks Subtle for High, Natural for Ultra and Off for Performance, Balanced and Native. Turn on **Speed and road motion** to enable the control. The effect fades near the center of the view and protects the dashboard. [Compare High at 198 km/h with blur Off (top) and Strong (bottom)](docs/motion-comparison.jpg).

**Show FPS** puts a small frame counter in the top right while driving. It starts after half a second and hides when you pause. Both the counter and motion blur preferences persist on this browser.

When reversing, use the accelerator to stop and shift forward. The game pauses on focus loss. The top-right button toggles fullscreen. The settings button opens car selection, sky, graphics, volume, cockpit field of view and credits. The settings panel also shows the renderer and any GPU information exposed by the browser.

- **Ultra** renders at up to 125% of each physical viewport dimension with a 4.10 million pixel budget. It uses temporal upscaling, bloom and motion blur, with more detailed ambient occlusion and longer reflections. [Start at the forest on Rocha Summit](http://127.0.0.1:4173/?quality=ultra&car=911&start=6220&route=1).
- **High** renders at the physical viewport resolution with 4× MSAA, higher-resolution mirrors, ambient occlusion and wet-road reflections. [Try High in the Winged M4](http://127.0.0.1:4173/?quality=high&car=wing) or [compare the previous and current High settings in motion](docs/high-clarity.png).
- **Balanced** targets 1.60 million pixels with the forward renderer and antialiasing.
- **Performance** targets 1.02 million pixels with 4× MSAA, shared mirrors and the optimized 911. This is the initial preset for the integrated Intel GPU tested here. Balanced and High retain the full player model.
- **Native** renders at the viewport's physical resolution up to the device limit. It uses the same optimized car, lighting and mirror cadence as Performance. [Start in Native with the 911](http://127.0.0.1:4173/?gpu=integrated&car=911&quality=native).

Ultra, Balanced and Performance use pixel budgets. High and Native use the full viewport up to the device limit. Actual dimensions follow the viewport aspect ratio and device pixel ratio. If the GPU reads Intel and you want the highest fidelity, use the Windows launcher. Browsers can disregard GPU preference hints.

**Adaptive · 60 FPS** reduces resolution in steps of 6.25% under sustained load, down to 75% of the starting dimensions. It restores detail as frame time improves. On High, **Effect resolution** adjusts only the reflections and ambient occlusion, from half the scene width and height down to 37.5% of each. The road, cars and instruments stay at full resolution. On Ultra, temporal upscaling restores the scene to the output resolution. On Balanced and Performance, **Resolution** adjusts the whole scene. **Fixed** locks the starting dimensions. Neither mode caps the frame rate.

The **Sun shadows** option moves the shadow map with the car through the open sections of the loop. Toggle it in Driving settings. The sun fades at the tunnel portals, where the overhead fixtures take over. [Compare the old and current rail crossing](docs/lighting-comparison.jpg), with the current view below.

## Verify and extend

Run the following from the repository root. `npm test` uses Node's built-in TypeScript support. The browser checks require Google Chrome installed locally.

| Command | Purpose |
| --- | --- |
| `npm test` | Simulate traffic, contacts and replay, then verify the fleet, detail levels and texture variants |
| `npm run build` | Strict TypeScript and Vite production build, then lossless packing of the car models. The first run takes about half a minute and later runs use a cache |
| `node scripts/play.mjs --check` | Start a separate production preview and check the NVIDIA launch path, audio and throttle in headless Chrome |
| `node scripts/play.mjs --integrated --check` | Check Intel WebGPU, starting graphics preset, throttle and sound on the test laptop |
| `node scripts/intel-views.mjs after before` | Compare ten deterministic Intel views with an existing `before` set |
| `node scripts/memory.mjs after` | Count Intel 911 GPU allocations. Set `SWAPS=1` to cycle the garage and `UPLOADS=1` to count vertex uploads at three locations. Use `HIGH=1` or `QUALITY=ultra` with `SWAPS=1` to check buffer release when switching to Native |
| `node scripts/motion.mjs` | Compare matched moving frames and verify FPS, settings persistence and rain against the production preview. Repeat with `DEFAULT_GPU=1` for Performance and Native |
| `node scripts/check.mjs` | Start, drive, capture three cameras, pause and resume against the dev server |
| `node scripts/clusters.mjs` | Check all five cockpit displays against the dev server at idle, speed, shifts, limiter and reverse |
| `node scripts/garage.mjs` | Test paint, switching, three cameras, reset and resume. Set `CAR` to wing, competition, rx8, supra or 911 |
| `node scripts/lighting.mjs` | Compare sun on and off, check tunnel isolation and step through five scales. Set `HIGH=1` to verify full-resolution rendering, adaptive effects and switching to Native and back |
| `node scripts/lights.mjs` | Capture all sixteen cars before and during braking. Set `HIGH=1` and `STATION=26150` to cover transmissive glass and lamps on High in the tunnel |
| `node scripts/plates.mjs` | Check the garage shortcut, all five player cars, all 11 traffic models and tunnel lighting on the production preview. Set `DEFAULT_GPU=1` for Performance |
| `npm run bench` | Timed driving on the production preview. Set `CAR=911` and `TAPE=1` for repeatable controls, `FIXED=1` to lock resolution or `BLUR=off` to isolate the shutter cost |
| `node scripts/lap.mjs` | Run an entire loop with a headless test driver. Set `MODEL` to 0 through 4 in garage order |
| `node scripts/handling.mjs` | Test keyboard and simulated stick reversals in Chrome and capture a passing racer |
| `node scripts/steering.mjs` | Measure keyboard pulses and sustained half-stick steering in all five cars |
| `node scripts/traffic.mjs` | Sample the 480-vehicle loop and free-road pace. Set `SEED` for another traffic layout |
| `node scripts/telemetry.mjs` | Record 120 Hz level-surface acceleration and braking traces |
| `npm run record` | Record a scripted pass with tick-indexed controls and the in-game mix against the production preview |

Route image comparison and MP4 export use FFmpeg and ffprobe. The checks write to `artifacts/`. Set `ORIGIN` to override either server URL. The standard capture has a five-second encoder lead-in. Both capture paths queue tick-indexed inputs. On the test laptop use `$env:DEFAULT_GPU='1'` and `$env:CAR='911'` before `npm run record` for the longer Intel warm-up. See [measurement notes](docs/measurement.md) for benchmark settings and recording details.

## Project record

- [Architecture, known issues and roadmap](docs/engineering.md)
- [Integrated graphics measurements](docs/integrated.md) and [interactive before and after views](docs/intel/compare.html)
- [Measurements and verification](docs/measurement.md)
- [Asset workflow and requirements](docs/assets.md)
- [Local model inspection and selection](docs/inspection.md)
- [Five player cars, exterior and cockpit](docs/garage.jpg) and [local 911 gameplay with audio](artifacts/No-Hesi-911.mp4)
- [Source, license, modifications and hashes for 66 assets](assets/registry.json)
- [In-game credits](public/credits.html)

The original code is covered by the [MIT license](LICENSE). Third-party models, textures, recordings and fonts retain their respective licenses. All 16 vehicle sources are credited in the registry. Seven are marked noncommercial. The E46 source references another game and its underlying rights are unclear. Keep this build local pending a distribution review.
