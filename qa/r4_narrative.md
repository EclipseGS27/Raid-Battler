# R4 Narrative: the Bell, the Hour, the Loop

Everything here is ready to paste. Keys line up with the existing `BOSS_LINES` and `QUIPS` hooks in `src/game/game.js` where those exist. New keys need a one-line trigger each.

## 1. Premise

**Lore.** The free city of Vael cast one great bell, **Concordia**, to keep its hours, and bound a guardian into its bronze so it would never fall silent. Vael fell anyway, at the stroke of twelve, while its ringers climbed the tower and rang for help that never came. Concordia refused to let that hour end. Now the Bell Warden holds Vael's last hour and rings it over and over. Its fists are torn from the belfry stones, and the ringers' bones still answer its call. Anyone who hears the toll is caught in the hour too. Each time you fall, the bell rings the hour back and you wake on the belfry stairs, and only you remember. So a wipe is a rewind and each pull is the same hour, played again a little better. If you survive the Twelfth Toll, the stroke that ended Vael, the hour finally breaks open. Silence the bell before the Final Toll resets everything.

**Title tagline (2 lines):**
> Every wipe, the bell rings the hour back.
> Every pull, you remember a little more.

**Intro card (before the very first pull, 3 lines):**
> Vael fell at the twelfth stroke. Its bell would not let the hour end.
> Fall here, and the bell rings you back to the stairs. Only you remember.
> Climb. Learn the hour. Silence the bell before it strikes twelve.

Small diegetic touches to go with it:
- Wipe results title: `Wipe` becomes **"The hour turns back"**. Clear title: **"The hour ends"**.
- Pull subtitle: `pull 7` becomes `pull 7 · the hour has turned back 6 times`.
- Start button: **"Climb the belfry"**.

## 2. The Warden's script

`// V` marks the ~10 voiced lines. The rest are text-only boss lines with the existing no-repeat picker.

```js
const BOSS_LINES = {
  intro:        'Another hour. Another choir. Climb, little bells.',        // V (first pull ever)
  pull:         'Little bells. Let us see how long you ring.',             // V
  pullN: {      // pick by wipe count (highest key <= wipes)
    1:  'Back on the stairs? Good. The hour is young again.',
    3:  'I know your footsteps now. Do you know mine?',
    6:  'Again. Again. You are becoming part of the hour.',
    10: 'Ten hours. My ringers lasted longer. Barely.',
    20: 'Twenty times I have rung you back. I could do this forever.',
    40: 'Stay. Stay forever. Vael needs a new choir.',
  },
  cast: {       // FFXIV-style named-attack shouts at cast start
    cleave:  'CLAPPER SWEEP!',
    rev:     'BACKSWING!',
    out:     'Kneel to BRONZE!',            // Bronze Slam
    in:      'Hear my EDGE!',               // Edge Peal
    spread:  'Scatter, little notes. DISCORD!',
    stack:   'Huddle together. CONCORD!',
    towers:  'Hold up my belfry... if you can.',
    buster:  'STONEFIST!',
    adds:    'Ringers! To your ropes!',
  },
  shatter:      'Cracked... but not SILENCED!',                            // V (phase 2)
  toll12:       'Hear me count your hours. ALL TWELVE.',                  // V
  tolls: [      // one per stroke, shown under the big numeral
    'One. The gates fell.',
    'Two. The market burned.',
    'Three. The bridge gave way.',
    'Four. The wells ran dark.',
    'Five. The watch broke.',
    'Six. The lamps went out.',
    'Seven. The doors were barred.',
    'Eight. My ringers climbed to me.',
    'Nine. They rang for help.',
    'TEN. None came.',
    'ELEVEN. They rang until their hands bled.',
    'TWELVE. And I kept them. FOREVER.',
  ],
  toll12Survived: 'You... endured the Twelfth? Then BURN with me!',        // V
  toll12Wiped:  'And so the hour ends. And so it begins.',
  coreOpen:     'You see my heart? Then it will be the last thing you see!',
  enrage:       'The hour is come. FINAL TOLL!',                           // V (25 s)
  finalToll:    'Back to the stairs. Back to the beginning.',
  victory:      'The hour... passes... Vael... may... sleep...',          // V
  wipe:         'Silence. And then, again.',                              // V
  firstClear:   'No one has ever... heard thirteen...',                    // V (first clear ever, replaces victory)
  lb: {
    guard:   'A wall? I have broken walls. I broke Vael.',
    medic:   'Who sings the dawn in MY hour?!',
    striker: 'What... was THAT?',
    ranger:  'You shoot at the hour itself?!',
  },
  savage: {
    pull:    'You chose the hard hour. I have tuned myself for you.',     // V (Savage pull)
    rev:     'Listen closer. I swing BACK.',
    toll12:  'Twelve, as always. But now each one is HEAVIER.',
    victory: 'Perfect pitch... At last... someone... in tune...',
  },
};

const QUIPS = {
  death: ['One less voice in the choir.', 'Ring... and fall silent.',
          'Did you not hear me coming?', 'The floor remembers you.', 'Off the beat, little bell.'],
  deathBy: {
    guard:   ['Your shield rings nicely. Rang.', 'The wall falls. As walls do.'],
    medic:   ['Who mends the mender? No one.', 'Your little songs end here.'],
    striker: ['So eager to touch the bronze.', 'Close enough to hear me. Too close.'],
    ranger:  ['Distance does not muffle me.', 'Every corner of my belfry is mine.'],
  },
  clean: ['Hm. You listened.', 'In tune. For now.', 'Clever little bells.', 'You remembered that one.'],
  hp75:  ['You scratch the bronze. Nothing more.'],
  hp50:  ['Half my voice... and still I ring!'],
  hp25:  ['No... I will NOT be silenced!'],
  hp10:  ['The hour... cannot... end!'],
  raise: ['Back again? Then fall again.', 'The dead do not stay quiet here.', 'I rang you back. Not her.'],
  firstPull: ['A new choir. How brief.'],
  manyPulls: ['You again. I know your steps by now.', 'How many times must I silence you?'],
};
const VOICED = ['intro', 'pull', 'shatter', 'toll12', 'toll12Survived', 'enrage', 'victory', 'wipe', 'firstClear', 'savage.pull'];
```

