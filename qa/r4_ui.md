# R4 UI/UX review: One More Pull (PC, mouse and keyboard)

Tested the frozen build (qa_dist4) at 1280x760, 1366x768 and 1920x1080. Screenshots are in /tmp/qa4_ui/: `d_` = 1280, `k_` = 1366, `x_` = 1920. Phone is out of scope this round.

Note: `src/` has moved past the frozen build. HEAD now has an Options modal (`#optsModal`, with HUD size, shake, flashes and colour-blind omens). It is not in qa_dist4, so I could not test it.

## First impression
The HUD finally talks like a raid. There is a next-up strip, role badges, status chips and a death plaque that says what went wrong and who is coming for you. The menus and results are still a web form sitting on top of a beautiful belfry, and nothing scales above 1280: at 1920x1080 the whole HUD fills about 37% of the screen width in 10-12 px text. The Twelfth Toll is a great beat for the camera, but the HUD treats it like any other cast.

## Round-3 top 12 scorecard
| # | r3 change | Status | Evidence |
|---|---|---|---|
| 1 | Phone cast bar | n/a (PC only) | |
| 2 | Next-up timeline | **PARTIAL** | Text only with no icons, 12 px, two items. Still counts down after the kill ("Summon Ringers + Edge Peal 3" at 0.0%, d_win_kill). Still listed during the Toll (d_toll_c). |
| 3 | LB 3 segments plus `lbready` | **PARTIAL** | Segments, chimes and the "LIMIT BREAK READY" flashWord work. The label is still 9 px (style.css:292), and the segment dividers cut through the letters (d_f3). |
| 4 | Party frames | **PARTIAL** | Has T/H/D badges, HP number and one status chip. HP number is 10 px. No marker or target icon, no tank-holding cue. A downed player shows "DOWN" twice (x_dead_a). |
| 5 | Results redesign | **PARTIAL** | Pull again comes first with R, plus the progress bar, a "What killed us" card and the `?` to grade reveal. Still a data sheet. Overflows 1280x760 (scrollHeight 783 vs 724, replay buttons clipped, d_toll_res). |
| 6 | 3D character picker | **NOT DONE** | Still 4 text cards with a 14 px dot (d_04_setup). |
| 7 | Phone control diet | n/a | |
| 8 | Death recap | **DONE** | Desaturated world, top-centre plaque, plain advice, "Odile can Raise in 11 s · Rook is reviving you 7%" (x_dead_a). |
| 9 | Lobby as a place | **NOT DONE** | Lobby markup is unchanged (index.html `#lobby`). |
| 10 | Countdown | **PARTIAL** | Bogus buffs are gone. No nameplate reveal. The hint is 13 px yellow on the glowing omen, hard to read (d_f0). |
| 11 | Menu identity | **PARTIAL** | Hover/ok/back sounds are wired, "Call It!" is gone, and the disabled online plaque is dimmed to 0.42. The logo still wraps at 112 px, the bell orbits behind the buttons, and Daily Toll is louder than Solo (d_02_title). |
| 12 | Accessibility settings | **NOT DONE in build** | In progress in src (untested). |

## Would I play again, pay, or tell friends?
I'd play again, yes. The pull loop and the death plaque make wipes feel fair. Pay, not yet: at 1920 or 2560 it looks like a prototype, because the UI never grows. Tell friends, maybe about the Daily Toll, but its title button has no date, no streak and no "you're on pull 3" state to brag about.

## Top 12 remaining issues (ranked by harm to fun)
1. **MAJOR. The UI does not scale with resolution.** At 1920x1080: hotbar slots are 72x60, labels 9-10 px, next-up 12 px, the party list is 200 px wide and the plaques are 520 px (x_dead_a, x_02_title).
   *Fix:* see spec A.
2. **MAJOR. The Twelfth Toll has no HUD of its own.** It uses the same cast bar as a Hammer. The roman numeral fades fully between strikes (keyframes `toll` end at opacity 0, style.css:392), so I never caught one in four shots. There is no mitigation checklist, and next-up keeps listing later mechanics (d_toll_a-c).
   *Fix:* spec C2.
