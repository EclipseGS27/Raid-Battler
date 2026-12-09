# QA brief (round 4): One More Pull

You are a playtester for **One More Pull**, a 3D co-op raid-boss game in the browser (Three.js), in the style
of FFXIV / WoW raids. Pick a Guard (tank), Medic (healer), Striker (melee) or Ranger (ranged). Fight the
Bell Warden, a living bronze bell with fists, solo with 3 bots or with up to 4 friends online.

**This is round 4.** Round 3 (your previous report is qa/r3_<you>.md) led to a big overhaul. Read
qa/DIRECTION.md for what changed and why. Your job now: judge the NEW build, say plainly which of your
round-3 complaints are FIXED, which are still broken, and what is newly wrong. Then push it further: what
would turn this into a masterpiece people can't stop talking about?

## What's new since round 3 (verify each one actually works and feels good)
- **The Twelfth Toll** (cast starts ~3:09, lands 3:18): camera pulls wide, 12 counted tolls (roman numerals),
  a party-wide hit that kills an unmitigated party (Ward / Rally / Rampart / Guard's Bronze Wall LB).
  Surviving cracks the core: whiteout, bell turns molten, Warden takes +50% damage for the final burn.
- Tank identity: phase-1 Hammer Strikes target the Guard (tankbuster); phase-2 ones hit someone else and the
  Guard must Cover. The Warden's swats hit harder on anyone who isn't the Guard.
- Vulnerability only on failed mechanics; Toll Sweep hitbox matches the omen; Weakness after a raise;
  retuned HP/damage (Story 0.9 HP / 0.6 dmg, Normal 1.7 / 0.8, Savage 1.5 / 1.0 with 0.85x cast times).
- Own hits show number / crit chime / hit-stop on impact, not on keypress. 0.45 s ability queue.
- Cinematic camera shots: the drop (countdown), phase 2, every Limit Break, the Toll, the kill.
- Reactive Warden lines (~20) and a voice (speech synthesis) on key lines. Sci-fi sounds replaced.
- HUD: death recap plaque with plain advice + who can save you; next-up strip (Story/Normal); LB in 3
  segments with chimes + "LIMIT BREAK READY"; party role badges (T/H/D) and status chips; phone cast bar fixed.
- Results: "Pull again (R)" first, progress bar vs best pull, "What killed us" card, grade reveal (wipes show %).
- **Daily Toll** on the title screen: one seed per day for everyone, pull history, "Share result" copies an
  emoji summary.
- Bots walk over to revive; Medic walks into Raise range; bots save the LB for the Toll.

## Where things are
- Source: /home/user/Raid-Battler (README.md). Built game for THIS round (frozen copy, do NOT edit):
  /tmp/claude-0/s/323488437489/scratchpad/qa_dist4
- Serve it on YOUR port (given in your prompt), in the background:
  `python3 -m http.server <PORT> --directory /tmp/claude-0/s/323488437489/scratchpad/qa_dist4`
- Do NOT edit any project file, do NOT build, do NOT git anything. Write only your report and files in your
  own temp dir (/tmp/qa4_<you>/).
- Playwright: Node `require('playwright')` works from any directory. Headless WebGL needs:
  `args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']`.
  Rendering is slow headless (a few fps, shared CPU, other testers running), but the sim is fixed-step.
  To capture exact moments, slow the clock: `&speed=0.25`.
- URL flags: `?auto=solo` (skip menus into a solo fight), `&cls=guard|medic|striker|ranger`, `&autoplay=1`,
  `&seed=abc`, `&speed=0.25`, `&diff=story|normal|savage`, `&lowfx=1`.
  `window.__game` is the live Game: `.t`, `.st[i]` (hp, x, z, down, vuln, weakUntil), `.members`, `.groups`,
  `.bossHp()`, `.maxBossHp`, `.over`, `.coreOpen`, `.deathLog`, `.debugLog`, `.hurtLog`.
- Capture script: /tmp/claude-0/s/323488437489/scratchpad/shoot.cjs
  `node shoot.cjs "<url>" "9.8,25.6" /your/dir/prefix` (waits for fight times, screenshots, prints errors).
  Env `PHONE=1` = 390x844 touch viewport. Env `EVALS="t:js|t:js"` runs JS when fight time passes t.
  **Jump to late fight cleanly** (skip earlier mechanics without resolving them), e.g. to 186 s:
  `EVALS="1:(()=>{const g=window.__game;for(const gg of g.groups)if(gg.t<186){gg.mechs.forEach(m=>g.resolved.add(m.id));['m','c','s'].forEach(x=>g.animated.add(gg.idx+x));}g.phase=2;g.boss.setPhase(2);g._simT=186;g.tPrev=186;})()"`
  (requires `&speed=` other than 1).
- Controls: WASD move, Space or 1 = weaponskill, 2/3/4 = cooldowns, Shift = roll, F = Second Wind,
  R = Limit Break (and "Pull again" on the results screen), E (hold) = revive, Esc = quit.
- Without flags you get the title screen: Solo raid, Daily Toll, Raid with friends, How to play, Sound.
- Sound cannot be heard headless. Judge audio from src/audio/audio.js (sfxAt cases) and where cues fire.

## How to play it properly
Drive the keyboard yourself with Playwright for at least one real attempt (use `&speed=0.25`, read
`window.__game` to decide where to move like a player reading the screen). Watch at least one full
autoplay fight to the end at `&speed=2` (or 3) and record outcome / time / deaths / whether the Toll was
reached and survived. Be efficient: few, well-chosen screenshots; don't burn time on retries.

## Report
Write it to the file named in your prompt, max ~1200 words:
- First impression in 3 sentences, in your persona's voice.
- Round-3 scorecard: each of your old top issues → FIXED / BETTER / STILL BROKEN / WORSE, one line each.
- "Would I play again / pay / tell friends?" now, with the honest reason.
- Top 12 remaining issues ranked by how much they hurt FUN: what, evidence (screenshot or file:line),
  concrete fix (name files/functions). Mark BLOCKER / MAJOR / MINOR.
- "The masterpiece gap": the 5 changes that would most make people's jaws drop, specific and buildable.
Kill your http server when done.
