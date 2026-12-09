# QA brief: Call It!

You are a QA playtester for "Call It!", a 3D co-op browser boss game (Three.js). Pitch: one player is the
Caller and sees the boss's attacks 2-4 s early with full detail; the other players only see a short late
flash and survive on the Caller's voice callouts (Discord). Solo modes: you as Caller with 3 bots, or you on
the team with an AI Caller that speaks. Online rooms with bots filling slots. Target: friend groups, raid fans
(FFXIV / WoW), streamers. Goal: something people pay for and share.

## Where things are
- Source: /home/claude/callit-game (README.md explains layout). Built game: /home/claude/callit-game/dist
- Serve it yourself: `python3 -m http.server <YOUR_PORT> --directory /home/claude/callit-game/dist`
  (run in background; use the port given to you, never 8765)
- Playwright (python) is installed. Headless WebGL needs these launch args:
  `['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']`
  Rendering is slow headless (~4 fps) but the sim is fixed-step, so fights still play correctly.
- URL flags: `?auto=call` or `?auto=team` (skip menus into a solo fight), `&autocall=1`, `&autoplay=1`,
  `&seed=abc`, `&speed=2`, `&lowfx=1`, `&cls=guard|medic|striker|ranger`.
  `window.__game` is the live Game object (`.t` fight time, party, boss hp etc.). Example screenshot script:
  /home/claude/callit-game/tools/tests/screenshot_at.py `<url> 5,20,40 /tmp/shot_ 1280 760`
- Also open the menus (title, setup, lobby, how-to-play modal, results) without flags and screenshot them.
- You can drive input with Playwright keyboard (WASD/arrows move, Space roll, Q/E/R abilities; check
  src/ui/input.js for real bindings) and clicks.

## What to do
1. Play it as your persona would: menus first, then fights. Take screenshots and LOOK at them (Read tool).
2. Read the code that matters to your persona (src/sim/fight.js for mechanics and numbers, src/game/*,
   src/ui/*, src/audio/audio.js, index.html, src/style.css).
3. Write your report to /home/claude/qa/<your-file>.md, max ~900 words:
   - First impression in 3 sentences, in your persona's voice.
   - "Would I play again / pay / tell friends?" with the honest reason.
   - Top 15 issues, ranked by how much they hurt fun, each: what, evidence (screenshot path or code line),
     concrete fix. Mark each BLOCKER / MAJOR / MINOR.
   - 5 ideas that would make it special (not generic).
Be blunt. Do not edit any file under /home/claude/callit-game. Kill your http.server when done.
