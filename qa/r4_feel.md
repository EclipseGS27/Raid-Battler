# Round 4: game feel and spectacle ("the critic")

Build: the frozen `qa_dist4`, so it has the old mechanic names and not the kill slow-mo that is now in src. PC only. Shots are in `/tmp/qa4_feel/`. The `A_`, `B_`, `D_` and `E_` shots are frame-exact (a fake 60 fps clock that also drives CSS and timers), and `S_*.png` are contact sheets.

## First impression
Big jump: hits land on the blow, phase 2 pushes in with the card after the bloom, and the Twelfth Toll's wide shot with roman numerals and a reddening floor is the best four seconds in the game (S_tolls). But the moments step on each other: the Guard's LB camera steals the Toll's wide shot just before the hit, a quip contradicts the phase-2 line, and the LB's own camera frames its big number off-screen. The direction is there; the edit isn't yet.

## Round-3 scorecard
1. Omens live over the victory: **BETTER.** The omens are gone, but the cast bar and next-up strip keep counting after the kill ("Summon Ringers + Edge Peal 2.6… 1.9", S_kill).
2. Music not phrase-locked: **STILL BROKEN.** `this.procedural` is still never set (audio.js:250).
3. Own hit pays off before contact: **FIXED.** "18" appears on the frame the trail meets the bronze (S_hitzoom, A_hit_5).
4. Camera never moves: **FIXED.** Shots exist for the drop, phase 2, LB, toll and kill.
5. Hit-stop skates: **STILL BROKEN** in code. `_visuals` still sets `h.pos` from the sim during `freeze`.
6. Phase 2 is a flash: **BETTER.** Push-in, whiteout, then a card at about 1.2 s (S_p2). The silhouette is unchanged afterwards (A_p2_3.4).
7. Hairline crack decals: **WORSE.** Black ink roots fill the floor after the core opens (B_molten), and orange lightning covers the arena on the kill.
8. Salmon-pink fists: **STILL BROKEN.** `matStone` emissive is still `g*0.35` (boss.js:340, all shots).
9. Sci-fi audio: **BETTER.** The lasers and "mission failed" are gone. The countdown is still the Kenney arcade announcer (`vo_3/2/1/go`, audio.js:400), and the omens use the "Electricity" pack (`e_charge`, `e_boom`).
10. LB is not a cinematic: **BETTER.** There is now a camera and a gold word, but no pause, no letterbox, and the boss keeps casting (E_lb: "Gathering Chime" plus an "ALL ON" stack marker during the leap).
11. Damage numbers pile up: **BETTER.** Own numbers are sparse now.
12. HUD hides the south of the arena: **STILL BROKEN.** The camera offset and bias are unchanged.
13. Mixed UI languages: **BETTER.** The brass frames read now, but there are still two fonts.
14. Intro can be skipped: **STILL BROKEN.** Headless, my first frame arrived at t=+6 to +15 on every run, and the drop never played until I rewound the clock (`if (this.t < -3.4)`, game.js `_countdown`).
15. Chip damage gets the full package: **FIXED.** The vignette is gated at 15 damage (ui.js:82).

## Would I play again / pay / tell friends?
Play again: yes, because the fight has an arc and surviving the Toll into a molten bell pays off. Pay: almost. Tell friends: not yet, because every clip-worthy moment still has an editing error.

Runs:
- **Keyboard, Striker, Normal, speed 0.5:** 0 deaths to 1:40, boss at 60%.
- **Autoplay, Guard, Normal, speed 3:** survived the Toll and opened the core, then wiped to the Final Toll at 4:02 with 10% left. A 22 s burn is too short for a 33% bar.
- **Forced Toll (186 s jump):** Bronze Wall up, 108 damage each, nobody died, the core opened. The forced kill played the 4 s orbit shot.

## Top 12 issues (ranked by how special the game feels)

