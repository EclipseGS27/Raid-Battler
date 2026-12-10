# R4 casual playtest: newbie, lapsed WoW player, streamer (PC only)

I tested the frozen build with its old mechanic names. New names: Toll Sweep = Clapper Sweep, Hammer = Stonefist, Scattering = Discord, Gathering = Concord. Shots are in /tmp/qa4_casual/. All runs used the keyboard at 1280x760, through the menus:
- **Story, default Guard** (`st_*`): pull 2 wiped at 39.5%.
- **First 60 s at half speed** (`f60_*`).
- **Normal Striker, failing on purpose until 1:15** (`nf_*`): down 3 times, then a Final Toll wipe with the Warden at **0.1%**.
- **Daily Toll, autoplay, 2 pulls** (`d*`): Final Toll wipes at **0.6% and 2.1%**. I clicked Share with the clipboard stubbed.

There were no console errors.

## First impression
On a laptop it looks like a real game, and "YOU RUN OUT" on the Hammer needs no reading (`f60_s8_t17.png`). Deaths now explain themselves, and Story can be lost, so a win means something. But a Normal pull that ends at 0.1% shows a big "0%" and blames "Final Toll ×4". That is the best clip in the game, and the game hides it.

## Round-3 scorecard
- Story can't be failed → **FIXED.**
- Raid-speak death reasons → **BETTER.** The plaque is plain. The results still say "stack shared by 2" and "soaked a tower".
- Downed for the rest of the fight → **FIXED.** Bots revived me in 2-3 s.
- Down note covers the arena → **BETTER.** It is smaller, but still sits over the boss (`st_down0_t96.png`).
- No reason to return → **BETTER.** The Daily Toll exists. Its share text is weak.
- No invite flow → **STILL BROKEN.**
- No failure spectacle → **BETTER.** There is a progress bar and "What killed us", and R takes you from results to the countdown in 0.8 s.
- How to play is a wall of text, and Guard is the default class → **STILL BROKEN.**

## The first 60 seconds (Story, Guard)
- **0-6 s:** Title, then setup with Guard and Story preselected, then one click.
- **-4 to 0:** Countdown, with "Little bells. Let us see how long you ring." Good tone.
- **0:01:** "PULL!" The next-up strip shows "Scattering Peal 5 · Hammer Strike 13": names I don't know yet.
- **0:08:** Scattering Peal. Easy.
- **0:15-0:18:** The Hammer targets me, with a red cone and "YOU RUN OUT". Great. I still got -19 and **Vulnerable**, with no reason given.
- **0:21-0:37:** Pillars (mine is marked), then Gathering Chime.
- **0:39-0:52:** Bronze Slam, the quip "You scratch the bronze", then SKELETONS!
- **0:54-0:60:** Toll Sweep. HP 133/150, boss at 66%.

Readable and fair, but nothing ever taught me what Cover, Rampart or Rally do.

## Would I play again / pay / tell friends?
- **Newbie:** "Yes, Story actually wiped me. But I can't invite anyone."
- **WoW player:** "Normal at 0.1% is the hook. I'd do 10 more pulls, if it said SO CLOSE instead of 0%."
- **Streamer:** "The near-miss and the Toll are clip gold. The share has no link, and the wipe has no replay moment."

## Top issues, ranked by impact on a first-timer
1. **MAJOR: R right after a kill skips the victory and doesn't save the clear.** R is the Limit Break key, and at `overT > 0.8` it becomes Pull again. But `fightOver` runs 4.2 s after the kill (`game.js _end`). I reproduced it: no results screen, no `clears.story`, and the next pull said "First pull". **Fix:** in main.js, accept R only when `ui.current === 'results'`.
2. **MAJOR: a 0.1% wipe shows "0%" and blames the enrage** (`nf_r1_results.png`). **Fix:** in `ui.fightOver`, show progress ("99.9%"), add a "SO CLOSE" banner under 3%, and on enrage wipes lead with falls: "Out of time by 0.1%, 3 falls."
3. **MAJOR: Normal looks out of reach, and the Daily is locked to Normal.** My Normal pull wiped at 0.1%, and an autoplay party wiped at 0.6% and 2.1%. **Fix:** lower Normal HP about 5% (`DIFFS.normal`), or offer the Daily on Story.
4. **MAJOR: the share text has no link.** Verbatim: `One More Pull · Daily Toll 2026-12-10 / 🔔 Warden at 0.6% after 2 pulls as Ranger / 🟨🟨`. **Fix:** in `resultText`, add `location.origin`, a Twelfth Toll badge, and per-pull phase squares.
5. **MAJOR: "Raid with friends" is greyed out off claude.ai.** For the group chat, this is the biggest blocker.
6. **MAJOR: the new names hurt newbies.** "Discord" (spread out) and "Concord" (stack up) sound alike but ask for opposite moves. **Fix:** add a verb tag on the cast bar and the next-up strip: "Discord: SPREAD".
7. **MINOR: the stack target isn't told it's the target.** The plaque said "taken alone" and the tip said "stand on the marked player", but I *was* the marked player. **Fix:** when `m.target === me`, say "You were marked: bring the group to you."
8. **MINOR: Vulnerability appears with no cause.** **Fix:** add a toast saying which hit caused it.
9. **MINOR: the toast "You is down".**
10. **MINOR: Guard is the default class and How to play is dense.** **Fix:** default to Striker, and use 4 pictograms.
11. **MINOR: a slow first frame can eat the countdown.** `startAt` is wall-clock, and a headless run jumped to 0:09. **Fix:** start the timer on the first rendered frame.

## What would make me send the link to my group chat now
1. Share text with a link and a Wordle-style row, plus "Beat my Daily".
2. A "SO CLOSE" wipe screen: the last 3 s in slow motion, then "ONE MORE PULL".
3. A one-tap `?room=CODE` join link.
4. A Daily that a newbie can actually clear.

## The masterpiece gap
1. Auto-clip near-misses and clears: a 10 s vertical WebM from the replay buffer.
2. Story as a tutorial: slow to 0.3x with an arrow and a verb the first time each mechanic appears.
3. Ghost bell-ringer: when you're down, you can ring once to stagger the Warden.
4. A Daily leaderboard per group link.
5. A slow-motion kill-cam on the downbeat. This needs bug 1 fixed so players actually see it.