Notes:
- The toll lines tell Vael's fall across the 12 strikes. Line 12 reveals the twist that the Ringers *are* the bellringers, which pays off after a few pulls. Show each toll line small under the numeral, and keep the numeral as the hero.
- Use `cast` only when `diff !== 'story'` or the mechanic is new to the player. On Story, keep the plain teaching text in the cast bar.

## 3. Hero barks (bots, text-only)

Show them in a speech bubble over the name tag. Limit: at most one bark every 6 s across the whole party, 40% chance per trigger. Death and LB barks skip both limits.

```js
const BARKS = {
  guard: {
    pull:  ['On me. I have the bell.', 'Eyes on the cast bar. Go.', 'Same hour, better us.'],
    clean: ['Textbook.', 'Held.', 'That one is learned.'],
    death: ['Shield... down...', 'Sorry. Too slow.', 'Hold without me!'],
    raised:['Back on the bell.', 'I have it. Again.', 'Thanks. Never again.'],
    lb:    ['BRONZE WALL! Behind me!', 'Nothing gets through!', 'Twelve strikes? Bring them!'],
  },
  medic: {
    pull:  ['Wards up when it counts.', 'Stay out of the red, please.', 'I remember this hour.'],
    clean: ['Barely a scratch.', 'Healthy and happy.', 'Lovely spacing.'],
    death: ['Who heals the healer...', 'Raise me, someone!', 'My fault. Learned.'],
    raised:['Okay. Okay. Healing.', 'Never doing that again.', 'Back. Topping you off.'],
    lb:    ['DAWN CHORUS! Up, all of you!', 'Not on my watch!', 'Everyone up! Now!'],
  },
  striker: {
    pull:  ['Let\'s crack it.', 'I go in first.', 'One more. Last one. Probably.'],
    clean: ['Easy.', 'Too slow, bell.', 'Did not even flinch.'],
    death: ['Worth it!', 'Got greedy.', 'Next pull I dodge that.'],
    raised:['Round two!', 'Where was I? Hitting.', 'Missed me? I missed it.'],
    lb:    ['BELLBREAKER!', 'Ring THIS!', 'Crack, you bronze pot!'],
  },
  ranger: {
    pull:  ['Got the ringers.', 'Arrows ready.', 'Watching the floor for you.'],
    clean: ['Clean.', 'Called it.', 'Right where I said.'],
    death: ['Out of range? Apparently not.', 'Should have moved.', 'Tag me in later.'],
    raised:['Thanks. Lining up.', 'Back on the trigger.', 'Better angle now.'],
    lb:    ['CLOCKSTOPPER!', 'Stop the hour!', 'Bullseye on bronze!'],
  },
};
```

## 4. Renaming pass

The goal is FFXIV-style flavour without losing the plain teaching text. Keep the "How to play" tip next to every new name.

| Now | Proposed | Why |
|---|---|---|
| Toll Sweep | **Clapper Sweep** | The clapper is the bell's tongue, so the name shows what is swinging. |
| Reversed Sweep | **Backswing** | Short and readable, and it fits the blue omen ("hits the OTHER half"). |
| Bronze Slam / Edge Peal | keep | Clear. The shouts carry the flavour. |
| Scattering Peal | **Discord** | Pairs with the stack. It is the bell's name inverted. |
| Gathering Chime | **Concord** | Stack = harmony, and Concordia's own name. A great reveal. |
| Belfry Pillars | keep (tip: "one player per pillar") | Already evocative. |
| Hammer Strike | **Stonefist** | The boss *has* stone fists. That beats hammers that don't exist. |
| Summon Ringers | **Call to the Ropes** | Sets up the toll-12 reveal. |
| Cracked Bronze / Twelfth Toll / Final Toll | keep | Already strong. |