1. **MAJOR: The Bronze Wall camera steals the Twelfth Toll's climax.** `world.cine()` replaces `cineShot` unconditionally (world.js:65). The Guard's LB at about -3 s swaps the toll's wide pull (dist 1.35) for a 0.68 push-in, so the hit lands in a normal or close frame (S_tollh -2 vs S_tolls 4.5). Fix: give shots a `prio` and ignore lower-priority shots while a higher one runs. For an LB during the toll, do a 0.6 s cut-in and then return to the wide shot.
2. **MAJOR: "XII" fires 0.75 s before the hit.** `k = floor(frac*12+1)` reaches 12 at 11/12 of the cast (game.js, Twelfth Toll block in `_mechanics`). The twelfth bell and numeral come early, and the actual blow has no number or toll of its own. Fix: `k = floor(frac*11)+1` for k≤11, and fire XII plus `toll big` inside `_resolve` for `toll12` on the impact frame.
3. **MAJOR: The LB's own camera crops its payoff number.** The push-in (dist 0.68, look 1.6) puts the "1034" spawned at y=5.5 under the boss name bar (E_lb_1.12, E_lb_1.3). The 6.5 m leap leaves frame too. Fix: in `_lbEffect`, spawn the number at y≈3 toward the camera, or raise `look` to about 4 for Striker and Ranger. Hold the number 0.4 s before it floats.
4. **MAJOR: Centre-screen text sits on top of the hero shot at every moment.**
   - At the drop, the "3" countdown, "Normal · pull 1", the WASD hint and the boss line stack on the bell as it lands (S_drop).
   - "BELLBREAKER" covers the bell for the whole leap.
   - The "The Twelfth Toll" card overlaps numeral "I", and "BRONZE WALL" overlaps "IX".

   Fix: one text lane per moment. Move flashWord to the upper third during cines, delay the toll card's first numeral until the card clears, and hide the countdown hint once t > -3.5 (ui.js `fightUpdate`).
5. **MAJOR: A quip contradicts the phase-2 line.** "Cracked… but not SILENCED!" is replaced at +1.4 s by the hp75 quip "You scratch the bronze. Nothing more." (A_p2_1.4, A_p2_3.4). Fix: mark the `hp75` key as announced in `_phase2()`, and suppress quips for 4 s after any `{voice:true}` line.
6. **MAJOR: The victory HUD keeps ticking.** The cast bar and next-up strip have no `g.over` guard (ui.js `fightUpdate`, the `next`/`up` blocks). Fix: `if (g.over) { cast off; nextUp empty }`.
7. **MAJOR: The crack decals are the ugliest thing on screen at the three biggest moments.** Ink roots and lightning appear at phase 2, the core opening and the kill (B_molten, S_kill). Fix: replace `crackTexture` (vfx.js:44) with 6-8 faceted wedge meshes, or skip the black `normal` layer entirely.
8. **MAJOR: The Warden's voice is browser TTS at pitch 0.45** (`_webSpeak`, audio.js:486). Depending on the OS this is a sat-nav or robot, and it ducks the music on the five biggest beats. Fix: pre-render the roughly 6 voiced lines once (any CC0 or recorded take) with a pitch-down and a bell convolution, ship them as mp3, and keep TTS only for the quips.
9. **MAJOR: The drop is spent off-screen.** The bell hangs at y=15 for 0.75 s above the low camera's frame and then crosses the frame in 0.37 s (boss.js:111-114). There is no shadow or omen before touchdown. Fix: start the intro shot with `look: 12` and ease it to 3.2 as the bell falls. Add a growing dark disc decal from -4.3 s. Set `startAt` after the first rendered frame so slow machines still see the drop.
10. **MAJOR: The music is still not locked.** Resolves and phase changes don't land on downbeats. Fix: start the phase loops on a bar line computed from `ctxAt(0)` and the known BPM. Schedule `setLayer` for the next downbeat after the phase-2 whiteout.
11. **MINOR: Phase 2 is still the same bell.** Only the inner glow goes up by 0.4. Fix: in `setPhase(2)`, drop the lip band mesh, add an emissive seam ring and red eyes, and cap the stone emissive at 0.1. That also fixes the pink fists.
12. **MINOR: The burn is too short to land the kill on Normal.** The autoplay party survived the Toll and still timed out at 10%. Players who do the climax right should usually get the kill. Fix: move toll12 2-4 s earlier, or raise the core bonus to +65% on Story and Normal.

**Perf (`__game.world.renderer.info`):** idle is 120-180 draw calls and 60-70k triangles. Peaks are 326 calls on the Toll hit and about 270 on the kill. Geometries grew from 122 to 160 and textures from 73 to 119 over 95 s; worth a `dispose` audit in vfx.js.

## The masterpiece gap: 5 buildable jaw-droppers
1. **The Toll as a one-take shot.** Lock one wide camera that creeps closer with each strike, put a heartbeat sub-bass under it, cut the music at XI, then 0.4 s of silence before XII and the hit on the same frame. After the whiteout, cut low on the molten bell.
2. **The LB as a real cut-in.** 0.5 s at 0.25x sim slow-mo offline, letterbox bars, a class-coloured name plate, then snap back wide for the impact with the number centred for 0.6 s. Pause the cast bar while it plays.
3. **A Warden with a real voice.** Six authored lines with bell resonance (pull, phase 2, the Toll, the core opening, the kill, wipe), with the music ducked and timed to them.
4. **Arena scars.** Phase 2 permanently drops a faceted floor ring. The core opening leaves molten seams for the rest of the burn. The torches gutter during the Toll.
5. **Perfect-dodge ring.** A roll in the last 150 ms before a resolve that would have hit you earns a brass chime, 60 ms of slow-mo and a gold outline.
