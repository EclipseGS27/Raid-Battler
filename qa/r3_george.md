# QA round 3: "George" (owner. FFXIV savage/ultimate raider, JRPG fan, tabletop GM)

Shots: /tmp/qa_george/. Runs: (1) Guard, driven by keyboard, Normal, seed `test`: P1 at speed 0.25, then a full fight at speed 1 that wiped at 3:36 with the Warden on 20.7% (guard_run2.log). Headless gave me about 1 s of input lag, so some of those deaths are mine. (2) Striker by keyboard for the first 15 s, plus key moments on autoplay. (3) A full autoplay Guard fight at speed 2: **victory at 2:49, grade S, 0 falls** (auto.log). (4) Clock-jumped captures of phase 2, the 25 s warning and Final Toll. No console errors.

## First impression (George)
"OK, it looks like a game now. The bell with fists, the orange omens and the cast bar all read like a real trial. Then I'm the tank, I hold Space, and the first 'tankbuster' tells me to RUN OUT while the bots do three times my damage. I'm not tanking anything. I'm a guy with a shield."

## Would I play again / pay / tell friends?
I'd play again tonight, once, to clear Savage. I wouldn't pay, and I wouldn't show my static yet. The presentation is now ahead of the design. The tank has no job. The healer healed 278 HP in a whole clear. The music isn't tied to the mechanics. A clean party kills the boss at 2:49, so nobody ever sees phase 2's back half, the second skeleton wave or Final Toll.

## What already works
1. The P1 telegraphs read well: the orange in/out omen, towers, stack and spread markers, and the "RUN OUT" head marker (g_03_t25.2.png, g_04_t33.5.png, g_01_t9.3.png).
2. The cast bar names every attack and counts it down, the way FFXIV does.
3. The order is fixed per difficulty, the pull counter and best % are saved, and mistakes compound through Vuln (my sloppy run wiped).
4. The results screen has a grade, a "what hurt most" list, a replay minimap and a share card (mo_wipe_results.png).
5. The boss drops in during the 3-2-1, and the 25-second warning has a voiced-style line on screen (mo_enrage25.png).

