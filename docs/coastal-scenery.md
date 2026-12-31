# Coastal and alpine scenery

The coastline uses the same road stations and terrain heights as the driving simulation. The wind farm, cableway, gallery, warning poles and lighthouse glow are original procedural geometry and effects in [coast.ts](../src/coast.ts). Their transforms use the simulation clock. None changes vehicle physics.

## Asset register

All textures and models below already ship with the game. [The asset registry](../assets/registry.json) records the source files and hashes. This change adds no downloads.

| Source | License | Use |
| --- | --- | --- |
| [Concrete049 by ambientCG](https://ambientcg.com/view?id=Concrete049) | CC0 | The gallery shares the viaduct texture and projects it onto the bent slab, supports and walls. |
| [Rock Face 03](https://polyhaven.com/a/rock_face_03) and [Aerial Rocks 02](https://polyhaven.com/a/aerial_rocks_02) by Poly Haven contributors | CC0 | Rock strata use the existing colour, normals and roughness arrays. Rain changes their reflectance. |
| [Rocha lighthouse by Sarvesh M](../assets/lighthouse.sculta) | MIT | The original Sculta mesh remains intact. A rotating lens adds a night signal. |
| [Directional wave normals by Sarvesh M](../scripts/map-textures.mjs) | MIT | The water shader uses the same normals for shoals, breakers and wind-driven foam. |

## Inspection points

| Road | Mainline station in metres | Check |
| --- | --- | --- |
| West Coast Viaduct | 2,139 | Turbines beyond the next bend |
| Lighthouse Road | 6,780 | Look to the right as the tower passes. At night the lamp flashes as its bearing crosses the camera. |
| Alpine Pass | 23,305 | Gondolas crossing above the road, red and white snow poles |
| Mountain Link | 24,635 | Open-sided rock gallery, covered from 24,676 through 24,852 |
| Alpine Pass | 24,500 | Views towards the city across the left shoulder |

Run `node --test src/vegetation.test.ts src/coastalTerrain.test.ts` to check the planting exclusions and original coastal slopes. A separate ray sweep sampled all five driving offsets through the gallery at 0.3-station intervals. The minimum vertical clearance was 6.56 m. These checks concern geometry only. They do not measure frame rate.
