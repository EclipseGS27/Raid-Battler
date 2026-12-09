# Round 3: Raider ("Kai": every Savage tier cleared week 1, several Ultimates, static raid lead, ex-WoW Mythic)

Runs on seed `test`, all Savage. Autoplay Striker: cleared at 2:54 with 4 deaths. My own Striker input at 0.25x: cleared at 3:18 with **8 deaths** (play_striker_results.png). Me as Medic: cleared at 2:47 with 2 deaths. Shots and JSON logs are in /tmp/qa_raider/.

## First impression
The omens look great now: the orange FFXIV fill, the white snap flash, the head markers and the blue "reversed" cast bar read at a glance, and the order of attacks is finally fixed per difficulty. Then I cleared "Savage" on my first pull with 8 deaths and 40 seconds left, so the fight never asked anything of me. It plays like an EX trial's first two minutes on loop, not a Savage floor.

## Would I play again / pay / tell friends?
I'd show my static the omens, not the fight. Raiders pay for prog: a wall you hit for a week. Here deaths are refunded (30 s Raise, free 3 s body-revive, full-raise LB), the DPS check has ~25% slack, and the hard spots are bot failures, not tests of me.

## What already works
- Snapshot timing is exact. Damage resolves on the first sim step at `t >= m.t` (game.js `_mechanics`), the white pre-hit flash peaks right before it, and the boss strike lands at IMPACT = 0.66 s.
- Every shape except the sweep matches its hitbox exactly: in/out 5.6 / 4.3, spread 3, stack 2.8, tower 1.7, buster splash 3 (telegraphs.js:204-269 vs fight.js:119-167).
- The timeline order is fixed per difficulty, and Towers + Buster now spawns n-2 towers. Both previous BLOCKERs are fixed.
- Death toasts name the attack and the side ("Nell is down: Reversed Sweep (West side)", play_striker_151.8.png).
- The blue reversed sweep is a fair "learn the rule" twist: the blue half is the safe half, the cast bar turns blue, and the boss faces the true side.

## Top 15 issues (ranked by fun lost)
1. **BLOCKER: Savage isn't hard.** I cleared with 8 deaths at 3:18 against a 4:00 enrage. Boss HP is 260 s of base DPS (fight.js:205), but the real kit does ~1.6x base, so the kill comes at ~2:50. Raise has a 30 s cooldown with no penalty, anyone can revive by holding E for 3 s, and Medic LB full-raises. *Fix:* tune HP so a clean party kills at ~3:40. Raise gets a 60-90 s cooldown and costs Weakness (-25% damage, 30 s). Body-revive only works out of combat or with LB.
2. **MAJOR: A correctly shared stack gives Vulnerability.** Any hit ≥25 counts as "serious" (game.js `_damage`), so a 4-way share (37.5) and the Cracked Bronze raidwide (25) put the whole party at +30% for 12 s. I took 98 on a correct stack because of it (play_striker_91.8.png). Results then list "stack shared by 4" under "What hurt most" and the tank gets "Hug the bell". *Fix:* apply Vulnerability only when `failed` is true (`_resolve` already computes it).
3. **MAJOR: The sweep hitbox is 0.35 m bigger than the omen.** The check is `dot > -0.35` (fight.js:121), but the shader cuts at the centre line. I stood 0.25 m inside the drawn safe half and took 150, dead (edge_before.png; pure test in the scratch hitbox.mjs). *Fix:* use `> 0`, or draw the omen 0.35 m past the line.
4. **MAJOR: The cast times on Savage make some combos impossible for ranged.** Lead is 0.72x, so Sweep and Stack give 2.16 s and In/Out gives 1.87 s. The full-knowledge ranged bot died to Sweep + Stack at 1:32 and to Reversed Sweep + Towers at 2:32 in **3 of 3 runs**. Stacks on a melee player came out "shared by 2" in 3 of 4 cases (75 + vuln each). *Fix:* make Savage harder with combinations, not shorter casts. Keep at least 4 s for anything that can need a full crossing, and make headmarkers last 5 s.
5. **MAJOR: Tower ownership can't be read on Normal/Savage.** Bots grab towers greedily, and the greedy pick includes you (`assignTowers`), but only Story shows "YOUR TOWER". At 0:15 my nearest tower was 0 and the bots had decided mine was 3. *Fix:* fixed clock spots (Tank N, Healer S, Melee E, Ranged W; rotate clockwise if a spot is blocked), shown in the how-to and used by bots.
6. **MAJOR: Tanks don't tank.** Hammer Strike targets `R.int(n)`, any player. Swats go to the Guard only if they're within 4.9 m, otherwise to whoever is nearest. Swats did the most damage in every run (418 in mine), much of it on melee. *Fix:* real tankbusters on the top-threat player, a second Guard skill for invulnerability, and swats that cleave a small cone so melee stay at the flank.
7. **MAJOR: The healer has nothing to triage.** Over a whole fight I healed 1,066 as Medic. Mend auto-targets the lowest player (no choice) at 42 per GCD against roughly 3 HP/s of incoming damage. There's one raidwide all fight. *Fix:* a raidwide every ~30 s that escalates (40 → 60 → multi-hit), DoTs after stacks, and a clickable heal target so I pick tank vs. DPS.
8. **MAJOR: Phase 2 brings nothing new.** It just pairs P1 shapes (fight.js:74). There's no transition (Shatter is a 25-point raidwide), no arena change and no new rule. *Fix:* see the timeline below.
9. **MAJOR: Death costs nothing.** Raise brings you back at 50% with no debuff, and LB revives the whole party. Mistakes don't snowball. *Fix:* the Weakness and Raise cooldown changes from #1, plus Damage Down (-50%, 15 s) on any failed mechanic, so a sloppy party fails the DPS check.
10. **MAJOR: Clean Spread still costs 10 damage, and missed towers hit everyone for 35-70.** A tower miss should be lethal on Savage the way it is in FFXIV. Right now it's a tickle that the soakers share. *Fix:* an unsoaked tower = raidwide 200 (wipe); a soak = Magic Vuln, so the same player can't take two towers in a row.
11. **MINOR: Melee have no reason to move during uptime.** There are no positionals and no flank/rear bonus. Dash is just an escape. *Fix:* a rear-hit bonus on combo finishers, and the boss turns to face the tank.
12. **MINOR: No burst windows.** Fury and Barrage are 60 s cooldowns with nothing to line up to. *Fix:* the boss takes +25% damage for 10 s after Shatter, and a raid buff (Rally becomes +5% damage) that DPS align to.
13. **MINOR: The camera hides the south edge.** The hotbar covers the buster target running out south, so you can't see the omen (play_striker_57.8.png). *Fix:* pull the camera back ~10% or make the hotbar translucent over the arena.
14. **MINOR: You don't know why you died.** `ui.hurt(amount, reason)` ignores both arguments (ui.js:58), and nothing shows the Vulnerability multiplier. *Fix:* a death recap with your last 3 hits, multipliers listed ("Swat 12 x1.3 Vuln").
15. **MINOR: The grade lies.** "Bell silenced!" next to a D, after 8 falls. *Fix:* on Savage, call a clear with more than 2 deaths a "Cheese clear". Track pull count and best % prominently.

