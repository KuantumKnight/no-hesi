# Local vehicle review

On 30 December 2026 the project owner supplied ten GLB files, four pairs of material archives, one HDR panorama and two text files containing links. They remain in `3d model hunt-sarvesh`. The files were read in place. The [download audit](luna-sources.md) predates the owner's GLB downloads. Eight model identifiers match the car list. The G 63 is an additional model. The Aventador has a different uploader and model identifier from the Aventador link.

[View the front and rear renders of every model on this machine](../artifacts/inspection/cars.jpg). The [source inventory](../assets/inspection.json) includes author credits, direct model pages, file hashes, measured bounds, mesh counts and license strings. Counts below are triangles in the loaded primitives, including wheels. Catalog listings can count differently.

| Model | Source triangles | License on GLB | Inspection and use |
| --- | ---: | --- | --- |
| [911 with interior](https://sketchfab.com/3d-models/porsche-911-with-interior-877b1bc1739f4a2bb65d62fd7ffd9f75) | 423,947 | CC BY 4.0 | Playable. Detailed leather, steering controls, lap timer and mirrors. Closed the posed door, split wheel and brake meshes, mapped live instruments and fitted the driver camera. |
| [Corolla E180](https://sketchfab.com/3d-models/2014-toyota-corolla-e180-eu-with-interior-36f95efb0585464cae43a25a3b3392e8) | 84,398 | CC BY 4.0 | In traffic. Clean sedan silhouette, clear rear lamps and a separate cabin. The source steering assembly and interior remain available for a later driver conversion. |
| [Passat B8](https://sketchfab.com/3d-models/volkswagen-passat-b8-98c3a29331834026838439c38e5a97e4) | 200,231 | CC BY 4.0 | In traffic. Separate hubs, chrome, windows and lamps. Removed invisible collision geometry and moved the tire contact plane up to the road. |
| [M4 with wing](https://sketchfab.com/3d-models/bmw-m4-4f23f654344945e2b291a957e5d2025a) | 533,906 | CC BY 4.0 | Occasional passing traffic. Much of the original geometry was in the running gear. Kept the splitter and wing. Reduced rim detail and removed the static cockpit. |
| [190E Evolution II](https://sketchfab.com/3d-models/1990-mercedes-benz-190e-25-16-evolution-ii-2cb59dfa2f104d1385b184916a93ad6c) | 36,731 | CC BY-NC-SA 4.0 | Compact classic with separate tires and a steering mesh. Strong candidate for a local noncommercial traffic pack. |
| [Pandem RX-8](https://sketchfab.com/3d-models/2017-pandem-mazda-rx-8-v1-aero-kit-203789cc802846398a191939871bc9ff) | 153,503 | CC BY-NC-SA 4.0 | Wide fenders, rear diffuser, race seats and a large wing. Source length is about 0.046 units. Scale and collision width need calibration. |
| [G-Class AMG G 63](https://sketchfab.com/3d-models/2020-mercedes-benz-g-class-amg-g63-52296f1a65d54a85a2ed7cb67604e554) | 230,325 | CC BY-NC 4.0 | Tall SUV with rear spare. Needs batching of 707 mesh nodes, metric scaling and an allowance for the spare at the rear. |
| [M4 Competition](https://sketchfab.com/3d-models/2021-bmw-m4-competition-d3f07b471d9f4a2c9a2acf79d88a3645) | 117,180 | CC BY-NC 4.0 | Distinct stock body and light signatures. Cabin appears unusually bright through the glass. Inspect the seat and glazing materials before rigging. |
| [VeilSide GR Supra](https://sketchfab.com/3d-models/2025-veilside-tomos-toyota-gr-supra-vfs90r-9d3ad703728c4a85a441ff6c7bf22c5c) | 297,242 | CC BY-NC-SA 4.0 | Striking wide kit, cage and cutouts. Needs metric scaling and dedicated cabin and silhouette checks during simplification. |
| [Aventador](https://sketchfab.com/3d-models/lamborghini-aventador-e328d9f5dcfd48bdbe8c73324b52ece3) | 211,767 | CC BY-NC 4.0 | Blue exterior with separate aero elements. Faces along X. Needs conversion of 987 mesh nodes and a closer cabin inspection before considering it as a player model. |

The six noncommercial sources stay local and separate from the runtime. The four adapted vehicles appear in the [runtime registry](../assets/registry.json) and in-game credits. The project's MIT license applies to original code. Third-party models retain their individual credits and licenses. The metadata records uploader claims. It is not an independent verification of authorship or endorsement by manufacturers.

## Other assets

Both resolutions of Asphalt031, Asphalt033, Road012A and Concrete049 passed ZIP CRC checks on all 88 archive entries. The build uses selected channels from the 2K archives converted to WebP. The 1K alternatives remain available. The Cloudy Cliffside Road panorama drives the Overcast option. The [material manifest](../assets/local-pack.json) records source and derived hashes. No infrastructure model files arrived with the three links in `road.txt`.

## Reproduce

1. Run `node scripts/inspect-cars.mjs` to check local GLB metadata, bounds and meshes. It skips external resources. The detailed tables go under `artifacts/inspection/`.
2. Run `node scripts/sheet.mjs` to render each original from two angles with an HDR environment. Review the contact sheet and check the source identifiers before changing the inventory.
3. For the four selected files, run `node scripts/flat-six.mjs`, `node scripts/commuters.mjs`, then `node scripts/registry.mjs`. The importers check the exact source hashes before applying node-specific edits. Existing runtime GLBs work without the original downloads.
4. Run `npm run build`. Test the 911 with `$env:CAR='2'` followed by `node scripts/garage.mjs` in PowerShell. The comparison sheet is for local review and is excluded from the game.
