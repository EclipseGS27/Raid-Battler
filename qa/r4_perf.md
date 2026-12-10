# Round 4: performance and accessibility (desktop PC)

**Scope.** The perf budget is a mid-range PC at 1080p and 60 fps (16.7 ms per frame): Intel Iris Xe or UHD 620 laptops, and a GTX 1060-class desktop. I tested the frozen build (`qa_dist4`) on port 8838 with Playwright and SwiftShader. Absolute times from that setup are not representative; the counts are. Scripts and shots are in `/tmp/qa4_perf/` (`perf.cjs`, `q2.cjs`, `q3.cjs`, `rm.cjs`, `*.png`). Note that `src/` is being edited live (game.js changed during this review), so line numbers are approximate; I give function names.

## Measurements

| Moment | Draw calls | Triangles | Live particles | VFX meshes | Programs | Point lights | JS heap |
|---|---|---|---|---|---|---|---|
| Idle, phase 1 (t 8) | 170 | 72k | 29 | 5 | 35 | 8 | 58 MB |
| Phase 2 (t 101) | 193 | 71k | 67 | 15 | 34 | 8 | 58 MB |
| Limit Break (t 102) | 190 | 71k | 92 | 13 | 37 | 8 | 59 MB |
| Twelfth Toll cast (t 191) | 169 | 73k | 31 | 4 | 32 | 8 | 59 MB |
| Toll lands / core opens (t 198) | **296** | 73k | 138 | **50** | 36 | 8 | 59 MB |
| Quality 2 forced, 1920x1080, idle | 161 | 69k | | | 54 | 8 | |

- **Load.** The build has 44 files and 19.10 MB on disk (11.3 MB gzipped). The title screen needs 8.7 MB decoded: 32 base64 GLB modules, the VFX textures, JS and CSS. The first fight needs 18.0 MB, because the sfx, orch and four music tracks are base64 inside JS modules. Headless timings: title at 14.7 s, Game object at 22.9 s, first fight frame at 35.5 s. On desktop broadband expect about 2-4 s to title. Base64 adds 33% and a per-byte `atob` loop (`assets.js loadAssets`).
- **Triangles and draw calls are cheap.** About 70k triangles and 160-300 draws are trivial for a GTX 1060 and fine for Iris Xe. The GPU cost is in fragments, from lights, shadows and transparent overdraw. The hitches come from shader compiles (issues 3 and 4).
- **`&lowfx=1`** gives 169 calls, quality 0, no shadows, DPR 1. In practice the auto-downgrade had already reached quality 0 without the flag (issue 4).

## Ranked issues

**1. BLOCKER (accessibility): with reduced motion on, the key callouts disappear.**
`style.css:24` sets `animation:none` on everything under `prefers-reduced-motion`. But `.flashWord`, `.phaseCard` and `.tollCount` have a base `opacity:0` and become visible only through keyframes (`fw`, `pc`, `toll`). So these players never see:
- "LIMIT BREAK READY" and "BRONZE WALL NOW!"
- "25 SECONDS"
- the phase cards, including "The Twelfth Toll: Survive it together"
- the toll numerals

RM_RESULT

Meanwhile the JS ignores the preference: `world.reduceMotion` is read in `World.cine` but never assigned anywhere, so shake and camera moves still run.

Fix:
- In the reduced-motion block, add `.flashWord.show,.phaseCard.show,.tollCount.show{opacity:1;transform:translate(-50%,-50%)}` (`.phaseCard`: `transform:none`). The existing JS timeouts already remove `.show`.
- In `main.js`, set `world.reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches` and listen for changes. Feed it into the Options defaults below.

**2. BLOCKER (photosensitivity): the Twelfth Toll and Final Toll impact flicker red and white at about 11 Hz.**
In `bossfx.js` (case `toll12`/`enrage`), six full-arena rings are spawned 90 ms apart, alternating `0xffffff` and `0xff2a00` at alpha 1. They run additive, reach `ARENA_R+3`, and stack with:
- a full-screen whiteout at 0.9 (`#fff6e0`)
- `_burst` flashes up to 22 m wide
- `world.tint(red)` and trauma 1

That is saturated red against white, more than 3 flashes per second, over most of the screen. It fails WCAG 2.3.1 and the Harding red-flash rule. `core.png` shows the aftermath: a fully red and white screen.

Related problems:
- The raidwide omen (`telegraphs.js`, case `shatter/toll12/enrage`) throbs its alpha between 0.10 and 1.0 with `sin(performance.now()/90)`. That is 1.77 Hz over the whole floor in saturated red, for 3.5-5 s per cast. It passes 3 Hz but is harsh, and it runs on wall-clock time, so it ignores hit-stop.
- Phase 2 (`shatter`) also whites out.

Fix:
- Make the rings one colour, spaced at least 0.35 s apart, or use a single ring.
- Cap the whiteout at 0.6 and make it rise over 120 ms instead of starting at full.
- Clamp the omen throb to 0.75-1.0 when the Flashes option is on Reduced. Add a Flashes option (spec below).

