# Round 4: online co-op and netcode QA

**Build:** frozen qa_dist4 on :8836. **Room:** `tools/mock-room.js` injected as an init script, 3 pages in one Playwright context (BroadcastChannel needs one context). **Party:** Alpha (Ranger, host, owns bot Mira/Striker), Bravo (Guard), Charlie (Medic), Normal difficulty, all `&autoplay=1`. I ran 3 pulls: one natural run to about 125 s, one jump to 176 s through the Toll to a kill, and one LB-race test plus a forced Toll test. A second session covered quitting. To jump, I shifted `s.startAt` by the same amount on every client. There were no page errors. Logs and screenshots are in `/tmp/qa4_net/` (`log.txt`, `log2.txt`).
Line numbers are from live `src/` at 02:22. `game.js` was still being edited while I tested and its lines moved about 100 during the session, so function names are given too.

## What works (verified)
- **Lobby:** all 3 clients show the same list, class, ready pill and host pill. Only the host sees Start.
- **Start:** the schedule is the same on every client. Tank-buster retargeting is identical: P1 10 s goes to the Guard, P2 112/142/227 s go to Alpha. `maxBossHp` is the same (17238).
- **Boss HP:** clients differ by at most 0.9% (latency) and match when idle. The damage table and grade match.
- **Raise:** the remote Medic raised the host-owned bot through the `raise` event. **Weakness `weakUntil` (bf[5]) = 197.9 on all 3 clients.**
- **Bronze Wall from a non-host Guard:** the event's `ev.t` gave the same `wallUntil` = 204.62 everywhere. The Toll resolved at 198.0 to 198.2 on all clients, all 4 lived, and `coreOpen` became true on all 3. The kill gave **Bell silenced!** on all 3.
- **Next pull:** host Back to lobby, then Start, pulls the followers straight off the results screen (auto-join works).
- **Payload:** 453 B for the host (with bot), 225 B for a follower, at 15 Hz. That is fine.

## Issues, ranked

### BLOCKER
**1. A player who quits or disconnects soft-locks the fight for everyone else (verified).** In pull 2 Charlie quit. The Final Toll then killed Alpha, Bravo and the bot, but Charlie's frozen member stayed "alive" (`down 1101`) and `over` was still null 30 s after 240 s.
- Cause: `_readNet` (game.js:924) skips any peer whose `f` is not the seed, which is the case after Quit (main.js:198 sets `f:null`) or a disconnect. `_checkEnd` (game.js:860) needs `every(down)`. The enrage (game.js:864) only kills members the client owns.
- If the **host** leaves, the bots freeze the same way, because nobody owns them.
- **Fix:** in `_readNet`, track `lastSeen[i]` per member. After 3 s with no presence, or `f` not matching, mark the member `gone` and count them as down in `_checkEnd` and in the party HUD. Give orphaned bots to the next leader: the lowest `lob.j` among the remaining peers re-derives `ownsBots` / `owner`.

### MAJOR
**2. Mechanics that compare two players' positions give different results on each client (verified in debugLog diffs).** Each owner resolves `resolveMech` (`_resolve`, game.js:707) using *its own* stale or late copy of the other players' positions. It then damages only its own members. Examples from one pull:
- **Gathering Chime at 34 s:** the host saw a stack shared by 3 (40 each). Bravo's client saw it shared by 2 (60). Charlie's client saw "taken alone" (120), and Charlie died.
- **Hammer at 112 s:** the host saw "covered", so Alpha took 0. Bravo's client saw it as not covered, so the Guard also took 0. Nobody took the buster. The reverse case, where both take it, is just as possible.
- Towers, spread and in/out also differed.

Headless frame hitches make it worse. game.js:203 clamps the span to 0.5 s, so a slow client resolves mechanics up to 1.7 s late with *later* positions. A backgrounded tab does the same.
- **Fix:**
  1. Keep a short position history per member: own members locally, remote members from presence (`s` plus `ck`). Resolve at `m.t` with positions interpolated back to `m.t`.
  2. For shared-count mechanics (stack, towers, cover), have each owner publish a commit at `m.t`: `_ev({k:'at', mid, x, z, cover})`. Apply damage about 0.25 s later, once every live owner's commit has arrived (fall back to the stale position on timeout).

**3. Limit Break can be spent twice from one bar (verified).** With the gauge at 100, Alpha and Charlie both called `useLb` in the same window. Both returned true, `lu` = 1,0,1,0 and the gauge went to 0, and both effects played everywhere. The second LB takes the next 100 points of gauge, which is often the Toll's Bronze Wall. The `lbGauge()` check (game.js:450) only sees local state.
- **Fix:** when a remote `lb` event arrives within 0.6 s (by `ev.t`) of my own LB, the lower member index wins. The loser does `lu--` and plays a "Limit Break already used" toast. Better still, delay `_lbEffect` for 0.3 s so the loser never shows the effect.

