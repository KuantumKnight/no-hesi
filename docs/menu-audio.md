# Menu sound effects

[MenuAudio](../src/menuAudio.ts) decodes [one 16-second stereo Opus file](../public/audio/menu/mechanics.ogg) at 48 kHz during loading. It opens the audio output on player input. The menu and driving mixers share the volume control. Pausing suspends the driving mixer, so the menu has its own output. The gameplay recorder takes its track from the driving mixer alone.

The first six seconds contain 18 interface sounds. The rest holds one 1.26-second launch and one 0.66-second garage rev per car, in two-second slots starting at 6, 8, 10, 12 and 14 seconds. Each launch rises to about 91% of the car's rev limit before the throttle closes. The garage rev peaks at about 58%. Resume uses a shorter air rush so the driver can hear the current engine speed immediately.

## Sources and processing

The buttons, paddles, ratchets, toggles, paint spray, camera shutter and map pin use original synthesis. Short impacts excite damped metal and housing resonances. Filtered noise supplies the air bursts and simulated pit-wall reflections. The finished mix uses soft peak limiting. There is no music.

The revs use the game's [five existing engine banks](../public/sound/engines/). The render blends overlapping groups of six firings from adjacent RPM rows, crosses from load to overrun, then adds model-specific intake, exhaust pops and turbo sounds. The RX-8 has two firings per revolution. The other four use three. Full source titles, URLs, attribution and bank processing are in [the engine recording manifest](../assets/engine-sounds.json).

| Car | Recordings used |
| --- | --- |
| M4 Winged | [BMW F8X M4 GTS x Fi Exhaust](https://commons.wikimedia.org/wiki/File:BMW_M4_GTS_with_Fi_Exhaust_-_engine_and_exhaust_sound_(YouTube_bigVKnaP69Q).opus) by FiExhaust, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| M4 Competition | [M4 Competition acceleration](https://commons.wikimedia.org/wiki/File:BMW_M4_Competition_-_engine_and_exhaust_sound_(YouTube_cURoZmhp53c).opus) by LA VLOGS and [M3 G80 Competition](https://commons.wikimedia.org/wiki/File:BMW_M3_(G80)_Competition_with_Fi_Exhaust_-_engine_and_exhaust_sound_(YouTube_qv_a5bJeFPg).opus) by FiExhaust, both [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), plus [AUDIO M4 WAV](https://freesound.org/people/Andreabarata/sounds/335345/) by Andreabarata, [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| RX-8 | [MAZDA RX8 FULL GAS](https://commons.wikimedia.org/wiki/File:Mazda_RX-8_-_engine_and_exhaust_sound_(YouTube_u-Lc2Nt3OR8).opus) by cz125cz125, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| GR Supra | [Import car revs on Chassis Dyno with Turbo](https://freesound.org/people/editboy23/sounds/496171/) by editboy23, [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| 911 | [Porsche 911 GT3 992](https://commons.wikimedia.org/wiki/File:Porsche_992_-_engine_and_exhaust_sound_(YouTube_PqvY5ONBjxw).opus) by Mr.Alexandre, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), and [Porsche 911 revving](https://freesound.org/people/jerry.berumen/sounds/772802/) by jerry.berumen, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

Transitions use trimmed, pitch-shifted, filtered and stereo-panned excerpts of three [CC0](https://creativecommons.org/publicdomain/zero/1.0/) effects from the [project asset registry](../assets/registry.json). The pass-by uses [colorsCrimsonTears](https://freesound.org/people/colorsCrimsonTears/sounds/538687/) and [mhad](https://freesound.org/people/mhad/sounds/390796/). Pause also uses a tire scrape by [therisingorder](https://freesound.org/people/therisingorder/sounds/271337/).
