# Tube Amp

A web app that solves the circuit of a single-ended tube amplifier in real time and plays your music through it. There are no tone effects: every change in the sound comes from the circuit.

**[Try it in your browser](https://tube-amp.ttlkz.workers.dev/)**

![Screenshot](docs/screenshot.png)

## Running it

```bash
npm start        # just serves site/; the compiled WASM is included
npm run build    # dsp/lib.rs -> site/amp.wasm (needs: rustup target add wasm32-unknown-unknown)
npm test         # every tube combination, overload, power switch and tap tests
```

It must be served over HTTP; `file://` does not work.

## Deploying

The site is fully static. `wrangler.jsonc` serves `site/` from Cloudflare Workers static assets: `npm ci && npm run deploy`, or connect the repository in the Cloudflare dashboard (no build command). Security headers are in `site/_headers`.

## Signal path

`music -> 2x oversampling -> driver tube -> power tube -> output transformer -> virtual speaker -> loudness matching -> output`

Both channels share one power supply (rectifier tube + C-L-C filter).

| Path | Contents |
|---|---|
| `dsp/lib.rs` | Circuit solver: tube coefficients, component values, rectifiers, settling |
| `site/worklet.js` | Audio thread |
| `site/scene.js` | 3D view (three.js) |
| `site/app.js` | Interface, waveform and operating point graphs |
| `site/tubes.js` | Tube data cards. **The order must match `dsp/lib.rs`** |
| `site/tracks.js`, `site/demo.js` | Track list, generated music and test signals |
| `test/` | Combinations, overload, distortion, aliasing and loudness matching |
| `tools/` | Fitting coefficients to official data (Python, numpy / scipy) |

## How it is solved

The circuit is written with nodal analysis and its linear part is reduced ahead of time. Only the four tube ports (grid and plate of the driver and the power tube) are solved per sample, with Newton's method. When that does not converge, the solver walks from the previous solution to the new conditions in small steps. Tubes use the Koren model; pentodes are fitted to their triode-connected behaviour.

## Power switch

The amplifier opens cold and switches on with Play, the first tap or the lever on the front. Bypass switches it off and passes the source straight through. Each heater has a temperature (`heat` in `dsp/lib.rs`) that sets how much of the cathode's emission is available, and the supply charges from zero through the rectifier, so the sound rises and dies away by itself. Reduced emission is modelled as lower perveance. Warm-up is shortened to a few seconds; the time constants are estimates.

## Tapping the tubes

Click a tube, or the chassis, to tap it. A tap also opens the list for swapping that tube. No sample or effect is played: each tube's electrodes are three damped resonators (`Body` in `dsp/lib.rs`), and their displacement changes the gain factor and perveance of the tube while the circuit is being solved. A small share of every tap reaches the other tubes through the chassis.

The first two 300B resonances sit in ranges published by J.C. Verdier in [Kinky Triodes](http://www.jcverdier.com/ADSL/kin300EN.html): 150-200 Hz for the filament, 500-700 Hz for the grid. All other frequencies, and all sizes and decay times, are estimates.

## Evidence and limits

- The 300B was checked against 36 conditions in Western Electric's performance table (mean difference in 2nd harmonic: 0.6 dB).
- The 252A was fitted to static data only, then checked against 21 official distortion figures (2nd harmonic 1.4 dB, 3rd 1.0 dB). The figures were read automatically and have not been checked against the original document.
- The voltage drop of the 274B is an estimate based on the similar 5R4-G.
- With the speaker load, the 300B and 252A differ little in distortion. Differences are clearer into the 8 ohm resistor.
- Not modelled: variation between tubes and brands, ageing, vibration from the speaker reaching the tubes, magnetic saturation of the transformer.
- Not yet compared by ear with real hardware. Playback has been confirmed in Chromium, in Safari on macOS and in Chrome on an Android phone; iPhone is untested.

## License

The code is [MIT](LICENSE). Third-party material keeps its own license, listed below.

## Third-party material

- three.js: MIT (`site/lib/three-LICENSE.txt`)
- Recordings: not covered by the MIT license. `summer-presto.mp3` is by John Harrison and the Wichita State University Chamber Players, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The Grieg and Chopin recordings are released as public domain by Musopen, and `roof-tops.mp3` is CC0. Full credits and sources: [CREDITS.txt](site/music/CREDITS.txt).
- Inspiration and screen layout: [rauchg/vinyl](https://github.com/rauchg/vinyl) (MIT)

## Maker names

Maker names identify the tubes and the published data behind the models. They are trademarks of their respective owners. Tube Amp is an independent project, not affiliated with or endorsed by any of them.