## Mechanics this fight is missing that every raider expects
Knockback (into the sweep, or arm's-length), tethers (stretch/pass), line AoEs and exaflares, proximity falloff, gaze (look away), timed debuffs (Doom/cleanse, Hot/Cold, a stored "delayed" peal), limit cut / numbered headmarkers, baited puddles and proteans, a tankbuster + tank swap, raidwide cadence, interruptible add casts, boss-untargetable transition, arena loss, a soft DPS check (HP threshold for phase push), positionals, and a real enrage cast bar.

## How I'd restructure the timeline (Savage, ~6:00 hard enrage)
- **0:08 Raidwide "Toll"** (heal check). 0:16 Tankbuster + swap. 0:26 Sweep → In/Out "stored" (boss tolls the shape now, releases it 8 s later). 0:40 Proteans (baited cones). 0:52 Towers by clock spot + knockback from the bell. 1:05 Raidwide. 1:15 Stack/Spread "delayed": debuffs show 10 s early, resolve together.
- **1:30 Adds phase:** the boss goes untargetable, two Ringers must be tanked, one casts "Peal" (interrupt or wipe). Kill window 25 s, or the bell rings (wipe). This is the DPS check.
- **2:00 Cracked Bronze:** the arena loses one quadrant per minute (debris). New rule: Reversed sweeps, plus a gaze ("Mirror Face").
- **2:10-3:30 P2:** 4-bar loop on the score. Exaflares + spread, tethers that must be stretched > 8 m, limit-cut 1-4 headmarkers into towers, tankbuster every 30 s.
- **3:40 Transition:** a 30 s "Last Peal" burn: the boss takes +50% damage, heavy raidwides every 8 s, and the healer LB is the intended save.
- **4:10-5:30 P3:** remix of P1 mechanics at 2-3 at once, with the stored mechanic from P1 coming back.
- **5:40 Final Toll** cast bar, 15 s.

Phases are pushed by HP (soft check), not by time. Then the music shifts are earned.

## 5 ideas that would make it special for me
1. **Bell memory.** The Warden "rings" a sequence of 3 shapes in the music (high/low chimes = in/out/sweep side), then performs them 10 s later. You learn it by ear: a raid mechanic built on your 120 BPM score.
2. **Strat board in the lobby.** Pick tower clock spots, stack groups and waymarks. The bots follow it and the How-to shows it. Arguing over strats is half of raiding.
3. **Prog tracker.** Store pull count, best %, and the phase reached. The result card says "Cleared Bell Warden Savage, pull 37". Add a weekly seed with a shared leaderboard.
4. **Ultimate mode.** A Savage clear unlocks "Bell Warden (Unending)": 3 phases, the P1 boss returns as a ghost during P3, and there's no Raise.
5. **Fail-forward debuffs.** Every mistake becomes a visible debuff stack ("Cracked", +10% damage taken per stack, 30 s). The replay names who caused each stack. Accountability is what makes a static care.