**3. MAJOR (desktop hitch): shader programs are deleted and recompiled about twice a second.**
`renderer.info.programs` swung 32 → 34 → 37 → 32 continuously: 57 program creations in about 30 s of fight time (PROGRAM GROWTH in `perf.out`).

The cause: every effect makes its own material and disposes it when it ends:
- `Vfx._mat`, `flash`, `ring`, `decal`, `beam`, `arc`, `projectile` (vfx.js)
- `Fx.shockwave`, `flashDisc`, `slash`, `number`, `dust` (`fx.js`; dust uses a fresh **MeshStandardMaterial**)
- every omen `ShaderMaterial`, plus `mat()` in telegraphs.js

When the last material of a variant is disposed, three.js `releaseProgram` deletes the GL program, and the next effect compiles it again. Chrome's program cache softens repeats, but each relink is still a synchronous stall: about 1-10 ms on ANGLE/D3D11, worse on Firefox and Intel drivers. The first compile of a lit variant (8 point lights plus PCF soft shadows) costs about 20-100 ms on Iris Xe, and it lands mid-fight: first slam, first LB, phase 2, the toll.

Q3_RESULT

Fix:
- **(a)** Never let a variant's refcount reach 0. Keep one hidden anchor mesh per variant in the `Vfx` constructor, or better, cache materials per `(tname, blend, kind)`. Give each effect a material via `material.clone()` without ever disposing the template.
- **(b)** Make `Fx.dust` reuse one shared material with opacity in vertex colour, or switch it to `MeshBasicMaterial`.
- **(c)** Warm up during the 4 s drop: in `Game` constructor, spawn one of each effect off-camera, then `await renderer.compileAsync(scene, camera)`.
- **(d)** Set `renderer.debug.checkShaderErrors = false` in production builds.

**4. MAJOR (desktop hitch): the auto-quality switch freezes the game mid-fight and fights `&lowfx`.**
`main.js adaptQuality` drops a level when the average frame exceeds 45 ms over 2.5 s. When it does, `World.setQuality`:
- toggles `shadowMap.enabled`
- disposes the shadow map
- sets `needsUpdate` on **every** material

That recompiles about 35 programs in one frame, a stall of 0.3-2 s, and it happens exactly while a big effect is already struggling. Other problems:
- 45 ms (about 22 fps) is the wrong trigger for a 60 fps game.
- Quality never steps back up.
- `lowfx` calls `setQuality(0)`, but `perf.level` stays at 2, so the next slow window calls `setQuality(1)` and turns shadows back **on**.

Fix:
- Make the in-fight adaptation change only the pixel ratio, which needs no recompile.
- Apply shadow and light changes only on the title screen or during the countdown.
- Initialise `perf.level` from `world.quality`.
- Expose a Graphics preset (spec below).

**5. MAJOR (GPU, Iris Xe): eight point lights on every lit pixel, with DPR up to 2.**
These are always in the scene:
- 4 torch `PointLight`s
- `bossLight`
- 3 pooled VFX flash lights that sit at intensity 0 but are still evaluated

Add the hemisphere light and a 2048 PCF soft shadow. Every `MeshStandardMaterial` fragment, mostly the floor (about 60% of 1080p), loops over all of it.

`World` constructor uses `setPixelRatio(min(dpr,2))`. A 1080p laptop at 125-150% scaling therefore renders 2400x1350 to 2880x1620 with MSAA. My estimate for Iris Xe is about 10-14 ms of GPU time at idle on High. Core-open overdraw takes it past 16.7 ms: 50 transparent effect meshes, a 19 m additive crack decal, the Bronze Wall dome, and 5-7 m smoke quads. A GTX 1060 has headroom.

Fix:
- Paint the torch light pools into the `_floorTexture` canvas and keep only the glow sprites. That is −4 lights.
- Cut `Vfx.lights` to 1.
- Cap DPR at 1.5 on High.
- Use PCF (not soft) at 1024 on Medium.
- `assets.js prepare()` marks every prop as a shadow caster (90 casters). Limit casters to heroes and the boss.

**6. MAJOR (motion comfort): no way to reduce shake, FOV punch, cinematic camera or hit-stop.**
There are about 40 `addTrauma` calls. Trauma 1 means a 0.35 m offset and 1.2° of roll at about 5 Hz. The toll alone adds 12 trauma pulses plus a 10 s wide camera pull. `vibrate()` is also called on hits. Fix: add multipliers in `World.addTrauma`, `fovPunch` and `cine`, and in `Game` for `freeze` (spec below).

**7. MAJOR (colour vision): red omens nearly vanish for protanopes.**
Simulated (Viénot):
- Red buster and raidwide fill `0xff2a1a` becomes `#746612` on the `#6e6578` floor: 1.04:1. Only the rim reads.
- Red, orange and gold collapse to olive and yellow (protan red against orange: 1.75:1).
- Orange against the Savage blue is a safe pair (`#a18e00` against `#80acff`). But "blue half means the other side is hit", and the flip at −0.6 s is signalled only by colour.

