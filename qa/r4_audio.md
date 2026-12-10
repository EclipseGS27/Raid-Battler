# R4 audio: putting the music on the fight grid

The mechanics resolve on a 120 BPM grid: every group lands on an even second, which is a bar line. The music ignores that grid. Its tracks run at 80, 165 and 130 BPM and start whenever `playTrack` resolves.

## 1. Analysis

Method: onset envelope (log spectral flux) plus autocorrelation, then a comb search over tempo and phase. The detector was calibrated on a synthetic click track (91 ms window lag removed). Source: `/tmp/qa4_audio/tempo.py`, `probe.py`.

| Track | Measured BPM | Downbeat | File = | Key (rough) | Notes |
|---|---|---|---|---|---|
| p1 "Determined Pursuit" | **80.00** (160 double), confidence 6.7 | 0.00 s (±25 ms) | exactly 36 bars (108.0 s) | F major / D minor | Quiet first 12 bars, full orchestra after that. Seamless whole-file loop. |
| p2 "Hope" | **165.0** (confirmed), confidence 6.3 | 0.00 s | exactly 48 bars (69.82 s) | G major | Seamless whole-file loop. |
| enrage | **130.0** (the "141" label is wrong), confidence 5.5 | 0.00 s (beats 1 and 2 equally strong) | exactly 20 bars (36.92 s) | **E** | Bars 15–16 drop out to −28 dB for 4 s in every loop. |
| menu | ~62.7, rubato (confidence 3.9) | – | – | A minor-ish | **3.5 s of dead silence at the end of every loop** |
| victory | ~142, loose | – | – | G minor | 5.6 s of trailing silence (one-shot) |

None of the tracks can lock to the grid as it stands: 80 BPM against 120 BPM only coincides every 1.5 s, and resolves come every 8 or 10 s.

## 2. Candidate assets (all in `/tmp/qa4_audio/`)

Each file was stretched with ffmpeg `rubberband` (pitch preserved) over 3 back-to-back copies, then cut from the middle copy, so the stretcher sees the loop seam. Each file also carries **one extra bar of tail**, so `loopEnd` sits inside real audio and MP3 padding is ignored. Loudness after the renders: −18.5 ±0.5 LUFS, peaks at or below −2.6 dBFS.

Each file was re-analysed after rendering. Seam check: spectral correlation between the loop head and the tail is 0.94–0.97 (two unrelated windows score 0.71, the same music one bar apart 0.94). Alignment is within ±10 ms.

| File | Stretch | Result | Loop body | Artefact risk |
|---|---|---|---|---|
| `p1_120.mp3` | ×0.75 (160→120) | 120.01 BPM, downbeat at 0 | 0–144 s (72 bars) | **Med-high**: −25%, staccato smear, softer attacks |
| `p2_120.mp3` | ×0.7273 (165→120) | 120.00 | 0–96 s (48 bars) | **Med-high**: −27%, loses its 165 drive |
| `enrage_120_D.mp3` | ×0.923, **−2 semitones (E→D)** | 120.01 | 0–40 s (20 bars) | Low. Recommended: it matches the D bell tolls and the D-major LB horns. |
| `enrage_120.mp3` | ×0.923 | 120.03 | 0–40 s | Low (still in E, clashes with the D3/D4 bells) |
| `p1_120_atempo.mp3`, `p2_120_atempo.mp3` | same ratios with `atempo` | 120.0 | same | Higher (phasey reverb tails). Fallback if ffmpeg has no rubberband. |
| `p1_180.mp3`, `p2_180.mp3` | ×1.125 / ×1.091 | 180.0 | 96 s / 64 s | **Low**. The 3:2 alternative: every even second is still a beat. Bar lines meet the 120 grid every 4 s. Every p1 resolve lands on a downbeat (8 s = 6 bars). p2 resolves alternate between downbeat and beat 3. |
| `menu_trim.mp3`, `victory_trim.mp3` | trim only | – | 83.35 s / 31.6 s | none |

