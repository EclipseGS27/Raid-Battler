# Round 4: performance and accessibility (desktop PC)

**Budget:** 1080p at 60 fps (16.7 ms) on Iris Xe / UHD 620 laptops and GTX 1060-class desktops. I tested the frozen build (`qa_dist4`, port 8838) with Playwright and SwiftShader, so the absolute times are not representative; the counts are. Scripts, output and shots are in `/tmp/qa4_perf/`. `src/` was being edited during the review, so I cite functions rather than line numbers.

## Measurements

| Moment | Draws | Tris | Particles | VFX meshes | Programs | Point lights | Heap |
|---|---|---|---|---|---|---|---|
| Idle, phase 1 | 170 | 72k | 29 | 5 | 35 | 8 | 58 MB |
| Phase 2 | 193 | 71k | 67 | 15 | 34 | 8 | 58 MB |
| Limit Break | 190 | 71k | 92 | 13 | 37 | 8 | 59 MB |
| Toll cast (t 191) | 169 | 73k | 31 | 4 | 32 | 8 | 59 MB |
| Toll lands, core open | **296** | 73k | 138 | **50** | 36 | 8 | 59 MB |
| Quality 2, 1920x1080, idle | 161 | 69k | | | 54 | 8 | |

- **Load:**
  - The build is 44 files, 19.1 MB (11.3 MB gzipped).
  - The title screen needs 8.7 MB: 32 base64 GLB modules plus textures, JS and CSS.
  - The first fight needs 18.0 MB, because sfx, orch and four music tracks are base64 inside JS.
  - Headless timings: title 14.7 s, first fight frame 35.5 s. On broadband desktop expect about 2-4 s to the title.
- **Geometry is cheap:** about 70k triangles and 160-300 draw calls. The costs are fragments (lights, shadows, overdraw) and shader compiles.
- **`&lowfx=1`** gives quality 0, no shadows, DPR 1 and 169 draws. The auto-downgrade reached quality 0 on its own anyway (issue 4).

## Ranked issues

**1. BLOCKER: reduced motion hides the critical callouts.**
`style.css` sets `animation:none` on `*` under `prefers-reduced-motion`. `.flashWord`, `.phaseCard` and `.tollCount` start at `opacity:0` and only become visible through keyframes. So these players never see:
- "LIMIT BREAK READY", "BRONZE WALL NOW!" and "25 SECONDS"
- the phase cards, including the Twelfth Toll instructions
- the toll numerals

I verified it (`rm.cjs`): with reduced motion, `getAnimations()` returns 0 and opacity stays 0. Normally opacity is 1 at 300 ms.

The JS ignores the setting too: `World.cine` checks `this.reduceMotion`, but nothing ever sets it.

**Fix:**
- In the media block, add `.flashWord.show,.tollCount.show{opacity:1;transform:translate(-50%,-50%)} .phaseCard.show{opacity:1}`. The JS timeouts already remove `.show`.
- In `main.js`, set `world.reduceMotion` from `matchMedia('(prefers-reduced-motion: reduce)')` and listen for changes.

**2. BLOCKER: the Toll/Final Toll impact flashes red and white at about 11 Hz.**
`BossFx` (case `toll12`/`enrage`) spawns 6 additive full-arena rings 90 ms apart, alternating `0xffffff` and `0xff2a00` at alpha 1. They stack with:
- a 0.9 full-screen whiteout
- `_burst` flashes up to 22 m wide
- a red `world.tint`

That is saturated red flashing above 3 Hz over most of the screen, which fails WCAG 2.3.1 and Harding (`core.png`).

The raidwide omen also throbs alpha between 0.1 and 1.0 (`sin(performance.now()/90)`, 1.77 Hz) over the whole floor in red for 3.5-5 s. Phase 2 also whites out.

**Fix:**
- Use one ring colour, at least 0.35 s apart.
- Cap the whiteout at 0.6 with a 120 ms rise.
- Clamp the throb to 0.75-1.0.
- Add a Flashes option.

