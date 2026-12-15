# The Drowned Light

A dependency-free WebGL2 underwater exploration delivered as one self-contained HTML file: **`dist/index.html`**.

Open it by double-clicking — no server, no build step, no network requests, no runtime libraries. Everything you see is generated procedurally at load time from roughly 220 KB of HTML, CSS and JavaScript.

![The Drowned Light — the wreck, kelp forest, fish school, reef shark and cave entrance in one view](docs/overview.jpg)

![The Meridian — a heeled galleon with patched sails, hanging crow's nest and a school of silver fish](docs/wreck.jpg)

## What is down there

- **The Meridian** — a large, heeled galleon with a curved planked hull, torn and patched sails, a broken main mast with a hanging crow's nest, a snapped foremast, glowing cabin windows, a lantern, portholes, rigging, an anchor and scattered debris.
- **The fish school** — ~290 boid-driven silver fish (plus a few larger reef fish) roaming a loop around the wreck. They have varied sizes, tints, heading wobble and banking, scatter when the shark or the diver comes close, and avoid the hull/masts.
- **The grey pilgrim** — a reef shark on a ~252 m closed patrol that passes the wreck, crosses in front of the spawn, threads the kelp forest and swims through the cave tunnel and chamber before looping out again.
- **Kelp Cathedral** — ~390 GPU-animated kelp plants with rooted stipes, basal holdfasts and side fronds, forming a forest with a clear sandy aisle, god rays, glowing sprouts and reef fish.
- **Luminous Grotto** — a craggy boulder massif with a clean, dark throat opening into a tunnel and a hidden chamber. Inside: fluorescent mushrooms, tube anemones, hanging glow-worms, crystals, a glowing pool and a central bioluminescent "heart tree". Exterior sunlight is masked out in world space so the cave stays genuinely dark even when photographed from outside.
- **Atmosphere** — rippled water surface seen from below, animated caustics, god rays, marine snow, vent/regulator/boost bubbles, exponential underwater fog, bloom, colour grading, vignette, and procedural WebAudio (underwater bed, drone, bubbles, boost whoosh, cave shimmer, discovery chimes; mute with the SOUND button or `M`).

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Swim | `W A S D` / arrow keys | on-screen joystick |
| Look | mouse look (`Click` the water to capture the pointer, or drag) | drag on the water |
| Rise / sink | `Space` / `C` (also `Q` / left `Ctrl`) | RISE / SINK buttons |
| Surge | hold `Shift` | push joystick fully |
| Reset to shallows | `R` or RESET button | RESET button |
| Sound on/off | `M` or SOUND button | SOUND button |

Free-roam only: there is no guided tour. Three POIs are tracked by distance; the compass strip, left glass card, discovery banner and edge waypoint pills guide you. The HUD also shows live depth and the current waters.

Collision is soft and sliding: seabed height clamp, world-radius bound, below-surface cap, iterative sphere resolution against the hull/cabin/masts, a centreline corridor clamp inside the cave, and boulder spheres outside it.

## Running the project

```bash
npm install          # dev-only: installs Playwright for the screenshot/smoke harness
npm run build        # concatenates src/ into dist/index.html (zero dependencies)
npm run shots        # captures desktop + mobile screenshots and runs smoke tests
npm test             # same harness; exits non-zero on any failed check
```

`npm install` is only needed for `tools/shoot.mjs`. If Playwright's browser is not already present, run `npx playwright install chromium` once. The build script (`tools/build.mjs`) and the shipped page have no dependencies.

The harness opens `dist/index.html` over `file://` in headless Chromium (SwiftShader), waits for boot, freezes the simulation through `window.__dive`, captures 1440×900 shots of the title, each POI, the shark, cave mouth/chamber/pool, discovery banner, overview and surface view, plus 390×844 mobile shots. It then runs a separate real-start smoke test (click **Begin Dive**, swim, rise, look, reset, toggle sound, discover every POI, boost, collision probes, shark route clearance, WebGL error check) and writes `shots/report.json`.

## Deploying to GitHub Pages

`.github/workflows/deploy-pages.yml` builds `dist/index.html` and publishes the `dist/` folder to GitHub Pages on every push to `main` or `master`, and can also be run manually from the Actions tab.

One-time setup after creating the empty GitHub repository and pushing this branch:

1. Push the repository (`git remote add origin <url>` then `git push -u origin master`, or rename the branch to `main` first if you prefer).
2. In the repository, open **Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions**.
3. Push again (or run **Deploy GitHub Pages** from the **Actions** tab). The site URL appears in the workflow summary and under **Settings → Pages**.

The workflow asks Pages to enable itself on the first run (`enablement: true`), so on a fresh public repository pushing may be enough; if the first run reports that Pages is not enabled, set **Source** to **GitHub Actions** as above and re-run the workflow.

The workflow uses only the official Pages actions and the repository's zero-dependency build script; it does not need `npm install` or any secrets.

### Source layout

```
src/index.html            markup + HUD/title DOM
src/styles.css            all UI styling (desktop, mobile, touch, reduced width breakpoints)
src/js/00-math.js         math, seeded RNG, noise, Catmull-Rom helpers
src/js/05-gl.js           WebGL2 shader/program/FBO helpers
src/js/10-geometry.js     MeshBuilder + boxes, cylinders, spheres, blobs, tubes, discs
src/js/20-shaders.js      GLSL: shared lighting, world/fish/kelp/shark/surface, sprites, rays, post
src/js/30-world.js        layout, POI definitions, seabed terrain, rocks/corals/shells
src/js/40-ship.js         galleon hull, deck, cabin/transom, masts, torn sails, rigging, debris
src/js/50-fish.js         boids school + reef fish + instanced draw
src/js/55-shark.js        shark mesh, patrol spline, corridor clamp, animation
src/js/60-kelp.js         instanced rooted kelp forest with clear aisle
src/js/70-cave.js         cave centreline, shell, massif, living light, pool, discovery glows
src/js/80-atmosphere.js   surface mesh, god rays, snow, glow sprites, bubble system, palette
src/js/85-post.js         programs, MSAA scene target, bloom chain, final composite
src/js/90-player.js       input (keyboard/mouse/pointer lock/touch), dive physics, collisions
src/js/96-audio.js        procedural WebAudio layers and one-shots
src/js/97-hud.js          compass, POI chips, discovery, waypoint pills, hint state
src/js/99-main.js         boot, update loop, render, debug/capture API
tools/build.mjs           zero-dependency bundler -> dist/index.html
tools/shoot.mjs           Playwright captures + functional smoke tests
review/summary.md         visual review log across eight rounds
```

### Debug API

`window.__dive` is exposed for the harness and manual inspection:

- `setView(name, opts)` — freeze and jump to a deterministic camera. Names: `spawn`, `wreck`, `fish`, `kelp`, `shark`, `cavemouth`, `cave`, `cavepool`, `overview`, `surface`, `wreckclose`, `kelpwide`. `opts`: `{ eye, target, fov, markFound: [ids], settle, banner }`.
- `step(seconds)` — advance simulation in fixed 1/30 s steps and render.
- `state()` — camera, speed, environment, found POIs, fish centroid, shark position, counts, renderer info.
- `teleport(pos, yaw, pitch)`, `look(dx, dy)`, `freeze(bool)`, `setRenderScale(n)`, `disableAdaptive()`.
- `checkCollisions()` — seabed, cave corridor, ship hull approach, surface, world bounds.
- `verify()` — confirms every shark path sample in the cave stays inside the corridor.
- `seekShark(target)`, `resetDiscoveries()`, `setEnvOverride(obj)`, `startReal()`.

## Verification status

Final run of `npm run shots` on this source:

- `verdict.errors = 0`, `externalRequests = 0`, `failedRequests = 0`, `warnings = 0`
- `functionalPass = true` — start flow, forward swim, rise, mouse look, reset, sound toggle, POI discovery, boost + bubbles, WebGL error check
- Collision probes: seabed, cave corridor (0.62 R clamp), ship hull approach (0.000 m max penetration), surface, world radius — all pass
- Shark route: 252.35 m loop; all 87 in-cave samples inside the corridor; maximum radial offset 0.233 R; minimum clearance 3.79 m
- Budget snapshot: ~182k world triangles in 5 world draws, 302 fish instances, 388 kelp instances, 405 glow sprites, 12 dynamic lights, 4× MSAA at 1440×900 in the harness
- Adaptive quality lowers the internal render scale (0.62–1.0) if average frame time exceeds ~32 ms on real hardware; DPR is capped at 1.5

## Visual review process

Eight rounds of screenshots were reviewed by fresh critical subagents against a strict rubric (recognizability, staging, lighting, artifacts, HUD, mobile). Round 1 found 3 blockers, 25 majors and 38 minors; fixes included overall exposure/bloom, cave depth masking, a larger heeled wreck, shark anatomy/staging, rooted kelp, rebuilt sails, POI panel and top-HUD scrims, framing, and mobile controls. Full per-round counts and the issues fixed are in [`review/summary.md`](review/summary.md).

**Round 8 result: 0 blockers, 0 majors, 32 minor polish notes. The stated bar — only minor issues remaining — was met.** A final light polish pass followed (reticle hidden in debug captures, shorter touch hint, rippled/glinted pool, weathered sail palette, mobile title spacing) and the harness was re-run green.

## Notes and limitations

- Art direction is deliberately stylized low-poly; rocks, coral and fauna are faceted procedural forms rather than photoreal assets.
- Tested through Playwright's headless Chromium with SwiftShader; frame rate on a specific GPU was not benchmarked in this environment.
- Audio starts only after **Begin Dive** (browser autoplay policy) and is synthesized, not sampled.
- Touch controls and portrait framing are supported; a hardware keyboard remains the better desktop experience.
- No external fonts, images, models, analytics or network calls.
