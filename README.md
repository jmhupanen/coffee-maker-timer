# Coffee Maker Timer

An interactive 3D coffee maker with a realistic brewing simulation, countdown timer, and live coffee fill animation. Built with Three.js, no build step required.

## Features

- Orbit, pan, or zoom around the 3D coffee maker. Select **Recenter view** beside the full-screen button to restore the starting view.
- Full-screen view with a compact countdown and brew controls. Use the top-right button to toggle it or press Escape to exit.
- Brewing simulation with heating, brewing, and done phases
- Animated coffee fill that grows inside the carafe as brewing progresses
- Cup count (1–10) and machine color (8 choices) saved locally across reloads
- Adjustable brew speed (1×–30×) with a local finish time during brewing
- Pause and resume the timer, animation, and sound together
- Brew again with the same settings or reset to adjust the batch size
- Volume and mute controls for the machine hum and completion chime

## Local development

Requires a local HTTP server because the GLB model cannot be loaded over `file://`.

```bash
python -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080) in your browser.

Any static file server works — for example with Node.js:

```bash
npx serve .
```

## Regression tests

Use Node.js 26 and npm. From the project root, run

```bash
npm ci
npm test
```

The tests use a simulated clock, the page markup in jsdom, and Three.js meshes.
They simulate model delivery and audio playback, so no browser or server is required.

## Project structure

```
coffee-maker-timer/
├── index.html               # App shell and control panel markup
├── style.css                # Design system (dark theme, amber accents)
├── main.js                  # Initialization and brew lifecycle
├── scene.js                 # Three.js scene, model loading and render loop
├── animation.js             # Coffee, water, drip and steam overlays
├── timer.js                 # Brew timing, cup limits and phases
├── audio.js                 # Machine hum and completion chime
├── ui.js                    # Controls and display updates
├── moccamaster-optimized.glb  # 3D model (Moccamaster by niko.rummukainen, CC BY 4.0)
└── sounds/
    ├── README.txt           # Audio sources and usage
    ├── moccamaster-warmup.mp3  # Recorded heater sound (CC0)
    └── coffee-hum.mp3       # Optional looping brew sound (CC0, user-supplied)
```

## Model

The app loads `moccamaster-optimized.glb` from the project root. To use a different model, place any GLTF/GLB file there and update the filename in [scene.js](scene.js). The scene auto-scales the model to fit and detects the carafe glass to position the coffee fill overlay.

## Brew timing

The five-cup Moccamaster run took 4:30 from switch-on to the last few drops.
The hum began at 0:16, pumping at 0:33 and pouring at 0:38. Coffee covered
the carafe bottom at 1:24. The tank held four cups at 1:07 and two at 2:08,
then emptied at 3:21. The stream continued until 4:20, when it broke into
individual drops for the final 10 seconds.

The simulation starts steam at 0:35, between pumping and pouring.
It interpolates between tank readings and estimates the initial
puddle at 0.1 cup, then assumes steady flow until the tank empties and a
gradual decline to zero afterward. Other batch sizes are estimates. They keep
the startup and final drain times fixed and scale the pumping interval to
33.6 seconds per cup, rounded to the nearest second for the whole batch.

The cup selector measures water added to the tank. The simulation assumes
the grounds retain 12% of that water at a consistent coffee-to-water ratio.
For example, five cups of water yield about 4.4 cups of coffee. This estimate
affects the carafe level without changing tank drainage or brew time.

## Audio

The heater uses an edit of [Filter Coffee Machine.wav](https://freesound.org/people/walthamstow_walker/sounds/610024/) by walthamstow_walker (CC0). Playback starts at 0:16 and skips the recording's quiet first three seconds.

When the stream appears, the heater recording crossfades into `sounds/coffee-hum.mp3` over one second. If the heater file is unavailable, heating is silent. If the brew file is unavailable, the heater continues. The machine fades out during the final five seconds before the completion chime.

The heater and brewing recordings follow the selected brew speed up to 2×, which also raises their pitch. Steam, the coffee stream, droplets and surface motion speed up to 5×. The completion chime and interface animations keep their normal timing.

## Credits

3D model: [Moccamaster](https://sketchfab.com/3d-models/moccamaster-903906cf2a864ec8bd200982919295e2) by [niko.rummukainen](https://sketchfab.com/niko.rummukainen) — licensed under [CC Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
