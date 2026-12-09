# One More Pull

A 3D co-op raid boss game for the browser, in the style of FFXIV and WoW raids. Pick a Guard
(tank), Medic (healer), Striker or Ranger, read the cast bar and telegraphs, use your kit, and
take down the Bell Warden solo with bots or with up to 4 friends online.

Live build: published as a claude.ai artifact (Three.js, no server). Multiplayer runs over the
artifact `room` capability.

## Run it locally

    npm install
    npm run dev          # http://localhost:5173
    npm run build        # -> dist/ (what gets published)
    npm run assets       # rebuild public/models from the KayKit source packs (paths in tools/optimize-assets.mjs)
    node tools/pack-audio.mjs   # rebuild public/audio from assets-src/audio (orchestra + sfx mp3s)

Handy URL flags (local testing):

| Flag | Effect |
| --- | --- |
| `?auto=solo` | Skip menus, start a solo fight |
| `&cls=guard` | Class for an auto-started fight (guard, medic, striker, ranger) |
| `&autoplay=1` | Your character plays itself (bot brain with full knowledge) |
| `&seed=abc` | Fixed fight seed |
| `&speed=2` | Run the fight clock faster |
| `&lowfx=1` | No shadows, lower resolution |
| `&diff=story` / `normal` / `savage` | Difficulty for an auto-started fight |

Playwright checks live in `tools/tests/` (they expect `python3 -m http.server 8765 --directory dist`).
`multiplayer.py` opens two tabs that share a fake room (`tools/mock-room.js`) and plays an online fight.

## How the code is laid out

| File | What it does |
| --- | --- |
| `src/sim/fight.js` | The Bell Warden: seeded timeline, mechanic rules, damage, Caller call text, bot positioning |
| `src/game/game.js` | One fight: fixed 60 Hz simulation, local player, bots, AI Caller, adds, revives, networking, end |
| `src/game/boss.js` | Procedural bell-golem model and its animations |
| `src/game/telegraphs.js` | Floor warnings: early and detailed for the Caller, late flash for the team |
| `src/game/actors.js` | KayKit heroes and skeleton adds (animation, name tags, crown) |
| `src/game/world.js` | Renderer, camera, lights, arena, props, adaptive quality |
| `src/game/fx.js` | Shockwaves, dust, projectiles, damage numbers, labels |
| `src/net/net.js` | Room presence wrapper (15 Hz), clock offset |
| `src/audio/audio.js` | Procedural 120 BPM music, SFX, AI Caller voice |
| `src/ui/*` | Input (keyboard, touch stick, gamepad) and all screens |

### Netcode in one paragraph
No authority: every client simulates the same seeded fight and owns only its own character
(the host also owns the bots). Each client publishes its state as presence ~15 times a second and
applies damage only to what it owns. Boss and add HP are the sum of everyone's reported damage, so
all clients agree without a server. The Caller's calls (and tower assignments) travel in presence.

## QA
Persona playtest reports (FFXIV raider, casual party group, game-feel critic, second pass) are in `qa/`.

## Assets
All third-party assets are CC0 (public domain). See `assets-src/audio/CREDITS.md` for the music and sound list.
- Characters, skeletons, dungeon walls and props: KayKit (Kay Lousberg), from the KayKit-Game-Assets GitHub repos.
- Music: five orchestral tracks from OpenGameArt (CC0), via the zuujis-cc0 GitHub mirrors.
- Sound: Kenney packs, OpenGameArt CC0 packs, VSCO 2 CE orchestra samples.

## Credits
Characters, skeletons and dungeon props: KayKit by Kay Lousberg, CC0 (`public/models/LICENSE-KayKit.txt`).
Orchestra samples: VSCO 2 Community Edition (CC0). Sound effects and announcer: Kenney (CC0). Boss, arena, effects and the score: original, made in code for this project.
