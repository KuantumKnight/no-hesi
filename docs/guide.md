# No Hesi driving and development guide

[Back to No Hesi](../README.md) · [Controls](#controls) · [Scoring](#scoring) · [Graphics](#graphics-and-motion) · [Verification](#verify-and-extend) · [Map tools](#rebuild-the-map)

## Local setup

Use Node.js 24, npm and Google Chrome. From a fresh checkout, run `npm ci` once. Then run `npm run drive` for the launcher or `npm run dev` for Vite. The launcher picks a free port.

On Windows, double-click **Play No Hesi.cmd** in the project directory. The launcher checks for installed dependencies, builds the game, starts a loopback server on a free port and opens a separate Chrome window with the high-performance GPU requested. Close that window to exit. It leaves your usual browser profile and OS GPU settings alone.

For integrated graphics, double-click **Play No Hesi - Integrated.cmd** or run `npm run drive -- --integrated`. This uses the browser's default device with a low-power preference and selects Performance. The settings panel reports the adapter actually chosen. A direct link for the 911 is [the Intel drive](http://127.0.0.1:4173/?gpu=integrated&car=911) when the production preview is running on port 4173.

The car and graphics links in this guide point to a **local production preview on port 4173**. Start that preview from the repository root with these commands.

```sh
npm run build
npm run preview -- --port 4173 --strictPort
```

[Local garage](http://127.0.0.1:4173/) · [Start with the 911](http://127.0.0.1:4173/?car=911) · [All five cockpits](garage.jpg)

Serve the built `dist/` at the site root over HTTPS or localhost. Opening the HTML directly from disk breaks module, worker and asset loading.

Each car has its own [engine recordings](assets.md), with separate sounds under power and on lift-off. The Supra adds synthesized turbo flutter as you come off boost. Browsers without audio worklets use the shared engine mix. The [optional local exhaust preview](private-audio.md) uses recordings you supply.

## Garage

The brake disc spins on the [loading screen](ui-concepts/apex/ignition.jpg). Each step of the bar marks a completed task, from setting up graphics to preparing the cameras. When [Play](ui-concepts/apex/start.jpg) appears, the car is ready.

Open [Change car](ui-concepts/apex/garage.jpg) and select a model on the left. You can also use the arrows below the car. The right panel shows the drivetrain, gear count and weight. The graph shows how much torque the engine produces at full throttle, up to that car’s rev limit. All five graphs use the same torque scale.

Choose a paint swatch below the car. Each car keeps its color until you reload or close the page. Cars and the overcast sky load on demand.

Open **Settings → World** for destinations, sky and weather. From the main menu, click the location at the bottom of the screen or press **X** on the gamepad to go straight there. Pick a destination and select **Travel here**, or open **Full map** to inspect the route first. The default start is Rocha Strait Bridge. You can also pick a start in **Settings → Driving**.

Click the pause button in the top right, press **Esc**, or press **Start** on a gamepad. In [chase view](ui-concepts/apex/2.mp4) the camera drops behind the rear wheels and swings along the side. From the [cockpit](ui-concepts/apex/1.mp4) it slips out through the side window. From the [bonnet](ui-concepts/apex/3.mp4) it swings over the front wheel and stops at the same front corner. The mouse pointer stays visible on the road and in the menus.

The desktop menu starts in **Time Attack**. Open [Settings](ui-concepts/apex/settings.jpg) and choose **Sound & view → Menu style**. Pick **Gravel Stage** for blue and yellow, **Rotary Endurance** for orange and green or **Classic** for the original home and pause panels. The browser saves your choice. Menu clicks, car previews and the launch rev follow the volume and mute controls. [Sound design and credits](menu-audio.md)

**Resume** restores your driving view. For a direct cut, select **Settings → Sound & view → Pause camera → Instant front**. This is the default if your system requests reduced motion.

Hold **P** in the garage or pause menu with settings closed to inspect the rear plate. Release to return. The Winged M4 wears **SRVS 33** and the Supra wears **SRI 46**. [Compare the two custom plates](plates.png) or [see both traffic styles](traffic-plates.jpg).

| Car | Driving tune | Local link |
| --- | --- | --- |
| BMW M4 Winged | 8-speed AWD, quicker shifts and rear-biased torque | [Winged](http://127.0.0.1:4173/?car=wing) |
| 2021 BMW M4 Competition | 8-speed RWD, more compliant and less downforce | [Competition](http://127.0.0.1:4173/?car=competition) |
| Pandem Mazda RX-8 | 6-speed RWD, 9,000 RPM rotary tune and right-hand drive | [RX-8](http://127.0.0.1:4173/?car=rx8) |
| VeilSide GR Supra | 8-speed RWD with turbo boost | [Supra](http://127.0.0.1:4173/?car=supra) |
| Porsche 911 | 8-speed AWD with rearward weight distribution | [911](http://127.0.0.1:4173/?car=911) |

Of the 480 drivers in traffic, 16 race Aventadors and E46s, eight on each carriageway. They accelerate into gaps, compare both passing lanes and target 209–262 km/h on open stretches. They slow for queues, and the other 464 drivers can yield. Local encounters depend on speed and traffic.

## Starting points

Press **M** in the garage or pause menu to open the [Meridian Coast map](meridian-network.md). Zoom in to separate the downtown markers. Choose a point or a name in the list and select **Set start**. A blue square puts you in a pull-off at rest. Use the throttle and steer left to rejoin. **Esc** closes the map without changing the start.

The four local roads have lower-speed traffic. Stay right of the yellow line where oncoming cars use the left lane. Approach the light slowly and leave room for the queue to start again. On local streets and inside a parking area, keep the brake down to hold at a stop. Release it and press again to reverse.

## Cockpit instruments

[Compare the five cockpit views on Meridian Coast](garage.jpg). Each close-up below comes from the corresponding driver's view. Speed is in km/h, and **R** indicates reverse.

| Instrument cluster | Where to look |
| --- | --- |
| <img src="media/wing-dash.webp" width="320" alt="Winged M4 in third gear at 89 km/h"> | **BMW M4 Winged** · Rocha Strait Bridge<br>The large number between the two rev scales is the gear. Speed sits below it. The shift lights fill from both ends as revs climb. |
| <img src="media/competition-dash.webp" width="320" alt="M4 Competition showing 85 km/h to the left of the map"> | **2021 BMW M4 Competition** · Downtown<br>The map sits between the speedometer on the left and the counterclockwise rev scale on the right. Check the lower right for the gear. |
| <img src="media/rx8-dash.webp" width="320" alt="RX-8 tachometer showing third gear and 115 km/h"> | **Pandem Mazda RX-8** · Rocha Summit<br>The center dial shows RPM, gear and digital speed. The outer needles show coolant temperature on the left and fuel on the right. |
| <img src="media/supra-dash.webp" width="320" alt="GR Supra in fourth gear at 138 km/h with 1.6 bar of boost"> | **VeilSide GR Supra** · Harbor Front<br>The rev arc wraps around the gear number. Speed is on the left. Range, trip distance and boost are on the right. |
| <img src="media/911-dash.webp" width="320" alt="911 tachometer showing 147 km/h and fourth gear"> | **Porsche 911** · Alpine Pass<br>Read speed and gear at the bottom of the central tachometer. The right dial shows boost and oil temperature. |

## Controls

Open **Settings → Driving** and adjust **Lane change sensitivity** from 50% to 250%. Drag the meter or tap **−** and **+** for 5% steps. The reset arrow restores 175%. At the starting speed, try a 0.4-second key press for about one lane. Higher settings need shorter taps. Your browser keeps your previous setting across all five cars when local storage is available.

**Brake power** goes from 1× to 2.5× and starts at 2×, which stops the cars in roughly half the distance of 1×. It is also saved in your browser.

Choose **Play** once the car is ready. The gearbox is automatic by default. For gentler steering, try 100% sensitivity. A held key or stick deflection keeps turning. Release early so the wheel has time to unwind. With steering assist on, the car settles toward the road heading without selecting a lane.

| Action | Keyboard | Standard gamepad |
| --- | --- | --- |
| Accelerate | W or ↑ | RT |
| Brake or reverse | S or ↓ | LT |
| Steer | A / D or ← / → | Left stick |
| Hold to look in the cockpit | Q / E or drag with the mouse | Right stick |
| Rear handbrake | Space | A |
| Signal left / right, press again to cancel | , / . | D-pad left / right |
| Hazard lights | H | D-pad down |
| Flash headlights | F | D-pad up |
| Shift down / up with the manual gearbox | − / + | LB / RB |
| Cockpit, chase, hood | C | Y |
| Reposition in a clear lane | R | X |
| Start or resume | Enter | Start |
| Pause or resume | Esc | Start |
| Road map in garage or pause menu | M | X, then Full map |
| Full map | Select a start, zoom or press Esc to close | D-pad up/down to select, Y to zoom, A to apply, B to cancel |
| Inspect rear plate while parked or paused | Hold P | — |

Press **C** once for the chase view. Brake with **S** to see the rear lamps brighten. At speed, hold **Space** briefly while turning to see the sliding tires leave marks. Each tire leaves its own trail, which fades as you drive.

Choose **Manual** under Driving settings to hold gears yourself. The engine bounces off its limiter, and a downshift that would over-rev is refused. The car returns to first at a stop. Close behind another vehicle, its slipstream reduces drag.

Traffic holds its lane however fast you arrive, so read the gaps and pick your line. At speed, the cars ahead settle into a loose rhythm: a pair side by side with the middle open, then one in the middle with both sides open. Sit on a driver's bumper for a couple of seconds and some will move over. **Flash your headlights** to improve the odds. Some drivers ignore both. The delivery van and the G 63 need two flashes. The Aventador and E46 race you and hold their ground. Indicate to ask nearby traffic for space.

**Steering assist** helps you follow bends and recover from slides. Switch it off in Driving settings for full manual steering.

Traffic drivers have their own habits. The Prius saves fuel, the 190 E and trucks keep right, the Focus is nervous, and the E30, Passat and G 63 press on. Commuters make room for a racer when they can, but not for you.

## Scoring

**Close-pass score** is on by default. Turn it off under **Settings → Sound & view** for an unscored drive. Your browser remembers the setting. Scoring starts at **97.2 km/h**. Overtake traffic going your way with a speed advantage of at least 14.4 km/h. Against a rival, 1.8 km/h is enough. You can score on the same driver again after six seconds.

| Pass | What counts | Base points |
| --- | --- | ---: |
| Overtake | Up to 3 m between the sides of the cars | 10 |
| Close pass | Under 1.25 m | 50 |
| Razor close | Under 55 cm | 120 |
| Threaded | Pass on opposite sides less than 0.7 seconds apart, with under 2.3 m of space on each pass | 200 |
| Rival beaten | Get past an Aventador or E46 racer | 250 |

A rival takes priority over a thread, and a thread takes priority over a single close pass. The game awards one result per car. All but the ordinary overtake raise the multiplier by one step, up to **×10**. Any scoring pass refreshes an active multiplier for five seconds.

Threads in one combo form a streak: the second is worth 1.5 times the base, the third twice, up to three times. The streak ends when the combo does.

Multiply the base points by your speed in km/h divided by 100, then by the new multiplier. The game rounds to the nearest five. A collision ends the scoring run. Your browser keeps the records. See [the scoring code](../src/style.ts) for the exact checks.

Your first run sets the record. **Personal best!** appears once when a later run beats that record. Pausing saves your progress and clears the message. You can keep adding points after you resume.

### The bridge run

The [gameplay video](media/no-hesi.mp4?raw=1) opens with 16 continuous seconds in the Winged M4. The first pass earns a **Razor close** call. The biggest payout comes later, when the M4 stays in the middle lane and passes cars on alternating sides.

| Time | Car alongside | Speed | Combo | Points earned |
| ---: | --- | ---: | ---: | ---: |
| 10.92 s | E30 on the left | 240 km/h | ×7 | 170 |
| 11.38 s | Prius on the right | 244 km/h | ×8 | 3,895 |
| 12.00 s | G 63 on the left | 248 km/h | ×9 | 4,465 |
| 12.50 s | Corolla on the right | 252 km/h | ×10 | 5,035 |

Those four cars take the score from 5,500 to 19,065. Moving left past a Passat and a Focus adds 525 more. The game uses unrounded speed for points.

For this recording, scripted inputs drive the [simulation](../src/sim.ts) at 120 Hz. Each video frame covers two ticks, with the [in-game audio mix](../src/audio.ts) following the same drive. Live play can score slightly differently because the HUD checks for passes when a frame is displayed. The standard `npm run record` command below uses a different drive.

## Graphics and motion

**Speed and road motion** moves the body over gentle undulations and widens the view by up to 6° above 100 km/h. It starts off if your system asks for reduced motion.

Turn on **Speed and road motion** to adjust **Motion blur**. Choose Off, Subtle, Natural or Strong on any preset. Auto uses Subtle on High, Natural on Ultra and Off on the other presets. The blur fades toward the center of the screen and keeps the dashboard sharp. [Compare Off and Strong at 198 km/h on High](motion-comparison.jpg).

**Show FPS** puts a counter in the top right after half a second of driving. It disappears when you pause. The browser remembers both your counter and blur settings.

**Adaptive tessellation** adds detail to bends, banked roads and guardrails on every preset. Distant sections use simpler geometry. [See the road detail, blur and FPS measurements](measurement.md#road-tessellation-motion-blur-and-fps).

When reversing, use the accelerator to stop and shift forward. The game pauses on focus loss. Open **Settings** for fullscreen, weather, graphics, volume, camera options and credits. Choose **Controls** or press **K** on the main menu for the key and gamepad bindings. The settings panel also shows the renderer and any GPU information exposed by the browser.

- **Ultra** renders at up to 125% of each physical viewport dimension with a 4.10 million pixel budget. It uses temporal upscaling, bloom and motion blur, with more detailed ambient occlusion and longer reflections. [Start at the forest on Rocha Summit](http://127.0.0.1:4173/?quality=ultra&car=911&start=6220&route=1).
- **High** renders at the physical viewport resolution with 4× MSAA, higher-resolution mirrors, ambient occlusion and wet-road reflections. [Try High in the Winged M4](http://127.0.0.1:4173/?quality=high&car=wing) or [compare the previous and current High settings in motion](high-clarity.png).
- **Balanced** targets 1.60 million pixels with the forward renderer and antialiasing.
- **Performance** targets 1.02 million pixels with 4× MSAA, shared mirrors and the optimized 911. This is the initial preset on the tested integrated Intel GPU. Balanced and High retain the full player model.
- **Native** renders at the viewport's physical resolution up to the device limit. It uses the same optimized car, lighting and mirror cadence as Performance. [Start in Native with the 911](http://127.0.0.1:4173/?gpu=integrated&car=911&quality=native).

Ultra, Balanced and Performance use pixel budgets. High and Native use the full viewport up to the device limit. Actual dimensions follow the viewport aspect ratio and device pixel ratio. If the GPU reads Intel and you want the highest fidelity, use the Windows launcher. Browsers can disregard GPU preference hints.

For integrated graphics, see the [Intel measurements](integrated.md). Open the [interactive comparison](intel/compare.html) locally to inspect the same views before and after optimization.

**Adaptive · 60 FPS** reduces resolution in steps of 6.25% under sustained load, down to 75% of the starting dimensions. It restores detail as frame time improves. On High, **Effect resolution** adjusts only the reflections and ambient occlusion, from half the scene width and height down to 37.5% of each. The road, cars and instruments stay at full resolution. On Ultra, temporal upscaling restores the scene to the output resolution. On Balanced and Performance, **Resolution** adjusts the whole scene. **Fixed** locks the starting dimensions. Neither mode caps the frame rate.

The **Sun shadows** option moves the shadow map with the car through the open sections of the loop. Toggle it in Driving settings. The sun fades at the tunnel portals, where the overhead fixtures take over. [Compare the old and current rail crossing](lighting-comparison.jpg), with the current view below.

## Verify and extend

Run the following from the repository root. `npm test` uses Node's built-in TypeScript support. The browser checks require Google Chrome installed locally. Start the production preview above for browser scripts unless a row specifies the dev server or launches its own preview. The dev server defaults to port 5173.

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
| `node scripts/menu.mjs` | Verify the pause camera, driving adjustments, all five cars, rain and map travel on the production preview |
| `node scripts/clusters.mjs` | Check all five cockpit displays against the dev server at idle, speed, shifts, limiter and reverse |
| `node scripts/garage.mjs` | Test paint, switching, three cameras, reset and resume. Set `CAR` to wing, competition, rx8, supra or 911 |
| `node scripts/lighting.mjs` | Compare sun on and off, check tunnel isolation and step through five scales. Set `HIGH=1` to verify full-resolution rendering, adaptive effects and switching to Native and back |
| `node scripts/lights.mjs` | Capture all sixteen cars before and during braking. Set `HIGH=1` and `STATION=26150` to cover transmissive glass and lamps on High in the tunnel |
| `node scripts/plates.mjs` | Check the garage shortcut, all five player cars, all 11 traffic models and tunnel lighting on the production preview. Set `DEFAULT_GPU=1` for Performance |
| `npm run bench` | Timed driving on the production preview. Set `CAR=911` and `TAPE=1` for repeatable controls, `FIXED=1` to lock resolution or `BLUR=off` to measure the cost of motion blur |
| `node scripts/lap.mjs` | Drive the loop with the headless test driver. Set `MODEL` to 0 through 4 in garage order. Use `ROUTES=0,1,2,3` for the original three exits. The driver asserts zero contact, so a tight merge can fail this check even after the car rejoins the loop |
| `node scripts/route-drive.mjs` | Drive the 12 branches with normal physics and an empty road. Set MODEL to 0 through 4 |
| `node scripts/drive-start.mjs` | Measure the first four seconds from the Start drive keypress, including audio setup. Open the map from pause |
| `node scripts/engine-drive.mjs` | Check each car’s recording and measure engine output under power and on lift-off in Chrome |
| `node scripts/drive-map.mjs` | Check the map, drive a turn with live traffic and launch five starts. Set ORIGIN to your preview URL |
| `node scripts/map-tour.mjs` | Capture repeatable views. Set ORIGIN to your preview URL and SKY to day, sunset or night |
| `node scripts/handling.mjs` | Test keyboard and simulated stick reversals in Chrome and capture a passing racer |
| `node scripts/steering.mjs` | Measure keyboard pulses and sustained half-stick steering in all five cars |
| `node scripts/traffic.mjs` | Sample the 480-vehicle loop and free-road pace. Set `SEED` for another traffic layout |
| `node scripts/telemetry.mjs` | Record 120 Hz level-surface acceleration and braking traces |
| `npm run record` | Record a scripted pass with tick-indexed controls and the in-game mix against the production preview |

Route image comparison and MP4 export use FFmpeg and ffprobe. The checks write to `artifacts/`. Set `ORIGIN` to override either server URL. The standard capture has a five-second encoder lead-in. Both capture paths queue tick-indexed inputs. On the test laptop use `$env:DEFAULT_GPU='1'` and `$env:CAR='911'` before `npm run record` for the longer Intel warm-up. See [measurement notes](measurement.md) for benchmark settings and recording details.

## Rebuild the map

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

## Reference galleries

Compare [eight in-game views](../references/map-comparison/index.html) or browse [24 real drives](../references/real-drives/index.html) by concept image. Both galleries work offline. The driving clips are visual references and stay outside the game build. A fresh checkout needs Git LFS to retrieve the clips and original concept images.

Open the gallery HTML files locally. Their links on GitHub show the source. The game itself needs none of the reference clips.