**Phase cards (the canonical hours):**
- Phase 1: **"Matins"**, "The first hour. One attack at a time."
- Phase 2: **"Vespers"**, "Two attacks at once." It replaces "Phase 2".
- The Twelfth Toll stays, subtitled **"Midnight: survive it together"**.
- Core open: **"The Molten Hour"**, "+50% damage taken. BURN IT!"
- Final Toll: subtitled **"The hour resets"**.

**Limit Breaks:**
- Guard: **Bronze Wall** (keep). It is the toll-save name, and the "BRONZE WALL NOW!" prompt already uses it.
- Medic: **Dawn Chorus** (was Pulse of Life). Dawn is when the hour ends, so this reinforces the loop.
- Striker: **Bellbreaker** (keep).
- Ranger: **Clockstopper** (new). Each DPS gets its own name.

**Result awards:**

| Now | Proposed |
|---|---|
| Bell ringer (most damage) | **Bronze Breaker** |
| Lifeline | keep |
| Floor inspector | keep (it's funny) |
| Hug the bell | keep |
| Immovable | **The Belfry Wall** |
| Clean pull | **Perfect Pitch** |
| Nemesis / Last words | keep |

Two new awards:
- **Twelve for Twelve:** nobody fell to the Twelfth Toll.
- **Rung Back:** raised twice or more.

**Difficulty notes (setup screen):**
- Story: *"The bell rings slowly. Learn the hour."*
- Normal: *"The hour as Vael heard it."*
- Savage: *"The bell remembers you too. Shorter casts and Backswings."*

Clear text for "Savage awaits" becomes *"Savage awaits: the bell has learned your steps."*

## 5. Voice direction

**Character.** The Warden is ancient, patient and amused, a cathedral bell that learned to talk. It sounds like a slow, low baritone with long vowels. It never screams: big words are *louder and slower*, never higher. The dry wit comes from the pauses. Reference points are FFXIV's Zodiark and Hydaelyn trial voices crossed with a bored stage magician.

**Web Speech (current fallback in `audio._webSpeak`):**
- Settings: `pitch 0.2` (now 0.45; Chrome clamps 0-2, and anything under ~0.3 reads as huge), `rate 0.8` (now 0.9). For CAPS lines, drop to `rate 0.72`.
- Voice choice: pick by name in this order:
  1. `Google UK English Male`
  2. `Daniel`
  3. `Microsoft George` / `Microsoft Ryan`
  4. any `en-GB` male
  5. default.

  British voices sell "ancient".
- Punctuation: use the ellipses as written. They are the pacing. Strip CAPS for TTS, since some engines spell capitals out.
- Web Speech audio can't be routed through WebAudio, so fake the room with layers under the line:
  - On line start, play a low bell strike (the `toll` sample at `rate 0.5`, `verb 0.8`) and a 55 Hz sub swell (`_sub`) for the line's length.
  - Duck the music about 9 dB, which `duck(true)` already does.
  - End with a soft shimmer tail.
- The `claude.use('tts')` path: use its deepest voice at `rate 0.85` with the same bell layers.

**Best version: pre-rendered voice for the 10 `VOICED` lines.** Ship them as small `.mp3` files in `public/audio/vo/` and play them through the existing `play()` so they get WebAudio treatment. The owner is a GM and could record these himself. Processing chain:
1. Pitch down 4-5 semitones *with formants down*.
2. Add an octave-down double at -12 dB for size.
3. Add a metallic comb filter: a 4-6 ms delay with feedback 0.5-0.6, tuned near the bell hum note so the voice "rings".
4. Add light ring modulation (about 90-110 Hz, 10-15% wet) for bronze grit.
5. Convolution reverb: cathedral or stone-tower IR, 4-5 s decay, 40 ms pre-delay, 25-35% wet. A generated noise-decay IR in a `ConvolverNode` is fine.
6. Optionally, add a faint reversed-reverb swell before the first word, which suits the hour rewinding.

**SFX treatment to match:**
- Every toll strike, the wipe and the pull share one bell sample at different rates, so the bell *is* the voice.
- On a wipe, play the bell reversed (about 1.5 s) under "Silence. And then, again." It sounds like the hour rewinding.
- On victory, let the last bell strike decay fully with no reverb tail cut, then silence before the results.
- Hero barks stay text-only. Four synthetic voices over the boss would bury it.
