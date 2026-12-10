# R4 viral: what makes One More Pull spread and bring people back

**The lesson from 2023-2026 hits:** the shared thing is either a **spoiler-free brag** (Wordle's grid: "share how you did without ruining it" [1]) or a **funny, failure-heavy clip** (Lethal Company's cut-off screams and silent dead [2], R.E.P.O.'s "I Love" clip [3], Peak's falls on TikTok [4]). Both need **near-zero entry**: no install, no account, a link that lands you in the game [5]. Mid-size streamers spread games faster than ads (Balatro: "300 smaller streamers... a lot more word of mouth" [6]; Among Us via Sodapoppin [7]; Vampire Survivors as an impulse-priced, easy-to-slot game [8]). Friends present means 6x longer sessions [9].

**Platform limits that shape this** (from the artifact runtime): Web Share, `prompt()` and `<a download>` are refused in the frame. Only a plain `#name` hash survives in links. Fetch and WebSocket to other hosts are blocked, so no Twitch chat. The `downloads` capability (`downloads.save({filename,data})`) and `db` exist and should be declared. **Bugs today:** `resultText` has no link in it; `bCopy` falls back to `navigator.share` and `prompt()` (main.js:120-121); `shareCard` relies on `a.download` (ui.js:333).

## 1. Ten features, ranked by leverage

1. **Join link, zero-name join** *(moment: "come raid with me")*. Lobby gets a big **Copy invite** button that copies `SHARE_URL#raid-kxqz` (`SHARE_URL` set in config.js at publish). On boot, main.js reads `location.hash`. For `raid-XXXX` it skips the title and shows one card: "Mara is raiding the Bell Warden · **Join as Ranger**". The name comes from store, or "Ringer-42"; the class is the free slot. One tap runs `bJoin`. Title "Raid with friends" becomes **Start a raid**: it calls `bNewCode`, joins, sets `history.replaceState(…'#raid-'+code)` and copies the invite. If `net.available===false`, show "Open this link on claude.ai to join Mara, or practise solo now" rather than a dead button.
2. **Daily Toll v2 share text** *(moment: results after any daily pull)*. Number the days, give one row per pull with phase squares (P1, P2, Twelfth Toll, Burn), add a streak, and **always add the link**:
   ```
   One More Pull · Daily Toll #41 🔔 cleared on pull 4
   🟩🟥⬛⬛ 71%
   🟩🟩🟥⬛ 44%
   🟩🟩🟩🟥 9%
   🟩🟩🟩🔔 2:51
   Striker · 1 fall · 🔥3-day streak
   <SHARE_URL>#daily
   ```
   It's spoiler-free and looks like Wordle. Show at most 6 rows, then "+N". Store `ph` (`g.phase`, or 4 on a kill) and `falls` in the `dailyLog` entries (main.js:199). Add a `daily.streak` key. `#daily` boots straight into daily setup. `bCopy` should use `clipboard.writeText` only, with an in-page select-all textbox as the fallback.
