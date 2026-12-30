# Local exhaust preview

The normal game uses the bundled mix and needs no additional files. The optional preview lets you compare that mix with RPM-driven exhaust audio. No additional recordings come with this feature. Use recordings you have permission to process and keep the configuration, archives and rendered traces outside the repository.

## Start the preview

Run `npm ci` and `npm run build`. Use Python 3.10 or newer with NumPy and SciPy installed. Run the following from the project root in PowerShell or a terminal with Python on PATH.

```sh
python scripts/private-grains.py | node scripts/private-preview.mjs
```

PowerShell also supports `./scripts/private-audio.ps1 -Python python`. Open [the local preview](http://127.0.0.1:4195/?audio=private&car=wing). Use **W** to accelerate, lift off and use **S** to brake. Press **B** to compare against the normal mix. The menu remembers the choice per car for this session.

The Winged M4 always offers its existing engine with a high shelf at 3.9 kHz to soften the rasp. The other cars offer exhaust-only playback when their bank is available. Missing banks keep the normal mix. The preview excludes road, wind, tire, impact, traffic and tunnel sounds during exhaust-only playback.

## Supply a bank

Create `.no-hesi/banks.json` in your home directory or point `NOHESI_BANKS` to a configuration file outside the checkout. The supported keys are `competition`, `rx8`, `supra` and `911`. Each bank can contain pre-looped tones, short windows from longer recordings, or both. This example uses placeholder names and frequencies.

```json
{
  "rx8": {
    "grains": {
      "archive": "Recordings/loops.zip",
      "sha256": "replace with the SHA-256 digest of loops.zip",
      "tones": {"low.wav": 80, "high.wav": 210}
    }
  }
}
```

Use paths relative to your home directory or absolute paths. Each archive is a local ZIP with PCM WAV members of at most 16 MB each. Use exact member names and the lowercase SHA-256 of the ZIP. In PowerShell use `Get-FileHash -Algorithm SHA256` to obtain the digest. Each tone should be a seamless loop of 2–512 whole firing cycles. Values are acoustic firing frequencies in Hz, between 20 and 1000. Choose distinct anchors.

For a varying pitch source, supply `archive`, `sha256`, `clips` and `windows` directly under the car ID. For example, `"clips": {"run": "acceleration.wav"}` and `"windows": [["run", 2.5, 180, 20, 60]]` select a section centered at 2.5 seconds with an estimated 180 Hz firing tone rising by 20 Hz per second over 60 cycles. Adjust all values to the recording and avoid gear changes and background noise.

Restart the preview after changing the configuration. The launcher verifies the archives, aligns cycles to a common phase reference, reduces off-order noise and passes PCM in memory to a loopback server. Only same-origin POSTs can fetch the banks. The preview uses port 4195 unless you set `NOHESI_PORT`. Closing the server ends access.

## Playback and testing

The mixer estimates the firing frequency using two pulses per revolution for the rotary and three for the six-cylinder cars. Adjacent loops crossfade with RPM. Beyond the supplied range the nearest loop changes pitch. Throttle controls gain and brightness. Each forward gear change adjusts load for the simulated shift duration. RPM drops and rev matching come from the drivetrain. Acoustic anchors alone cannot establish a recording's actual RPM or vehicle identity.

- Run `npm test` for the mixer, catalog, retries and late loads.
- Run `node scripts/private-check.mjs --default` against the preview to test the normal game. Omit `--default` to test the optional banks, capture, car changes, reset, mute, switching and active loop counts in Chrome.
- Also start Vite on port 5173 or set `ORIGIN` to its local URL. Run `node scripts/private-trace.mjs` to render deterministic drives through Chrome's Web Audio mixer. It saves private PCM and frame data to a new OS temporary directory.
- Run `python scripts/private-analyze.py <trace-directory>` to check headroom, mute, pitch tracking and shift windows. The dominant-frequency check assumes that the firing tone is the strongest harmonic. For comparison with an earlier run, append its trace directory twice, or give separate baseline directories for the recording banks and Winged M4 respectively.
