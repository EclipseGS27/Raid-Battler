# R3 casual playtest: phone-first newbie, co-op streamer, lapsed WoW player

Runs (shots in /tmp/qa_casual/): phone 390x844 touch, menus with no flags, Story Striker, my own stick and buttons (`p0*`, `phplay_*`): **won 2:20, S, 0 falls**. Laptop keyboard, menus, Story (`lap_*`): **won 2:12, S**. "Naive" laptop run, Story, walk to the bell and mash attack, never dodge (`naive_*`): **won 3:14, B, 1 fall**. Autoplay Normal Ranger at speed 2 (`auto_*`): **won 2:44, 0 deaths**. No console errors.

## Voices
- **(a) Discord newbie, phone:** "Cute bell, it punched the floor and the orange circles made sense without reading. I won first try and didn't really know why. Then I just… didn't feel like I'd done anything."
- **(b) Streamer:** "The bell slamming down from the sky and the Phase 2 crack look great on camera. But Story can't be lost and Normal autoplay is flawless, so there's no wipe drama for chat to laugh at."
- **(c) Lapsed WoW, 20 minutes:** "A 2-3 minute pull with a fixed timeline is a perfect fit for my evening. Six pulls in 20 minutes, a grade, a best %. I'd switch to Normal right away."

**Merged first impression:** It looks like a real game within 10 seconds and the omens read clearly. Story is so forgiving that you win without learning anything, and the phone HUD hides the most important bar. Fun shows up fast, but the stakes don't.

## Would I play again / pay / tell friends?
- (a) Again: maybe once. Pay: no. Tell friends: no. "Raid with friends" is greyed out outside claude.ai (`p01_title.png`) and there's no invite link.
- (b) One stream segment at most. There's no chat hook and no failure spectacle.
- (c) Yes, a few evenings on Normal/Savage. I'd pay a small amount for more bosses.

## What already works
1. Time-to-fight: 3 taps from title to countdown, first omen at about 0:06 (`p06_start0/4.png`).
2. Orange omens with head markers read at a glance, even on phone (`p06_start4.png`).
3. The countdown shows a touch-specific hint, and the boss line plus intro drop set the tone.
4. The Phase 2 "Cracked Bronze" moment is the best clip in the game (`lap_09_t84.png`).
5. The results screen (grade, awards, "What hurt most", replay, Save result card) is clear.

## The first 60 seconds, second by second (phone, no flags)
- **0-1 s:** "Loading the belfry" bar (about 18 MB of models and audio; locally under 2 s).
- **1-5 s:** Title. The Warden sits behind the cards so you barely see it. "Raid with friends" is a disabled green block saying it only works on claude.ai, a dead end for someone who came from a group-chat link.
- **5-15 s:** How to play is 7 dense paragraphs. On phone it scrolls (1039 px in an 808 px panel), lists WASD and Shift to a phone user, and the Controls item is cut off (`p02_how.png`). I closed it.
- **15-25 s:** Setup. Guard is preselected. A newbie won't know "Tank" and has no reason to change it. The cards say "Melee · 115 HP · melee". **Enter the belfry is below the fold**, so you have to scroll to find it (`p04_setup.png`).
- **25-30 s:** 4.5 s countdown, "Little bells…", "Drag on the left to move · tap the right side to attack". The right side is mostly buttons (`p06_start0.png`).
- **0:00-0:04 fight:** Bots run in. The boss is at 97% before I've touched anything (`p06_start2.png`).
- **0:06-0:10:** "Scattering Peal" with circles under everyone. On phone the cast **bar** is hidden behind the party frames; only the name and "0.1" peek out (`p06_start4.png`). Standing still was fine.
- **0:14-0:18:** Hammer Strike on a bot. Its omen is half off-screen at the left edge in portrait (`phplay_01_t13.png`).
- **0:22-0:26:** Towers. Story marks mine, so it's easy.
- **0:31-0:35:** Stack on me. A "Gathering Chime" marker, -15, and I didn't know what I did wrong (nothing, it's shared damage).
- **0:50:** "SKELETONS!" Purple portals, one at the right screen edge (`phplay_04_t46.png`).
- **0:60:** Full HP, boss 65%, no idea what my 4 buttons do differently. Fun so far, but I wasn't tested.

