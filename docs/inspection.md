# Pre-conversion vehicle audit · 30 December 2026

**Current status.** The [local build](../README.md) now uses all 16 vehicles. Both M4s, the RX-8, the Supra and the 911 are playable. The other 11 supply traffic. This audit records the original source condition and recommendations before conversion.

Inspected all 16 vehicle models in `3d model hunt-sarvesh`. 2,629,338 source triangles · 209.12 MiB · 6 new files.

The 911 is the only playable conversion from this folder. Passat, Corolla and the winged M4 already have optimized NPC versions with the cabins stripped. Use the supplied originals for player work. The other twelve vehicles have no conversion in the runtime registry.

For the next player car, the Passat has the easiest steering and road-wheel rig. The Focus ST is the strongest new download for a sporty, lightweight cockpit. The Corolla has clear existing dials. The winged M4 has a complete high-detail interior once its material is corrected.

The Prius, Express, NPR and E30 are the four traffic-first picks. Only the Prius warrants a second look as a budget player conversion. The Focus ST can also supply a hatchback NPC. The seven models with noncommercial terms need a separate release decision for either role.

[Visual audit with driver and exterior views](../artifacts/inspection/vehicle-audit.html) · [Cockpit comparison](../artifacts/inspection/cockpit-index.jpg) · [Vehicle spreadsheet](../artifacts/inspection/vehicle-audit.csv) · [Source inventory with file hashes](../assets/inspection.json) · [Runtime credits](../assets/registry.json)

The illustrated report and spreadsheet live in the local artifacts folder. The tables and conversion notes below remain available without those files. The six additions since the first review are 2013 Ford Focus ST, 2005 BMW M3 E46 GTR, 2012 Toyota Prius, 2003 Chevrolet Express / GMC Savana 2500, 2017 Isuzu NPR, BMW M3 E30.

## Player selection

