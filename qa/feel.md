# Call It! : game feel review ("Ren")

Screenshots: /home/claude/qa/feel_shots/ (d_* desktop 1280x760 caller, mp_* 390x844 portrait, ml_* 844x390 landscape team, menu_*). Seed abc, autoplay+autocall.

## First impression
The hook is great and the bronze bell golem on a compass-engraved tower top reads clearly at a glance. Then I hit things and nothing pushes back. There is no hitstop, the shake is random jitter, damage numbers turn to mush, and the phase transition is a small toast at the bottom of the screen. It plays like a well-built FFXIV mechanic sim with almost no juice.

## Would I play again / pay / tell friends?
I'd play again with friends for the Caller gimmick. I wouldn't pay yet, and I wouldn't stream it on a phone. The voice-call loop is the product, but the screen doesn't sell the moments: a perfect dodge, a clutch tower soak, phase 2. Streamers need clips, and right now nothing in the fight is worth clipping.

## Top 15 issues (ranked by fun lost)

1. **BLOCKER: Portrait phone hides your own character.** At 390x844 the Caller panel (bottom right, `.callerPanel bottom:76px`) sits right on the south arena where you stand. In mp_2 the "George · S" tower and George himself are under it. Characters are about 20 css px and name tags are about 5 px. Fix: in portrait, dock the panel to a 64 px strip under the party list, or show the call as a one-line pill above the buttons. Tighten the camera to show about 14 m of floor instead of 19 (`world.js:197`, use `6.5/half`), and keep follow bias at 0.6.

2. **BLOCKER: Touch controls fight the thumbs.** The stick zone is the left 55% (`input.js:22`), and Roll/Cover/Revive are also bottom-left (`style.css:141 .actions{left:8px}`), so you can't move and roll at once. Buttons are 56x52 px. Fix: put the actions on the right in an arc, with Roll 72 px round, ability 60 px, Call 64 px. Use a floating stick with a 0.15 dead zone and 50 px radius.

3. **MAJOR: Landscape 844x390 uses the desktop HUD.** Breakpoints use width only (`@media(max-width:760px)`). In ml_0/ml_2 the party list takes 200 px (24% of the width), the south third of the arena is cut off, adds walk under the Roll/Cover buttons, and the "Space/Q/E hold" key hints show on touch. Fix: add `@media (max-height:500px)` that shrinks the party list to 4 x 120x28 px chips and raises the camera (offset y 24, z 9). Hide `kbd` hints on `(pointer:coarse)`.

4. **MAJOR: No hitstop anywhere.** grep finds no hitstop, freeze or vibrate. Damage taken does `hero.hit()` plus a number. Fix: freeze render (sim keeps running) for 60 ms on a personal hit of 30 or more, 90 ms on a buster or cleave hit, and 150 ms on a KO. Add `navigator.vibrate(25/40/80)` to match.

5. **MAJOR: The hit flash is dead code.** `actors.js:101` sets `this.flash = 1` and line 120 decays it, but nothing reads it. Fix: push `flash` into the materials' emissive (white, intensity `flash*1.5`, decay 8/s rather than 3/s so it lasts about 120 ms).

6. **MAJOR: Screen shake is noise, not impact.** `world.js:214` applies uniform random x/y every frame, decays linearly at 2.2/s, and has no direction. The values (cleave 0.5, buster 0.6, shatter 1.1, enrage 1.5) are world metres, so it depends on frame rate and turns to judder at 144 Hz. Fix: use trauma² with Perlin/sin noise at 25 Hz and a max offset of 0.35 m plus 1.2° roll. Shake hard only when you get hit (trauma 0.6) and lightly for mechanics you dodged (0.2), and kick the camera away from the impact point. Add a 4% FOV punch for 120 ms on shatter and enrage.

7. **MAJOR: Damage numbers are illegible.** In d_0, d_7 and d_10, "-50/-50" and "-80/-70" stack on the name tags. They are pale #ffd2c2 on a beige floor with no outline, and each one allocates its own canvas texture (`fx.js:79`). Fix: add a 6 px dark stroke and scatter ±0.4 m in x. Pop the scale 1.6 to 1.0 over 120 ms. Use your own hits at 1.3x size in #ff4a3a and ally hits at 0.8x. Pool 16 prebuilt digit sprites.

8. **MAJOR: The phase 2 transition at t=84 is a non-event.** The pre-impact whole-floor disc peaks at 0.25 opacity and is invisible in d_6. On impact there's one ring and a 15 px toast near the action bar (d_7, d_8). The boss just gets faint cracks. Fix: 250 ms hitstop and 0.4 s slow-mo at 0.3x. Shift the hemisphere light to a red tint over 1 s. Show a 64 px centred "PHASE 2: DOUBLE TOLL" card for 1.5 s. Throw about 30 bronze shards that stay on the floor, add a permanent orange crack emissive on the boss, and play a music drop on the next bar.