3. **Auto-clip of the last ~10 s** *(moment: kill or wipe)*. Add a new `src/ui/clip.js`. A 720x1280 compositor canvas runs `drawImage(world.renderer.domElement)` in `frame()` right after `world.render()` (no preserveDrawingBuffer needed in the same task). The crop is centred on the boss. The overlay draws boss %, the cast name, the Caller/boss line as subtitles (TTS is not in the WebAudio graph), pull number and a link watermark. For audio, audio.js:73 adds `this.recDest=c.createMediaStreamDestination(); this.master.connect(this.recDest)`. Record with two staggered `MediaRecorder`s on `canvas.captureStream(30)` plus the audio track, each restarting every 12 s, offset 6 s. In `_end` (game.js:745) wait 1.5 s, then stop the recorder that started ≥10 s ago. Prefer `video/mp4;codecs=avc1` if `isTypeSupported`, else webm. Results shows a looping muted `<video>` with **Save clip**, which calls `downloads.save`. On a solo kill, apply a 0.4x visual slow-mo for the killing blow. Skip it when `perf.level===0`. Refs: [10][11].
4. **Pull-again vote (online)** *(moment: the results screen)*. `bRetry` online sets presence `again: seed`. Results shows four portrait chips filling "3/4 ready". When every human has voted, or 8 s after a majority, the host reruns the `bStart` member build and posts a new `go`. Followers already restart on a new seed (main.js:275). Add R as a hotkey.
5. **Ghost spectating and heckling** *(moment: you go down)*. In `_localPlayer`, when `s.down`, the stick moves a bell-wisp ghost and the camera follows the nearest living ally ("Watching Bram · Medic is 8 m away"). The skill bar swaps to 4 emotes (👏, "MOVE!", "LOL", 🔔). Publish `gh:[x,z,emote,t]` in `_pack`, and render the bubbles in actors.js. Each down allows one **Ring**: ghosts standing in the next mechanic's safe spot ping it for the living (off in Savage). Among Us ghosts kept the dead busy. Lethal Company's silent spectators made the drama [2]. In solo, bots react to your emotes.
6. **Today's board (db)** *(moment: title and daily results)*. Declare `{db:{rules:[{path:"toll",read:"view",write:"owner"},{path:"toll/{self}",write:"interact"}]},user:{}}`. Each player keeps one doc `{date,name,pulls,t,cls,grid}` and the board queries `where date==today`. Title: "Today: 38 raiders · 21 cleared · median 3 pulls". Results: "You: 4th fastest". Caveat: Viewer-access links can only read.
7. **Pull montage** *(moment: after a clear)*. Keep `session.pulls` in main.js, with a 270x480 snapshot at each wipe plus `pct`. After the kill, clip.js plays a 12 s reel: snapshots with a % counter dropping (71 → 44 → 9 → **SILENCED**), then the kill clip. It's also a filmstrip PNG. This is the "it took us 7 pulls" story.
8. **Clear photo** *(moment: the kill)*. Add `world.cine({kind:'photo'})` after the kill: heroes `cheer()`, a low frame on the party before the molten, cracked bell, and a 1 s hold. `shareCard` uses that frame with name plates, pull count and date. FFXIV players post clear screenshots with the UI visible [12].
9. **Streamer mode** (`#streamer` or a setting). It hides the room code ("Copy invite" only) and uses big cast text. An OBS-friendly corner shows "Pull 14 · best 3.2% · wipes 13". A "music is CC0, safe to stream" badge goes in the menu, plus a WIPE #N stinger and an auto-saved clip per pull. Room peers beyond 4 already "watch the next round", so turn them into live **spectator seats** with emotes: viewers open the link and heckle in-engine. Twitch chat can't be reached.
10. **Earned cosmetics and titles**. Bell skins (verdigris for a Normal clear, gold for Savage, obsidian for a 7-day streak) come from a material tint in boss.js. Nametag titles ("Toll-Taker", "No-Fall") live in actors.js. Both are sent in lobby presence, so friends see them and ask, and they appear on the card.

## 2. 15-second trailer (capture: `?auto=solo&cls=striker&diff=normal&seed=trailer&autoplay=1`, Playwright `recordVideo` or clip.js; export 16:9 and 9:16)

| s | Shot |
|---|---|
| 0.0-1.5 | The Warden drops from the sky, low intro cine. Title slams on the impact. |
| 1.5-3.0 | Orange omen fills, all four dodge on the last frame. |
| 3.0-4.0 | Hammer tankbuster on the Guard, shield flash. |
| 4.0-5.5 | "Cracked Bronze" whiteout and phase card. |
| 5.5-6.5 | Skeleton portals, Striker trails. |
| 6.5-8.0 | **Wipe**: party flattened, "Warden at 3.2%". *Needs a manual run, since autoplay never wipes.* |
| 8.0-8.7 | R pressed, then a hard cut to "3, 2, 1". |
| 8.7-11.0 | Twelfth Toll: wide pull-back, strikes 10-11-12, Bronze Wall LB. |
| 11.0-12.5 | Core opens molten, LB burst. |
| 12.5-13.8 | Killing blow in slow-mo on the downbeat. |
| 13.8-15.0 | The share grid types out. "Free in your browser · bring 3 friends" and the link. |