```
RB="transients=mixed:detector=compound:phase=laminar:window=standard:channels=together:pitchq=quality"
M=assets-src/audio/music
ffmpeg -stream_loop 2 -i $M/p1.mp3 -af "rubberband=tempo=0.75:$RB,atrim=start=144:end=290,asetpts=N/SR/TB,volume=-1.5dB" -ar 44100 -c:a libmp3lame -b:a 128k p1_120.mp3
ffmpeg -stream_loop 2 -i $M/p2.mp3 -af "rubberband=tempo=0.7272727:$RB,atrim=start=96:end=194,asetpts=N/SR/TB,volume=-1.1dB" -ar 44100 -c:a libmp3lame -b:a 128k p2_120.mp3
ffmpeg -stream_loop 2 -i $M/enrage.mp3 -af "rubberband=tempo=0.9230769:pitch=0.8908987:$RB,atrim=start=40:end=82,asetpts=N/SR/TB,volume=-0.5dB" -ar 44100 -c:a libmp3lame -b:a 128k enrage_120_D.mp3
ffmpeg -i $M/menu.mp3 -af "atrim=end=83.35,afade=t=in:d=0.02,afade=t=out:st=82.85:d=0.5" -c:a libmp3lame -b:a 112k menu_trim.mp3
ffmpeg -i $M/victory.mp3 -af "atrim=end=31.6,afade=t=out:st=31.2:d=0.4" -c:a libmp3lame -b:a 112k victory_trim.mp3
# atempo fallback: replace rubberband=... with atempo=<same ratio>. 180 set: tempo=1.125 (trim 96..193.333) / 1.0909091 (64..129.333)
```

**Integrating them.** `tools/pack-audio.mjs` packs every `.mp3` in `assets-src/audio/music/` into `music_<name>.js`. Copy the new files over `p1.mp3`, `p2.mp3`, `enrage.mp3`, `menu.mp3` and `victory.mp3`, and keep the originals **outside** that folder, or they will be packed too. Size: `p1_120` is 2.3 MB, which becomes 3.1 MB as base64. Re-encode at `-b:a 96k` if that matters.

I could not listen to the renders. Before shipping p1/p2, A/B the 120 and 180 sets by ear.

## 3. Adaptive score plan (fight clock = music clock)

Times below are for Normal; the build times differ on Story and Savage. The position of a track at fight time `t` is `(t − anchor) mod loopEnd`, so late joiners and re-pulls are aligned automatically.

| Fight t | Music |
|---|---|
| launch (≈ −4.5) | p1 starts at file position `t+6` (anchor **−6**), fading in over 1 s. The 4-s hyper-bars land on 2, 6, 10, … so **every phase-1 resolve is a p1 phrase start**. The full orchestra arrives at t = 18. |
| 84 (shatter) | **Hard cut** p1 → p2 at `ctxAt(84)`, scheduled ahead of time (84 is fixed). The shatter SFX masks the cut. p2 anchor is 84, so all phase-2 resolves (5 bars apart) land on bar lines. |
| bar ≤ build start (188 on Normal, 186 on Story, 190 on Savage) | p2 fades out over 2 beats. The roar arrives into a one-beat rest. |
| build start → 198 | Drone made from the dormant VSCO samples: tuba and double bass D2 plus cellos D3/A3, swelling with `fadeIn = lead`. A timpani roll ramps from 194. The 12 tolls already sit on the 8th-note grid on Normal (0.75 s = dotted quarter, a 3-against-2 feel). |
| 198 (core opens) | The hit, then **2 beats of silence** (drone tail only) so the boss line "Then BURN with me!" can be heard. |
| **200** | Enrage drops in, anchor **206**, so its built-in 4-s dropout falls on 234–238: a held breath before the riser into the Final Toll. |
| enrageAt − 25 (215) | At the next bar (216): music +2 dB, and add the dormant `_fightStep` L≥2 percussion (snare 16ths, timpani roll) as an urgency layer. |
| enrageAt | Wipe path. |
| kill | Quantise to the **next beat** (≤ 0.5 s): fight music cuts with a 30 ms fade, then crash and the victory stinger. |
| wipe | Music low-pass sweeps 20 kHz → 300 Hz over 1 beat and stops, then the lament. Keep it under 2.5 s (pillar: one more pull). |

