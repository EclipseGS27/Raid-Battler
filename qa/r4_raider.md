# Round 4: Raider (Savage week-1 clears, Ultimates, static lead)

Tested on the frozen build (qa_dist4), PC only. Mechanics are called by their new names here. Evidence is in /tmp/qa4_raider/:
- `pure.mjs`: node tests against fight.js
- `auto_*.json`: 4 autoplay runs at speed 3, each with a `_resolve` hook that logs HP, Vuln, mitigation and Ward before and after every hit
- `drive_guard_savage_*`: my own keyboard run as Guard on Savage

## First impression
The fight has a spine now. The Guard has a buster to eat, the Guard has to Cover in P2, and the Twelfth Toll cracks the bell open. That's the first moment I'd clip. But I cleared Savage at 3:54 with 12 failed mechanics and 4 falls, and Normal is harder to clear than Savage.

## Numbers
| Run | Result | Enrage margin | Deaths | Fails | Toll deaths |
|---|---|---|---|---|---|
| Savage auto, seed test | Clear 3:59.2 | 0.8 s | 4 | 13 | 0 (Rally + Ward) |
| Savage auto, seed qa4 | Clear ~4:00 | <1 s | 1 | 10 | 0 (Bronze Wall) |
| Savage, my Guard | Clear 3:54 | 6 s | 4 | 12 | 0 |
| Normal auto, seed test | Wipe at Final Toll | boss 5.0% | 4 | 8 | 0 |
| Normal auto, seed qa4 | Wipe at Final Toll | boss 6.7% | 4 | 9 | 0 |

Damage needed vs. damage done:
- **Boss HP:** 15,210 on Savage (1.5x) vs 17,238 on Normal (1.7x).
- **Party output:** about 15.2k on Savage and 16.4k on Normal.

**Twelfth Toll damage**, calculated from DMG.toll12 (135) × difficulty damage, with the Guard's innate ×0.85. Ward absorbs 40 after the other multipliers, and Vulnerability adds ×1.3.
- **Savage (135):** with no mitigation, Medic, Striker and Ranger all die. **Ward alone leaves the 100 HP classes at 5 HP.** Rally alone still kills Medic and Ranger (108). Rally + Ward deals 68. Bronze Wall deals 34-41.
- **Normal (108):** with no mitigation, only Medic and Ranger die.
- **Story (81):** nobody dies.

The Toll killed nobody in 5 runs.

## Round-3 scorecard
1. **Savage too easy: BETTER.** The DPS check is now ≤1 s tight, but deaths barely cost anything.
2. **Vuln on a correct stack: FIXED.** A 4-way Concord does 37.5 each and gives no Vuln.
   - **NEW in the frozen build:** the Guard correctly eating the P1 Stonefist gets Vuln and a fail in 4/4 runs. The screenshot drive_guard_savage_58.6.png shows "Vulnerable +30%" with Rampart up.
   - `correctHit` in current src (fight.js:216-226) looks like the fix, but it isn't verified in a build.
3. **Sweep hitbox bigger than its omen: FIXED, overcorrected.** Standing 0.3 m inside the safe half takes 0. But standing 0.25 m inside the orange is also safe: the check is `dot > 0.25` (fight.js:125).
4. **Savage cast times kill ranged on combos: STILL BROKEN.** Lead is 0.85, so Sweep + Concord gives 2.55 s. Same seed as round 3, and the deaths come at the same seconds: Medic and Ranger at 1:32 (Sweep + Concord), Ranger at 2:32 (Backswing + towers).
5. **Tower ownership unreadable: STILL BROKEN.** At 0:18, two of us stood in one tower and one tower stayed empty. At 2:32 and 2:42, two were empty. Pillars were my top damage taken (695).
6. **Tanks don't tank: FIXED.** The Guard takes 900-1,050 of the swat damage. Cover works.
7. **Healer triage absent: STILL BROKEN.** There is one 25-damage raidwide plus the Toll.
8. **Phase 2 adds nothing new: BETTER.** Cover is a new rule, and the Toll plus the burn is a real climax.
9. **Deaths cost nothing: BETTER, still cheap.** Raise is still on a 30 s cooldown, and the 3 s body revive works in combat.
10. **Missing a tower isn't lethal: STILL BROKEN.** It does 35 per empty tower.
11. **No positionals: STILL MISSING.**
12. **No burst windows: BETTER.** The core-open +50% is a real window, but nobody saves cooldowns for it.

## Would I play again / pay / tell friends?
I'd play it for the Toll. I wouldn't progress it. The wall is the DPS timer, not execution, and Normal is a harder DPS check than Savage.