**4. `enrageAt` desyncs between clients (verified).** In pull 1 the host had `enrageAt` = 220 while both followers had 240. A skeleton "reached the bell" on the host before the followers' kill damage (`ad`) arrived. Only the host's members took the add hit and only they got the earlier Final Toll. The code is in `_addsUpdate`, game.js:811 (`enrageAt = Math.max(...)`), and is still decided per client.
- **Fix:** let the host decide arrivals. The host emits `_ev(hostIdx,{k:'ring', id})`. Followers apply `enrageAt` and the ring damage to their own members when that event arrives. Followers only hide the add.

**5. The results screen tells each player a different story (verified).**
- "What killed us" was *Toll Sweep* for Alpha, *the Warden's swat* for Bravo and *Gathering Chime taken alone* for Charlie.
- Nemesis, "What hurt most", "Last words" and "First fall" also differed.
- `deathLog` / `hurtLog` / `lastHitBy` are only written for owned members (game.js:755, 771). `ui.fightOver` (ui.js:294) reads them.
- This is the moment the party talks about the wipe, and each player sees a different cause.
- **Fix:** emit `_ev(i,{k:'die', why, kind})` on death and pack a per-member `hurt` map, or the top 3 reasons, in `st`. Build `deathLog` / `hurtLog` from all members.

**6. The clear time is wrong and differs per player. Solo and the Daily Toll are affected too.** "cleared in 3:28 / 3:37 / 3:35" for the same kill.
- The results screen reads `g.t` when it *appears*: `_end` (game.js:875) waits 4.2 s on a win (2.4 s on a wipe) before showing results, and `t` keeps running.
- Readers of `g.t`: ui.js:290 and 312 ("Cleared at", the grade's speed bonus), main.js:146 (Share text) and main.js:247 (the Daily log `t`).
- **Fix:** set `this.endT = this.t` in `_end` and use `endT` in all of those places.

**7. Clock sync may be wrong on the real room (risk; I could only test the mock).** `Net._clock` (net.js:76-80) computes the offset as `updatedAt - ck` and ignores my own peer. That is only my clock if `updatedAt` is stamped by the receiver, as the mock does. If the real room stamps `updatedAt` on the server, a follower's `startAt` is off by (server − my clock). Even on the mock, the `startAt` spread was 651 ms on one machine under load, which also feeds issue 2.
- **Fix:** offset = `(L.updatedAt − L.ck) − (me.updatedAt − me.ck)`, taking the minimum over samples. Keep re-sampling during the 5.5 s countdown and slew `startAt`. Also publish the leader's fight `t` so drift can be measured.

**8. No "one more pull" loop online.** `pull` / `best` are never set online, so the results always say "pull 1" and "First pull" (main.js `startOnline`). Retry and R are disabled (ui.js:338, main.js:204). Followers wait for the host to go Back to lobby and press Start. The host can start without checking ready (main.js `bStart`), and the ready flags carry over from the last pull.

### MINOR
9. **`coreOpen` on a full Toll wipe.** `_afterToll12` (game.js:661) checks `every(down)` right after applying damage to owned members only. Remote members still look alive, so a full party wipe online plays "You... endured the Twelfth? BURN" with the whiteout and then the wipe. **Fix:** decide 0.5 s later from the published states.
10. **Bronze Wall pressed in the last ~0.2 s before the Toll lands.** Remote owners have not received the event yet, so they apply full damage while the Guard's client shows everyone safe. **Fix:** owners delay applying toll12 damage by 0.3 s and count `lb` events with `ev.t ≤ m.t`.
11. **Swat target chosen per client from stale positions** (`_bossAuto`, game.js:782). A swat can land on 0 or 2 players. **Fix:** the host picks the target and sends it as an event.
12. **`vuln` is not packed** (`_pack` bf, game.js:903). Remote party chips never show VULN (ui.js:208). **Fix:** append `R(b.vuln)` as bf[6].
13. **`patch.ov` is published but never read** (game.js:911). Use it to adopt a peer's end state after a 2 s grace, which also covers victory/wipe races.
14. **Host is chosen by each client's own `Date.now()`** (`lob.j`). Clock skew can make a later joiner the host. A player who quit cannot rejoin a running fight. Bot "barks" and quips are local, which is fine.

## 3 ideas to make co-op feel amazing
1. **Invite link plus a pull-again vote.** "Copy invite" should give `?room=CODE` and auto-join (`bCopyCode`, main.js:294, copies only the code). On results, each player presses R and sees "3/4 want another pull". The host auto-starts when everyone is in, or after a 5 s countdown, keeping classes. The host sends `pull` and the party's best % in `go`, so the group shares "the hour has turned back 7 times".
2. **A shared post-mortem.** One "What killed us" card for the whole party (fix 5), with names. A synced replay scrubber where any player can scrub and everyone sees it. A one-tap "my bad" button that shows on the card. Wipes become a laugh, not an argument.
3. **Party Daily Toll plus pings.** Friends run today's seed together and get a group share card ("Pull 4, 3:41, nobody fell to the Twelfth"). Add a 4-way ping wheel: "Stack on me", "Wall up!", "Raise me", "Sorry!". It sends one `_ev` and draws a world marker with a chime, which gives raid-style call-outs with no voice chat.

Server on :8836 and all browsers have been stopped.
