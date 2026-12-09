# One More Pull: creative direction

This draws on two research reports (`research_fun.md`, `research_ffxiv.md`) and five QA personas. The personas are a game-feel critic, George the FFXIV tank, a Savage raider, casual friends, and a UI specialist (`r3_*.md`).

## What we learned (the understanding)

1. **The fun is the pull loop, not the boss.** The best moments are a wipe that teaches you something, an instant re-pull, and a slightly better attempt. Anything between "Wipe" and the next "3, 2, 1" is friction. *(research_fun 1, 5; casual: "six attempts in 20 minutes")*
2. **A raid fight is a script with a climax.** FFXIV teaches mechanics one at a time, combines them, twists them, then stages a moment everyone remembers: an arena transformation or a fake enrage the party survives with a Limit Break. Our fight had a phase change and a wall, and nothing in between to remember. *(research_ffxiv top 3; George: "phase 2 has no new mechanics")*
3. **Fairness is the contract.** A raider forgives dying to their own mistake. They quit when a hitbox is bigger than its omen, when doing the mechanic right still punishes you, or when the UI hides the cast. *(raider: Vulnerability on correct stacks, the Toll Sweep hitbox; UI: the phone cast bar sat under the party list)*
4. **Each role needs a job that only it can do.** The Guard was just "hold Space". A tank needs tankbusters aimed at them, swats only they can absorb, and a party-saving button at the climax. *(George)*
5. **Feedback has to land with the blow.** Numbers and crunch fired on the key press, 0.3 s before the axe connected. Hit-stop, shake and sound must sit on the impact frame. *(feel)*
6. **Explain deaths in plain words.** "Belfry Pillars (1 empty)" means nothing to a newcomer. "Each pillar needs one player standing in it" teaches. *(casual)*
7. **The camera is a storyteller.** A fixed top-down camera turns the drop, the Limit Breaks and the kill into flat moments. *(feel: the five chill moments)*

## Pillars

- **One more pull.** Under 3 s from wipe to the next countdown. The results screen leads with "Pull again", your progress against your best pull, and what killed you.
- **Read, react, survive together.** Every hit has an honest omen, a sound, a name and a countdown. Mistakes cost the mistaker (Vulnerability), never the party for doing it right.
- **Every role is a hero once per pull.** The Guard eats the busters and casts Bronze Wall into the Twelfth Toll. The Medic raises and wards. The damage dealers burn the open core.
- **Spectacle on the beat.** Moments are staged: a camera move, a whiteout, a voice line and a hit-stop, in that order, landing on the impact.
- **Chunky, faceted, brass-lit, no hairlines.** That is the art direction for every new asset and UI frame.

## The fight, as it is now scripted

| Time | Beat | What it teaches |
|---|---|---|
| -4 s | The Warden drops from the sky, with a low camera looking up | Scale and threat |
| 0:10-1:20 | Phase 1: one mechanic at a time; Hammers aimed at the Guard (tankbusters) | The vocabulary |
| 1:24 | Cracked Bronze: phase 2, with a push-in camera and the card after the whiteout | Things are serious now |
| 1:32-3:10 | Two mechanics at once; Hammers now hit damage dealers, so the Guard must Cover | Combining |
| 3:09 | **The Twelfth Toll:** a 9 s cast with twelve counted strikes, the camera pulls wide, and a party-wide hit that kills an unmitigated party | The climax and a mitigation check |
| 3:18 | **The core is open:** a whiteout, the bell turns molten, and +50% damage taken | The burn |
| 4:00 | Final Toll (hard enrage) | The clock |

## Ranked roadmap

**Done this round:**
1. Omens no longer redraw after the kill.
2. Vulnerability is applied only for failed mechanics.
3. The Toll Sweep hitbox now matches its omen.
4. The Twelfth Toll climax and the core burn are in. Bots save the Limit Break and Ward/Rally for the toll.
5. Tank identity: tankbusters target the Guard, and swats punish anyone else standing in front.
6. Own hits land on impact. There is a 0.45 s ability queue.
7. Difficulty retune (HP, damage, Savage cast times). Raises leave Weakness.
8. Bots walk over to revive, and the Medic moves into Raise range.
9. Cinematic camera shots for the drop, phase 2, Limit Breaks, the toll and the kill.
10. The Warden reacts: about 20 quips, and a voice on the key lines.
11. HUD:
    - death recap with plain-language advice
    - a strip showing upcoming mechanics (Story/Normal)
    - a 3-segment Limit Break bar with chimes
    - role badges and status chips (DOWN/VULN/WEAK/WARD)
    - the phone cast bar fixed
    - toasts moved and de-duplicated
12. Results:
    - "Pull again" first, and R re-pulls
    - progress bar against your best pull
    - a "what killed us" card
    - a grade reveal; wipes show progress instead of a scolding "D"
13. Sound: no more sci-fi lasers or "mission failed" announcer; menu sounds added.

**Next, in order:**
1. **Phrase-locked music.** Bring the beat-locked score back, or retime the tracks so resolves land on downbeats (feel, George).
2. **Daily Toll seed and share card with emoji.** This gives people a reason to come back tomorrow (casual, research_fun 4).
3. **Join link and zero-name join** for "raid with friends" (casual).
4. **Character picker on 3D pedestals** with signature clips (UI section 3).
5. **Story as a tutorial** that slows each mechanic the first time it appears (casual).
6. **"Inside the Bell" arena transformation** between phases 2 and 3 (research_ffxiv).
7. **Auto clip on wipes and clears** (vertical, 10 s) (research_fun 6).
8. **Mechanic icons** on the cast bar, the next-up strip and the head markers (UI 3).
9. **Accessibility options:** shake, flashes, text size and colour-blind omens (UI 17).
10. **Savage remix:** new twists such as delayed peals, tethers and gaze (research_ffxiv list).
