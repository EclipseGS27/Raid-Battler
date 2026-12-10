# Round 4: code correctness review

Scope: the `1240553..HEAD` changes, reviewed at commit 277ceda. Line numbers refer to that commit. The working tree is being edited in parallel and its line numbers have shifted, so every finding also names its function. I did not edit anything under src/. New pure-Node suite: `node --test tools/tests/sim.test.mjs` (19 tests: 13 pass, 6 fail). Every failure is a real bug and is listed below. Test expectations I got wrong in the first draft are corrected in the suite and listed at the end.

## BLOCKER
None. The sim never crashed and no fight soft-locks.

## MAJOR

**M1. Pressing R during the wipe or victory pause loses the result** (main.js:190-191, 196-205)
- Clears, best %, and the Daily Toll log are only saved in the `ui.fightOver` wrapper. `fightOver` runs from `Game._end`'s 2.4 s / 4.2 s timeout, and the timeout skips a disposed game.
- R works once `overT > 0.8`, so it disposes the game before the save runs. Skipped wipes don't count as Daily pulls ("pull N" is wrong). A victory skipped with R is never logged as a clear.
- Fix: move the save block into a `saveResult(g)` and call it from `Game._end` through a callback, e.g. `this.s.onOver?.(this)`, which runs right away. Keep `fightOver` only for display.

**M2. Doing a mechanic right still counts as a failure** (game.js:602, `_resolve`)
The rule is `!/clean|soaked|shared by [34]|covered/`. This contradicts "Vulnerability only for failed mechanics" in three cases:
- (a) The phase-1 tank buster on the Guard (`m.tank`, reason "Stonefist") is flagged as a fail. Every phase-1 Hammer gives the Guard +30% Vulnerability for 12 s, a "big hit", lowers the grade, and costs the clean-LB gain.
- (b) A correct stack in a 2-player party, or with 2 left alive, says "shared by 2" and is flagged.
- (c) A lone player (n=1) taking the stack or buster is flagged.
- Test: `game rule: Game._resolve flags exactly the avoidable hits`.
- Fix: `const failed = !raidwide && dmg[i]*scale >= 12 && !(m.kind==='buster' && i===m.target && (m.tank || !hasOtherGuard)) && !(m.kind==='stack' && /shared by|alone/.test(why[i]) && sharers >= Math.min(3, aliveCount))`. A simpler route: have `resolveMech` also return `fail[]`, set by each case.

**M3. Bots send others into the Hammer splash in towers + buster groups** (fight.js `solveSpot` ~248-255)
- The target runs to r = 9.5 on its own side. Tower owners go to their towers at r = 7.2, often within 3 m of the target, so they eat the 40-damage "Stonefist splash" and get Vulnerability.
- Happens with n=4 on all difficulties, and with n=3 (test 13: 44 hits over 120 runs).
- Fix: for `i === m.target` in a group with towers, pick the angle farthest from every tower and from other members. For example, test 8 angles at r = 9.5 and keep the one with the largest minimum distance. Or add the buster target's spot as an `avoid` point for tower owners.

**M4. Towers nobody may soak at n ≤ 2** (fight.js:100 with `towerExclude` and the buster retarget in `Game` constructor :58-63)
- The towers + buster combo makes `max(1, n-2)` = 1 tower. `towerExclude` removes the target and the covering Guard, so at n=2 (with a Guard) and n=1 nobody is eligible.
- `assignTowers` returns owner -1, bots never soak, and the party takes 35 × dmg plus Vulnerability every time. Happens in 32 schedule groups (test 5).
- Fix in `buildSchedule`: `if (hasBuster && n <= 2)` replace the `'towers'` half with `'spread'`. Or let the target soak: drop the target from `towerExclude` when the eligible count is below the tower count.

**M5. A lone player (n=1, an online room without fill-bots) is killed by fixed damage**
- A stack taken alone does 150 × dmg = 120 on Normal, which kills Medic, Ranger and Striker. On Savage it does 150 (test 16).
- The Twelfth Toll does 108 to a Ranger on Normal, and 135 to a Striker or Ranger on Savage. They have no tool to survive it (test 19).
- Fix in `resolveMech`: `share = DMG.stackTotal / Math.max(2, inStack.length)` when the live member count is 1, and scale `toll12` by `n === 1 ? 0.7 : 1`. Or force fill-bots for parties under 3.

**M6. The bot Guard spends Rally right before the Twelfth Toll** (game.js:422, `_bot`)
- `soon(['shatter','stack','spread','toll12'], 1.8)` fires Rally (40 s cooldown) on routine groups. The attack order is fixed per (n, diff), so this repeats every pull.
- Story uses it at 182 (inout + spread); Normal at 162 (inout + stack), ready again only at 200.2. So on Story and Normal the bot Guard has no Rally for the toll at 198.
- Fix: `const saveRally = this.toll12G && !this.resolved.has(this.toll12G.mechs[0].id) && this.toll12G.t - this.t < 42;` and only use slot 3 on non-toll groups when `!saveRally`.

**M7. Skeletons can trigger the Final Toll at once, with no warning** (game.js:691, `_addsUpdate` and `_checkEnd`)
- The third wave spawns at 207 and arrives at 223.2.
- Each arrival does `enrageAt -= 10`. If the 132 wave also got through, or 2+ of the last wave arrive, `enrageAt` is already behind `t`. The "25 SECONDS" warning and the 9999 hit then fire on the same frame.
- Fix: `this.enrageAt = Math.max(this.t + 12, this.enrageAt - 10);`.

