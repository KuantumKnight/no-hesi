# Metro Center façades

The best places to inspect the new windows are Downtown Avenue at station 14200 in hood view and station 14246 in chase view. The brick apartments beside the viaduct show the whole height of the street wall. Station 14854 gives a wider view of the office towers against the mountains.

## What changes with distance

[The façade shader](../src/city.ts) fits a whole number of bays between corners and floors below the parapet. The frames fade with their projected width. Office blinds share a height across a suite with a smaller adjustment per window. Side-wall furniture follows depth into the room, avoiding the flicker caused by quantising the wall intersection itself.

Nearby entrances have a canopy, threshold and framed doors in the existing [street detail batches](../src/metroDetails.ts). The game draws the original shop names once into a 512 × 1024 mask and filters it with mipmaps. The economy renderer omits that mask, room geometry calculations and the extra neighbourhood lookup on ordinary buildings.

## Skyline approximation

[The city height texture](../src/metroSkyline.ts) covers 6144 × 4096 metres in 8 m cells. Each red byte records the highest roof in two-metre increments. The green byte stores that building's tint. Footprints expand by three metres at bake time to limit gaps in the coarse grid. The 768 × 512 RG8 texture needs 768 KiB before mipmaps.

Windows project a reflected ray roughly one street width into that grid. A neighbouring tower darkens the reflection below its roofline, with the environment map supplying the sky lighting. This approximation misses moving cars, fine roof shapes and objects outside the sampled block. It adds no extra scene render. The tallest landmarks also use the grid on the economy renderer.

## Assets and checks

The masonry, metal, plaster, concrete and roofing scans are the existing Poly Haven CC0 materials in [the asset register](../assets/registry.json), under `map/wall-color.webp` and `map/wall-detail.webp`. The shop names, lettering placement, roof map and trim are generated locally. No new external files are required.

Run `node --test src/metro.test.ts src/cityVisibility.test.ts` to check the roof map, landmark normals and other city geometry. Use `node scripts/map-tour.mjs` for actual rendered comparisons with the production preview.