## Ranked findings (impact on depth and mastery)
1. **BLOCKER: Normal has more HP than Savage.** config.js DIFFS sets Normal hp 1.7 vs Savage 1.5. Both Normal runs wiped at 5-7%; both Savage runs cleared.
   *Fix:* Story 0.8, Normal 1.25, Savage 1.5, with enough slack for 1 death.
2. **MAJOR: The Toll is a one-button check.** Ward solves Savage, and Bronze Wall trivialises it.
   *Fix (fight.js `toll12`):* on Savage, tolls X, XI and XII each hit for 60, with Medic GCDs in between. Bronze Wall drops to 50% on Savage, so a full check needs Wall + Ward + Rally.
3. **MAJOR: Deaths don't snowball.** The 4-death run cleared faster than the 1-death run.
   *Fix:* on Savage:
   - Raise cooldown goes to 60 s.
   - Body revive (`_revives`) only works out of combat or through the LB.
   - Weakness lasts 30 s.
   - Failed mechanics give Damage Down (-50% for 10 s).
4. **MAJOR: Paired mechanics are a cast-time race.**
   *Fix:* give cleave groups a lead of at least 1.0, and get depth from sequencing instead: Sweep, then Concord 1.5 s later.
5. **MAJOR: Tower assignment.** Greedy `assignTowers` doesn't match what a human picks.
   *Fix:* fixed clock spots (T N, H S, M E, R W, rotating clockwise if blocked). Show a "YOUR TOWER" glyph on every difficulty, and make bots use the same spots.
6. **MAJOR: No healer rhythm.**
   *Fix:* a Savage raidwide every ~30 s that grows 40 → 55 → 2×35, and a DoT after each Concord.
7. **MAJOR: Tower misses don't hurt enough.**
   *Fix:* an empty tower does 200 raidwide on Savage. A soak applies a 12 s debuff so the same player can't take back-to-back towers.
8. **MAJOR: No burst alignment.** Bots fire Fury and Barrage on cooldown from t=6.
   *Fix:* raise those cooldowns to 90 s so they line up with 3:18, and flash "BURN" when the core opens.
9. **MINOR: The sweep hitbox is 0.25 m lenient.**
   *Fix:* change the check at fight.js:125 to `> 0`.
10. **MINOR: The results screen scolds the tank.** It shows "Hug the bell: took 8 big hits" for doing the job.
    *Fix:* exclude busters, swats and Cover damage on the Guard from the count.
11. **MINOR: The hurt log merges reasons.** "soaked a tower + Belfry Pillars" shows up as the Nemesis.
    *Fix:* log each `hit()` reason separately.
12. **MINOR: One leaked skeleton is an instant wipe.** Each skeleton that reaches the bell moves the enrage 10 s earlier, and the check has ≤1 s of slack.
    *Fix:* make it 5 s, or give Call to the Ropes at 3:27 a cast bar.

## Mechanics this fight still needs
- Knockback
- Tethers (stretch or pass)
- Line AoEs and exaflares
- Proximity falloff
- Gaze
- Stored or delayed mechanics
- Limit-cut numbered markers
- Baited proteans
- Tank swap
- Interruptible add cast
- Positionals
- Arena change
- HP-pushed phases

## Proposed Savage timeline changes
1. **0:08:** raidwide, 45 damage.
2. **0:26:** double Stonefist (the Guard, then the nearest non-Guard), forcing Cover or a swap.
3. **0:42:** a "Stored Peal": the bell rings in/out, then releases it at 1:06 alongside Discord.
4. **0:58:** baited proteans on clock spots.
5. **1:24:** Cracked Bronze makes the boss untargetable for 8 s, with a knockback into a safe quadrant.
6. **1:40-2:50:** sequenced pairs, tethers at 2:00, limit cut into towers at 2:20, and a raidwide every 30 s.
7. **Phase 3:** pushed at 25% HP or 3:00, whichever comes later.
8. **Twelfth Toll:** three hits (finding 2), then a 20 s core burn.
9. **3:40:** a remix of the Stored Peal, Backswing and Discord. Enrage at 4:20, with HP tuned so a clean party kills at about 4:05.

## The masterpiece gap
1. **Bell memory:** the boss chimes a 3-note sequence and performs it 10 s later.
2. **Role choreography on the Toll's numerals:** each role has its button on a specific toll count.
3. **A lobby strat board** that bots follow.
4. **A progress tracker:** pull count and best %, plus a "Clean clear" badge for ≤1 death.
5. **An unlockable Ultimate:** no Raise, and the P1 ghost returns in P3.