**Needed in `game.js` (not audio).** Quantise `castLead` to the beat: `q(min(...) * diff.lead)`. Story (11.7 s) and Savage (7.65 s) currently put the 12 tolls off the grid; quantised they become 12 s and 7.5 s. If `timeScale ≠ 1` (`&speed=2`), skip the sync and let the music free-run.

## 4. Changes in `src/audio/audio.js`, function by function

```js
const BAR = 2, LAT = 0.025;                // LAT: measured onset lag of the renders, tune by ear 0–0.03
const TRACK = { p1: { loopEnd: 144, anchor: -6 }, p2: { loopEnd: 96, anchor: 84 }, enrage: { loopEnd: 40, anchor: 206 } };
const nextGrid = (t, g) => Math.ceil((t - 1e-3) / g) * g;
```

- **`unlock()`**: give the music bus its own chain: `musicIn → musicLP (lowpass, 20 kHz) → musicDuck (gain 1) → music (vol) → comp`. Tracks and notes go to `musicIn`. `duck()` and `stopMusic()` then stop fighting over `music.gain`. Set `comp.knee = 6`. Add a brickwall stage after `comp` (`threshold −2, ratio 20, attack 0.001`) and a 30 Hz highpass on master. Set `verbGain` to 0.3 (was 0.42; the tracks already carry their own reverb).
- **New `playTrackAt(name, fightT, {fade, gain})`**:
```js
const buf = await this._track(name), m = TRACK[name], c = this.ctx;
if (!buf || this.musicMode !== 'fight' || this.offset == null) return;
let when = this.ctxAt(fightT); if (when < c.currentTime + 0.03) { fightT += c.currentTime + 0.03 - when; when = c.currentTime + 0.03; }
const pos = ((((fightT - m.anchor) % m.loopEnd) + m.loopEnd) % m.loopEnd) + LAT;
const src = c.createBufferSource(), g = c.createGain();
src.buffer = buf; src.loop = true; src.loopStart = 0; src.loopEnd = m.loopEnd;
g.gain.setValueAtTime(fade ? 0.0001 : gain, when); if (fade) g.gain.exponentialRampToValueAtTime(gain, when + fade);
src.connect(g); g.connect(this.musicIn); src.start(when, pos);
this._endTrackAt(this.cur, when, 0.03); this.cur = { name, src, g };
```
- **`_fadeOutTrack` → `_endTrackAt(cur, when, fade)`**: `setValueAtTime(v, when)`, `linearRamp(0.0001, when + fade)`, `stop(when + fade + 0.05)`.
- **`startMusic('fight')`**: do not call `playTrack('p1')`. Set `this.plan = [{t: -Infinity, go: (t) => this.playTrackAt('p1', t, {fade: 1})}]`.
- **`setCues(list)`**: also receive `{tollT, lead, enrageAt}` and add plan events: `{t: 84 → playTrackAt('p2', 84)}`, `{t: floorBar(tollT − lead) → _endTrackAt(cur, …, 1)}`, `{t: tollT − lead → _drone(...)}` and `{t: tollT + 2 → playTrackAt('enrage', tollT + 2)}`. The 200 event must check a flag `this.coreOpen`, set by `setLayer(2)`, so a toll wipe never drops.
- **`_schedule()`**: after updating `offset`, run plan events whose `t − 0.3 < fNow`. Call them with the event's own `t`, never "now". If `offset` jumps by more than 40 ms (the existing 0.25 s reset), re-seek `cur` with `playTrackAt(cur.name, fNow + 0.1, {fade: 0.05})`. Keep the risers. Run the percussion layer when `this.urgent` is set.
- **`setLayer(l)`**: no longer switches tracks during a fight, because the plan does that. `l === 2` before the toll means enrage-warning → `this.urgent = true` from `nextGrid(fNow, BAR)` and `musicDuck` +2 dB. Fix the bug that `l === 2` is reached twice.
- **`fanfare(win)` / `stopMusic`**: when `musicMode === 'fight'`, use `at = ctxAt(nextGrid(fNow, 0.5))`. Win: `_endTrackAt(cur, at, 0.03)`, then crash and the `victory` track at `at`. Wipe: `musicLP.frequency.exponentialRampToValueAtTime(300, at + 0.5)`, end the track at `at + 0.5`, run the lament, then reset the filter. `game._end` keeps calling `stopMusic`; make it a no-op if `fanfare` already ended the track.