3. **MAJOR. The wipe grade box shows "94%" (the Warden's HP left)** right above "the Warden is 5.7% of the way down" (d_toll_res). The big number reads as a score; 94% sounds like a near-win.
   *Fix:* spec D2.
4. **MAJOR. The class picker sells nothing.** The KayKit heroes are offscreen, and classes are paragraphs.
   *Fix:* spec B.
5. **MAJOR. Results overflow 1280x760**, and the replay is a static last frame that does not draw the party-wide Toll hit (d_toll_res).
   *Fix:* spec D1.
6. **MAJOR. The kill moment is cluttered.** At 0.0% the full HUD, the next-up strip and the hotbar stay up during the slow-motion kill cam (d_win_kill).
   *Fix:* spec C7.
7. **MINOR. Core open is shown only as a 12 px chip** above your HP ("Core open: +50% damage"). The boss bar does not change (d_win_core).
   *Fix:* spec C5.
8. **MINOR. The Daily Toll setup is mislabelled.** The panel title says "Solo raid", and the Story-only note "the attack order is the same every pull" shows on a Normal daily (d_04a_setup_daily).
   *Fix:* main.js `openSetup`: set `#setupTitle` to "Daily Toll", and hide `#pullNote` unless diff is story.
9. **MINOR. The title has the wrong hierarchy.** The Daily gradient (orange to cream) outshouts the primary Solo button. The logo wraps to two lines at 112 px. The orbiting camera parks the bell behind the buttons at 1280 (d_02_title).
10. **MINOR. LB label and segments.** 9 px text, the dividers cross the letters, and there is no "2/3" count.
11. **MINOR. Death plaque copy.** "Scattering Peal (too close) (-999)" has double brackets. No mechanic icon, and no ring on the reviving ally.
12. **MINOR. Stats.** "Big hits 0" for all four players after everyone died to the Toll (d_toll_res). Either the Toll does not count as a big hit, or the column is mislabelled.

## Buildable spec for the next UI pass (PC first, ranked)

### A. Resolution scaling (S, do first)
- In main.js, on resize: `document.documentElement.style.setProperty('--auto', Math.min(1.6, Math.max(1, Math.min(innerWidth/1280, innerHeight/760))).toFixed(3))`.
- In style.css, scale menus and the HUD together with the existing `--hud` option, if present:
  `.panel,.titleCard,.hud .party,.hud .hotbar,.hud .bossBar,.hud .lb,.hud .selfBar,.hud .downNote,.hud .toasts,.hud .countdown{zoom:calc(var(--auto,1)*var(--hud,1))}`.
  With this, 1920x1080 gets about 1.42 and 2560x1440 gets 1.6.
- Set minimum base sizes: body text 14 px, slot labels 12 px, key hints 11 px, next-up 14 px.

### B. Title screen (`#title`, style.css, main.js `frame()`)
1. **Layout.**
   - `.titleCard{position:absolute;left:6vw;top:50%;transform:translateY(-50%);width:clamp(420px,32vw,600px)}`.
   - Logo: `.titleCard .logo{font-size:clamp(64px,5vw,104px);white-space:nowrap}`.
2. **Locked hero camera.**
   - Replace the orbit at main.js:358 with a fixed camera `position.set(9,3.4,10)`, `lookAt(0,2.4,0)`.
   - Add `camera.setViewOffset(w,h,-w*0.2,0,w,h)` so the bell sits in the right 60%.
   - Add a ±1.5° yaw sway on an 8-beat sine. The bell tolls softly every 8 beats.
3. **Button hierarchy.**
   - `#bSolo`: brass, 72 px tall, with a keycap "Enter".
   - `#bDaily`: plum `var(--bg2)` with a 2 px brass border and no gradient. Add a right-aligned badge `#dailyBadge` that reads "Dec 10 · pull 3" or "Cleared on pull 2 ✓", plus "new Toll in 07:12" (the `dailyLog()` data already exists).
   - `#bOnline` when disabled: grey `#4a3f52`, a lock glyph, and a one-line reason.
4. **Status chip.** Top-right `#titleStats` (14 px): "Normal · 7 pulls · best 41.2%" from `store`.
5. **Keyboard.**
   - Autofocus `#bSolo`. ↑/↓ moves focus, Enter confirms.
   - Hotkeys S = Solo, D = Daily, H = How to play, O = Options, shown as `<kbd>`.
6. **Footer.** Move How to play, Options, Sound and Credits into a bottom-left icon row (40 px). Credits move out of the How modal.

### C. In-fight HUD (ui.js `fightStart` / `fightUpdate`, style.css)
1. **Cast bar `#cast`.**
   - 560x28 at base. Name centred at 18 px, seconds right-aligned at 16 px `font-variant-numeric:tabular-nums`, and a 24 px mechanic icon on the left from `icon('m_'+kind)`.
   - Add 8 SVG mechanic icons to skin.js and reuse them in `#nextUp` and `drawReplay`.
2. **Twelfth Toll mode.** When `next.mechs[0].kind==='toll12'`:
   - Add `.cast.toll`: 760 px wide, molten gradient, and a row `#tollPips` of 12 `<i>` (14x14, gap 4) that light on each strike.
   - Make the numeral persistent: change the `toll` keyframes to end at `opacity:.85`, and only replace it on the next strike.
   - Under the bar, add `#mitList` (16 px), showing "Ward ✓ · Rally ✓ · Rampart ✗ · Bronze Wall (LB 2/3)" from `g.st[*].wardUntil/rallyUntil/rampUntil` and `lbGauge()`. Green when ready or active, red when missing. Pulse the player's own missing item.
   - Hide `#nextUp` during the cast.
3. **Next-up strip `#nextUp`.**
   - 14 px, icon plus name plus seconds, 3 items.
   - Return early when `g.over`.
   - On Savage show icons only, with no names.
4. **Limit Break `#lb`.**
   - Replace it with three `<i class="seg">` of 96x14, gap 6, each filling separately.
   - Label `LIMIT BREAK 2/3` at 12 px, placed above the bar, not inside it.
   - At 3/3, `#sLb` scales to 1.12 with a gold conic sweep, and its keycap "R" turns gold at 14 px.
5. **Boss bar.**
   - When `g.coreOpen`, add `.bossBar.molten`: fill `linear-gradient(90deg,#ff5a1f,#ffd04d,#fff3c4)`, an animated 2 s shimmer, and a "+50%" badge after `#bossPct`.
   - Add phase ticks on the timer track at 1:24 and 3:09.
6. **Party frames `.pm`.**
   - 240 px wide. Name 15 px, HP number 13 px right-aligned.
   - When down, swap the HP bar for a red strip with a skull glyph and drop the duplicate "DOWN" text (ui.js fightUpdate: set `.hpb span` to '' when the chip says DOWN).
   - Add a 20 px marker icon on the frame targeted by the current group's `m.target` (buster, stack or hammer).
   - Add a shield arrow on the frame currently holding the swats.
7. **Kill cam.** On `_end('victory')`, add `body.killcam`. Fade out every HUD child except `.whiteout` and `.phaseCard` with `.hud>*{transition:opacity .4s}` and `body.killcam .hud>*{opacity:0}`. Show only a centred "BELL SILENCED" flashWord.
8. **Hotbar.**
   - Slots 84x72, label 13 px, keycap at top-left 12 px in a `kbd` style. Cooldown number 24 px.
   - Dim `#sRevive` to 0.35 unless a downed ally is within range.
9. **Death plaque.**
   - Strip the inner brackets from `lastHitBy` before adding `(-N)`.
   - Add the mechanic icon at 32 px.
   - Draw a world-space ring on the reviving ally (telegraphs.js ring, in the class colour).
10. **Countdown.**
    - Number at 160 px.
    - The hint moves to `top:18%` on a `rgba(20,10,24,.8)` plate at 16 px.
    - Each member's nameplate pops in on each beat (3, 2, 1, then the boss).

### D. Results (`#results`)
1. **Layout that fits 1280x760 without scrolling.**
   - `.results{display:grid;grid-template-columns:1.4fr 1fr;gap:20px;max-height:calc(100vh - 40px)}`.
   - Left column: grade, title, progress bar, "What killed us", buttons, 3 award cards (`.aw` 1/3 width, 64 px tall).
   - Right column: the replay canvas (360 px), autoplaying and looping the last 8 s on open (call `playReplay()` in `fightOver`, and repeat every 9 s). For the party-wide Toll hit, draw a full-arena red wash.
   - Move `#resTable` and `#resCalls` into a "Details" toggle (Tab key).
2. **Wipe hero number.** Replace `#resGrade` text on wipes with a bell icon filled bottom-up to `done` and the label "5.7% down". Keep 94% only in the sub line as "Warden 94.3% left".
3. **Keys.**
   - Enter or R = Pull again, C = change class, M = menu, S = share. Show them as keycaps on the buttons.
   - After a Normal clear, add a secondary button "Try Savage (V)".
4. **Reveal.** Keep the 0.8 s `?`. Add a 0.6 s number roll on the progress text, and the `perfect`/`ok` sfx on the land (already wired).

### E. 3D character picker (new `#pick` screen replacing `.classes` in `#setup`) (L)
- **Scene.** In main.js `openSetup`:
  - Spawn 4 `new Hero(world.scene,{cls,name:''})` (actors.js) on an arc in front of the bell: radius 6, angles −30°, −10°, 10°, 30°, facing the camera.
  - Put each on a pedestal: `CylinderGeometry(0.9,1.0,0.45,8)`, bronze `MeshStandardMaterial`, and an emissive rim ring in `CLASSES[cls].color`.
  - Camera at (0,2.4,13), looking at (0,1.3,5).
- **Hover** (raycast on `pointermove`): pedestal y +0.12 m over 120 ms, rim `emissiveIntensity` 0.25 → 1.0, `audio.sfxAt('hover')`.
- **Select** (click, ←/→, or 1-4): tween the camera over 450 ms to hero + (0,1.5,3.4). Play `def.attack` once (as actors.js:154 does), then `Cheer`, then a skillfx-style burst in the class colour. The bell tolls once on the beat.
- **Right panel `#pickInfo`** (420 px):
  - Role glyph 48 px and class name 44 px.
  - One fantasy line, e.g. "You stand between the bell and the bones."
  - Three 5-pip bars: Survive, Damage, Support.
  - A kit row of five 56 px icons from `icon(cls+'_'+id)` plus the LB. Hover shows a tooltip with name, cooldown and text.
  - "Your record: 12 pulls · best 8.4%".
- **Bottom bar.**
  - Difficulty as 3 plaques (Story silver, Normal bronze, Savage cracked red) with a 1-line note. Toggle with ↑/↓.
  - Name as a pencil chip top-left (it replaces the full-width input).
  - CTA "Enter the belfry" (Enter) at 64 px, bottom-right.
- **Daily mode.** Header "Daily Toll · Dec 10 · Normal". Hide the difficulty plaques and `#pullNote`.

## The masterpiece gap
1. **The Toll as a ritual HUD.** Twelve pips, a persistent numeral, the mitigation checklist lighting up player by player, and the UI pulsing on each strike. Then a full HUD blackout on XII before the whiteout.
2. **A diegetic picker and lobby.** Heroes on bronze pedestals in the belfry doing their signature move. In co-op, friends appear on the empty pedestals as they join.
3. **A results card that reads like a story.** An autoplaying 8 s top-down replay, the wipe drawn as a bell filling up, a "new best" banner with a number roll, and a one-key re-pull.
4. **Kill-cam silence.** Hide the HUD, slow motion, one bell note, then "BELL SILENCED" stamped in brass. Today the HUD is still counting down the next mechanic over the corpse.
5. **A Daily Toll identity.** A dated plaque on the title, a streak flame, the emoji grid shown on the results itself, and "today's toll falls in 07:12".