9. **MAJOR: Tower pillars block the whole fight.** The cylinders are 7 m tall and 1.7 m radius (`telegraphs.js:24`), with additive alpha up to 0.6. In d_5, d_9 and d_10 they cover the boss, the players and the toasts. Fix: make them 2.2 m tall with a top fade, or fade them to 0.15 when they're between the camera and your character. Put the beam effect in the ground ring instead.

10. **MAJOR: Telegraph colours are muddy and collide with player colours.** DANGER #ff5a1f at 0.16–0.55 opacity over a mauve floor reads as dull terracotta (d_1, d_3). Spread #ff8a3d is exactly the Striker's colour, and the adds' purple #b07dff is next to the Ranger's #c77dff (`telegraphs.js:9`, `config.js`). Fix: reserve one hue per meaning. Danger is red-orange with a bright 0.3 m animated edge and a 1.0 opacity flash at the 0.15 s pre-hit. Safe is cyan. Soak is white. Class colours should avoid orange and purple (for example Striker #ffd84a, Ranger #5ee0ff). Dial floor speckle down 50% so the fills read.

11. **MAJOR: Adds are near invisible and spawn under the HUD.** Skeletons are scaled 0.6, beige on beige, with a 0.1 m purple HP sliver. They spawn at r=10.3, which on desktop is under the action bar and the Caller panel (d_4). Add hits have no feedback. Fix: scale 0.85, a red ground ring and rim light, a 0.2 m HP bar, a 50 ms white flash plus a slash on every add hit, and an edge-of-screen arrow when off-camera.

12. **MAJOR: Combat is auto-attack with no rhythm.** There's a swing every 1.1 s, boss `hurt=0.25` gives a faint glow, and moving cuts DPS to 35%. Fix: a 40 ms hitstop on each melee hit, a 3-frame boss scale squash (1.0 → 0.97 → 1.0), slash sparks in the class colour, and a boss HP bar with a 600 ms white "chip" trail.

13. **MINOR: Movement has no weight or acceleration.** Velocity is instant at 5.2 m/s (`game.js:155`), rotation lerps at 14/s, and rolls have no dust or i-frame tell. It's responsive but floaty. Fix: accel 60 m/s² and decel 40 m/s², a 2-puff dust trail on a roll start, a 0.1 s 1.15x squash-stretch, and a 0.25 s "perfect dodge" sparkle when a roll overlaps a resolve.

14. **MINOR: Animation timing is slightly off the sound.** The slam impact lands at about k=0.55 of 1.2 s from `g.t-0.55`, which is about 110 ms after the damage and sound. Fix: start the slam at `g.t-0.66`. In phase 2 only one strike animation plays for two mechanics. Overlap the cast and strike so both read.

15. **MINOR: Performance and quality ladder.** Measured 100–156 draw calls and 27–44k tris with shadows off. The full setup is a 2048 PCFSoft shadow plus 5 point lights in MeshStandard, and every prop casts shadows. Each dust particle allocates its own mesh and material (`fx.js:53`), and `slash()` builds a new RingGeometry it never disposes (a leak). `adaptQuality` only steps down, uses a 22 fps threshold, and recompiles every material mid-fight. Level 0 renders at 0.75 pixel ratio, so 3D labels blur on phones. Fix: default mobile to 1 directional light plus baked torch glow sprites, a 1024 shadow on characters and boss only, and pixel ratio min(DPR, 1.5). Use InstancedMesh for dust, a shared slash geometry, and step down at 45 fps. Never go below 1.0 DPR, and drop shadows first.

Smaller UI notes:
- Results: the "Replay last 10 s" text overflows its button (d_e2).
- The wipe panel appears before the death animation is visible. Delay it to 2.6 s and add a slow-mo on the killing blow.
- "Ring Out" means "Get in", which confuses players.
- The "Up next · soon / Watch for the next cast…" card is dead space.
- Audio, one line: resolves on the beat are a good idea, but spread, stack and towers all share one toll, so give each mechanic its own sound signature in the new sample set.

## 5 ideas that would make it special
1. **Metronome telegraphs.** Telegraph fills pulse on the 120 BPM beat with a visible 4-3-2-1 beat count, so the team feels the hit coming in the music even without the Caller's detail.
2. **"Clutch cam".** When the Caller's call lands under 1 s before a resolve and everyone survives, play a 0.5 s slow-mo and a zoom on the party. Save the last 8 s as a shareable GIF or replay link, which is clip fuel for streamers.
3. **Caller's sight mode.** While a call is being voiced, the Caller's screen desaturates everything except the upcoming hazards (FFXIV's "future sight" look). Team players get a brief gold shimmer on the safe spot when the call text lands, which rewards listening.
4. **Bell resonance meter.** Every clean dodge rings a harmonic that stacks a visible resonance ring on the boss. Fill it and the bell cracks for a 3 s burn window with big hitstop and a gold damage spray, which gives the team a juice payoff for good calls.
5. **Phone "Caller-only" layout.** On a phone the Caller gets a big swipe-to-call card (swipe up sends the call) and a haptic countdown (`vibrate` ticks at 3/2/1 s). The phone becomes a fun way to play Caller rather than a worse one.
