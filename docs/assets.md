# Asset provenance and rebuilds

All runtime files are local. A working installation needs no third-party API key, network asset request, paid subscription or manual model download. The game requests files from its own origin. The registry records the author, landing page or source file, direct download when applicable, license, changes and delivered SHA-256. It is the authoritative list for third-party credits.

The expanded map reuses existing scans and models. [Metro Center and the strait](metro-scenery.md) and [Coastal scenery](coastal-scenery.md) document their sources and changes. The new road layouts, traffic fixtures, signs and relief map are generated locally from the road and terrain data. The new driving images are captures of the running game. The [photographic study](photographic-references.md) links to the reference images at their original publishers. Those images are excluded from the runtime and the repository.

### Visible skies

The daylight and sunset panoramas come from Poly Haven’s [Kloofendal](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) and [Qwantani](https://polyhaven.com/a/qwantani_sunset_puresky) skies, released under [CC0](https://polyhaven.com/license). Run `node scripts/sky-detail.mjs` with the optional offline `sharp` package, followed by `node scripts/registry.mjs`. The script verifies the SHA-256 of the 4K HDR inputs and encodes the upper 112.5 degrees as 4096 × 1280 log RGB in lossless WebP. Each panorama caps radiance at 22 to match the lighting texture. The full 2K HDR panoramas still drive reflections, the rainy sky and image-based lighting. The visible clear-sky maps occupy 20 MiB each when expanded to RGBA8 on the GPU. Sunset loads on demand.

## Vehicles and environments

The [source audit](inspection.md) covers all 16 user-supplied GLBs. Each appears once in the local lineup. The [player converter](../scripts/players.mjs) preserves steering geometry and independent wheels and calipers. It reduces small or hidden detail, keeps UV boundaries, resizes maps and combines compatible surfaces. The [911 importer](../scripts/flat-six.mjs) retains the full mesh and provides a separate basis for its compact version. [Compare exterior and cockpit views](garage.jpg).

| Playable model | Source triangles | Full driving model | Compact geometry | Full GLB in MB |
| --- | ---: | ---: | ---: | ---: |
| M4 Winged | 533,906 | 198,955 | 198,955 | 9.18 |
| M4 Competition | 117,180 | 77,854 | 77,854 | 5.09 |
| Pandem RX-8 | 153,503 | 90,245 | 90,245 | 8.42 |
| VeilSide Supra | 297,242 | 154,528 | 154,528 | 9.24 |
| 911 | 423,947 | 423,947 | 224,333 | 38.38 |

The Competition, RX-8, Supra, G63, 190E, Aventador and E46 carry noncommercial terms in the supplied metadata. The RX-8, Supra, 190E and E46 also carry ShareAlike terms. The E46 upload references another game. Its original authorship and permission to redistribute remain unverified. Keep this build local pending review. The [registry](../assets/registry.json) and [credits](../public/credits.html) preserve individual sources, creators, reported licenses and modifications.

## Traffic

The [commuter conversion](../scripts/commuters.mjs) keeps opaque shells and separate lamps, removes the cabins and engine detail and bakes trim colors into vertices. It samples visibility from 49 directions with a 6 cm safety margin. It retains a face if any sample exposes a corner or its center. This conservative pass removed 66,558 additional triangles. It cannot prove every hidden surface is gone. The converter protects the tire outline, welds vertices, quantizes normals and reorders indices. Close traffic uses four instances of one wheel mesh. The far meshes include fixed wheels.

| Body | Driver | Source | Near | Far | Horizon |
| --- | --- | ---: | ---: | ---: | ---: |
| Toyota Corolla E180 | Normal | 84,398 | 17,996 | 6,015 | 1,928 |
| Volkswagen Passat B8 | Normal | 200,231 | 21,063 | 6,017 | 1,889 |
| Toyota Prius | Normal | 19,068 | 13,440 | 6,016 | 1,885 |
| Chevrolet Express | Normal | 31,240 | 18,252 | 5,927 | 1,915 |
| Isuzu NPR | Normal | 24,121 | 10,953 | 5,458 | 1,616 |
| BMW M3 E30 | Normal | 117,261 | 21,034 | 6,001 | 1,959 |
| Ford Focus ST | Normal | 64,682 | 19,496 | 6,004 | 1,895 |
| Mercedes G63 | Normal | 230,325 | 24,990 | 6,364 | 1,873 |
| Mercedes 190E | Normal | 36,731 | 20,820 | 6,014 | 1,958 |
| Lamborghini Aventador | Fast | 211,767 | 20,927 | 6,107 | 1,847 |
| BMW M3 E46 GTR | Fast | 83,736 | 20,585 | 5,999 | 1,969 |
| **Total triangles** | | **1,103,560** | **205,628** | **65,634** | **20,734** |

The table counts one complete vehicle of each type, including all four wheels. The 11 original files total 102,345,624 bytes. All three traffic detail levels combined occupy 6,065,580 bytes, including the shared horizon GLB. This 94.1% reduction measures file size. The [plate renderer](../src/plates.ts) adds small markings to nearby commercial vehicles separately. Draw cost varies with the camera, distance and traffic mix.

## Rear license plates

The user supplied a visual reference for the black brushed finish and specified the two personal numbers. All [lettering profiles](../src/plateType.ts), [metal textures, fasteners and trim](../src/plateMetal.ts) and [Port Meridian seals and printed numbers](../src/registrations.ts) are original project artwork generated locally. The reference photograph stays outside the build. Ordinary plates use installed system fonts. No new font files, models or third-party textures are distributed. The [plate mounts](../src/plates.ts) fit the user-supplied cars and replace their old rear inserts at runtime. The source GLBs remain unchanged.

## Environments

[Poly Haven](https://polyhaven.com/license) supplied CC0 surface maps and the [sunset HDR panorama](https://polyhaven.com/a/the_sky_is_on_fire). The renderer remaps its lower horizon to avoid duplicate buildings and uses the environment for lighting. The scanned [asphalt](https://polyhaven.com/a/asphalt_track) and [concrete](https://polyhaven.com/a/concrete) use separate color and normal maps. The port atlas combines container, ground and facade imagery, a Jacaranda leaf mask and generated building variations. District geometry, signs and road markings are original.

Materials from the local [ambientCG](https://docs.ambientcg.com/license/) scans vary the shoulders, lane aggregate, water film and concrete. The optional [overcast HDR](https://polyhaven.com/a/cloudy_cliffside_road) is from Poly Haven. See [the source manifest](../assets/local-pack.json).

The dashboard and road sign lettering use local system fonts. The menu includes Barlow and Barlow Condensed from [the Barlow Project](https://github.com/jpt/barlow) under the SIL Open Font License. The license files ship in `public/fonts/`.

## Integrated graphics assets

The compact 911 preserves the steering assembly and protects the instrument panel, visors and other close surfaces. [The compacting script](../scripts/compact-911.mjs) joins compatible primitives with [glTF Transform](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/functions/src/join-primitives.ts#L48-L140) and [resizes selected maps](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/functions/src/texture-compress.ts#L269-L302). [The horizon generator](../scripts/horizon.mjs) derives a third set of silhouettes from the eleven traffic models. Keep all of the source credits in [horizon.json](../assets/horizon.json).

The [block texture pipeline](../scripts/block-textures.mjs) converts five 2K surface maps and 156 car images to GPU blocks with full mip chains. It uses [Microsoft DirectXTex texconv](https://github.com/microsoft/DirectXTex/wiki/Texconv) and the [MSFT_texture_dds extension](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Vendor/MSFT_texture_dds/README.md). The BC7 variants share the geometry of each corresponding compact car. These variants have larger local files and smaller GPU texture payloads. The original source files and the uncompressed runtime paths remain available. The free [December 2026 executable](https://github.com/microsoft/DirectXTex/releases/download/dec2026/texconv.exe) used here matched the release SHA-256 `0b45ededa2cd2ef99e90bdbbc4c201ed96e1cf6497ce188c8a6aedca91f7fa3c` and had a valid Microsoft signature. It is an offline build tool only.

To regenerate the local fleet, keep the audited source GLBs in `3d model hunt-sarvesh` and run these commands in PowerShell. Set `TEXCONV` to the executable if it is outside `.tools/directxtex/`. The optional `TEXCONV_GPU` selects the offline encoder's adapter. On this machine GPU 1 was the RTX.

```powershell
node scripts/players.mjs
node scripts/flat-six.mjs
node scripts/compact-911.mjs
node scripts/commuters.mjs
node scripts/horizon.mjs
$env:TEXCONV_GPU='1'
node scripts/block-textures.mjs
node scripts/registry.mjs
```

## Audio

The volume, wind, skid, road, traffic-pass and convolution paths operate on the CC0 recordings in [the registry](../assets/registry.json). Each player car has its own engine, built by [engine-banks.py](../scripts/engine-banks.py) from the recordings in [engine-sounds.json](../assets/engine-sounds.json). The builder follows each recording's firing frequency and sorts real engine cycles by speed. [The worklet](../public/sound/engine-worklet.js) then plays them at exactly the car's current RPM, with separate cycles on and off the throttle. Turbo whistle, blow-off, shift cracks and overrun pops are synthesized in [engineVoice.ts](../src/engineVoice.ts). The Supra's whistle pitch follows the dyno recording. Its lift-off flutter is synthesized from beat gaps, pitch and loudness measured in a [Sample Focus clip](https://samplefocus.com/samples/blow-off-valve-supra-stutututu) supplied by the owner. The clip itself is not included. The Wikimedia Commons files are marked CC BY 3.0 by their uploader and were still awaiting license review in December 2026. The M4 clips are the earlier S55 car except the G80 M3, which has the S58. The 911 clip is a naturally aspirated GT3. [Chippy569's recordings](https://freesound.org/people/Chippy569/sounds/162507/) remain as a fallback for browsers without audio worklets. The in-cabin mix is filtered. The impact sound is a filtered transient from a skid recording. There is no music.

For higher fidelity, prioritize lossless recordings of the exact cars, dedicated exterior pass-bys for the different body types, a crash sample library and a physically measured cabin impulse response. These are future upgrades. No files are outstanding for the existing drive.

## Regenerating assets

Generated GLBs are already included. Run from the project root after `npm ci`.

```powershell
node scripts/source.mjs
.\scripts\sculta.ps1 eval --strict --scene --out public/davit.glb assets/double-davit.sculta
.\scripts\sculta.ps1 eval --strict --scene --out public/ventilation.glb assets/ventilation.sculta
.\scripts\sculta.ps1 eval --strict --scene --out public/rail-bridge.glb assets/rail-bridge.sculta
node scripts/registry.mjs
npm run build
```

The [official Sculta v0.4.7 release](https://github.com/wrong-nebula/sculta/releases/tag/v0.4.7) is installed in `.tools/sculta-0.4.7/`. [The wrapper](../scripts/sculta.ps1) checks the downloaded archive and rechecks the executable on every use. The separately supplied `Sculta.v0.4.7/Sculta.exe` did not match the official release binary. It was left untouched and was never used for these exports. No Blender step is required.

The surface and sound script reuses existing files and compares hashes to the manifest. Port maps and fonts are supplied with the tree. Their download URLs are in the registry. To refresh the loading still after a visual change, run the route check, review `artifacts/view-0.jpg`, copy it to `public/north-quay.jpg`, and regenerate the registry. The live scene takes over from this still after the shader warm-up.

Review hash changes in generated files before release. The registry generator verifies known environment and port hashes, computes the current hashes of derived outputs, and writes [credits](../public/credits.html), including the Three.js license. Confirm license terms and authorship again before adding new material. The reference pictures used for visual comparison stay outside the runtime.
