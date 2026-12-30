# Asset provenance and rebuilds

All runtime files are local. A working installation needs no third-party API key, network asset request, paid subscription or manual model download. The game requests files from its own origin. The registry records the author, landing page or source file, direct download when applicable, license, changes and delivered SHA-256. It is the authoritative list for third-party credits.

## Vehicles and environments

[vinish.dev](https://vinish.dev/free-3d-models/) provides the unbranded Sport Sedan, Mid-Engine Supercar, Executive Sedan, Hot Hatchback, Luxury SUV and Electric Fastback under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Each player model keeps the cockpit, steering wheel and detailed wheels. Each traffic model is reduced to three exterior detail levels with separate paint, trim and lamp batches. The runtime supplies paint colors, a plate atlas, turn of the player's steering wheel, brake and headlamp intensity, and dashboard displays. Original and optimized hashes are separate.

[Poly Haven](https://polyhaven.com/license) supplied CC0 surface maps and the [sunset HDR panorama](https://polyhaven.com/a/the_sky_is_on_fire). The renderer remaps its lower horizon to avoid duplicate buildings and uses the environment for lighting. The scanned [asphalt](https://polyhaven.com/a/asphalt_track) and [concrete](https://polyhaven.com/a/concrete) use separate color and normal maps. The port atlas combines container, ground and facade imagery, a Jacaranda leaf mask and generated building variations. District geometry, signs and road markings are original.

The [local import report](inspection.md) covers ten downloaded vehicles. The 911, Corolla E180, Passat B8 and winged BMW M4 were adapted for this build. The other six remain outside the game. Materials from the local [ambientCG](https://docs.ambientcg.com/license/) scans vary the shoulders, lane aggregate, water film and concrete. The optional [overcast HDR](https://polyhaven.com/a/cloudy_cliffside_road) is from Poly Haven. See [the source manifest](../assets/local-pack.json).

The commuter meshes keep independently instanced wheels within 46 metres. Their near and far triangle counts are 21,464 and 8,689 for the Corolla, 29,535 and 7,071 for the Passat, and 26,591 and 7,528 for the M4. The pipeline allows meshoptimizer to simplify across normal seams on small parts and distant trim. The adapter is needed because [glTF Transform 4.5.1, simplify.ts lines 171–182](https://github.com/donmccurdy/gltf-transform/blob/41156dfa2324ac6c44ddf0a40ec0da194c4731d6/packages/functions/src/simplify.ts#L171-L182) exposes the border flag directly. Original painted surfaces are kept separate from wheel and lighting batches.

The dashboard and road sign lettering use local system fonts. The menu includes Barlow and Barlow Condensed from [the Barlow Project](https://github.com/jpt/barlow) under the SIL Open Font License. The license files ship in `public/fonts/`.

## Integrated graphics assets

The compact 911 preserves the steering assembly and protects the instrument panel, visors and other close surfaces. [The compacting script](../scripts/compact-911.mjs) joins compatible primitives with [glTF Transform](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/functions/src/join-primitives.ts#L48-L140) and [resizes selected maps](https://github.com/donmccurdy/glTF-Transform/blob/v4.5.1/packages/functions/src/texture-compress.ts#L269-L302). [The horizon generator](../scripts/horizon.mjs) derives a third set of silhouettes from the seven licensed traffic models. Keep all of the source credits in [horizon.json](../assets/horizon.json).

The [block texture pipeline](../scripts/block-textures.mjs) converts five 2K surface maps and 44 car images to GPU blocks with full mip chains. It uses [Microsoft DirectXTex texconv](https://github.com/microsoft/DirectXTex/wiki/Texconv) and the [MSFT_texture_dds extension](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Vendor/MSFT_texture_dds/README.md). Both compact cars have identical geometry. The BC7 version has a larger local file and a smaller GPU payload. The original source files and the uncompressed runtime paths remain available. The free [December 2026 executable](https://github.com/microsoft/DirectXTex/releases/download/dec2026/texconv.exe) used here matched the release SHA-256 `0b45ededa2cd2ef99e90bdbbc4c201ed96e1cf6497ce188c8a6aedca91f7fa3c` and had a valid Microsoft signature. It is an offline build tool only.

After rebuilding the primary vehicles and surfaces, run the following from PowerShell. Set `TEXCONV` to the executable if it is outside `.tools/directxtex/`. The optional `TEXCONV_GPU` selects the offline encoder's adapter. On this machine GPU 1 was the RTX.

```powershell
node scripts/compact-911.mjs
node scripts/horizon.mjs
$env:TEXCONV_GPU='1'
node scripts/block-textures.mjs
node scripts/registry.mjs
```

## Audio

The volume, wind, skid, road, traffic-pass and convolution paths operate on the CC0 recordings in [the registry](../assets/registry.json). The engine layers are [Chippy569's recordings](https://freesound.org/people/Chippy569/sounds/162507/) of another vehicle. All three player cars share the recordings, with different engine speeds, filtering, exhaust and coast levels. The game uses publicly accessible HQ MP3 renditions. It trims and crossfades the decoded samples, varies pitch with RPM, changes the engine and exhaust mix with throttle and filters the in-cabin mix. The impact sound is a filtered transient from a skid recording. There is no music.

For higher fidelity, prioritize freely redistributable lossless load sweeps matching the simulated drivetrain, dedicated exterior pass-bys for the different body types, a crash sample library and a physically measured cabin impulse response. These are future upgrades. No files are outstanding for the existing drive.

## Regenerating assets

Generated GLBs are already included. Run from the project root after `npm ci`.

```powershell
node scripts/cars.mjs
node scripts/source.mjs
.\scripts\sculta.ps1 eval --strict --scene --out public/davit.glb assets/double-davit.sculta
.\scripts\sculta.ps1 eval --strict --scene --out public/ventilation.glb assets/ventilation.sculta
.\scripts\sculta.ps1 eval --strict --scene --out public/rail-bridge.glb assets/rail-bridge.sculta
node scripts/registry.mjs
npm run build
```

The [official Sculta v0.4.7 release](https://github.com/wrong-nebula/sculta/releases/tag/v0.4.7) is installed in `.tools/sculta-0.4.7/`. [The wrapper](../scripts/sculta.ps1) checks the downloaded archive and rechecks the executable on every use. The separately supplied `Sculta.v0.4.7/Sculta.exe` did not match the official release binary. It was left untouched and was never used for these exports. No Blender step is required.

The car script caches upstream GLBs under `.tools/cars/`. The surface and sound script reuses existing files and compares hashes to the manifest. Port maps and fonts are supplied with the tree. Their download URLs are in the registry. To refresh the loading still after a visual change, run the route check, review `artifacts/view-0.jpg`, copy it to `public/north-quay.jpg`, and regenerate the registry. The live scene takes over from this still after the shader warm-up.

Review hash changes in generated files before release. The registry generator verifies known environment and port hashes, computes the current hashes of derived outputs, and writes [credits](../public/credits.html), including the Three.js license. Confirm license terms and authorship again before adding new material. The reference pictures used for visual comparison stay outside the runtime.