## Top 15 issues (ranked by fun lost)
1. **BLOCKER: Story can't be failed, so the first win means nothing.** Ignoring every mechanic still won 3:14, grade B (`naive_zz_results.png`). **Fix:** have Story teach. The first time each mechanic appears, pause-slow (0.3x) with a one-line "Get to the safe side!" and an arrow. Make S/A require doing mechanics, and say "You won, but bots carried you: 5 big hits".
2. **MAJOR: phone cast bar sits under the party frames** (`.cast` margin-top 26px vs `.party{top:118px}`, style.css:216/360; `p06_start4.png`). **Fix:** on ≤760 px move the party row below the cast bar, or put the cast bar above the boss HP bar.
3. **MAJOR: downed = spectator for the rest of the fight.** I fell at 2:34 near the edge and stayed down 37 s until the win (`naive_10_t174.png`). The Medic bot only Raises within 12 m and never walks over; other bots only revive when no Medic is alive (game.js:351-355, 385). **Fix:** the Medic bot paths to a downed ally, plus an auto-raise at the next mechanic on Story.
4. **MAJOR: no real invite flow.** Online is disabled outside claude.ai with no explanation of what to do (`p01_title.png`), and codes are typed by hand. **Fix:** a copyable `?room=CODE` link and a "Send this to your group" button.
5. **MAJOR: no failure spectacle for streams.** A wipe gets a tint, "Silence." and "Mission failed" VO (audio.js:404). **Fix:** a slow-mo bell-crush, a 3 s "what killed you" replay with arrows, and a "Pull again" button already focused.
6. **MAJOR: death reasons are raid-speak.** "Belfry Pillars (1 empty)", "Vulnerable 4", "stack shared by 3". **Fix:** "Nobody stood in a pillar: everyone hurt", "Vulnerable: your next hit +30%", "You shared the stack (good!)".
7. **MAJOR: the down note covers the centre of the arena** (style.css:160; `naive_09_t154_hit.png`). **Fix:** a slim banner at the top, plus "Hold E" pinned over your body.
8. **MAJOR: portrait camera crops the arena edges.** Buster omens and spawn portals fall off-screen (`phplay_01_t13.png`, `phplay_04_t46.png`). **Fix:** zoom out to fit the arena width in portrait, or add edge arrows for off-screen omens.
9. **MAJOR: no reason to come back tomorrow.** There's a pull counter and best %, but no daily seed, unlocks or leaderboard. **Fix:** a "Daily Toll" seed with a shared result card and a cosmetic bell skin per Savage clear.
10. **MINOR: Enter the belfry is below the fold on phone** (setup 880 px vs 808 px; `p04b_setup_full.png`). **Fix:** a sticky start button.
11. **MINOR: phone self HP bar overlapped by the Revive button**, with the LIMIT BREAK label over the gauge (`p06_start0.png`). On desktop the label is barely legible (`lap_01_t10.png`). **Fix:** move Revive into the button cluster and put the label beside the bar.
12. **MINOR: How to play is a wall of text and lists keyboard keys on phone** (`p02_how.png`). **Fix:** 4 pictograms (get out of orange, share yellow, one per pillar, kill skeletons), touch-specific controls.
13. **MINOR: class picker defaults to Guard (Tank).** Newbies should start as Striker or Ranger. Pick that by default and label it "Recommended for first pull".
14. **MINOR: Phase 2 crack plus debris plus numbers smothers the boss** for about 2 s (`auto_p2.png`). It's fine as a moment, but don't overlap it with a cast. Damage numbers stack into "-8820" (`naive_09_t154_hit.png`).
15. **MINOR: stale name "Call It!"** in the WebGL error (main.js:47) and the How-to-play credits (index.html, "made for Call It!").

## What would make me send the link to my group chat
- A one-tap **"Join my raid" link** that drops friends straight into my lobby on their phones, no code typing.
- A **10-second auto-clip of our wipe** (boss-view slow-mo, names and "Hug the bell" awards) as a 9:16 video or GIF, not just a PNG card.
- A **daily seed with a group leaderboard**: "We beat today's Toll at 2:31, beat that."
- **Funny KOs**: you get flattened into a pancake with a DONG, and emote buttons while you're down.

## 5 ideas to make it special
1. **Chat plays the Warden (streamer):** viewers vote on the next mechanic or side from 2 options shown 8 s ahead, and the streamer has to read it.
2. **Story as a living tutorial:** the first occurrence of each attack freezes time with a giant arrow and a voice line, then the next pull removes the training wheels. Reward with a badge: "Learned: Toll Sweep".
3. **The 20-minute evening loop (lapsed WoW):** a "Raid night" mode of 5 pulls with a rising difficulty ladder (Story → Normal → Savage) and a weekly lockout-style chest with cosmetics.
4. **Ringer heckles:** downed players become ghost bell-ringers who can ring the bell once to make the boss flinch (tiny damage) or misdirect a bot, so dying stays fun.
5. **Kill-cam on the downbeat:** the killing blow on the Warden lands on the score's final chord in slow-mo, with the cast-name subtitle. That's the 10-second clip a streamer posts.