**3. MAJOR hitch: shader programs are recompiled about twice a second.**
`renderer.info.programs` oscillates between 32 and 37 all fight. `q3.cjs` (Striker, t 4-30) logged **57 program creations in 26 s**:
- 47 are two `MeshBasicMaterial`+map variants, recreated in pairs every 0.5-1.5 s
- 4 are omen `ShaderMaterial`s, rebuilt once per mechanic
- 3 are sprite programs

**Cause:** every effect allocates and disposes its own material:
- `Vfx._mat`, `flash`, `ring`, `decal`, `beam`, `arc`, `projectile`
- `Fx.shockwave`, `slash`, `number`, and `dust` (a fresh `MeshStandardMaterial`)
- the omen and `mat()` materials in `Telegraphs`

When the last material of a variant goes, three.js deletes the GL program, and the next hit relinks it. With Chrome's program cache each relink is a synchronous stall of about 1-10 ms on ANGLE/D3D11. A first-ever lit variant costs 20-100 ms on Iris Xe, and those land mid-fight: first slam, first LB, phase 2.

**Fix:**
- Cache one template material per `(texture, blend)` and give effects clones without disposing the template, or keep one hidden anchor mesh per variant.
- Give `Fx.dust` a shared material.
- Warm up during the 4 s drop: spawn each effect once off-camera, then `renderer.compileAsync(scene, camera)`.
- Set `renderer.debug.checkShaderErrors = false` in production.

**4. MAJOR hitch: auto-quality freezes the fight and overrides `lowfx`.**
`adaptQuality` (`main.js`) drops a level when frames average over 45 ms for 2.5 s. `World.setQuality` then toggles shadows and sets `needsUpdate` on every material: about 35 recompiles in one frame (0.3-2 s), exactly while a big effect is already slow. Also:
- 45 ms is the wrong trigger for 60 fps.
- It never steps back up.
- With `lowfx`, `perf.level` stays at 2, so the next downgrade calls `setQuality(1)` and turns shadows back **on**.

**Fix:**
- In the fight, adapt only `setPixelRatio`.
- Change shadows and lights only on the title screen or during the countdown.
- Initialise `perf.level` from `world.quality`.

**5. MAJOR GPU cost on Iris Xe: 8 point lights on every lit pixel, and DPR up to 2.**
4 torch lights, `bossLight` and 3 VFX flash lights (idle at intensity 0, still evaluated) sit on top of hemi light and a 2048 PCF-soft shadow. The floor covers about 60% of the screen. `setPixelRatio(min(dpr,2))` plus MSAA means a 1080p laptop at 125-150% scaling renders up to 2880x1620.

I estimate 10-14 ms GPU at idle on Iris Xe. Core-open overdraw (50 transparent meshes, a 19 m additive crack decal, the dome, smoke) pushes past 16.7 ms. A GTX 1060 copes.

**Fix:**
- Bake the torch pools into `_floorTexture` (4 fewer lights).
- Use 1 VFX light.
- Cap DPR at 1.5.
- Medium quality: 1024 PCF shadows.
- Stop `prepare()` from making all 90 props shadow casters; cast from heroes and boss only.

**6. MAJOR motion: shake, FOV punch, cine camera and hit-stop cannot be turned off.**
There are about 40 `addTrauma` calls. Trauma 1 is a 0.35 m offset with 1.2° of roll at about 5 Hz. The Toll adds 12 pulses and a 10 s camera pull. See the Options spec.

**7. MAJOR colour vision: red omens vanish for protanopes.**
Simulated with Viénot:
- Buster and raidwide red `0xff2a1a` becomes `#746612` on the `#6e6578` floor, a ratio of 1.04:1. Only the rim reads.
- Red, orange and gold collapse to olive (red vs orange 1.75:1).
- Orange vs Savage blue survives (`#a18e00` vs `#80acff`). But "the blue half means the other side is hit", and the flip at −0.6 s, are signalled by colour only.