**M8. GPU memory leaks on every pull**
`dispose()` removes objects from the scene but never frees their GPU resources:
- `Boss.dispose` (boss.js:411) frees no geometries and none of its 5+ materials.
- `Hero.dispose` / `Add.dispose` (actors.js:204, 262) leave the cloned and per-hero materials (ring, shadow, bubble, aura, tag).
- `Fx` keeps 7 shared geometries and `Telegraphs` 6. Neither has a dispose, and `Game.dispose` (game.js:878) never frees them. `BossFx` is never disposed.
- `launch` (main.js:166) drops `menuBoss` without freeing it, and `toMenu` creates a new one.
- Fix: give each class a `dispose()` that traverses `root` / `group` and calls `geometry.dispose()` (skip shared ones) and `material.dispose()`. Call them from `Game.dispose` and dispose `menuBoss` in `launch`. Better still, reuse one Fx and one Telegraphs instance across pulls.

## MINOR

1. **Delayed `setTimeout`s fire after quitting.** `_phase2` (565) and `_afterToll12` (553) only check `!this.over`, and the working tree adds two more. After Quit mid-fight `over` is null, so "Phase 2" or "The Core is Open" pops up over the title screen or the next pull. Fix: check `!this.over && !this.disposed`, or keep the timer ids in `this._timers` and clear them in `dispose`.
2. **`ui.gradeT` (ui.js:253) isn't cleared on a new fight.** R within 0.8 s of the results plays the grade chime during the next countdown. Fix: `clearTimeout(this.gradeT)` in `fightStart`.
3. **The toll count never shows XII.** In `_mechanics` (game.js:526) `k` only reaches 12 at `t >= tg.t`, and by then the toll is already resolved in the same step. The `.last` style is never used. Fix: call `ui.tollCount(12)` inside `_resolve` for `toll12`.
4. **Camera and lighting state survives quitting.** `world.cineShot`, `tintK`, `fovK` and `trauma` are only decayed in `world.update`, and the menu never calls it. The menu stays tinted, and a late online join inherits the old cinematic. Fix: add `world.resetFx()` (null the shot, zero the rest, set `camera.fov = baseFov`) and call it from `endGame`.
5. **An auto-attack can hide a skill's swing.** `_combat` runs after `_localPlayer` in the same step and overwrites `s.an` with `'auto'`. This affects oGCD Rend/Snipe, where the GCD isn't running. `SkillFx.attack` then drops the auto because of `lockAnim`, so the swing never plays and the number appears through the 0.9 s fallback. Fix: in `_combat`, skip the auto when `s.ak` changed during this step.
6. **The ability queue retries a skill that can't fire.** `s.q` (198) retries every step. A queued Mend or Raise with no valid target, or an out-of-range GCD, calls `flashSlot('oor')` and the toast every step for up to 0.2 s. Fix: clear `s.q` when `use` fails while the cooldown is already 0.
7. **Remote cooldowns aren't networked.** `cdLeft` is always 0 for remote players. The down screen says "can Raise you now" (ui.js:229), and bots treat a remote human Medic's Raise as always ready (`raiseFar`, game.js:389), so they never body-revive. Fix: pack `cd.raise` in `_pack.bf`.
8. **Bots hold the LB for 50 s before the toll even in an emergency** (`holdFor12`, game.js:445). A Medic bot won't use Pulse of Life with 2+ down. Fix: exempt the Medic when `downs >= 2`.
9. **Daily Toll date edge cases.** The day is read at the end of the fight, so a pull that crosses midnight is logged to the next day under the previous day's seed. `daily.*` keys are never pruned. Fix: store `g.s.day` at launch and keep only the last 7 days.
10. **Mixed -1 / -99 sentinels.** `_applyRemote` falls back to `-1` while local state uses `-99`. Harmless today (`_pack` sends -99 and the buff checks are `> t`), but use -99 everywhere.

Checked and found correct: the buster retarget when solo (n=1 skips it) and in parties with no Guard; `fightOver` with an empty or undefined `deathLog` / `hurtLog`; the R-key path (the old game's `_end` timeout skips a disposed game); and the countdown `-99` cooldown fix.

## Sim test results
- **Schedule** (n = 1..4 × 3 difficulties × 10 seeds): groups are in strict order, on the beat, with unique ids. Shatter is at 84, the toll at 198 and the enrage at 240, with 3 adds waves. The schedule is deterministic per seed and the attack order is fixed per (n, diff). No cast window opens before the previous group resolves, and the toll's 9 s window is clear. All pass.
- **resolveMech edges:** cleave 0.25 m, in/out 4.3 / 5.6 m, spread 3 m, stack 2.8 m, tower 1.7 m, Cover at `coverUntil == t` / 3.6 m, splash 3 m, dead targets. All pass.
- **Twelfth Toll vs mitigation** (replicates `_mitigation` + Ward + Vulnerability):

| Difficulty | Hit on 100-HP roles: raw / Ward / Rally / Ward+Rally | Guard (raw) | Bronze Wall + Vulnerability |
|---|---|---|---|
| Story | 81 / 41 / 65 / 25 | 69 | |
| Normal | 108 / 68 / 86 / 46 | 92 | |
| Savage | 135 / 95 / 108 / 68 | 115 | 53 |

Bronze Wall plus Vulnerability is under HP for every class on every difficulty. The intended tools work; only n=1 is broken (M5).

## Test expectations corrected (not bugs)
- My first draft counted the phase-1 Hammer on the Guard as a bot failure. It is intended, so `realFail` now exempts `m.tank`. The game's own rule still flags it (M2).
- "Stack shared by 2" in a 2-player party, a stack or buster taken alone at n=1, and a buster on a party with no Guard are now treated as correct outcomes.
