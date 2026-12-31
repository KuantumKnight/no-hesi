# Metro Center and the strait

![A Winged M4 on the tree-lined approach to Downtown Avenue.](media/downtown-drive.webp)

## Where to inspect

| Road | Station in metres | View |
| --- | ---: | --- |
| Island Causeway | 3900 | Amber lamps, anchorage shoes and lane indicators |
| Rocha Strait Bridge | 10800 | Cool suspension lighting against the first cluster of waterfront towers |
| Downtown Avenue, route 10 | 13665 | Street trees in raised beds beside the viaduct and the embankment to the right |
| Downtown Avenue, route 10 | 14200 | Storefronts, colonnades and the stepped office spire |
| Marina Boulevard, route 11 | 14010 | Nearest ship berth and operating cranes |
| Quay Avenue, route 12 | 14420 | The crossing between the yards and open water |

Inspect the mainline in both directions. The two portals have separate indicators for the incoming lanes. Compare daylight, dusk and night. A crane cycle takes 90 seconds of scene time.

## Placement

The city uses its original 98 m by 78 m street grid. Tower sites replace whole parcels, leaving the ordinary frontage and traffic system in place. Low parcels near the cliff edge get a foundation down to the lowest sampled point. Parcels crossing the shoreline are left open.

`metroClearance.ts` samples each highway and branch in physical metres. A grid of line segments reserves deck widths, pull-offs and the side streets at local signals. Additions to the route table participate automatically. Keep the side-street station offset consistent with the crossing in `highway.ts`. When changing a ship berth, check the seabed, hull and boom clearances in `berths` and the loading pad at each crane.

## Rendering

The fourteen landmark sites share indexed glass batches. The stepped residential tower has forty floors above a podium, with recessed glazing, copper dividers, projecting terraces and a plant room. The other sites use round, paired, sloping or tapered glass volumes. A single 512-square RGBA texture packs aperture, warm and cool room lighting, and blind shading. Mipmapping filters the lighting separately from the glass. Metal ribs, retail canopies, quay hardware and bridge fixtures share instanced cells. Short-range trim stays out of the mirrors. The bridge cable and light placement both use `bridgeRig`. See the [photographic study](photographic-references.md) for the architectural references.

Ten crane assemblies use one additional draw. The vertex shader moves the trolley, cab, ropes, spreader and container while the fixed structure stays in the static batches. The hoist travels in world Z after instance rotation. See the installed Three.js 0.188.0 implementation in `node_modules/three/src/materials/nodes/NodeMaterial.js`, lines 812–820. Changing crane orientation requires adjusting that travel vector. The animation is decorative and has no effect on traffic or simulation ticks.

## Asset register

The new geometry and office texture are generated in the project. All assets below already appear in the [registry](../assets/registry.json) and retain their source files.

| Source | License | Use |
| --- | --- | --- |
| [Ship-to-shore crane by Sarvesh M](../assets/quay-crane.sculta) | MIT | The hoist separates the trolley, ropes, cab and spreader at runtime. |
| [Container ship by Sarvesh M](../assets/container-ship.sculta) | MIT | Light the wheelhouse, add navigation lamps and align the loading bays. |
| [Container Side by Dimitrios Savva](https://polyhaven.com/a/container_side) | CC0 | Crop the end panels and share the surface between stationary stacks and moving cargo. |
| [Tree Small 02](https://polyhaven.com/a/tree_small_02) and [Island Tree 01](https://polyhaven.com/a/island_tree_01) by Poly Haven contributors | CC0 | Reuse the existing eight-view foliage atlas for the avenue. Limit the leaning tree to the two views that keep the trunk in its bed. |

## Checks

The startup camera can switch between mirrors, cockpit and garage before the renderer submits a terrain update. A partial upload previously left 23 mirror tiles in the garage on the Downtown Avenue start. The landscape now sends the active tile list when it changes or grows. The [browser tour](../scripts/map-tour.mjs) compares the first garage view against a forced full terrain upload at the same camera position.

Run `node --test src/metro.test.ts src/cityVisibility.test.ts` and `node node_modules/typescript/bin/tsc --noEmit`. Tests exercise roadway exclusions, bridge saddle heights, tower normals, mip filtering, ship clearance and the actual crane model. Measure GPU frame time separately in the browser.