**Fix:** add a `uPattern` uniform to the omen shader:
- stripes on hit areas
- chevrons into the hit half on reversed cleaves
- a thicker white rim on red omens
- optionally remap red to `0xff3d7f`

**8. MAJOR input: no remapping, and non-QWERTY layouts break.**
`Input` reads `e.key`, so AZERTY loses WASD (arrows still work). Every action needs two hands, and the mouse can only strike.

**Fix:** use `e.code`, a binding map in localStorage, and a Rebind UI with presets.

**9. MINOR: each damage number builds a canvas, texture and material.**
`Fx.number → makeLabel`: textures went from 82 to 91 during the run. **Fix:** a digit atlas with pooled sprites.

**10. MINOR: `fightUpdate` makes about 35 unconditional DOM writes per frame.**
These are `textContent`, `--p` on 6 slots and classList toggles. During the countdown it rewrites `innerHTML` and calls `matchMedia` every frame. **Fix:** write only on change, and update text at 10-15 Hz.

**11. MINOR: per-frame allocations.**
- `new Vector3` in `World.update`
- the `tele.update` context, closures and `st.map` in `Game._visuals`
- `Trail.push` clones and arrays
- `projectile` `prev.clone()`
- `Vfx.update` filters, and `Pool.add` `shift()`

**Fix:** use scratch objects and ring buffers.

**12. MINOR captions.**
Voiced lines are shown as text with the speaker name (good), but:
- they are fixed at 3.2 s
- a new line overwrites the previous one
- there is no `aria-live`
- there is no voice toggle (`ui.voice` is read but never set)

Party HP numbers are 10 px white on green, a ratio of 1.98:1.

**Fix:** hold each line for `max(2.5 s, 70 ms × characters)` or until speech ends, queue lines, and use dark HP text.

**13. MINOR:**
- The 9 s toll shows its floor omen only for the last 5 s: `Telegraphs.update` skips groups with `g.t − 5 > t`.
- Loading: ship `.glb`/`.mp3` where the host allows, or decode with `Uint8Array.fromBase64`, and load props and music after the title.

## Options panel spec

A cog on the title screen and in the Esc menu. Store it in `localStorage` (`callit.opts`) and apply it at boot. Defaults for the motion and flash rows follow `prefers-reduced-motion`.

| Setting | Values (default) | Hook |
|---|---|---|
| Graphics | Auto/High/Medium/Low (Auto) | `World.setQuality`, applied outside fights. High: DPR ≤1.5 with 2048 soft shadows. Medium: DPR 1, 1024 PCF, 2 torch lights. Low: no shadows or torch lights, half particles |
| Resolution scale | 50-100% (100) | `setPixelRatio`, live |
| Screen shake | 0-100% (100; 0 with RM) | scale `v` and `kick` in `World.addTrauma` |
| Camera moves | On/Off (Off with RM) | `World.cine`, `fovPunch` |
| Hit-stop | On/Off (On) | where `Game` sets `freeze` |
| Flashes | Full/Reduced/Off (Reduced with RM) | `ui.whiteout` k, `World.tint` k, toll ring colours, omen throb, `#vignette.hurt` |
| Colour-blind omens | Off/Patterns/Patterns + contrast | `omen()` `uPattern`, `RED`/`BLUE` remap, HP and status chip colours |
| Boss voice | On/Off | `ui.voice` |
| Captions | S/M/L, background box, auto hold | `.bossLine` CSS, `bossLine()` timing |
| HUD text | 100/125/150% | `--hud-scale` on `.pm`, `.slot`, `.cast` |
| Controls | Rebind all; presets WASD, Arrows+numpad, Left-hand (WASD + Q/E/R/F/1-4/Space) | `Input` binding map on `e.code` |
| Vibration | On/Off | `navigator.vibrate` calls in `Game` |
