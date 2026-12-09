# What makes One More Pull fun: research digest

Scope: game feel, motivation, co-op, short-session and browser play, and boss design. Each principle gives its source and one concrete change for the Bell Warden fight (120 BPM, 4:00 enrage, GCD 1.5 s, roll 0.32 s / 3 s CD, retry countdown 4.5 s, no hitstop or ability queue at the moment).

## A. Game feel

1. **Feel is real-time control, a simulated space, and polish. The game has to answer inside one correction cycle, under ~100 ms.** Source: Swink, *Game Feel*, via [Liz England's review](https://lizengland.com/blog/review-game-feel-by-steve-swink/).
   *Apply:* start the skill animation, sound and slot flash on the keydown frame, not the next 60 Hz sim tick, so press-to-pixel stays under 50 ms.

2. **Juice means maximum output for minimum input.** Source: Jonasson & Purho, ["Juice It or Lose It", GDC 2012](https://gdcvault.com/play/1016487/Juice-It-or-Lose).
   *Apply:* every weaponskill hit gets four layers: a bell "dong" pitched ±2 semitones at random, a 70 ms emissive flash on the bronze, a damage number that scales from 1.4 to 1.0 in 120 ms, and a 2 cm boss recoil away from the attacker.

3. **Shake toward a direction, and keep the results on screen.** Nijman shakes the screen against the line of fire and leaves debris and smoke behind. Source: [Vlambeer "Art of Screenshake" write-up](https://gamedeveloper.com/design/vlambeer-co-founder-shares-advice-on-building-better-action-games).
   *Apply:* the bell gets visible cracks at 75/50/25% HP that stay. AoE scorch decals last 15 s, so the arena records the fight.

4. **Hitstop sells weight and should scale with the hit.** Sakurai raised Ryu's hitstop to match Street Fighter. Source: [Sakurai on hitstop](https://sourcegaming.info/2015/11/11/thoughts-on-hitstop-sakurais-famitsu-column-vol-490-1/), [SmashWiki hitlag](https://ssbwiki.com/Hitlag).
   *Apply:* no hitstop on autos, 40 ms on crits, 100 ms when a tankbuster lands on the Guard or a Limit Break hits, and 180 ms plus 0.3× slow motion for 0.8 s on the phase-2 shatter and the kill. **Freeze only the render side (animation mixer and particle time).** The fight clock and music must keep running, because every client runs the same seeded clock.

5. **Forgiveness is hidden help: coyote time, input buffering, corner correction.** Source: [Maddy Thorson, "Celeste & Forgiveness"](https://maddymakesgames.com/articles/celeste_and_forgiveness/).
   *Apply:* give AoE hit tests a 0.3 m grace inside the drawn edge, so a player on the line survives. Buffer a roll pressed up to 150 ms before the roll cooldown ends.

6. **A queue window and cancels make the game feel crisp.** WoW's default SpellQueueWindow is 400 ms. Source: [Maxroll on the spell queue](https://maxroll.gg/wow/resources/spell-queue-window), [Eric Williams on cancels](https://www.gamedeveloper.com/game-platforms/combat-canceled-i-god-of-war-i-action-game-design).
   *Apply:* a GCD skill pressed in the last 400 ms of the GCD fires on the GCD's end frame. Right now it is rejected (`game.js:223`). A roll cancels any animation lock, including the 0.6 s Use_Item lock.

## B. Motivation, flow and learning

7. **Fun is learning patterns, and boredom starts when nothing is left to learn.** Source: Koster, [*A Theory of Fun*](https://www.gamedeveloper.com/design/raph-koster-s-theory-of-fun-ten-years-on).
   *Apply:* keep the attack order fixed per difficulty, which is already true. Once a player clears Normal, Savage should add 2 new mechanics, not only bigger numbers.

8. **Flow needs clear goals, immediate feedback, and a challenge that fits the player's skill.** Chen argues players should pick their own challenge level. Source: [Chen, "Flow in Games" (CACM)](https://cacmb4.acm.org/magazines/2007/4/5692-flow-in-games-and-everything-else/fulltext).
   *Apply:* the boss HP bar shows a ghost tick at the party's best %. Pulling past it plays a short chime and shows "NEW BEST". The goal is always visible.

9. **Games pull people in by meeting needs for competence, autonomy and relatedness.** Source: [Ryan, Rigby & Przybylski 2006](https://link.springer.com/content/pdf/10.1007%2Fs11031-006-9051-8.pdf).
   *Apply:* competence comes from the best-% curve across pulls. Autonomy comes from a lobby where players place waymarks and pick tower spots. Relatedness comes from covers, revives and "Saved by Mira" callouts.

10. **Penalty breeds frustration, so cut the penalty, not the challenge. Respawn almost instantly.** Source: [McMillen, "Why so hard?"](https://www.gamedeveloper.com/game-platforms/-i-super-meat-boy-i-s-mcmillen-explains-why-so-hard-).
   *Apply:* allow 3 s or less from wipe to the next countdown. The wipe card shows for 1.5 s, R or tap starts the next pull, and the 4.5 s countdown drops to 3 s from pull 2 onward.

11. **Reward persistence.** Super Meat Boy replays every attempt at once on a clear. Source: same McMillen piece.
   *Apply:* on a clear, show a 4 s montage that plots each pull's boss % and ends on "Cleared on pull 14". That line also goes on the share card.

12. **Show how close you got.** Cuphead replaces a boss health bar with a progress bar on the death screen. Source: [DualShockers on Cuphead's bosses](https://www.dualshockers.com/cuphead-vs-elden-ring-boss-fights/).
   *Apply:* the wipe card shows a 0:00–4:00 timeline strip with mechanic icons, a skull where the party died, and a gold tick at the best pull.

13. **Every run should count, and death should move the story on.** Hades' God Mode starts at 20% damage resistance and adds 2% per death. Source: [Kasavin on "every run counts"](https://www.tomsguide.com/features/hades-exclusive-interview-supergiant), [Inverse on God Mode](https://inverse.com/gaming/hades-god-mode-interview).
   *Apply:* write about 40 Warden lines keyed to pull number and cause of wipe, for example "The towers again, little bells?" and, on pull 10, "You return... I am almost fond of you." Story mode gets a "Bell's Mercy" bonus of +3% mitigation per wipe, capped at 30%.

14. **Difficulty serves a sense of accomplishment.** Source: [Miyazaki, Game Informer 2009](https://gameinformer.com/games/demons_souls/b/ps3/archive/2009/11/05/feature-demon-s-souls-director-discusses-difficulty-sequels-and-more.aspx).
   *Apply:* make the kill the biggest moment in the game: 0.3× slow motion, the bell shatters into physics shards, the score cuts to silence for one beat, then the victory sting plays.

## C. Co-op and social play

15. **Make cooperation the only winning strategy, and let helpless players be saved.** Booth: "Players really enjoy helping each other." Source: [Booth, "Replayable Cooperative Game Design: Left 4 Dead", GDC 2009](https://cdn.fastly.steamstatic.com/apps/valve/2009/GDC2009_ReplayableCooperativeGameDesign_Left4Dead.pdf).
   *Apply:* a downed player bleeds out over 10 s with a pulsing beacon, and anyone can revive in 2 s. The reviver gets a gold flash, and the save is logged for the results screen.

16. **Build dramatic anticipation: X signals that Y arrives shortly, with distinctive music.** Source: Booth GDC 2009 (same deck).
   *Apply:* give each mechanic a 1-bar leitmotif played the bar before its cast, such as a low brass fall for Sweep or a chime cluster for towers. Veterans should be able to call mechanics by ear.

17. **Automatic barks keep a team aware and friendly.** L4D examples: "Behind you!" and "Thanks for that". Source: Booth GDC 2009.
   *Apply:* bots and heroes say short text and voice barks such as "Tower's mine!", "Covering you!" and "Thanks, Medic!", at most one every 6 s per character.

18. **A ritual gesture must carry no gameplay reward.** Pedersen: "If there is any gameplay gain connected to the action of saluting, it loses its value as a way of communication." Source: [Ghost Ship, "A Song of Rock and Stone"](https://devtrackers.gg/deep-rock-galactic/p/43cb6d0d-a-song-of-rock-and-stone).
   *Apply:* bind a "RING!" salute to V. The hero raises a weapon and a small bell chimes. It works mid-fight, on the wipe card and in the lobby, and gives no buff.

19. **Never tell players that one of them is better than another.** Source: [Akopyan in PC Gamer](https://www.pcgamer.com/meet-one-of-the-last-positive-communities-left-in-gaming).
   *Apply:* lead the results with team stats. Every player gets exactly one award, kept affectionate ("Floor inspector" is fine). The damage table goes behind a "Details" tab.

20. **Simple controls, chaos that forces talk, "all in it together even if you're shouting".** Source: [Ghost Town Games interview](https://godisageek.com/2016/08/overcooked-interview-phil-duncan/).
   *Apply:* keep each kit at 5 buttons or fewer. In phase 2, pair two mechanics that need a spoken split, for example "Stack on Juno while the Guard takes the buster away".

21. **Funny failure you can clip spreads the game.** Proximity voice made Lethal Company, REPO and Peak spread on streams. Source: [Aftermath on Peak and streamers](https://aftermath.site/peak-multiplayer-streamers.md), [Yahoo/PC Gamer on Lethal Company](https://www.yahoo.com/tech/lethal-company-viral-hit-no-140028148.html).
   *Apply:* keep a rolling 10 s `canvas.captureStream()` + `MediaRecorder` buffer. On a wipe or clear, offer "Save clip" as a 9:16 WebM with the boss's taunt burned in as a subtitle.

## D. Short sessions and the browser

22. **Remove friction: a room code, no install, easy rejoin.** Source: [Built In on the Jackbox principles](https://builtin.com/articles/jackbox-games-design-party-pack), [GamesBeat on .io games](https://gamesbeat.com/?p=134941).
   *Apply:* an invite URL carries the code (`#room=BELL7`). Joining takes 2 clicks, a name is generated automatically ("Brass Otter"), and late joiners slot into the next pull in place of a bot.

23. **A shared daily puzzle plus a spoiler-free share grid makes a common story.** Source: [Wardle in TechCrunch](https://techcrunch.com/2022/01/12/josh-wardle-interview-wordle/embed/).
   *Apply:* run a "Daily Toll": one seed worldwide, with a copyable text block: `One More Pull #214 🔔 cleared pull 3 · 2:41` followed by one emoji per mechanic (🟩 clean, 🟨 hit, 🟥 death).

24. **One ranked attempt on a shared seed raises the stakes and starts conversation.** Source: [The understated genius of the Spelunky Daily Challenge](https://gamedeveloper.com/design/the-understated-genius-of-the-i-spelunky-i-daily-challenge).
   *Apply:* only the first pull of the Daily Toll is ranked, with a friends leaderboard on boss % and time. Practice pulls are unlimited.

## E. Boss design and music

25. **Readability makes a fight fair: consistent visual language, many channels, enough lead time.** Source: [Designing for difficulty: readability in ARPGs](https://www.gamedeveloper.com/game-platforms/designing-for-difficulty-readability-in-arpgs), [Enemy attacks and telegraphing](https://gamedeveloper.com/design/enemy-attacks-and-telegraphing).
   *Apply:* give each mechanic its own wind-up pose, bell tone and spoken word ("SWEEP", "GATHER", "SCATTER"). Fix the colour code: orange means avoid, blue means share, a red ring means you. Every cast lasts exactly 2 bars (4 s) at 120 BPM.

26. **When the whole game syncs to the score, combat feels like a performance. Escalate the music as the player wins.** Hi-Fi Rush synced everything to the soundtrack. In Metal Gear Rising, vocals enter as the fight turns. Source: [Johanas on Hi-Fi Rush](https://malaysia.news.yahoo.com/making-hi-fi-rush-director-124920492.html), [Christopherson in GamesBeat](https://gamesbeat.com/the-peculiar-origin-of-metal-gear-rising-revengeances-heavy-metal-sound-interview/).
   *Apply:* add a choir layer below 10% boss HP. The bell sways on the beat, and resolves always land on beat 1 of a bar.

27. **Make the beat a bonus, not a gate. Requiring accuracy is frustrating.** Source: [Ryan Clark's design deep dive on NecroDancer](https://gamedeveloper.com/audio/game-design-deep-dive-finding-the-beat-in-i-crypt-of-the-necrodancer-i-).
   *Apply:* a weaponskill pressed within ±80 ms of a beat gets +10% damage and a "ring" flash. Off-beat presses are never punished.

## The 12 highest-leverage changes (ranked)

1. **Instant retry loop** (#10): wipe card for 1.5 s, R to re-pull, 3 s countdown, and a "Pull again" vote online, where retry is hidden today.
2. **Weight pass** (#2, #4): render-only hitstop at 40/100/180 ms, a 4-layer hit response, and a kill in slow motion.
3. **Distinct telegraphs per mechanic** (#25, #16): unique pose, tone, spoken word and 1-bar leitmotif, so players can learn the timeline by eye and by ear.
4. **Daily Toll with an emoji share text** (#23, #24): a fixed daily seed, a ranked first pull and a friends board. This is the main loop that brings players back.
5. **Wipe card that teaches** (#12): a timeline strip with skull and best tick, plus "Killed by Sweep: you stood N at 0:42".
6. **Auto clip capture** (#21): the last 10 s as a 9:16 WebM with taunt subtitles, so streamers get material.
7. **Invite link and zero-name join** (#22), with late join into the next pull.
8. **Input forgiveness** (#5, #6): a 400 ms ability queue, a 150 ms roll buffer, roll cancels any lock, and a 0.3 m AoE edge grace.
9. **Reactive Warden voice** (#13): about 40 lines keyed to pull count and cause of wipe, plus the kill line.
10. **Persistence payoff** (#11): a pull-history montage and a "Cleared on pull N" card.
11. **Social glue** (#17, #18, #19): the V salute, auto barks, one award per player, and damage moved behind a tab.
12. **Mastery cosmetics as the paid layer:** first clear unlocks a bronze weapon trail, a Savage clear unlocks the "Bellbreaker" title and a cracked-bell crown, and a $3–5 supporter pack adds hero skins. None of it affects power.

## What to avoid

- Hitstop or slow motion that touches the fight clock. It desyncs peers and breaks the beat.
- Random shake that ignores direction (#3), and shake during telegraph reading windows.
- Telegraphs that differ in timing for the same mechanic, or a fake-out in Normal. Keep deception for Savage only, and make it a misreading of a clear tell, never an ambiguous one.
- One-shots that the first mechanic deals before the player has learned anything.
- Long pre-pull screens. Each step between a wipe and the next pull costs retries.
- Sign-up or account walls, or a required name, before the first pull.
- DPS rankings or blame shown to strangers by default.
- Pay-for-power, timers or energy systems. Cosmetics and supporter packs only.
- A beat gate that punishes off-beat play.
- Downed players with nothing to do. Give them a spectator camera, emotes and pings.
