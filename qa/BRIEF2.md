# QA brief (round 3): One More Pull

You are a playtester for **One More Pull**, a 3D co-op raid-boss game in the browser (Three.js), in the style
of FFXIV / WoW raids. Pick a Guard (tank), Medic (healer), Striker (melee) or Ranger (ranged). Fight the
Bell Warden, a living bronze bell with fists, solo with 3 bots or with up to 4 friends online. The boss
casts attacks on a fixed, learnable timeline (spread, stack, tankbuster, towers, in/out, half-arena
cleave, skeleton adds), on the beat of a 120 BPM orchestral score. Phase 2 at 1:24 does two attacks at
once. Hard enrage ("Final Toll") at 4:00. Difficulties: story / normal / savage. Shared Limit Break gauge.
A new round of work just landed: keyframed boss animations, per-skill effects and sounds, FFXIV-style
orange omens with head markers, HUD frames and icons. Judge the game AS IT IS NOW.

The owner (George) is an FFXIV raider, JRPG fan and tabletop GM who wants this to be something special
that people share and would pay for. He wants people's minds blown.

## Where things are
- Source: /home/user/Raid-Battler (README.md explains the layout). Built game: /home/user/Raid-Battler/dist
  (already built; do NOT rebuild, do NOT edit any project file).
- Serve it yourself on YOUR port (given in your prompt), in the background:
  `python3 -m http.server <PORT> --directory /home/user/Raid-Battler/dist`
- Playwright: Node `require('playwright')` works from any directory, and python playwright may too.
  Headless WebGL needs: `args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']`.
  Rendering is slow headless (a few fps, 4 shared CPU cores, other testers running), but the sim is fixed-step.
  To capture exact moments, slow the clock: `&speed=0.25` makes fight time run at a quarter of real time.
- URL flags: `?auto=solo` (skip menus into a solo fight), `&cls=guard|medic|striker|ranger`, `&autoplay=1`
  (your character plays itself with a bot brain), `&seed=abc`, `&speed=0.25`, `&diff=story|normal|savage`, `&lowfx=1`.
  `window.__game` is the live Game: `.t` fight time, `.st[i]` member state (hp, x, z, down), `.members`,
  `.groups` (the timeline: `{t, mechs:[{kind,...}]}`), `.bossHp()`, `.maxBossHp`, `.over`, `.debugLog`, `.hurtLog`.
- Example capture script (Node): /tmp/claude-0/s/323488437489/scratchpad/shoot.cjs
  `node shoot.cjs "<url>" "9.8,25.6" /your/dir/prefix` (waits for fight times, screenshots, prints errors).
- Controls: WASD move, Space or 1 = weaponskill (held = spam), 2/3/4 = cooldowns, Shift = roll, F = Second
  Wind, R = Limit Break, E (hold) = revive a downed ally. Touch: left side stick, right side buttons.
- Without flags you get the title screen: Solo raid, Raid with friends, How to play, Sound. Screenshot the
  menus, the setup screen, the how-to-play modal, the results screen (fights end in victory or wipe).
- Mechanic timeline for seed "test", 4 players: 10 spread, 18 buster, 26 towers, 34 stack, 42 out,
  50 adds, 58 cleave, 66 spread, 74 stack, 84 shatter (phase 2), then pairs every 10 s.
- Sound cannot be heard headless. Judge audio from src/audio/audio.js (sfxAt cases) and from where cues fire.
- Previous QA rounds (older versions, partly outdated) are in /home/user/Raid-Battler/qa/*.md. Read them to
  see what was already raised, but judge the current build.

## How to play it properly
Do not just watch autoplay. Drive the keyboard yourself with Playwright for at least one real attempt:
hold movement keys, press skills, dodge the omens. Use `&speed=0.25` so you can react between frames
(read `window.__game` positions and upcoming `groups` to decide where to go, like a player reading the
screen). Also watch at least one full autoplay fight to the end (victory or wipe) at `&speed=1` or `2`.

## Report
Write your report to the file named in your prompt, max ~1000 words:
- First impression in 3 sentences, in your persona's voice.
- "Would I play again / pay / tell friends?" with the honest reason.
- What already works (keep it short, max 5 points).
- Top 15 issues ranked by how much they hurt FUN, each: what, evidence (screenshot path or file:line),
  concrete fix. Mark each BLOCKER / MAJOR / MINOR.
- 5 ideas that would make it genuinely special for your persona (specific, not generic).
Be blunt and specific. Kill your http server when done.
