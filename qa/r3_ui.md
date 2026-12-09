# R3 UI/UX direction: One More Pull

Screenshots are in /tmp/qa_ui/ (`d_` = desktop 1280x760, `m_` = phone 390x844 touch). The online lobby was captured with tools/mock-room.js in two tabs.

## 1. Principles from the research

1. **Hierarchy follows danger: boss cast, then your HP, then the party, then kit.** FFXIV keeps these as separate, movable HUD elements (party list with enmity and debuffs, enemy list, target and cast "progress" bar) ([FFXIV UI guide](https://na.finalfantasyxiv.com/uiguide/know/know-hud/hud-name.html)). *Here:* the cast bar must never be covered. On phone it currently is.
2. **Show what comes next, not only what is casting now.** DBM and BigWigs timer bars, with an "emphasized" set and spoken countdowns ([BigWigs](https://warcraft.wiki.gg/wiki/BigWigs), [DBM](https://www.curseforge.com/wow/addons/deadly-boss-mods)). *Here:* the timeline is fixed and learnable, so show it as a strip of upcoming mechanics.
3. **Intent icons beat words.** Slay the Spire shows each enemy's next action as an icon; the icon must be honest and give you enough to respond ([intent telegraph analysis](https://saschb2b.github.io/game-mechanics/concepts/enemy-intent-telegraph)). *Here:* give each of the 8 mechanics one icon (spread, stack, buster, towers, in, out, cleave, adds) and use it on the cast bar, the timeline, the head markers and the results.
4. **Raid frames rank debuffs and make the important one glow.** Grid2, VuhDo and Cell show one prioritised debuff per frame, with glow ([Grid2](https://www.curseforge.com/wow/addons/grid2), [Cell](https://next-pre-prod.curseforge.com/wow/addons/cell)). *Here:* the party frame shows role icon, HP number, one priority debuff (Vuln, Ward, Down) and the marker that targets that player.
5. **The UI is the brand.** Persona's single red accent and a bespoke design for every menu ([Siliconera](https://www.siliconera.com/what-makes-the-ui-and-menus-in-persona-games-so-good/), [Kotaku / Hashino](https://kotaku.com/metaphor-refantazio-persona-5-menu-ui-hashino-1851667088)). *Here:* commit to "bronze bell on plum": every screen is a bell or belfry object, with brass for action and orange only for danger.
6. **Feedback is the product, scaled to significance, and every channel adds its own information.** Balatro uses rolling digits, rising pitch, shake scaled to the score, and a fixed colour per meaning ([Balatro breakdown](https://blakecrosley.com/guides/design/balatro)). *Here:* LB filling, a clean mechanic and the results tally should each have a rising chime and a number roll.
7. **Sync the UI to the music.** Hi-Fi Rush's UI pulses on the beat, and the team went a long time with no UI at all ([Vice](https://vice.com/en/article/88qyw5/how-a-designer-known-for-horror-made-the-musical-gaming-triumph-hi-fi-rush)). *Here:* at 120 BPM, frames breathe on the beat (2% scale, 0.5 s), and the cast bar ticks on beats.
8. **Restraint lets the world read.** Elden Ring's minimal HUD keeps the focus on the arena ([UX of Elden Ring](https://uxdesign.cc/the-ux-and-ui-of-elden-ring-42036ad0e24c)). *Here:* fade the hotbar and party list to 70% outside casts, and keep the screen centre free of text.
9. **Segment big bars.** Lost Ark splits boss HP into many lines because players enjoy breaking chunks; its counter cue is a single colour, blue ([HP lines](https://gameplay.tips/guides/lost-ark-why-cant-i-see-the-boss-hp-bar.html), [counter](https://sportskeeda.com/esports/lost-ark-boss-monster-guide-when-counterattack)). *Here:* LB becomes 3 segments, as in FFXIV, and the boss bar gets a phase tick at the 1:24 shatter.
10. **A select screen is a performance.** Valorant plays a scripted showcase animation for each agent on selection ([Valorant reveal](https://dev.to/ga-fleury/valorant-character-selection-character-reveal-effect-26hp)); Overwatch players asked for team ult % to coordinate ([Game Developer](https://www.gamedeveloper.com/design/it-s-all-about-the-little-things-overwatch)). *Here:* the KayKit hero on a pedestal does their signature move when picked.
11. **Rarity and reveal use a colour grammar plus a beat of suspense.** Gacha reveals build expectation before confirming, and the colour is the tell ([HostedGG](https://hostedgg.com/blog/gacha-pull-reveal-color-culture), [TMU visual culture](https://pressbooks.library.torontomu.ca/visualculture-howtosee/chapter/chapter-6/)). *Here:* reveal the results grade after a 0.8 s bell swing, in a fixed colour per grade.
12. **Results must fit one screen and be fast.** Monster Hunter Now players complain about 15 s+ reward screens and scrolling ([MH Now forum](https://community.monsterhunternow.com/t/end-hunt-animations-and-rewards-screen-are-slow-15-seconds-total/27468)). *Here:* "Pull again" is visible without scrolling on phone, within 1.5 s of the screen opening.
13. **Ritual makes the clear.** FFXIV's victory fanfare is one of players' favourite "little touches" ([Massively OP](https://massivelyop.com/2021/07/22/the-daily-grind-what-little-touches-make-you-happy-in-an-mmo/)). *Here:* the party cheers on camera before the panel slides in.
14. **The lobby is a place, not a form.** Among Us puts you in the lobby as your character, where you show off cosmetics; the game is best with a full lobby of friends ([UX of Among Us](https://uxdesign.cc/from-tasks-to-tricks-the-ux-of-among-us-d469b45dba22), [Defector](https://defector.com/fall-guys-and-among-us-gave-2020-the-parties-it-needed)). *Here:* the four players stand in the belfry on pedestals.
15. **A diegetic hub is worth its cost only where it helps.** Destiny's Director makes the hub the menu ([Bungie](https://www.bungie.net/News/Article/dev_insights_return_of_the_director)); diegetic UI should give way to function when the two conflict ([Diegetic dilemma](https://indieklem.substack.com/p/19-the-diegetic-dilemma-benefits)). *Here:* menus are diegetic (the title camera, pedestals, a bell to ring to start); the combat HUD stays non-diegetic.
16. **Mobile: primary actions in the bottom corners, at most 5-6 controls, 44 pt targets, text 18 pt or more, info at top centre** ([Fortnite mobile](https://dev.epicgames.com/documentation/fortnite/designing-for-mobile-in-fortnite), [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/designing-for-games)). *Here:* the phone has 9 buttons and 9-10 px labels.
17. **Accessibility basics:** readable default text size with scaling, contrast of 4.5:1 or better, never colour alone, and options for shake, flashes and motion ([GAG basic](https://gameaccessibilityguidelines.com/basic/), [Xbox XAG](https://learn.microsoft.com/en-us/gaming/accessibility/guidelines)). *Here:* telegraphs need a shape or pattern cue, not only colour (Savage blue vs orange), and whiteout and shake need sliders.
18. **Each class needs a readable identity.** Hades uses an icon and colour per god and a colour per rarity ([Hades boons](https://saschb2b.github.io/game-mechanics/games/hades/boons-and-gods)); FFXIV marks roles with tank/healer/DPS icons everywhere ([Party Finder](https://ffxiv.consolegameswiki.com/wiki/Party_Finder)). *Here:* use a role glyph next to every name: shield, cross, crossed blades, bow.

## 2. Screen-by-screen audit

**Boot** (d_01_boot.png). An empty bar on flat plum. The WebGL error text still says "Call It!" (main.js:47).
*Redesign:* a bell silhouette that fills with brass from the bottom (the progress), with a soft bell strike at 100%. Rotate one fight tip under it ("Edge Peal: hug the bell").

**Title** (d_02_title.png, m_02_title.png). The 112 px logo wraps to two lines, and the orbiting bell drifts behind the buttons. The disabled "Raid with friends" is a full-colour green slab with dark text, so it reads as clickable (it is disabled offline). "How to play" and "Sound" look like secondary filler.
*Redesign:* a left column 420 px wide with a one-line logo at 72 px and the tagline. Two stacked 64 px plaques: **Solo raid** (brass) and **Raid with friends**. When offline, the friends plaque is dimmed to 40% with a lock icon and the line "Open on claude.ai to play with friends". Lock the camera behind the bell's right shoulder so the bell fills the right 60%. Every 8 beats the bell sways and tolls softly. Hover plays `ui_hover` and confirm plays `ui_ok`; both are loaded but unused (audio.js:373-375; main.js only plays `click`). Show a top-right chip: "Normal · pull 7 · best 23.4%".

**How to play** (d_03_how.png, m_03_how.png). A wall of prose: seven numbered paragraphs, mechanics as an inline dot list, and the credits glued on. On phone, "Got it" sits below the fold. The credits say "made for Call It!".
*Redesign:* three tabs: **Mechanics** (8 cards, 2x4 on desktop and 2-column scroll on phone, each with the mechanic icon, a 120 px top-down diagram from `drawReplay`'s shapes, and one line of what to do), **Your kit** (the hotbar of the selected class with tooltips) and **Controls** (keyboard and touch diagrams). Move the credits to a "Credits" link. Pin "Got it" to the bottom of the panel.

**Class and difficulty select** (d_04_setup.png, m_04_setup.png). Four text cards in the same plum, distinguished only by a 14 px colour dot. The KayKit heroes, which are the game's best asset, are absent. On phone the CTA is a full screen below the fold. Difficulty is three flat toggles. See section 3.

**Online join** (d_05_join.png, d_05b_join_err.png). The offline error only appears after you press Join. The code field is a plain input.
*Redesign:* a 4-tile code entry (monospace, 48 px tiles, auto-caps, paste-aware) with "Create room" as the primary action, which generates a code and copies an invite line ("Ring the bell with me: code BCDF"). Join is secondary.

**Lobby** (d_06_lobby_host.png, d_06b_lobby_guest.png, m_06_lobby_host.png). It is a list of text rows over a repeated class grid. The host controls are a checkbox and a native `<select>`. Bot slots are invisible, and there is no countdown or excitement. On phone, Start is two screens down.
*Redesign:* four pedestals in the 3D belfry (camera at the arena's south edge). Each player stands on a pedestal with a nameplate showing role glyph, name, class and READY. Empty seats show a ghost silhouette marked "Bot: Medic" (the class bots will fill). Joining plays a bell chime and the hero waves (`Cheer` clip). The bottom bar holds your class carousel (the section 3 cards, compact), a big **Ready** toggle that pulls a bell rope, and for the host a 3-way difficulty plaque plus **Start**, enabled when everyone is ready. On start, a 3-beat count plays in time with the music.

**Loading / countdown** (d_30_countdown.png, m_30_countdown.png). During the countdown the buff row shows "Rampart 3 · Bronze Wall 3 · Fury 3 · Barrage 3", even for a Medic. This is a bug: ui.js:148-153 tests `until > t` while `t < 0`. The hint text sits on top of the hero.
*Redesign:* hide buffs while `t < 0`. Run an intro camera sweep from the boss to the party, with each member's nameplate popping in (role glyph and name) on the beat. Show the numbers at 140 px with a ring that closes on each beat, and put the tip in the top third.

**In-fight HUD, desktop** (d_12_cast_spread.png, d_31_cast_early.png, d_17_p2_double.png). Strengths: the cast bar style is right, head markers read well, and "George RUN OUT" is excellent. Problems:
- Hotbar labels are 9-10 px and key hints are 10 px muted (d_12).
- The "LIMIT BREAK" label is 9 px text on a 12 px gradient, unreadable. The LB is one bar with no segments.
- LB ready has no sound: `lbready` exists (audio.js:397) but is never triggered. Only a CSS pulse marks it, and that pulse washes the slot label out (d_17).
- The party list has no role icons and no debuffs other than VULN.
- Toasts at `top:320px` overlap the 4th party frame (d_16_phase2.png, "Ward absorbed 10").
- The boss line and the down note sit mid-screen over the action (d_33_lb_ready_cast.png).
- The boss HP chip lags far behind (40% vs 55%, d_16).
- There is no "what's next" anywhere.
See section 4.

**In-fight HUD, phone** (m_14_cast_towers.png, m_31_cast_early.png, m_18_lb_ready.png).
- **Blocker:** the boss cast bar renders under the party list, so only the floating text is visible ("Hammer Strike", "Toll Sweep + Bronze Slam" over the frames). Cause: `.bossBar` at top 48 px plus `.cast` margin 26 px lands where `.party{top:118px}` starts.
- The Revive button overlaps the HP and LB bars bottom-left.
- Toasts stack over the hotbar and repeat ("George: Bellbreaker!" twice).
- 9 touch buttons against Fortnite's 5-6.
- Party frames show no HP number or role.
- Phase 2 card and boss line overlap (m_16).
- In portrait the arena is cropped; the Hammer target at the left edge is half off screen (m_31).
See section 4.

**Death state** (d_33_lb_ready_cast.png, m_34_down.png). A 3-line (desktop) or 6-line (phone) paragraph covers the arena. The party frame only greys out. There is no death recap and no cue for who can save you.
*Redesign:* desaturate the world 60% and add a vignette. A top-centre plaque 320x64 px reads "DOWN: Toll Sweep (-142)" with the mechanic icon. Under it: "Pax can Raise (CD 4 s) · Rook is coming to revive", and an arrow or ring on the nearest ally. If you are not the Medic, show "LB 2/3: Pulse of Life needs the Medic". The party frame shows a skull plus a "DOWN" ribbon; for others it pulses red with a "revive me" E prompt above the body in world space.

**Results** (d_21_results_win.png, d_31_results_wipe.png, m_21_results_win_scrolled.png). It is a dense data sheet. On phone "Pull again" is about 2 screens of scroll down. The grade appears instantly, with no reveal. A wipe on a first Normal pull reads as "D", a scolding. The replay canvas often shows an empty arena (d_31). "Bronze wall" as an award name clashes with the Guard LB "Bronze Wall".
*Redesign:* see section 5, change #5.

## 3. Character picker that builds hype

Layout (desktop): the camera sits low in the belfry. Four pedestals form an arc, each a bronze drum with the class colour rim-lit, and the heroes idle in place.
- Hovering a hero lifts the pedestal 10 cm, swells the rim light, and plays a short whoosh tuned to the class: shield clank, chime, blade ring, bowstring.
- Clicking (or swiping on phone) moves the camera to that hero over 0.5 s and plays their **signature clip** with its skill VFX: Guard Cover into Rampart, Medic Mend, Striker 3-hit combo into Dash, Ranger Volley. These clips already exist in skillfx.js.
- The right panel (380 px) shows a role glyph at 48 px, the class name at 40 px, and a one-line fantasy ("You stand between the bell and the bones").
- Three stat pips (Survive / Damage / Support, 1-5) replace "150 HP".
- The kit row shows the five real hotbar icons, LB included. Hovering an icon shows its text and plays a 1 s looping preview.
- The bottom line shows your history with that class: "Pulls 12 · best 8.4%".
- **Ready** is a brass plaque. Pressing it makes the hero step forward and the bell tolls once, on the beat.

Difficulty is three bell plaques of increasing size: Story (small, silver), Normal (bronze), Savage (big, cracked, red-hot rim). Each shows enrage-time damage, cast length and a "you will learn" line. Locked states ("clear Normal to ring Savage") are optional. Name entry moves to first launch and to a pencil on the nameplate.

Phone: one hero fills the top 55%. Swipe left/right between classes, show the kit icons as a row of 5, and pin the difficulty and **Enter the belfry** controls to the bottom 120 px.

## 4. In-fight HUD layout

Desktop:
```
[Quit]          THE BELL WARDEN  Normal          1:42 / 4:00
                [|||||||||||||||||| boss HP 70% ||:p2 tick |      ]
    [icon] TOLL SWEEP + BRONZE SLAM            2.3   <- cast bar 520x14
    next: [spread 6s] [stack 14s] [towers 22s]       <- timeline strip
[shield] George 140  [V]                                   
[cross]  Mira   97   [W]                                  
[blades] Odile  112                                       
[bow]    Juno   95   [DOWN]          (arena)              
  enmity: Pax >>                                            
                       [ LB ][ LB ][ LB ]  3 segments 100x10
                       Rampart 4  Vuln 9   (icon buffs 24px)
                       [=== 140/150 ===]
             [1][2][3][4]  [F][Shift][E]  [R]  slots 64px, labels 12px
```
- **Remove:** the mid-screen boss line (move it under the cast bar, 1 line, 2.5 s) and the paragraph-length down note.
- **Add:**
  - Timeline strip: next 3 groups from `g.groups`, icon plus seconds; the active one slides into the cast bar.
  - Role glyphs and HP numbers on party frames, plus priority debuff icons and marker icons (stack/spread/buster target).
  - A "tank target" arrow on the frame holding the Warden's swats.
  - LB in 3 segments, each with a chime pitched up a third (C-E-G). At full, the R slot gets a gold sweep and the LB name shows at 14 px.
  - A death recap plaque.
  - A phase tick on the boss bar.
  - Toasts as a right-side feed, max 3, deduplicated.
  - Settings cog: shake, flash, text size (100/125/150%), colourblind omens (stripe pattern on danger, dotted rim on the Savage reverse).

Phone (portrait):
```
[≡]  BELL WARDEN [||||||||||| 70%]  1:42
     [icon] TOLL SWEEP + SLAM  [====---] 2.3
     next [spread 6][stack 14]
[G 140][M 97][S 112][R 95]   <- 4 chips, role glyph + HP number, 40px tall
          (arena, camera pulled back 15% in portrait)
[HP 140/150 ][LB|LB|LB]                 [2]   [3]
                                    [R]      [4]
   (dynamic stick, left half)    [Roll]   ( 1 ) 92px
```
- Cast bar and timeline sit above the party chips. Quit moves into a ≡ menu.
- Five or six buttons only: 1, 2-4 arcing around it, Roll, plus LB, which appears only when full (pulsing, 64 px).
- Second Wind folds into a long-press on the HP bar. Revive auto-holds when you stand on a downed ally, with a progress ring on the body.
- Labels at 12 px minimum, cooldown numbers at 22 px.
- Raise the camera FOV in portrait so the 20 m arena fits the width.

## 5. Twelve highest-leverage changes (ranked)

1. **Fix the phone cast bar hidden under the party list** (style.css @max-width:760: move `.party` to 150 px, or put the cast above the boss bar). **S**
2. **Upcoming-mechanic timeline strip** (3 icons plus seconds from `g.groups`), and the same icons on the cast bar and head markers. **M**
3. **LB as 3 segments with chimes, and play `lbready`** with a gold sweep plus a "LIMIT BREAK READY" flash on the R slot; readable label. **S**
4. **Party frames:** role glyph, HP number on phone, priority debuff icon, marker icon, a clear DOWN state with skull. **M**
5. **Results redesign.** One screen with no scroll on phone. The bell swings (0.8 s), then the grade drops in with a number roll. A **prog bar** shows this pull vs best ("Warden 55.6% · best 41.2% · pull 7"). A "Wiped to: Toll Sweep at 2:35" card with a 6 s top-down replay that autoplays. Awards become 3 big cards. **Pull again** is the primary button (Space or Enter), with a 5 s "auto-pull" ring for solo. Rename the grade D to "Learning" on the first 3 pulls. **M**
6. **Character picker on pedestals** with signature clips (section 3). **L**
7. **Phone control diet:** 6 buttons, context Revive and LB, text 12 px or more, no overlap of Revive with HP/LB, toasts off the thumb zone. **M**
8. **Death recap plaque and spectator cues** replacing the paragraph. **S**
9. **Lobby as a place:** pedestals, ghost bot seats, a big Ready, invite-line copy, bell-rope start. **L**
10. **Countdown fixes and intro:** hide the bogus buffs while `t < 0`, add the party nameplate reveal on the beat, and tie the beat ring to the score. **S**
11. **Menu identity pass:**
    - One-line logo and a locked hero camera.
    - A truly disabled online plaque.
    - Wire `ui_hover`/`ui_ok`/`ui_back`.
    - Beat-synced plaque breathing.
    - Remove "Call It!" strings (index.html how modal, main.js:47).
    - Rename the "Bronze wall" award. **S**
12. **Accessibility settings:** text scale, shake and whiteout sliders, colourblind omen patterns, reduced motion that also stops the `pulse` animations (already respected in CSS, but expose it in game). **M**
