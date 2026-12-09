# Call It! casual playtest: "Maya" (Jackbox / Among Us / Lethal Company Friday group)

## First impression
Cute bell golem, chibi heroes, three clicks to a fight. Then the bell one-shot me at 0:09 before I knew which way West was, and I spent the rest watching bots die. The Caller idea is made for my group's shouting, but the game punishes us before we reach the funny part.

## Would I play again / pay / tell friends?
Tonight: one more go as Caller, because shouting orders is fun. Pay: no. One boss, no unlocks, and Team practice is close to unwinnable. Tell friends: only with a join link and something clippable. "Open this claude.ai page and all type the same code" costs us 5 minutes of "is it working for you?"

## Top 15 issues (ranked by fun lost)

1. **BLOCKER: Team practice can't be won.** Player following the banner: wipe at 1:05, boss 89% (`/tmp/maya/team_res.png`). Perfect self-play (`autoplay=1`): seed a2 wiped at 2:15 with 46% left, and seed a1 won at 3:57 against a 4:00 enrage. Bots fail on their own: spread damage 120/120/10/120 at 62 s, ringers reach the bell (enrage moved to 3:30), Pax bot killed by a "Go West" called 2.6 s early. **Fix:** practice tier with boss HP ×0.6, bots that go to adds as they spawn, fixed spread slots, boss HP scaled to living players.
2. **BLOCKER: the first mechanic can one-shot you.** Cleave does 150 damage and the highest HP is 130 (config.js `DMG`). Standing still: dead at 0:09 (`idle_log.json`). **Fix:** the first 30 s works as a tutorial. Each mechanic appears once at half damage with a safe-spot arrow, and nothing is lethal before 0:30.
3. **MAJOR: AI voice lines run longer than the warning.** Calls start 2.65 s early (game.js:211), but phase-2 lines reach 14 words ("Towers: Juno SE, George SW, Sefa NW, Mira NE. Buster on Juno, Sefa cover!"). At rate 1.25 that is about 4 s, so my name comes after the hit. TTS reads "NE" and "W NE S" as letters. **Fix:** say my part first ("George: south-west tower!"), 5 words max, write directions in full, 3.5 s lead for compound calls.
4. **MAJOR: raid jargon.** "Buster on Nell, take it out!" sounds like "kill it" but means "run away". Stack, soak, adds, cover and ringers mean nothing to non-MMO players. **Fix:** plain words: "Nell, run to the edge!", "Everyone huddle on Nell!", "Kill the skeletons!"
5. **MAJOR: getting the group in.** Online only works on claude.ai (`m1_title.png`). Codes are typed by hand, there's no invite link, the host is the lowest peer id rather than the room's creator (main.js:189), and the cap is 4 players. Players 5+ sit in the lobby with nothing to watch (main.js:245). **Fix:** "Create room" makes a code and a copyable `?room=` link, the creator is host, and extras spectate.
6. **MAJOR: being down is dead time.** I went down 3 times in 85 s with nothing to do. **Fix:** a ghost mode where downed players can ping, emote or heckle, plus faster bot revives and revive on phase change.
7. **MAJOR: nothing to share.** The results screen is a stats table and a 2D dot replay (`r_rep0.png`) with no share or export. **Fix:** an auto 3D "wipe cam" with call subtitles, exported as 9:16 video, plus a share card.
8. **MAJOR: no reason for a 4th run.** One boss and one arena, varied only by mechanic order, with no tiers or unlocks. **Fix:** Story/Normal/Hard, a daily seed with a leaderboard, cosmetic unlocks, a second boss.
9. **MAJOR: the F text call removes the shouting.** The Caller can mash F and everyone reads the exact instruction in the banner. **Fix:** online, F sends only a chime and icon, with full text as an accessibility toggle.
10. **MAJOR: "Go West" from the far side is near-impossible.** You need 8-10 m around the bell at 5.2 m/s after reacting, and a bot died doing it on a 2.6 s call. **Fix:** a safe-side floor arrow for the team when the call lands, or lower cleave damage near the midline.
11. **MINOR: "4 seconds (learning)" does nothing in Team mode.** It's capped by `Math.min(lead,3)` (game.js:211). **Fix:** honour it.
12. **MINOR: duplicate tower directions.** "Mira NE, Sefa NE" in the same call (98 s, `tauto_a1_log.json`). **Fix:** letter the towers on everyone's floor and call letters.
13. **MINOR: no "it's YOU" cue.** "Stack on George!" looks like every other banner (`team_2.png`). **Fix:** red banner with "YOU", a ring pulse and a sound.
14. **MINOR: deaths aren't funny.** You get a hit anim and a sad sawtooth. The funniest thing in the game is the results line "George: stood under the bell (Get out)". **Fix:** a comedic KO (DONG, flattened player), emotes on keys 4-7, blame awards.
15. **MINOR: polish.** The "Replay last 10 s" label overflows into the note (`team_res.png`). The CALL IT button stays bright yellow when nothing can be called (`callauto_1.png`).

## AI Caller (Team solo)
Short calls ("Spread!", "Get out!", "Go West!") land about 2.6 s early and help, if you already know what they mean. Long tower and compound calls finish after the hit, compass letters get read out, and your name is buried third. A dead Caller keeps calling. That helps, but it's odd.

## 5 ideas that would make it special
1. **Impostor Caller:** two crowns, one fed wrong info, and the team votes mid-fight on who to trust.
2. **Crown hot-potato:** the crown passes to a new player at each ringer wave and phase change, so everyone gets to shout. The end card ranks the Callers.
3. **Wipe Cam + blame awards:** an 8 s boss's-view replay in 9:16 with call subtitles, plus awards worked out from movement compared to the call: "Caller said West, you went East", "Hugged the bell", "Stack of one".
4. **Caller handicaps:** no names allowed ("the tall one!"), emoji-only text, or a Caller who sees the arena mirrored.
5. **Ring back on the beat:** resolves already land on the 120 BPM beat. Let the team hit the bell together on the downbeat for burst damage while the Caller counts "3, 2, 1, RING".

Evidence in /tmp/maya/: m*_ (menus), team_* / idle_* (Team runs), callnone_* (Caller with no calls, wipe ~1:25), callauto_* (perfect Caller, clear 3:04), tauto_a1/a2 (perfect Team self-play).
