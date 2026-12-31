# Road surfaces

The [pavement shader](../src/pavement.ts) shares the same materials across the main highway, connecting roads and local streets. The lane markings, concrete joints and road studs are shaded on the existing road mesh. The surface pass adds no mesh layers, decals or texture files.

| Downtown Avenue before surface variation | Same camera with lane wear and repairs |
| --- | --- |
| ![Sunset below the viaduct](media/avenue-before-wear.webp) | ![Resurfaced lanes and individual concrete pours](media/avenue-wear.webp) |

The [surface history](../src/roadHistory.ts) stores the material, age, repair intensity and deck grooves every five station units. The main loop and each branch occupy separate rows. The mesh carries the station in `wet.z` and the route in `place.w`. This keeps the history lookup independent of the distance used to draw the lane markings. A ramp inherits the surface of the road it leaves and the one it rejoins while their pavement overlaps. For example, Quay Avenue starts on Downtown Avenue and ends on Marina Boulevard. Wear is visual and leaves tire grip unchanged.

## Scale and lighting

Road UVs in [roadMesh.ts](../src/roadMesh.ts) give lateral distance and measured distance along the road in metres. The driver sees longitudinal polish at the two wheel paths, sealed construction joins beside the paint and accumulated grit along the kerbs. The shoulder darkening opens at ramps and bays. Markings use a pixel footprint to hold their width at a distance. Close up, the aggregate breaks through the paint. Snow cover suppresses the return from the headlight beam.

The retaining walls and tunnel liner have sweep coordinates in five-metre units. A support cast from a scaled box uses a world-space projection so that stretching a support leaves the size of aggregate, construction seams and shutter tie holes unchanged. The sweep coordinate starts well above the unit UV range of the box on both of these structures. Review that distinction if adding another wall near the start of the loop.

## Reused scans

The [asset registry](../assets/registry.json) records hashes, download URLs and source authors. All six scans below are CC0.

| Scan | Runtime use |
| --- | --- |
| [Asphalt Track by Dimitrios Savva](https://polyhaven.com/a/asphalt_track) | Fine grain, normal and roughness across the traffic lanes |
| [Asphalt031 by ambientCG](https://ambientcg.com/view?id=Asphalt031) | Lighter aggregate along the edges |
| [Asphalt033 by ambientCG](https://ambientcg.com/view?id=Asphalt033) | Stone cavities and paint wear |
| [Road012A by ambientCG](https://ambientcg.com/view?id=Road012A) | Larger changes in polish, water, wear and concrete staining |
| [Concrete by Rob Tuytel](https://polyhaven.com/a/concrete) | Formwork and surface normal of walls, barriers and supports |
| [Concrete049 by ambientCG](https://ambientcg.com/view?id=Concrete049) | Aggregate on a second scale, including the cast retaining walls |

Area filtering the two roughness images to 192 × 192 gave standard deviations of 0.6 code values for Asphalt Track and 12.6 for Road012A on an 8-bit scale. The broader water mask therefore samples Road012A, centred around its measured mean of 179.7 / 255. This check describes the input textures. Use browser captures to assess the rendered result.

## Inspection

From the local production preview, compare hood camera 2 on Route 33 at station 14200, Metropolitan Express at 14115 and Downtown Avenue at 14854. Check the two shoulders around a ramp, the transition between dry paint and puddles at sunset and the covered section at Long Cliff Tunnel. In motion, verify that the distant paint remains readable and the individual shutter ties fade before they begin to shimmer.