## 5. Mix audit (`sfxAt`)

1. **198 is a wall of sound.** Toll #12 (bell, gong, sub), `b_final` (gong, metalexpl, quake, D3 bell, crash, sub) and `shatter` (roar, glass ×2, gong, boom, sub) all fire at once: **3 gongs and 3 subs, about 15 layers**. The compressor clamps and the payoff turns to mush.
   - Fix: debounce in `play()`: a name prefix of `gong`/`crash`/`quake` played within 0.25 s skips, or gets gain ×0.4.
   - In `_afterToll12`, call `sfxAt('shatter', {lite: true})`, which keeps only the glass and the roar.
   - Shatter at 84 is a single layer and fine.
2. **Sub-sine on nearly everything.** `_sub` ends at 20–30 Hz with peaks up to 0.8. Laptops cannot play it; it only drives the compressor and pumps the music.
   - Floor `f1` at 38 Hz and cap the peak at 0.45 (`b_land`, `b_burst` and `b_final` are 0.7–0.8 now).
   - Allies' `_sub` (s_heavy, s_rend, g_*) × 0.5 when `v < 1`.
3. **Duck the music under boss hits.** For `b_*` resolves, `shatter`, `lb*` and big `toll`:
   `musicDuck.gain.setTargetAtTime(0.55, t, 0.01); …setTargetAtTime(1, t + 0.25, 0.25)` (−5 dB with a 0.25 s hold). Phase-1 and Story hits are lighter: use 0.7.
   Do not duck for the player's own `strike`/`swing` (too frequent: it would pump).
4. **Risers.** The riser into every group is now redundant with beat-locked music. Cut `riser1` 0.3 → 0.2 and `riser2` 0.45 → 0.35.
5. **Fatigue.** `strike` metal layer 0.4 → 0.25 when perfect (once per GCD for 4 minutes). `r_shot` is fine. `step` 0.18 is fine.
6. **Key clashes.** The LB horns (D4 A4 D5), `g_rally`/`lb_guard` (D major) and the D bell tolls clash a whole tone against the **E** enrage track. `enrage_120_D` fixes it. p1 (F/Dm) and p2 (G) are consonant with the D/G bells.
7. **Menu.** 3.5 s of silence in every loop. Use `menu_trim`.

## 6. Voice: speech synthesis and the boss

- **Ducking.** `duck()` uses −8 dB with a symmetric 80 ms time constant, and only the music ducks. Change to `0.5` (−6 dB), attack constant 0.03, **release constant 0.35** (restore after a 0.3 s hold), and also take the SFX bus −3 dB. Call `duck(true)` *before* `speak()`: the TTS start latency is 100–500 ms. Victory stinger: duck only −3 dB, because it is the payoff.
- **Collisions.** The pull line at −3.6 is about 3 s of TTS **on top of the "3, 2, 1" countdown VO**. Make it text-only, or voice it only on pull 1 and play the timpani count without the `vo_n` samples. The shatter line fires on the loudest frame (t = 84): delay its `speak` by one bar (`setTimeout` 2000 ms ÷ timeScale). The `toll12Survived` line now owns the 198–200 silence (see §3).
- **Character.** Web Speech output bypasses WebAudio: it cannot be compressed, reverbed or pitched reliably (several Windows/Chrome voices ignore `pitch: 0.45`).
  - Pick the voice explicitly from `speechSynthesis.getVoices()`: a male en voice ("Google UK English Male", "Microsoft Guy/David"), rate 0.85.
  - Under every boss line, play on the sfx bus: `note('bell', 'D3', t, {gain: 0.5, verb: 0.8})` plus `rumble` at 0.3 with `fadeIn` 0.3. That gives a bronze "body" the TTS lacks.
  - If `window.claude.use('tts')` can return audio data, route it `→ lowshelf +4 dB @150 Hz → ring-mod 35 Hz (wet 0.25) → verb 0.5 → sfx`. That is the real Bell Warden voice.
- **`speechSynthesis.cancel()`** in `_webSpeak` cuts any line still playing. Queue instead, and drop a line only if it is more than 2 s stale.
