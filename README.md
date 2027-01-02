<h1 align="center">
  <img src="docs/media/no-hesi.webp" width="100%" alt="No Hesi — Meridian Coast. An orange VeilSide Supra crosses Rocha Strait at sunset.">
</h1>

<p align="center">
  <a href="docs/media/no-hesi.mp4?raw=1"><strong>▶︎ Gameplay with audio</strong></a> · 4K60 · 32 s
  <br>
  <a href="#play">Play</a> · <a href="#controls">Controls</a> · <a href="#meridian-coast">Map</a> · <a href="#garage">Garage</a> · <a href="docs/guide.md">Guide</a>
</p>

**No Hesi** is a browser driving game set on the Meridian Coast. Start at 85 km/h on the Pacific Expressway, take the elevated road toward the port or pull away from a quiet mountain overlook. Press **M** in the garage to choose from 27 starting points.

<a href="docs/media/no-hesi.mp4?raw=1">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/threaded-still.webp">
    <img src="docs/media/threaded.webp" width="100%" alt="A Racing Yellow M4 threads traffic on Rocha Strait Bridge, reaches ×10 and moves into the left lane. Download the full gameplay video.">
  </picture>
</a>

**19,590 points on Rocha Strait Bridge.** The yellow M4 clears the Prius by 48 cm. At 12.5 seconds in the full video, watch the silver Corolla fall behind on the right. That pass alone earns **5,035 points** and brings the combo to **×10**.