## Top 15 issues (ranked by fun lost)
1. **BLOCKER: The Guard isn't a tank.** There's no threat, no Provoke and no tank swap. The swat is 12×0.7 ≈ 8 damage every 3 s (game.js:582). Hammer Strike picks a random member, so the first mechanic busts whoever is in slot 0, the Striker included (st_t9.6.png), and the tank is told to "RUN OUT" (telegraphs.js:273). Fix: Hammer always hits the tank and the tank mitigates in place. Add a second, shared "Toll Hammer" that the Guard Covers. Swats should hit hard enough that Rampart timing matters.
2. **MAJOR: Tanking is "hold Space".** The combo advances by itself and the Guard dealt 1455 to the Striker's 4142 (auto.log). Nothing rewards skill. Fix: a block/parry on the swat beat. A perfect block rings a chime and builds an Oath gauge that powers Cover and Rampart.
3. **MAJOR: The music doesn't land on the mechanics.** `this.procedural` is never set to true (audio.js:250, 265), so the 120 BPM score code is dead. The fight plays CC0 loops at 165 BPM (P2) and 141 BPM (enrage) that start at arbitrary times (audio.js:211, CREDITS.md). Only the risers line up. Fix: turn on the procedural score, or retime the tracks to 120 BPM and start them on beat 1 at t=0.
4. **MAJOR: Normal ends before the drama.** A perfect party clears at 2:49 with S and 0 falls. The 4:00 enrage, the adds at 182 and 192, and the late combos never play. Fix: tune boss HP so a clean clear lands around 3:40, and add a soft DPS check before P2.
5. **MAJOR: Phase 2 has no spectacle and no new ideas.** It pairs P1 mechanics and opens with a 25-point raidwide. The "Phase 2" card and the "25 SECONDS" word had the `show` class but never appeared in my captures (mo_phasecard.png, mo_enrage25.png). That may be a headless timing problem, so check it in a real browser. Fix: make the boss untargetable for a transition, crack the floor, and add one new mechanic (a knockback, a tether or a Doom debuff).
6. **MAJOR: Towers are a hidden guess on Normal.** Bots pick towers with a greedy assignment you can't see. I took the nearest tower, two were left empty, and everyone took damage (18.2 "2 empty", 182 "3 empty" in guard_run2.log). Fix: fixed clock spots per role, shown as the strat before the pull, which bots follow too.
7. **MAJOR: The boss has no voice and few lines.** There are six text lines. `audio.speak` exists but nothing calls it. The lines sit on top of nameplates (mo_enrage25.png). Fix: voiced lines for each mechanic, an intro name card, and taunts on wipes.
8. **MAJOR: P2 effects bury the omens.** Crack decals, beams, rings and numbers pile up until the danger area is hard to find (g2_09_t111.7.png, g2_06_t84.4.png). Fix: cap the persistent decals, draw omens on top, and dim other effects during a cast.
9. **MAJOR: The bottom HUD covers the south of the arena,** which is where the party stands. My Guard in a tower and the healer both disappear under the LB and HP bars (g_02_t17.4.png, g2_04_t57.8.png). Fix: aim the camera about 2 m further south, or move the self bars beside the hotbar.
10. **MAJOR: Some sounds belong to the wrong genre.** The Kenney sci-fi announcer says "Mission completed / Mission failed" (audio.js:403-404). The crossbow uses "Doomsday laser cannon" sounds (r_shot, r_snipe). Fix: bowstring and thunk samples, and a bell toll or herald for the win.
11. **MINOR: The healer has nothing to do.** It healed 278 in a full clear (auto.log). Fix: a raidwide on a set cadence and real tank damage.
12. **MINOR: The results screen gets things wrong.** "Bronze wall: George soaked 10020 damage" counts Final Toll (ui.js:203). An autoplay clear earns an S. Fix: leave enrage damage out, and cap the grade for autoplay.
13. **MINOR: "Call It!" is still in the credits and the WebGL fallback** (index.html:146, main.js:48).
14. **MINOR: The stack marker clutters.** "ALL ON George" overlaps everyone's nameplates (g_04_t33.5.png). From this camera the Medic reads as a purple ball.
15. **MINOR: Striker and Ranger share one Limit Break name** (Bellbreaker), so the LB has no class identity.

## 5 ideas that would make it special for George
1. **The Guard as the bell's metronome.** Swats arrive on the beat. A parried swat rings a note, so a clean tank plays the melody and a sloppy tank plays it off-key. The whole party hears how the tank is doing.
2. **Final Toll as twelve strikes of midnight.** From 3:48 the bell tolls once per bar and each toll cracks one floor tile. The Guard can pop Bronze Wall to survive one extra toll. That's the moment the table gasps.
3. **A three-act story.** The Warden guards a drowned town's belfry. P2 breaks the floor away to the bell chamber below. P3 rips the clapper out as a second form. Voiced lines for each act. It should feel like a JRPG boss, not a DPS check.
4. **GM mode for a fifth friend.** One player runs the Warden and chooses between two allowed attacks on a cooldown budget, live. That's tabletop GMing as a party game.
5. **Prog loop.** Track how far you got and which mechanic killed you on each pull. A first clear gets a cinematic and a share card ("Cleared on pull 14: George, Mira, Pax, Sefa"). Add a weekly seed.

## What George will say in the first 60 seconds
- "Title looks good. 'One More Pull', yeah, I get it."
- "Why is the tankbuster on the Striker? That's not a tankbuster."
- "Wait, the tank RUNS OUT? I'm the tank."
- "Is that it? I hold Space? Bronze Edge 1/3, 2/3, 3/3... it does it for me."
- "Where's the beat? You said the mechanics land on the music."
- "'Mission completed'? Is this Halo?"
- "OK, the orange omens are actually nice. That's FFXIV."

## What would make George show this to his friends tonight
- A real tank loop: the buster is always his, he mitigates it on the beat, and Cover saves a friend at the last second.
- A clean party has to see Final Toll as an event, finishing around 3:40 to 3:55 and not at 2:49.
- Music that drops into phase 2 exactly as the floor breaks, with the mechanics landing on the downbeat.
- One new P2 mechanic that wipes his friends the first time and that they cheer when they solve it.
- A share card that tells a story: pull number, the mechanic that got them, and the line the boss said when they won.
