# QA pass 2: Call It!
Shots: /home/claude/qa/pass2_shots/. Console: no errors (only SwiftShader GPU-stall warnings).

## MAJOR
1. **A failed send keeps the old draft.** The buster call went out late and got "Nothing to call yet" (c_sent0.png). `ru2` stayed in the draft, so the towers call became "Sefa run out, George cover · Spread" (c_draft1.png). Cause: `sendCall` returns on `!g` without clearing `this.draft`. Fix: tie the draft to a group and clear it when that group resolves or the send fails.
2. **No in-fight feedback on wrong or missed calls.** I called Spread on Towers on purpose. Bots stayed put and all 4 took 7-15 damage, but the screen only showed small damage numbers (c_after1.png). Fix: after each hit, show a 1.5 s chip at the deck ("WRONG: was Towers" or "UNCALLED") with a sting sound.
3. **"Flawless voice" when 4 of 5 attacks were not called.** Results showed "Called 1 of 5" next to "all 1 calls right" (m_results.png, ui.js:257). Fix: give it only when called == callable. Otherwise show "N attacks uncalled".
4. **Keys 1-4 mean A-D, but the floor has tower markers numbered 1-4** (c_draft1.png). Fix: label the tower spots I-IV, or print "1/A" on the waymarks.
5. **Unselected difficulty buttons are nearly unreadable** (dark text on dark, m_setup_savage.png). Fix: light text and a visible border.
6. **The portrait camera crops the arena.** West and east towers are cut off at the edges (t_m3.png). On mobile Caller, Up next covers the north towers (mc_0.png). Fix: fit the camera to the arena width in portrait and move Up next into the deck strip.

## MINOR
- Mobile CALL IT says "pick orders, then F" (mc_0.png). Use "tap to send" on touch.
- "All on" and "Run out" are mouse-only. Add Shift+1-4 and Alt+1-4.
- On Normal, bots ignore a wrong call half the time (`trust: 0.5`), but How to play says they follow "wrong or right". Change one of them to match.
- Bots hit 27-31 Perfects in a row and do 2-3x the human's damage. Have them miss 10-20% of beats.
- Waymark A sits under the boss bar and B under Up next (m_story_call.png).
- Mobile Team mode has no stick prompt. Add a faint ring.
- Polish: "1 calls", no placeholder in the name field, "enrage 4:00" looks like a second timer, tower tag overlaps a name tag.

## Works well
1. **Call deck.** The button reads the call back in plain words. Keys and clicks both register. Bots follow a wrong call into damage. Story fills in the right call.
2. **Team YOU banner.** "Pax calls · YOU! Take your tower" plus a "YOUR TOWER" floor tag reads clearly at 390 px. The AI Caller calls 2.7 s ahead.
3. **Rhythm strikes.** Grades are correct (Perfect, Good, and Off, which resets the combo). The results screen (awards, call stats, replay minimap) is clear.