## 3. First-impression funnel (target: fighting in under 15 s)

Today it takes about 30 s on a phone (r3_casual). Boot loads about 18 MB, the boss is hidden behind the menu cards, How to play is a wall of text, Start is below the fold, and online can show "Checking…" for up to 25 s (`ROOM_TIMEOUT`).

- **0-2 s:** Show the orbiting Warden plus one line ("A 3-minute raid boss. Learn it, wipe, go again"). Load models first, and stream the music after the first tap.
- **2-4 s:** One primary button, chosen by hash. `#raid-x` gives **Join Mara**, `#daily` gives **Fight today's Toll**, and the default is **Fight now** (Striker, "Recommended", last difficulty). Everything else is secondary.
- **4-9 s:** One tap leads to a 4.5 s countdown with the drop cine. No name and no class screen. Ask for a name only when they share or join.
- **~10 s:** First omen. On a first visit to Story, slow the game to 0.3x with "Get out of the orange!"
- After the first pull, results lead with **Pull again**, then the share and invite buttons.

## 4. Monetization (only off claude.ai)

Artifacts can't take payments, and payment flows are refused, so keep the claude.ai build free with a plain "Support the dev" link. If it ships on itch.io or Steam: **pay-what-you-want** (Vampire Survivors shows a cheap price drives trial [8]) plus a **supporter pack** of bell-skin recolours, hero palettes, the OST and a "Bellfounder" nametag title. Never power, never gacha. The title is about raid pulls, and loot-box pulls would betray it. Earned cosmetics stay earnable. A later paid second boss is fair. KayKit and Kenney assets are CC0; keep the game-icons CC BY credit.

## Sources
[1] https://techcrunch.com/?p=2256733 · https://www.buzzfeednews.com/article/stefficao/how-wordle-went-viral-strategy
[2] https://pcgamer.com/lethal-company-is-a-viral-hit-in-no-small-part-thanks-to-all-the-intense-shouting · https://www.windowscentral.com/gaming/pc-gaming/this-viral-lethal-company-clip-perfectly-illustrates-why-this-pc-game-is-blowing-up-right-now
[3] https://knowyourmeme.com/memes/subcultures/repo · https://discord.com/quests-success-stories/repo
[4] https://www.pcgamer.com/games/im-gonna-crash-out-new-climbing-game-peak-has-sold-1-million-copies-in-less-than-a-week-outperforming-its-developers-most-popular-game · https://comicbook.com/gaming/news/peak-game-success-explained
[5] https://gamesbeat.com/the-surprising-momentum-behind-io-games-like-agar-io/
[6] https://www.pushtotalk.gg/p/the-word-of-mouth-magic-behind-balatro · https://newsletter.gamediscover.co/p/how-balatro-hit-1-million-sales-in
[7] https://pcgamer.com/how-among-us-became-so-popular · https://www.cnbc.com/2020/10/14/how-among-us-became-a-mega-hit-thanks-to-amazon-twitch.html
[8] https://www.vice.com/en/article/how-vampire-survivors-went-from-obscurity-to-27000-people-playing-at-once
[9] https://discord.com/press-releases/discord-deepens-its-ability-to-drive-growth-for-games · https://a16z.com/discord-activities-social-gaming/
[10] https://developer.mozilla.org/en-US/docs/Web/API/MediaStream_Recording_API · https://developer.chrome.com/blog/capture-stream
[11] https://hacks.mozilla.org/2016/04/record-almost-everything-in-the-browser-with-mediarecorder/
[12] https://pcgamer.com/games/final-fantasy/a-blistering-photo-finish-final-fantasy-14-dawntrail-s-world-first-race-to-vanquish-its-arcadion-raid-had-just-20-21-seconds-between-1st-and-2nd-place