| Vehicle and source | Recommendation | In game | License | Triangles | GLB MiB | Base image MiB | Meshes | Draws, outside / inside |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| [Porsche 911](https://sketchfab.com/3d-models/porsche-911-with-interior-877b1bc1739f4a2bb65d62fd7ffd9f75) · LHD | Playable now | Playable | BY | 423,947 | 38.82 | 204.25 | 78 | 88 / 73 |
| [Volkswagen Passat B8](https://sketchfab.com/3d-models/volkswagen-passat-b8-98c3a29331834026838439c38e5a97e4) · LHD | Player candidates | NPC in game | BY | 200,231 | 15.85 | 4.00 | 26 | 28 / 21 |
| [2013 Ford Focus ST](https://sketchfab.com/3d-models/2013-ford-focus-st-3895f5de52254c73b34ffe295990ec54) · LHD | Player candidates | Local only | BY | 64,682 | 3.74 | 6.50 | 188 | 392 / 231 |
| [2014 Toyota Corolla E180 EU](https://sketchfab.com/3d-models/2014-toyota-corolla-e180-eu-with-interior-36f95efb0585464cae43a25a3b3392e8) · LHD | Player candidates | NPC in game | BY | 84,398 | 17.64 | 102.25 | 59 | 60 / 54 |
| [BMW M4 with rear wing](https://sketchfab.com/3d-models/bmw-m4-4f23f654344945e2b291a957e5d2025a) · LHD | Player candidates | NPC in game | BY | 533,906 | 22.33 | 24.67 | 55 | 67 / 45 |
| [2021 BMW M4 Competition](https://sketchfab.com/3d-models/2021-bmw-m4-competition-d3f07b471d9f4a2c9a2acf79d88a3645) · LHD | Conditional cockpits | Local only | BY-NC | 117,180 | 19.08 | 96.71 | 202 | 212 / 142 |
| [2017 Pandem Mazda RX-8 V1](https://sketchfab.com/3d-models/2017-pandem-mazda-rx-8-v1-aero-kit-203789cc802846398a191939871bc9ff) · RHD | Conditional cockpits | Local only | BY-NC-SA | 153,503 | 14.60 | 104.25 | 52 | 107 / 70 |
| [2025 VeilSide GR Supra VFS90R](https://sketchfab.com/3d-models/2025-veilside-tomos-toyota-gr-supra-vfs90r-9d3ad703728c4a85a441ff6c7bf22c5c) · LHD | Conditional cockpits | Local only | BY-NC-SA | 297,242 | 16.67 | 26.51 | 60 | 123 / 86 |
| [2020 Mercedes-AMG G 63](https://sketchfab.com/3d-models/2020-mercedes-benz-g-class-amg-g63-52296f1a65d54a85a2ed7cb67604e554) · LHD | Conditional cockpits | Local only | BY-NC | 230,325 | 14.81 | 27.64 | 707 | 1,416 / 655 |
| [Lamborghini Aventador](https://sketchfab.com/3d-models/lamborghini-aventador-e328d9f5dcfd48bdbe8c73324b52ece3) · LHD | Conditional cockpits | Local only | BY-NC | 211,767 | 13.50 | 7.89 | 987 | 1,980 / 1,059 |
| [1990 Mercedes-Benz 190E Evo II](https://sketchfab.com/3d-models/1990-mercedes-benz-190e-25-16-evolution-ii-2cb59dfa2f104d1385b184916a93ad6c) · LHD | Conditional cockpits | Local only | BY-NC-SA | 36,731 | 3.19 | 9.75 | 62 | 131 / 75 |
| [2005 BMW M3 E46 GTR](https://sketchfab.com/3d-models/2005-bmw-m3-e46-gtr-nfs-most-wanted-2999936a393340c0a389c6bd31961a63) · LHD | Conditional cockpits | Local only | BY-NC-SA | 83,736 | 5.75 | 48.75 | 45 | 94 / 65 |
| [2012 Toyota Prius](https://sketchfab.com/3d-models/toyota-prius-2012-04eaf6b288cc466785365b7d985e3b29) · LHD | Traffic first | Local only | BY | 19,068 | 3.43 | 14.75 | 25 | 31 / 23 |
| [2003 Chevrolet Express / GMC Savana 2500](https://sketchfab.com/3d-models/2003-chevrolet-express-gmc-savana-2500-cargo-van-ed2a0b37a01e4e51ba5b82c35d4a9dae) · LHD | Traffic first | Local only | BY | 31,240 | 3.96 | 23.25 | 32 | 67 / 42 |
| [2017 Isuzu NPR](https://sketchfab.com/3d-models/2017-isuzu-npr-47c66a3c8b424a699db3fa072567d269) · LHD | Traffic first | Local only | BY | 24,121 | 2.44 | 4.52 | 27 | 28 / 19 |
| [BMW M3 E30](https://sketchfab.com/3d-models/free-bmw-m3-e30-ac3c7013434e403e8faff87948caf422) · LHD | Traffic first | Local only | BY | 117,261 | 13.31 | 72.00 | 30 | 61 / 41 |

The RX-8 has the only right-hand-drive cockpit. At 1,980 and 1,416 exterior draws respectively, the Aventador and G 63 need aggressive batching. The 533,906-triangle winged M4 needs geometry reduction. The Focus ST uses only 6.50 MiB of base images, but its 392 exterior draws still merit batching.

## NPC roster

| Vehicle | Role | Traffic conversion |
| --- | --- | --- |
| 2014 Toyota Corolla E180 EU | Current NPC | Already in traffic as the E180. Retain the existing lightweight sedan. Start the player build from the original file. |
| Volkswagen Passat B8 | Current NPC | Already in traffic. Reuse its road alignment and exterior detail levels. The deployed Passat has no driver cabin. |
| BMW M4 with rear wing | Current NPC | Already used as a passing car. Keep the optimized traffic copy and its wing. This file is distinct from the stock M4 Competition. |
| 2012 Toyota Prius | New NPC priority | Best first addition to everyday traffic. Lowest triangle count of all 16. Preserve the wedge profile and vertical rear lamps. Remove static instrument graphics from the NPC. |
| 2003 Chevrolet Express / GMC Savana 2500 | New NPC priority | Good delivery traffic. Use a longer collision box and larger lane-change gaps. Retain the tall rear doors and dark bumpers, and batch the lamps separately. |
| 2017 Isuzu NPR | New NPC priority | One source can supply two traffic variants. Select a single box per truck, then calibrate the overhang, ground plane, collision height and following distance. |
| BMW M3 E30 | New NPC option | Use as occasional classic traffic. Simplify the lattice rims and remove unnecessary maps. Keep the small spoiler and rectangular lamps. |
| 2013 Ford Focus ST | New NPC option | Strong everyday hatchback for traffic. Keep its rear spoiler and taillamp shapes. Merge the trim, strip the cabin and simplify the wheels before spawning multiple copies. |

Keep the 911 in the player fleet. See the conditional group below for the seven other traffic assessments. The [current asset summary](assets.md) lists the reduced triangle counts for existing NPCs.

## Playable now

### Porsche 911 · LHD

**Playable in the current build.** Deep dashboard, center tachometer, lap timer, door trim and both mirrors. The open driver door and dark screens are features of this raw file. The game closes the door and drives the steering and instruments.

The existing flat-six conversion separates the steering wheel across twelve materials, closes door 114, partitions wheels 42/44/45/61 and isolates brake 23. Keep the camera and controls from that conversion. Keep as the player benchmark. Any traffic variant would need its own closed, reduced exterior. The raw file has the largest image footprint here.

`porsche_911_with_interior.glb` · +X forward · ×1 preview · 37 materials · 46 images · largest 2048 × 2048 · [n.brizitskaya](https://sketchfab.com/n.brizitskaya) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## Player candidates

### Volkswagen Passat B8 · LHD

**Easiest steering and wheel conversion.** Analog dials, center display, shifter, climate controls and navigation are present. The door panels are simple. Replace the static needles and speed readout, and reduce the windshield tint from inside.

Independent STWHEEL group 28 contains meshes 30/31. Wheel groups 32/36/40/44 have centered pivots. Exclude collider 4. Keep the source cabin and simplify the 60,649-triangle chrome mesh 11.

`volkswagen_passat_b8.glb` · +Z forward · ×1 preview · 13 materials · 1 images · largest 1024 × 1024 · [🇷🇴シRuletăシ🇷🇴](https://sketchfab.com/romanian_guy_0069) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

### 2013 Ford Focus ST · LHD

**Best new compact cockpit.** Modeled instrument binnacles, upper dash pod, manual shifter, vents, door switches and yellow seat bolsters. The main dial faces and center screen are dark. The gauge surfaces are well placed for live instruments.

Regroup steering pieces near 147/151/159/167/179/286/298/300/303 around the steering column. Inspect 195/199/307 for the instruments. Wheel groups 6/573/586/611 have useful origins. Batch the 188 mesh nodes.

`2013_ford_focus_st.glb` · +Z forward · ×100 preview · 36 materials · 14 images · largest 512 × 512 · [007](https://sketchfab.com/tangwang920) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

### 2014 Toyota Corolla E180 EU · LHD

**Best everyday sedan cabin.** Clear analog cluster, detailed steering controls, automatic selector and full center stack. The gauges are static. Lighten the driver view through the dark glass and animate the needles.

Steering group 61 contains 62–64. Gauge surfaces include 54/56/69. Split wheel meshes 21–24 by corner under group 20. Reduce the 102.25 MiB of base image data while protecting dashboard text.

`2014_toyota_corolla_e180_eu_with_interior.glb` · +Z forward · ×1.04 preview · 33 materials · 27 images · largest 1024 × 1024 · [Armored Wave](https://sketchfab.com/armoredwave) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

### BMW M4 with rear wing · LHD

**Best CC BY sports coupe after repair.** Digital dials, paddle controls, full console and trim. In the original render the rim and trim disappear. Setting InteriorA to opaque with depth writes restored the wheel, badge and dash in the test. The readouts are still static.

Extract steering from node 40. Split 105/108/111/114/118/121/124/127/130 by corner and center the pivots. Preserve the fixed cabin while reducing the heaviest source geometry in this set.

`bmw_m4.glb` · +Z forward · ×0.337 preview · 30 materials · 18 images · largest 2048 × 2048 · [Huzaifa Zaeem](https://sketchfab.com/huzaifainnovator) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## Conditional cockpits

### 2021 BMW M4 Competition · LHD

**Strong rig with a posed front axle.** Full steering controls, digital cluster, center display and white seats. Correct the bright trim, check the glass and replace static readouts. This is the stock car.

Steering group 164 contains 165–169. Straighten the front wheels from about 20° before centering tires 47/187/220/229 and rims 51/175/204/201. The explode clip moves doors and a brake part. Reduce the 4K map. Conditional coupe for traffic alongside the winged M4. Keep the different rear lamps and stock body. Avoid loading both raw M4s.

`2021_bmw_m4_competition.glb` · +Z forward · ×0.725 preview · 57 materials · 18 images · largest 4096 × 4096 · [Ricy](https://sketchfab.com/ngon_3d) · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)

### 2017 Pandem Mazda RX-8 V1 · RHD

**Only right-hand-drive cockpit.** Right-hand wheel, readable dial graphics, detailed stereo and climate panel, manual shift and contrasting seats. The static instrument textures need live overlays. Mount the camera and mirror views on the right.

Extract the wheel from cabin 42. Use BBS groups 78/82/86/90 as references and collect the twelve tire pieces by corner. Check the wide fenders, wing and diffuser against the collision envelope. Distinctive occasional tuner. Protect the rear aero silhouette while reducing distant wheel detail. Downsample the cabin maps for the player copy and remove them from traffic.

`2017_pandem_mazda_rx-8_v1_aero_kit.glb` · +Z forward · ×100 preview · 28 materials · 25 images · largest 2048 × 2048 · [Ddiaz Design](https://sketchfab.com/ddiaz-design) · [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)

### 2025 VeilSide GR Supra VFS90R · LHD

**Detailed modified cockpit after repair.** Bucket seats, digital cluster, exposed steering hub and central screen. The rim vanishes with the source transparency. An opaque InteriorA with depth writes restored the rim and console in the test. Refit the eyepoint for gauge visibility.

Extract the wheel from the 82,372-triangle interior 70. Wheel nodes are 18/32/46/60. The seven-joint skin includes brake parents 7/21/35/49. Keep calipers independent of wheel rotation. Rare tuner traffic only after reducing the engine, wheels and cabin. Preserve the wide arches and rear aero. Verify the body width in lane changes.

`2025_veilside_tomos_toyota_gr_supra_vfs90r.glb` · +Z forward · ×100 preview · 36 materials · 53 images · largest 1024 × 1024 · [Ddiaz Design](https://sketchfab.com/ddiaz-design) · [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)

### 2020 Mercedes-AMG G 63 · LHD

**Detailed SUV with blank displays.** Good wheel controls, vents, switchgear, mirrors and door trim. The wide display panel is blank. Build a visible cluster and check the tall driver sightline.

Separate steering pieces around 2111/2069/2072. Wheels use groups 518/903/1288/1673 with separate calipers. Merge the 707 mesh nodes by material and test the cabin again. Use as an occasional large SUV after batching. Allow for the spare tire on the rear door, roof height and wider turns.

`2020_mercedes-benz_g-class_amg_g63.glb` · +Z forward · ×100 preview · 30 materials · 40 images · largest 1024 × 1024 · [Outlaw Games™](https://sketchfab.com/Outlaw_Games) · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)

### Lamborghini Aventador · LHD

**Detailed supercar with blank displays.** Low seating position, paddles, switches, center stack, pedals and patterned seats. Both displays are dark and the glazing is heavily tinted. The downloaded car has a different ID from the wish list entry.

Separate steering in interior 9. Wheel groups 66/673/1370/2067 have usable centers. Rotate from +X and consolidate 987 mesh nodes. Check forward visibility and near clipping. Occasional exotic only after batching. The source has the highest raw draw count. Preserve the splitter, tail and wing in the exterior versions.

`lamborghini_aventador.glb` · +X forward · ×100 preview · 19 materials · 16 images · largest 512 × 512 · [Outlaw Games™](https://sketchfab.com/Outlaw_Games) · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)

### 1990 Mercedes-Benz 190E Evo II · LHD

**Simple classic with separate steering.** Recognizable analog instruments, vents, heater controls, shifter and mirrors. Most detail comes from flat textures. Rebuild the close-up dial faces and smooth the faceted rim for a convincing player view.

Wheel group 31 contains mesh 32 with just 204 triangles. The cabin is in 104. Tires 4/18/20/100 and rims 6/16/22/88 align with the axles. Good classic sedan for traffic. Preserve the tall wing, squared body and lamps. The low source triangle count makes it one of the lighter conditional cars.

`1990_mercedes-benz_190e_2.5-16_evolution_ii.glb` · +Z forward · ×1 preview · 10 materials · 9 images · largest 1024 × 1024 · [OUTPISTON](https://sketchfab.com/outpiston) · [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)

### 2005 BMW M3 E46 GTR · LHD

**Race cockpit with unresolved provenance.** Stripped race interior with a cage, wheel, small digital dash, shifter and switch panel. The display is static. The upload explicitly refers to NFS Most Wanted. Verify the origin of the mesh and livery before considering any release.

Extract steering from cabin 52. Hubs 48/50/87/89 are separate but the tires share 83. Split them by corner and create neutral pivots. Keep out of distributed traffic pending provenance review. The cage and wing are visible through or above the body and would need to survive simplification.

`2005_bmw_m3_e46_gtr_-_nfs_most_wanted.glb` · +Z forward · ×100 preview · 14 materials · 34 images · largest 2048 × 2048 · [Ddiaz Design](https://sketchfab.com/ddiaz-design) · [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)

## Traffic first

### 2012 Toyota Prius · LHD

**First new NPC · basic player option.** There is a real cabin. The central digital strip, map, mirror and selector are visible. The image detail and rim geometry are coarse up close. A secondary player conversion would need a sharper cluster, wheel and trim.

Cabin 17 contains a roughly 260-triangle wheel. Split 23–25 by corner and exclude the small cabin fragment in 25. Recenter, ground and rotate the −Z source. Its original length is about 19 units.

`toyota_prius_2012.glb` · −Z forward · ×0.235 preview · 23 materials · 10 images · largest 1024 × 1024 · [Doz3](https://sketchfab.com/Doz3) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

### 2003 Chevrolet Express / GMC Savana 2500 · LHD

**Best delivery van.** Wheel and dashboard volumes exist, but the instrument area is a blur. The modeled TrafficInterior is sufficient through the glass. A driver conversion needs a new dashboard, wheel, trim and gauges.

Cabin 24 has 2,535 triangles and no separate steering. Pair tires 34/42/50/58 with rims 36/44/52/60. Rebuild their pivots at the actual hubs.

`2003_chevrolet_express_gmc_savana_2500_cargo_van.glb` · +Z forward · ×100 preview · 15 materials · 16 images · largest 1024 × 1024 · [Ddiaz Design](https://sketchfab.com/ddiaz-design) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

### 2017 Isuzu NPR · LHD

**Box truck with two overlapping bodies.** High cab with a faceted wheel and flat instrument image. The driver view lacks close-up controls. The cab would need extensive replacement for a playable vehicle.

Cab 46 lacks independent steering. Wheel pivots 50/52/54/56 are useful. Select either refrigerated nodes 16–32 plus 42/44 or dry box 34–40. The parts overlap in the source.

`2017_isuzu_npr.glb` · +Z forward · ×1 preview · 18 materials · 6 images · largest 1024 × 512 · [danyildizhs](https://sketchfab.com/danyildizhs) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

### BMW M3 E30 · LHD

**Classic traffic with a blacked-out cabin.** The exterior is detailed, but the interior is black. Neutral shading reveals headrests, a crude wheel and a block dashboard. No usable cockpit instruments are visible. A first-person conversion would require a new cabin.

BLACKOUT node 8 includes a roughly 164-triangle wheel. Straighten the front wheels from about 28.7°. Tires 17/27/37/47 and rims 15/25/35/45 have useful centers.

`free_bmw_m3_e30.glb` · +Z forward · ×1 preview · 15 materials · 18 images · largest 1024 × 1024 · [Martin Trafas](https://sketchfab.com/Bexxie) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## Method and limits

Inspected each original GLB from the front, rear, driver seat and cabin center. A fifth render with a uniform opaque material exposed hidden geometry. Two additional cockpit renders tested a depth-writing opaque interior on the winged M4 and Supra. All changes were in memory. The inspection views use neutral lighting and estimated seat positions.

A player candidate has a useful wheel, dashboard, controls and driver sightline. No raw GLB supplied a driving animation. Only the stock M4 has a clip, and only the Supra has a skin. All new player conversions still need live instruments, steering and wheel tests, mirrors, view calibration, physics and road testing. A traffic conversion needs reduced exterior meshes, working lights, rolling wheels, grounding and collision bounds.

Node indices are zero-based in the original file. Wheel and steering components inside merged meshes are inferred from geometry. Confirm selection before cutting. The forward axis and scale multiplier describe the inspection setup. Recheck physical dimensions after removing open doors, duplicate bodies, colliders and trim.

Source triangles include every mesh instance, even hidden or overlapping parts. Draw counts are single-frame WebGL calls for the full source in the exterior and driver views at 900 × 500. Framing, transparency and culling change them. These are diagnostic counts only. No gameplay FPS or GPU memory benchmark was run.

Base image MiB sums width × height × 4 for each embedded image at mip level zero. The estimate excludes mipmaps, GPU format selection, deduplication and geometry. It indicates relative texture cost. Compressed GLB size is a separate measurement.

## Licenses and source coverage

Nine files carry CC BY, three carry BY-NC and four carry BY-NC-SA. All are version 4.0. Preserve credits, original and license links, and describe changes. NC limits use to noncommercial purposes. SA also requires shared adaptations to follow the same license terms. Uploader metadata does not verify ownership of meshes, marks or liveries. The E46’s game reference warrants extra provenance checks.

[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) · [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)

Eight of the 15 links in cars.txt match embedded Sketchfab IDs. The downloaded Aventador is a different upload by Outlaw Games and has a modeled cabin. The supplied 911 differs from the GT3 RS link. The seven entries below have no matching GLB in this folder.

- [2021 BMW M3 G80](https://sketchfab.com/3d-models/2021-bmw-m3-g80-f153f11578314facb9f03ff96b3eed7a)
- [Porsche 911 GT3 RS Weissach](https://sketchfab.com/3d-models/porsche-911-gt3-rs-weissach-549c25c48c474274be5373f1f2fe20a8)
- [Hyundai Ioniq 5 N](https://sketchfab.com/3d-models/hyundai-ioniq-5n-detailed-interior-82ee61155b3442449b7627f31c3510aa)
- [1970 Nissan Skyline](https://sketchfab.com/3d-models/1970-nissan-skyline-high-poly-interior-b00cbb09d26449d3ae89f0ec3f534bfe)
- [2023 Audi R8 print model](https://sketchfab.com/3d-models/life-sized-11-2023-audi-r8-3d-printing-38c99916da9d4e03821cb8c185effe7a)
- [Aventador with interior (different ID)](https://sketchfab.com/3d-models/lamborghini-aventador-with-interior-36eb1fa54a0d4be695d4cd90c30f4ff1)
- [Ferrari 812 Super Fast GT3](https://sketchfab.com/3d-models/ferrari-812-super-fast-gt3-8fce17080c2142b5910c09d7e180bd1e)

The 27 files include 16 unique GLBs, eight ambientCG ZIPs, one HDR panorama and two text files. All 88 archive entries passed CRC checks. Asphalt031, Asphalt033, Concrete049 and Road012A each have 1K and 2K versions. The included .blend and .usdc files belong to these material packs. Cloudy Cliffside Road 2K supplies the overcast sky. The current road.txt is empty. See the [material manifest](../assets/local-pack.json) and [earlier download review](luna-sources.md).

## Reproduce the source inventory

1. Run `node scripts/inspect-cars.mjs`. It checks GLB lengths, skips external resources and writes metadata, bounds and per-node tables to `artifacts/inspection/`. Match hashes before using any node numbers above.
2. Run `node scripts/sheet.mjs` to compare the front and rear of every original. The cabin audit used additional local inspection views and geometry checks. The standard contact sheet only contains exterior views.
3. Follow the [vehicle rebuild instructions](assets.md) to regenerate the current models and credits.
4. To verify the 911, build and start the production preview, set `$env:CAR='911'` in PowerShell and run `node scripts/garage.mjs`.
