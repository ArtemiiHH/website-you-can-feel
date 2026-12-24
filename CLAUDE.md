# Website you can feel

A landing page whose background is a wall of big, visible pixels. The visitor's hand, tracked through the webcam, warms the pixels like a thermal camera image, so the site seems alive and touchable.

## Status

- [x] Stage 1: mouse/touch prototype (heat grid, look, headline, tuning sliders)
- [x] Landing page: header, hero, Materials, Your hand, footer
- [x] Stage 2: MediaPipe hand tracking as another heat source
- [x] Stage 3: pinch to click, larger cloud when the hand is closer, buttons that light up

## The look (requirements)

- Black pixels with very thin grey borders.
- Pixels always move slightly by themselves, even with no input.
- Touch looks like a heat camera: purple, orange, yellow.
- The whole effect reads as dither.

## Core idea

The page is a **heat simulation**, not pixels following a hand. Input injects heat into a small grid, heat spreads and cools, and each pixel shows its cell's temperature. Trails and glow come from the simulation.

```
Input (mouse, touch, later hand) -> contacts -> heat grid -> shader -> screen
Webcam -> MediaPipe (21 points per hand) -> smoothing -> contacts
```

1. **Tracking:** Hand Landmarker gives 21 points per hand. Mirror the x axis; smooth with a One Euro filter.
2. **Cloud, not a hand:** the hand is shown as a soft cloud of heat that trails after it. Never draw the shape of the hand (tried and rejected).
3. **Heat:** spread, cool, then add contacts. Faster movement burns hotter; a still hand glows softly.
4. **Idle life:** slow noise makes black cells breathe in brightness and size.
5. **Color and dither:** heat maps black -> purple -> magenta -> orange -> yellow. A Bayer 4x4 matrix picks the neighbouring color step per cell.
6. **Borders:** thin grey lines drawn in the same shader.
7. **Pixel feel:** hot pixels shrink slightly, as if pressed.

## Stack

| Part | Choice | Why |
|---|---|---|
| Build | Vite + TypeScript | Light, fast to iterate |
| Rendering | OGL (WebGL2) | One full-screen triangle and one shader; Three.js is heavy for this |
| Simulation | CPU, `Float32Array` | Cold rows are skipped, so it stays cheap; simpler than GPU ping-pong |
| Hand tracking | `@mediapipe/tasks-vision` | Official package, runs in the browser |
| Text animation | GSAP, only if needed | Not needed for the background |

Three.js only makes sense if pixels become real 3D blocks.

## Code map

- `src/materials.ts`: what cells can be made of (wall, word, quiet, paper, iron, stone) and how each holds heat.
- `src/heat.ts`: simulation for the whole page. Input is a list of `Contact` capsules, in cell units.
- `src/wall.ts`: OGL renderer and the shader (palette, dither, borders, idle motion).
- `src/art.ts`: pixel fonts and drawings. `src/layout.ts`: measures the HTML and writes it into the grid.
- `src/pointer.ts`: mouse/touch -> contacts.
- `src/hand.ts`: camera, smoothing and hand -> contacts. `src/hand-worker.ts`: MediaPipe in a Web Worker. `src/camera-ui.ts`: buttons and status bar.
- `public/models/hand_landmarker.task`: Google's hand model (float16, version 1), hosted by us.
- `src/cloud.ts`: the cloud of heat, used by real hands and by the preview in "Your hand".
- `src/pinch.ts`: reads aim and pinch from 21 points. `src/hand-click.ts`: finds and lights up what a pinch would click.
- `src/tune.ts`: tuning panel and the default settings.
- `src/main.ts`: loop and opening sweep.

## Page

Sticky header, hero, Materials, Your hand, footer.

- The wall is one grid as tall as the page and scrolls with it; heat stays where it was left. The canvas covers a bit more than the window and moves along.
- HTML drives the layout. `data-art="..."` elements are placeholders the wall draws into; the wall goes black behind `data-quiet` elements so text stays readable.
- The headline is wall cells that hold heat longer. The real `<h1>` is visually hidden, and shown if WebGL2 is missing.

Approved settings: pixels about 11px, cooling 0.75, spread 1 (max), dither 2 (max).

## Constraints

- **Camera permission:** browsers always ask, and it needs HTTPS or localhost. Never prompt on load; the visitor presses "Use your hand".
- **Fallback:** mouse and touch must always work without a camera.
- **Privacy:** video is processed on the device and never uploaded. Say so beside the camera button. MediaPipe also tries to send usage metrics to Google; `hand-worker.ts` blocks every request to other sites. Keep that block, or ask visitors for consent.
- **Performance:** render independently of tracking rate (about 60 vs 30 fps). MediaPipe runs in a Web Worker and loads only after the button is pressed.
- **Reduced motion:** freeze idle motion, the opening sweep and waves; touch still warms the wall.

## Later ideas

- Depth: a hand closer to the camera burns hotter.
- Buttons and headlines react when heat reaches them.

## Commands

- `npm run dev`: local server
- `npm run build`: type check and production build