Fix: add a Colour-blind omens mode with a `uPattern` uniform in `OMEN_FS`:
- diagonal stripes for damage areas
- chevrons pointing into the hit half on reversed cleaves
- a white 2x rim on red omens
- red changed to magenta-red `0xff3d7f`

**8. MAJOR (input): no remapping, and non-QWERTY layouts break.**
`input.js` reads `e.key`, so AZERTY and Dvorak lose WASD (the arrow keys still work). Every action needs two hands. The mouse only strikes; there is no click-to-move. Fix: switch to `e.code`, add a bindings table in localStorage, a Controls tab with Rebind, and presets (below).

**9. MINOR (perf): every damage number creates a canvas, a texture and a material.**
`Fx.number → makeLabel` does this for each own hit and each heal; textures went from 82 to 91 during the run. Fix: a pre-rendered digit atlas with pooled sprites.

**10. MINOR (perf): about 35 unconditional DOM writes per frame.**
`ui.js fightUpdate` writes `textContent` for percentage, timer, cast time and party HP, `style.setProperty('--p')` on 6 slots, and classList toggles. During the countdown it rewrites `innerHTML` and calls `matchMedia` every frame. Fix: write only when the value changes, and update text at 10-15 Hz.

**11. MINOR (perf): per-frame allocations cause small GC pauses.**
- `World.update`: `new Vector3`
- `Game._visuals`: a new `tele.update` context object, closures, `st.map`, a `Set`
- `Trail.push`: clones and `pos.set([...])` arrays
- `projectile`: `prev.clone()`
- `Vfx.update`: two `filter`s
- `Pool.add`: `shift()`

Fix: hoist scratch objects and use a ring buffer for pools.

**12. MINOR (captions): text is shown for every voiced line, but it is fixed and fragile.**
`ui.js bossLine` shows "The Bell Warden" plus the text for 3.2 s, whatever the length or the speech duration. A new line replaces the old one, there is no `aria-live`, and there is no voice toggle in the UI (`ui.voice` exists but nothing sets it). Party HP numbers are 10 px white on green: 1.98:1.

Fix:
- Show each line for `max(2.5 s, 0.07 s per character)`, or until speech `onend`.
- Queue lines instead of replacing them.
- Add `aria-live="polite"`.
- Use a dark HP text colour.

**13. MINOR:** the raidwide toll omen appears only 5 s before impact although the cast is 9 s, because `Telegraphs.update` skips any group where `g.t - 5 > t`. The music and model loading in issue "Load" above is worth trimming: fetch `.glb`/`.mp3` directly where the host allows, use `Uint8Array.fromBase64`, and load props and music after the title.

## Options panel spec

A cog on the title screen and in the fight menu (Esc). Stored in `localStorage` as `callit.opts`, applied in `main.js` boot, and live where noted.

| Setting | Values (default) | Hook |
|---|---|---|
| Graphics | Auto / High / Medium / Low (Auto) | `World.setQuality`, applied only outside fights. High: DPR ≤1.5, 2048 PCFSoft. Medium: DPR 1, 1024 PCF, 2 torches. Low: no shadows, 0 torch lights, half particles (`Vfx.burst` already halves at q0) |
| Resolution scale | 50-100% (100) | `renderer.setPixelRatio`, live |
| Screen shake | 0-100% (100; 0 if reduced motion) | multiply `v` in `World.addTrauma`, and `kick` |
| Camera moves | On / Off (Off if reduced motion) | `World.cine` (use the existing `reduceMotion` check) and `fovPunch` |
| Hit-stop | On / Off (On) | `Game` (where `freeze` is set), cap at 0 |
| Flashes | Full / Reduced / Off (Reduced if reduced motion) | `ui.whiteout` (k × 0.5 or 0), `World.tint` (× 0.5 or 0), toll ring colours, omen throb clamp (`telegraphs.js` raidwide), `#vignette.hurt` intensity |
| Colour-blind omens | Off / Patterns / Patterns + high contrast (Off) | `omen()` `uPattern`, `uColor` remap of `RED`/`BLUE`/`OMEN` in telegraphs.js; `.pm .hpb i` and `.st` colours |
| Boss voice | On / Off (On) | `ui.voice` (already checked in `bossLine`) |
| Captions | Size S/M/L (M), background box On/Off (Off), hold time Auto | `.bossLine` font-size and background, duration in `bossLine` |
| HUD text size | 100 / 125 / 150% (100) | `--hud-scale` on `body`, used in `.pm`, `.slot`, `.cast` |
| Controls | Rebind every action; presets: WASD, Arrows + numpad, Left hand only (ESDF move, QWERT/AG actions) | `Input` keyed on `e.code` with a binding map |
| Hold to attack | On / Off (On) | slot 1 already repeats while held; add a toggle for auto-weaponskill |
| Vibration | On / Off (On) | `navigator.vibrate` calls in `Game` |

Respect `prefers-reduced-motion` as the default for the motion and flash rows. Fix the CSS so reduced motion never hides content (issue 1).