The [95 MB video](docs/media/no-hesi.mp4?raw=1) opens with the [16-second bridge run](docs/guide.md#the-bridge-run) in one take. Then it’s downtown in the rain and up to Alpine Pass. All footage uses scripted inputs and in-game audio.

## Play

With **Node.js 24**, npm and **Google Chrome** installed, run these commands in the repo.

```sh
npm ci
npm run drive
```

On Windows, you can skip the terminal and double-click **Play No Hesi.cmd**. Choose **Play No Hesi - Integrated.cmd** for integrated graphics. Both launchers install missing dependencies and open a separate Chrome window.

Select **Play** to roll onto Rocha Strait Bridge in the yellow M4. Open **Change car** to pick a car and paint, or select the location at the bottom of the screen to start somewhere else.

Click **Ⅱ** or press **Esc** to pause. The camera curves down to the front of the car while your score and combo stay put. Press **C** while driving to try the pause move from each view. **Resume** returns you to the same driving view.

On desktop, **Settings → Sound & view → Menu style** switches between Time Attack, Gravel Stage, Rotary Endurance and Classic. [Compare the three new designs and camera moves](docs/ui-concepts/apex/index.html) in the local checkout.

<details>
<summary><strong>Chase the 19,590 run from the same stretch of road</strong></summary>

Run `npm run dev` and add `?car=wing&start=10380` to the local URL it prints. You’ll start in the Winged M4 at the west end of the bridge. Pick **Racing Yellow** and leave the gearbox on Automatic.

Keep the Prius on your right. Let the G 63 draw alongside on your left, then pull ahead. At 97.2 km/h and up, close passes build the combo. Each scoring pass resets its five-second clock. A collision banks the run.

To score **Threaded**, pass two cars on opposite sides less than 0.7 seconds apart, leaving under 2.3 m to each. [Full scoring rules](docs/guide.md#scoring)

</details>

## Controls

| Action | Keys | Gamepad |
| --- | --- | --- |
| Accelerate / brake | <kbd>W</kbd> / <kbd>S</kbd> | RT / LT |
| Steer | <kbd>A</kbd> / <kbd>D</kbd> | Left stick |
| Look | <kbd>Q</kbd> / <kbd>E</kbd> or drag | Right stick |
| Cycle cameras | <kbd>C</kbd> | Y |
| Flash headlights | <kbd>F</kbd> | D-pad up |
| Handbrake | <kbd>Space</kbd> | A |
| Reset in a clear lane | <kbd>R</kbd> | X |
| Pause / resume | <kbd>Esc</kbd> | Start |

The arrow keys also steer, accelerate and brake. Hold the brake through a stop to reverse. Press <kbd>C</kbd> to switch between cockpit, chase and hood views.

The delivery van and the G 63 need **two flashes** before they’ll even consider moving over. The Aventador and E46 drivers hold their ground. Of the 480 drivers on the coast, 16 are racers.

[Manual shifting, signals and steering settings →](docs/guide.md#controls)

## Meridian Coast

![In-game Meridian Coast road map with the main loop, eight connecting highways, four local roads and eight parking areas.](docs/media/meridian-roads.webp)

The **30 km main loop** crosses both suspension bridges and Long Cliff Tunnel. Its 12 connecting routes add about **54 km** of road, including shared stretches at the ramps. Open the map with **M** in the garage or pause menu. Choose a marker, select **Set start**, then start or resume the drive.

- **City to waterfront** — Take Downtown Avenue and keep right for Quay Avenue. Follow it under Marina Boulevard and back onto the waterfront, then join Harbor Front.
- **Above the port** — Take Metropolitan Express and peel off onto Port Connector. Look for the ship berths below the cranes.
- **Mountain climb** — Leave the loop on Mountain Link, pass through the rock gallery and merge onto Alpine Pass. Start at Alpine Pass summit for the cableway.

The [route guide](docs/meridian-network.md) lists the junctions, parking areas, performance results and remaining limits. The [photographic study](docs/photographic-references.md) pairs eight in-game views with the real buildings, roads and landscapes that inspired them.

<p align="center">
  <img src="docs/media/harbor.webp" width="49%" alt="A Pacific Blue M4 Competition passes a delivery van above the container port on Harbor Front.">
  <img src="docs/media/alpine.webp" width="49%" alt="A Carmine 911 on Alpine Pass, with snow falling over the road.">
</p>

Set **Sky** and **Weather** separately. Rain costs you grip and brings the wipers out. Up on Alpine Pass it comes down as snow. Close-pass scoring is on by default. You can turn it off under **Settings → Sound & view**. Your browser remembers your choice.

![The Porsche 911 cockpit in downtown traffic, passing a van at sunset while the wipers push rain off the windshield.](docs/media/wipers.webp)

## Garage

| Rear view | Car and instruments |
| --- | --- |
| <img src="docs/media/wing.webp" alt="BMW M4 Winged in Racing Yellow" width="240"> | **BMW M4 Winged** · 8-speed AWD<br>The shift lights close in from both ends. |
| <img src="docs/media/competition.webp" alt="2021 BMW M4 Competition in Isle Green" width="240"> | **2021 BMW M4 Competition** · 8-speed RWD<br>Read speed on the left. The rev needle sweeps counterclockwise on the right. |
| <img src="docs/media/rx8.webp" alt="Pandem Mazda RX-8 in Carmine" width="240"> | **Pandem Mazda RX-8** · 6-speed RWD<br>Right-hand drive, with a 9,000 RPM rotary. [Look inside on Rocha Summit.](docs/media/rotary.webp) |
| <img src="docs/media/supra.webp" alt="VeilSide GR Supra in Ember" width="240"> | **VeilSide GR Supra** · 8-speed RWD<br>The rev arc wraps around the gear display and runs all the way to 7,400 RPM. |
| <img src="docs/media/911.webp" alt="Porsche 911 in Glacier Silver" width="240"> | **Porsche 911** · 8-speed AWD<br>The central tachometer shows speed and gear. Check the right dial for boost and oil temperature. |

Hold <kbd>P</kbd> in the garage with settings closed. Look for **SRVS 33** on the Winged M4 and **SRI 46** on the Supra.

[All five cockpits](docs/garage.jpg) · [Dashboard close-ups](docs/guide.md#cockpit-instruments) · [Plate close-ups](docs/plates.png) · [Graphics presets](docs/guide.md#graphics-and-motion)

## Under the hood

A [web worker](src/worker.ts) runs the [driving simulation](src/sim.ts) at 120 Hz. [Three.js](src/view.ts) draws the road using WebGPU or WebGL 2. These commands run the tests and build the production game.

```sh
npm test
npm run build
```

[Verification and recording](docs/guide.md#verify-and-extend) · [Map builds](docs/guide.md#rebuild-the-map) · [Engineering notes](docs/engineering.md) · [Benchmarks](docs/measurement.md) · [Integrated graphics](docs/integrated.md) · [Asset workflow](docs/assets.md)

## Credits

Original code © 2026 Sarvesh M, under the [MIT license](LICENSE). Models, textures, recordings and fonts keep their own licenses. See the [asset registry](assets/registry.json), [in-game credits](public/credits.html) and [vehicle audit](docs/inspection.md).

**Keep the build local pending a distribution review.** Seven vehicle sources have noncommercial terms. The E46 source references another game and its underlying rights are unclear.

Made with ❤️
