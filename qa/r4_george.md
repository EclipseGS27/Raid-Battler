# QA round 4: George (owner, FFXIV tank main, JRPG fan, tabletop GM)

Frozen build `qa_dist4`, PC only, seed `george4`, Normal. Shots in /tmp/qa4_george/. Runs:
(1) Guard by keyboard (my own driver reading `__game`): speed 0.25 to 62 s, then 0.6. **Wipe at 4:01, Warden on 3.1%, 0 falls before Final Toll** (kb2.log).
(2) Autoplay Guard at speed 3: **Wipe at 4:02, Warden on 6.9%, 0 falls.** The Twelfth Toll was reached and survived; the autoplay Guard cast Bronze Wall at about 3:16 (auto.log).
No console errors. Names below are the frozen build's (Hammer Strike = Stonefist, Toll Sweep = Clapper Sweep).

## First impression (George)
"The drop, the red Toll arena and the whiteout into the molten core: OK, that's a trial. But I tanked a whole fight and never once worried about dying. Then a party that didn't drop a single mechanic got told it lost to the clock."

## Round-3 scorecard
- Tankbuster on a random player: **FIXED.** The P1 Hammer goes to the Guard. But there's only **one** in P1 (at 0:10), and it still shows "George RUN OUT" over the tank (telegraphs.js:273, kb_01).
- Tanking is "hold Space": **STILL BROKEN.** The combo still auto-advances. The Guard did 2177 damage against the Striker's 6314.
- Music not on the mechanics: **STILL BROKEN** (it's on the roadmap, not in this build).
- Normal ends before the drama: **OVERCORRECTED.** Clean parties now hit Final Toll at 3% and 7%.
- P2 has no new ideas: **BETTER.** The Twelfth Toll is a real climax.
- Boss has no voice: **FIXED** (voiced lines, quips).
- Sci-fi announcer and lasers: **FIXED** (orch/sfx banks).
- Results credit Final Toll to the Guard: **FIXED** ("soaked 606").
- Towers a hidden guess: **BETTER.** No empty towers in my runs.

## Would I play again / pay / tell friends?
Play again: yes. The re-pull is instant (R → countdown in under 3 s, verified). Pay or tell the static: not yet. The tank has no failure state, Normal can't be cleared by a flawless party, and "Raid with friends" is greyed out off claude.ai, so my static literally can't join.

## Top issues (ranked by fun lost)
1. **BLOCKER: Normal is unclearable for a clean party.** Two zero-death runs ended at 3.1% and 6.9% (kb2_results.png). A flawless pull must win. Fix: `DIFFS.normal.hp` 1.7 → 1.55 (config.js:82), or make bots spend Bellbreaker/Clockstopper only after `coreOpen` (game.js ~446; the Striker burned it at 1:42).
2. **BLOCKER: The static can't play together.** "Raid with friends" is disabled outside claude.ai (title.png, main.js:68). Fix: ship a standalone join link (a room code over a public relay or WebRTC).
3. **MAJOR: The tank never feels danger.** Swats total 542 over 4 minutes, about 10 every 3 s on 150 HP. An unmitigated buster takes 62 (41%), so Rampart is optional. My HP never went under 110 except once (62 at 3:37). Fix: buster 78 → about 130 so it's lethal without Rampart; swats 13 → 18; one more P1 Hammer (add `buster` to the second shuffle, fight.js:62).
4. **MAJOR: Cover fights its own telegraph.** The P2 target is told "RUN OUT" and sprints to 9.5 m (solveSpot, fight.js:250) while the Guard must be within 3.6 m. I pressed Cover from 10.7 m and Nell ate 62 (kb2_06). Fix: tell the target "GO TO GUARD", or give Cover a 10 m tether like FFXIV's (fight.js:167).
5. **MAJOR: The Toll is over-mitigated, so it isn't scary.** 108 raw became 43 total across the party (Ward + Rally + Rampart + Bronze Wall). Bronze Wall isn't needed. Fix: Normal 135 → 170 and Savage 200, so Bronze Wall or perfect personal mitigation is required.
6. **MAJOR: The Bronze Wall close-up cancels the Toll's wide shot.** `world.cine()` keeps one slot (world.js:65), so auto_toll_cast.png is a cramped close-up. Fix: queue shots, or skip an LB cine while a toll cine is active.
7. **MAJOR: The twelfth toll never counts.** `tollK` ends at 11 in every run, because the resolve marks the group done before k reaches 12 (game.js ~514-530). Fix: fire XII in `_afterToll12` / on resolve.
8. **MAJOR: The tank spot is hidden behind the bell.** The camera looks north; a Guard holding north is only a nameplate (kb_01). Fix: tilt the camera steeper, or fade or outline the bell when it occludes the local player.
9. **MINOR: Daily Toll setup says "Solo raid"** and shows a "Story:" hint while it's locked to Normal (daily_setup.png). Fix: retitle it in openSetup (main.js:126) and hide the difficulty hint.
10. **MINOR: The Nemesis award names a correct soak** ("soaked a tower: 158"). Fix: filter `soaked|shared|clean|covered` (ui.js:323).
11. **MINOR: The death-recap advice tells the tank to "run away from the group"** for its own buster (ui.js:21). Split the advice by phase and role.
12. **MINOR: Bots burn the LB in P2 instead of during the core burn** (LB used at 1:42 in both runs).

## Masterpiece gap
1. **The tank as the bell's metronome:** swats on the beat, a timed block that rings a note, and an Oath gauge that feeds Cover and Rampart.
2. **A Toll that needs Bronze Wall**, with a 3D roman-numeral countdown and the XII landing on the downbeat as the floor cracks.
3. **A join link** with no names and no setup: the static is in within 10 seconds.
4. **Phrase-locked music:** P2 drops as Cracked Bronze lands, and the core burn gets its own track.
5. **A first-clear cinematic plus a share card** with pull count, killer mechanic and the Warden's last line.

## What George will say in the first 60 seconds
- "The drop is sick. OK, the bell has fists."
- "Hammer's on me. Good. Rampart... 31 damage? Why did I press that?"
- "Why does it say George RUN OUT? I'm the tank, I don't run."
- "Where am I? Oh, behind the bell."
- "Still holding Space. Bronze Edge one, two, three. It's doing it for me."
- "Only one tankbuster in all of phase 1?"

## What would make George show this to his static tonight
- A join link that works outside claude.ai.
- A Normal clear for a party that plays clean, and a Savage Toll where Bronze Wall is the save.
- A Hammer that kills him if he forgets Rampart, and a Cover save his friends notice.
- The Twelfth Toll counted to XII with the music dropping on the impact.
