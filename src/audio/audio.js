// Music and sound. The score is played live from real orchestral samples (VSCO 2 CE, CC0):
// strings, horns, trombones, tuba, timpani, tubular bells, gong. Sound effects are Kenney CC0
// packs plus a few synthesised layers. The fight track runs at 120 BPM locked to the fight
// clock, so every mechanic (always on a beat) lands on the music, and a cymbal swell rises
// into each hit as an audible cast bar.

const NOTE_IDX = { C: 0, Cs: 1, D: 2, Ds: 3, E: 4, F: 5, Fs: 6, G: 7, Gs: 8, A: 9, As: 10, B: 11 };
const midiOf = (s) => { const m = s.match(/^([A-G]s?)(\d)$/); return m ? 12 * (+m[2] + 1) + NOTE_IDX[m[1]] : null; };
const N = (s) => midiOf(s.replace('#', 's').replace('b', '')) ?? 60;

// D minor: Dm  Bb  Gm  A   |  Dm  F  C  A
const PROG = [
  { root: 'D2', chord: ['D3', 'F3', 'A3'], hi: ['D5', 'F5', 'A5'] },
  { root: 'As1', chord: ['As2', 'D3', 'F3'], hi: ['D5', 'F5', 'As5'] },
  { root: 'G1', chord: ['G2', 'As2', 'D3'], hi: ['D5', 'G5', 'As5'] },
  { root: 'A1', chord: ['A2', 'Cs3', 'E3'], hi: ['Cs5', 'E5', 'A5'] },
  { root: 'D2', chord: ['D3', 'F3', 'A3'], hi: ['D5', 'F5', 'A5'] },
  { root: 'F1', chord: ['F2', 'A2', 'C3'], hi: ['C5', 'F5', 'A5'] },
  { root: 'C2', chord: ['C3', 'E3', 'G3'], hi: ['C5', 'E5', 'G5'] },
  { root: 'A1', chord: ['A2', 'Cs3', 'E3'], hi: ['Cs5', 'E5', 'A5'] },
];
// horn theme, [step-in-8-bars (16ths), note, length in 16ths]
const THEME = [
  [0, 'A3', 6], [6, 'D4', 2], [8, 'F4', 8], [16, 'E4', 4], [20, 'D4', 4], [24, 'As3', 8],
  [32, 'G3', 6], [38, 'As3', 2], [40, 'D4', 8], [48, 'Cs4', 12], [64, 'A3', 6], [70, 'D4', 2],
  [72, 'F4', 6], [78, 'G4', 2], [80, 'A4', 8], [88, 'G4', 4], [92, 'F4', 4], [96, 'E4', 8], [104, 'C4', 8], [112, 'Cs4', 16],
];
const OSTINATO = [0, 0, 12, 0, 7, 0, 12, 7]; // cello spiccato 8ths, semitones over the root (+12)
const ARP16 = [0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 2, 1, 0, 1];

// instrument -> sample names (real pitch)
const INST = {
  vcs: ['G2', 'E2', 'D3', 'F3', 'A3', 'C4'],
  vns: ['D4', 'Fs4', 'A4', 'C5', 'E5', 'G5', 'D6'],
  vcl: ['G2', 'D3', 'F3', 'A3', 'C4'],
  vnl: ['D4', 'A4', 'C5', 'E5', 'G5', 'D6'],
  vnt: ['D4', 'A4'], vct: ['D3', 'A3'],
  hrn: ['G2', 'As2', 'D3', 'F3', 'A3', 'C4', 'D5'],
  tbn: ['F2', 'As2', 'D3', 'F3', 'C4'],
  tba: ['F2', 'As2', 'D3'],
  cbs: ['D2'],
  bell: ['C5', 'G5', 'C6', 'F6'],
};

// Fight tracks are re-timed so the music clock is the fight clock (qa/r4_audio.md): the position at fight
// time t is (t - anchor) mod loopEnd, so every pull, retry and late joiner hears the same bar at the same hit.
// p1/p2 at 180 BPM (every whole second is a beat; phase-1 resolves land on downbeats), enrage at 120 BPM in D.
const TRACK = { p1: { loopEnd: 96, anchor: -6 }, p2: { loopEnd: 64, anchor: 84 }, enrage: { loopEnd: 40, anchor: 206 } };

export class Audio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.musicMode = 'off'; // off | menu | fight | victory
    this.layer = 0;         // 0 phase 1, 1 phase 2, 2 enrage
    this.vol = { master: 0.85, music: 0.62, sfx: 0.9 };
    this.buf = {};
    this.loaded = false;
    this.tts = null;
    this.speaking = false;
    this.cues = [];         // fight-time cues for risers
    this.cueDone = new Set();
    this.clockFn = null;    // () => current fight time
    this.offset = null;     // ctxTime - fightTime
    this.step = 0; this.nextTime = 0; this.timer = null;
  }

  unlock() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        const c = this.ctx = new AC({ latencyHint: 'interactive' });
        this.comp = c.createDynamicsCompressor();
        this.comp.threshold.value = -12; this.comp.ratio.value = 3.5; this.comp.attack.value = 0.004; this.comp.release.value = 0.2;
        this.master = c.createGain(); this.master.gain.value = this.enabled ? this.vol.master : 0;
        this.music = c.createGain(); this.music.gain.value = this.vol.music;
        this.sfx = c.createGain(); this.sfx.gain.value = this.vol.sfx;
        this.music.connect(this.comp); this.sfx.connect(this.comp);
        const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 30;
        this.limiter = c.createDynamicsCompressor();
        this.limiter.threshold.value = -2; this.limiter.knee.value = 0; this.limiter.ratio.value = 20; this.limiter.attack.value = 0.002; this.limiter.release.value = 0.12;
        this.comp.connect(hp); hp.connect(this.master); this.master.connect(this.limiter); this.limiter.connect(c.destination);
        const len = c.sampleRate;
        this.noise = c.createBuffer(1, len, c.sampleRate);
        const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        // hall reverb: stereo decaying noise, darker tail
        this.verb = c.createConvolver();
        const ir = c.createBuffer(2, Math.floor(c.sampleRate * 2.6), c.sampleRate);
        for (let ch = 0; ch < 2; ch++) { const x = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < x.length; i++) { lp = lp * 0.6 + (Math.random() * 2 - 1) * 0.4; x[i] = lp * Math.pow(1 - i / x.length, 2.6); } }
        this.verb.buffer = ir;
        this.verbGain = c.createGain(); this.verbGain.gain.value = 0.3;
        this.verb.connect(this.verbGain); this.verbGain.connect(this.comp);
      } catch (e) { this.ctx = null; return; }
      this._load();
    }
    this.ctx.resume?.();
  }

  async _load() {
    if (this._loading) return;
    this._loading = true;
    const base = new URL('./audio/', document.baseURI).href;
    const packs = ['sfx', 'orch'];
    for (const p of packs) {
      try {
        const mod = await import(/* @vite-ignore */ base + p + '.js');
        const entries = Object.entries(mod.default);
        await Promise.all(entries.map(async ([k, b64]) => {
          try {
            const bin = atob(b64); const u8 = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            this.buf[k] = await this.ctx.decodeAudioData(u8.buffer);
          } catch (e) { /* skip one bad sample */ }
        }));
      } catch (e) { console.warn('audio pack failed', p, String(e)); }
      if (p === 'sfx') this.sfxLoaded = true;
    }
    this.loaded = true;
    window.__audioLoaded = Object.keys(this.buf).length;
  }

  // ---------- recorded music (CC0 orchestral tracks, one module per track, loaded on demand) ----------
  async _track(name) {
    this.tracks ||= {};
    if (this.tracks[name]) return this.tracks[name];
    this.tracks[name] = (async () => {
      const mod = await import(/* @vite-ignore */ new URL('./audio/music_' + name + '.js', document.baseURI).href);
      const bin = atob(mod.default); const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return this.ctx.decodeAudioData(u8.buffer);
    })().catch((e) => { console.warn('track failed', name, String(e)); this.tracks[name] = null; return null; });
    return this.tracks[name];
  }
  preloadTracks(names) { if (this.ctx) names.forEach((n) => this._track(n)); }
  async playTrack(name, { loop = true, fade = 1.5, gain = 0.85 } = {}) {
    if (!this.ctx) return;
    this.wantTrack = name;
    const buf = await this._track(name);
    if (!buf || this.wantTrack !== name || !this.enabled) return;
    const c = this.ctx, t = c.currentTime;
    if (this.cur && this.cur.name === name) return;
    this._fadeOutTrack(fade);
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf; src.loop = loop;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + Math.max(0.05, fade * 0.6));
    src.connect(g); g.connect(this.music);
    src.start(t);
    this.cur = { name, src, g };
  }
  // a fight track started at the bar the fight clock says it should be on
  async playTrackAt(name, { fade = 1.2, gain = 0.85 } = {}) {
    if (!this.ctx) return;
    const m = TRACK[name];
    if (!m || !this.synced || this.offset == null) return this.playTrack(name, { fade, gain });
    this.wantTrack = name;
    const buf = await this._track(name);
    if (!buf || this.wantTrack !== name || !this.enabled || this.musicMode !== 'fight') return;
    if (this.cur && this.cur.name === name) return;
    const c = this.ctx, when = c.currentTime + 0.05, fT = when - this.offset;
    const pos = (((fT - m.anchor) % m.loopEnd) + m.loopEnd) % m.loopEnd;
    this._fadeOutTrack(fade);
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf; src.loop = true; src.loopStart = 0; src.loopEnd = Math.min(m.loopEnd, buf.duration);
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(gain, when + Math.max(0.05, fade * 0.6));
    src.connect(g); g.connect(this.music);
    src.start(when, pos);
    this.cur = { name, src, g };
  }
  _fadeOutTrack(fade = 1) {
    const cur = this.cur; if (!cur || !this.ctx) return;
    const t = this.ctx.currentTime;
    cur.g.gain.cancelScheduledValues(t); cur.g.gain.setValueAtTime(cur.g.gain.value, t); cur.g.gain.linearRampToValueAtTime(0.0001, t + fade);
    try { cur.src.stop(t + fade + 0.05); } catch (e) { /* stopped */ }
    this.cur = null;
  }

  setMuted(m) { this.enabled = !m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.vol.master, this.ctx.currentTime, 0.02); }
  duck(on) { this._ducked = on; if (this.music) this.music.gain.setTargetAtTime(this.vol.music * (this.hushK ?? 1) * (on ? 0.5 : 1), this.ctx.currentTime, on ? 0.08 : 0.35); }
  // pull the music back (k < 1) for a held breath, e.g. under the Twelfth Toll; hush(1) restores it
  hush(k = 1, secs = 1) { this.hushK = k; if (this.music && this.ctx) this.music.gain.setTargetAtTime(this.vol.music * k * (this._ducked ? 0.5 : 1), this.ctx.currentTime, Math.max(0.02, secs / 3)); }

  // ---------- sample playback ----------
  // play a named buffer; rate shifts pitch; returns the source or null
  play(name, t, { gain = 1, rate = 1, dest = this.sfx, verb = 0, dur = 0, pan = 0, fadeIn = 0 } = {}) {
    const b = this.buf[name];
    if (!b || !this.ctx) return null;
    if (dest === this.sfx && /^(gong|crash|quake|boom1|e_boom)$/.test(name)) {
      this._lastBig ||= {};
      if (t - (this._lastBig[name] ?? -9) < 0.25) return null;
      this._lastBig[name] = t;
    }
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.playbackRate.value = rate;
    if (fadeIn) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + fadeIn); } else g.gain.value = gain;
    let out = g;
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    s.connect(g); out.connect(dest);
    if (verb) { const v = c.createGain(); v.gain.value = verb; out.connect(v); v.connect(this.verb); }
    const t0 = Math.max(t, c.currentTime);
    s.start(t0);
    if (dur) { g.gain.setValueAtTime(gain, t0 + Math.max(0.01, dur - 0.12)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); s.stop(t0 + dur + 0.02); }
    return s;
  }
  // play a pitched note on a sampled instrument (nearest sample, shifted)
  note(inst, noteName, t, opts = {}) {
    const list = INST[inst]; if (!list) return null;
    const m = typeof noteName === 'number' ? noteName : N(noteName);
    let best = list[0], bd = 99;
    for (const s of list) { const d = Math.abs(N(s) - m); if (d < bd) { bd = d; best = s; } }
    return this.play(`${inst}_${best}`, t, { ...opts, rate: Math.pow(2, (m - N(best)) / 12), dest: opts.dest ?? this.music });
  }

  // ---------- synth layers (fallbacks and sweeteners) ----------
  _env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  _osc(type, freq, t, dur, peak, dest, { a = 0.005, verb = 0 } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    this._env(g, t, a, dur, peak); o.connect(g); g.connect(dest);
    if (verb) { const v = c.createGain(); v.gain.value = verb; g.connect(v); v.connect(this.verb); }
    o.start(t); o.stop(t + a + dur + 0.05); return o;
  }
  _noise(t, dur, peak, dest, { hp = 0, lp = 20000, bp = 0, q = 1, sweep = 0 } = {}) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = this.noise; let node = s;
    if (hp) { const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; node.connect(f); node = f; }
    if (bp) { const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(bp, t); if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur); f.Q.value = q; node.connect(f); node = f; }
    if (lp < 20000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node.connect(f); node = f; }
    this._env(g, t, 0.004, dur, peak); node.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  _sub(t, f0, f1, dur, peak, dest = this.sfx) {
    f0 = Math.max(38, f0); f1 = Math.max(38, f1); peak = Math.min(0.45, peak);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    this._env(g, t, 0.003, dur, peak); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }

  // ---------- music clock ----------
  // fight mode: music follows the fight clock (clockFn returns fight seconds)
  startMusic(mode, clockFn = null, synced = false) {
    if (!this.ctx) return;
    this.musicMode = mode;
    this.synced = synced && !!clockFn; this.hushK = 1;
    this.clockFn = clockFn;
    this.offset = null;
    this.lastStep = null;
    if (mode === 'menu') this.playTrack('menu', { gain: 0.7 });
    if (mode === 'fight') { this.pendingTrack = 'p1'; this.preloadTracks(['p1', 'p2', 'enrage', 'victory']); }
    if (mode === 'menu' || !clockFn) { this.step = 0; this.nextTime = this.ctx.currentTime + 0.08; }
    if (!this.timer) this.timer = setInterval(() => this._schedule(), 25);
  }
  stopMusic(fade = 0.6) {
    this.musicMode = 'off';
    this.wantTrack = null;
    this._fadeOutTrack(fade);
    if (this.music && this.ctx) {
      const g = this.music.gain, t = this.ctx.currentTime;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0.0001, t + fade);
      g.setValueAtTime(this.vol.music, t + fade + 0.05);
      // stop already scheduled notes by swapping the music bus
      const old = this.music; this.music = this.ctx.createGain(); this.music.gain.value = this.vol.music; this.music.connect(this.comp);
      setTimeout(() => { try { old.disconnect(); } catch (e) { /* gone */ } }, (fade + 0.1) * 1000);
    }
  }
  setLayer(l) {
    this.layer = l;
    if (this.musicMode === 'fight') { this.pendingTrack = null; this.playTrackAt(l >= 2 ? 'enrage' : l === 1 ? 'p2' : 'p1', { fade: l >= 2 ? 0.8 : 1.2 }); }
  }
  setCues(list) { this.cues = list.slice().sort((a, b) => a.t - b.t); this.cueDone = new Set(); }
  // fight time -> audio context time
  ctxAt(fightT) { return this.offset == null ? null : fightT + this.offset; }

  _schedule() {
    if (!this.ctx || this.musicMode === 'off') return;
    const now = this.ctx.currentTime, ahead = 0.16, spb = 0.125; // 16th at 120 BPM
    if (this.clockFn && this.musicMode === 'fight') {
      const ft = this.clockFn();
      const est = now - ft;
      this.offset = this.offset == null ? est : this.offset + (est - this.offset) * 0.05;
      if (Math.abs(est - this.offset) > 0.25) this.offset = est;
      const fNow = now - this.offset;
      if (this.pendingTrack) { const p = this.pendingTrack; this.pendingTrack = null; this.playTrackAt(p, { fade: 1 }); }
      let step = Math.ceil((fNow - 0.01) / spb);
      if (this.lastStep == null || step > this.lastStep + 8) this.lastStep = step - 1;
      while ((this.lastStep + 1) * spb + this.offset < now + ahead) {
        const s = ++this.lastStep;
        const t = s * spb + this.offset;
        if (t >= now - 0.02 && s >= 0 && this.procedural) this._fightStep(s, t);
      }
      // risers into each hit
      for (const c of this.cues) {
        if (this.cueDone.has(c)) continue;
        const len = c.big ? 2.5 : 1.46, start = c.t - len + this.offset;
        if (start > now + ahead) break;
        this.cueDone.add(c);
        if (start < now - 0.1 || !this.enabled) continue;
        this.play(c.big ? 'riser2' : 'riser1', start, { gain: c.big ? 0.45 : 0.3, dest: this.sfx, verb: 0.3 });
      }
      return;
    }
    while (this.nextTime < now + ahead) {
      if (this.nextTime >= now - 0.05) {
        if (this.musicMode === 'menu' && this.procedural) this._menuStep(this.step, this.nextTime);
      }
      this.step++; this.nextTime += this.musicMode === 'menu' ? 0.25 : spb;
    }
  }

  _menuStep(step, t) {
    if (!this.loaded) return;
    // slow: one chord per 2 bars (16 eighths at 72ish feel), bells over it
    const s = step % 16, bar = Math.floor(step / 16) % 8, P = PROG[bar];
    if (s === 0) {
      for (const n of P.chord) this.note('vcl', n, t, { gain: 0.22, verb: 0.5, dur: 4.2, fadeIn: 0.6 });
      this.note('vnl', P.hi[0], t, { gain: 0.12, verb: 0.6, dur: 4.2, fadeIn: 1.0 });
      if (bar % 2 === 0) this.note('bell', N(P.chord[0]) + 24, t + 0.02, { gain: 0.18, verb: 0.7 });
    }
    if (s === 8 && bar % 2 === 1) this.note('hrn', THEME[(bar * 2) % THEME.length][1], t, { gain: 0.16, verb: 0.6, dur: 3.5, fadeIn: 0.3 });
    if ((s === 6 || s === 14) && Math.random() < 0.4) this.note('vns', P.hi[(step >> 3) % 3], t, { gain: 0.07, verb: 0.7 });
  }

  _fightStep(step, t) {
    if (!this.loaded || !this.enabled) return;
    const L = this.layer;
    const s16 = step % 16, barAbs = Math.floor(step / 16), bar = barAbs % 8, P = PROG[bar];
    const root = N(P.root);
    const intro = barAbs < 2;
    // timpani: beat 1 strong, beat 3 lighter (root/fifth), fills before phrase ends
    if (s16 === 0) { this.play(bar % 2 ? 'timp_4' : 'timp_3', t, { gain: 0.9, dest: this.music, verb: 0.2 }); if (L >= 1) this.play('bdrum', t, { gain: 0.6, dest: this.music, verb: 0.2 }); }
    if (s16 === 8) this.play('timp_5', t, { gain: 0.55, dest: this.music, verb: 0.2 });
    if (bar === 7 && (s16 === 12 || s16 === 14)) this.play(s16 === 12 ? 'timp_3' : 'timp_4', t, { gain: 0.7, dest: this.music });
    if (L >= 1 && (s16 === 4 || s16 === 12)) this.play('snare', t, { gain: 0.32, dest: this.music, verb: 0.25 });
    if (L >= 2 && s16 % 2 === 1) this.play('snare', t, { gain: 0.12, dest: this.music });
    // cello spiccato ostinato in 8ths
    if (s16 % 2 === 0 && !intro) {
      const k = (s16 >> 1) % 8;
      this.note('vcs', root + 12 + OSTINATO[k], t, { gain: k === 0 ? 0.7 : 0.5, verb: 0.15 });
      if (L >= 1) this.note('cbs', root + OSTINATO[k] % 12, t, { gain: 0.35 });
    }
    // low pad each bar
    if (s16 === 0) {
      this.note('vcl', root + 12, t, { gain: 0.3, verb: 0.35, dur: 2.1 });
      if (bar % 4 === 0) this.note('bell', root + 36, t + 0.01, { gain: 0.32, verb: 0.6 });
    }
    // violins: 16th arpeggios from bar 4 of phase 1, always in phase 2
    if ((L >= 1 || barAbs >= 4) && !intro) {
      const hi = P.hi, n = N(hi[ARP16[s16]]) - (L >= 1 ? 0 : 12);
      this.note('vns', n, t, { gain: (s16 % 4 === 0 ? 0.3 : 0.2) * (L >= 1 ? 1 : 0.8), verb: 0.25 });
    }
    // horn theme (phase 1 from bar 8 every other 8-bar cycle, always from phase 2)
    const cycle = Math.floor(barAbs / 8);
    if ((L >= 1 || (barAbs >= 8 && cycle % 2 === 1))) {
      const pos = (barAbs % 8) * 16 + s16;
      for (const [at, nn, len] of THEME) if (at === pos) {
        this.note('hrn', nn, t, { gain: 0.42, verb: 0.45, dur: len * 0.125 + 0.15 });
        if (L >= 2) this.note('tbn', N(nn) - 12, t, { gain: 0.3, verb: 0.4, dur: len * 0.125 + 0.1 });
      }
    }
    // phase 2: tuba + trombone stabs on the downbeat
    if (L >= 1 && s16 === 0) { this.note('tba', root + 12, t, { gain: 0.45 }); this.note('tbn', P.chord[0], t, { gain: 0.3, dur: 0.4 }); this.note('tbn', P.chord[2], t, { gain: 0.25, dur: 0.4 }); }
    if (L >= 1 && s16 === 10) this.note('tbn', P.chord[1], t, { gain: 0.22, dur: 0.3 });
    // enrage: tremolo strings, gong every 2 bars, timpani roll into the phrase
    if (L >= 2 && s16 === 0) { this.note('vnt', P.hi[0] , t, { gain: 0.3, dur: 2.05, verb: 0.3 }); this.note('vct', root + 12, t, { gain: 0.35, dur: 2.05 }); if (bar % 2 === 0) this.play('gong_soft', t, { gain: 0.35, dest: this.music, verb: 0.5 }); }
    if (L >= 2 && bar % 4 === 3 && s16 === 0) this.play('timproll_1', t, { gain: 0.45, dest: this.music, dur: 1.95 });
    if (s16 === 0 && bar === 0 && barAbs > 0 && L >= 1) this.play('crash_soft', t, { gain: 0.35, dest: this.music, verb: 0.4 });
  }

  // victory fanfare / wipe lament, on the music bus
  fanfare(win) {
    if (!this.ctx || !this.loaded) return;
    const t = this.ctx.currentTime + 0.05;
    if (win && this.tracks?.victory) { this.musicMode = 'victory'; this.playTrack('victory', { loop: false, fade: 0.2, gain: 0.9 }); this.play('crash', t, { gain: 0.6, dest: this.sfx, verb: 0.5 }); return; }
    if (win) {
      this.play('crash', t, { gain: 0.6, dest: this.music, verb: 0.5 }); this.play('timp_3', t, { gain: 1, dest: this.music });
      [['D3', 0], ['Fs3', 0.25], ['A3', 0.5], ['D4', 0.75]].forEach(([n, d]) => this.note('hrn', n, t + d, { gain: 0.5, verb: 0.5, dur: 2.6 - d }));
      ['D3', 'Fs3', 'A3'].forEach((n) => this.note('tbn', N(n) - 12, t + 0.75, { gain: 0.35, dur: 2, verb: 0.4 }));
      this.play('timproll_4', t + 0.75, { gain: 0.5, dest: this.music, dur: 1.6 });
      this.play('crash', t + 2.35, { gain: 0.5, dest: this.music, verb: 0.6 }); this.play('timp_3', t + 2.35, { gain: 1, dest: this.music });
      ['D4', 'Fs4', 'A4', 'D5'].forEach((n) => this.note('vnl', n, t + 2.35, { gain: 0.25, dur: 3, verb: 0.6 }));
      this.note('bell', 'D6', t + 2.35, { gain: 0.4, verb: 0.7 });
      this.note('hrn', 'D4', t + 2.35, { gain: 0.5, dur: 3, verb: 0.6 }); this.note('hrn', 'A3', t + 2.35, { gain: 0.4, dur: 3, verb: 0.6 });
    } else {
      this.play('gongscrape', t, { gain: 0.6, dest: this.music, verb: 0.5 });
      this.note('vct', 'D3', t, { gain: 0.4, dur: 3.5 }); this.note('vcl', 'As2', t + 0.4, { gain: 0.35, dur: 3, verb: 0.5 });
      this.note('hrn', 'A3', t + 0.6, { gain: 0.3, dur: 1.2, verb: 0.5 }); this.note('hrn', 'G3', t + 1.6, { gain: 0.3, dur: 1.2, verb: 0.5 }); this.note('hrn', 'F3', t + 2.6, { gain: 0.3, dur: 2.5, verb: 0.6 });
      this.play('timp_5', t + 2.6, { gain: 0.8, dest: this.music, verb: 0.4 });
    }
  }

  // ---------- sound effects ----------
  sfxAt(name, opts = {}) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + 0.005, d = this.sfx, R = (n) => Math.floor(Math.random() * n), has = this.sfxLoaded;
    const v = opts.vol ?? 1;
    switch (name) {
      case 'toll': // the Warden's own bell
        if (has) { this.note('bell', opts.big ? 'D4' : 'G4', t, { gain: (opts.big ? 0.9 : 0.6) * v, verb: 0.7, dest: d }); this.play('bellhit' + R(3), t, { gain: 0.5 * v, rate: opts.big ? 0.6 : 0.8, verb: 0.4 }); if (opts.big) this.play('gong', t, { gain: 0.6 * v, verb: 0.5 }); }
        this._sub(t, opts.big ? 70 : 90, 40, 0.6, 0.35 * v);
        break;
      case 'boom': if (has) { this.play('expl' + (1 + R(2)), t, { gain: 0.85 }); this.play('timp_2', t, { gain: 0.7 }); } this._sub(t, 90, 30, 0.6, 0.6); break;
      case 'sweep': this._noise(t, 0.55, 0.32, d, { bp: 500, sweep: 2600, q: 0.8 }); if (has) this.play('metal' + R(3), t + 0.05, { gain: 0.5, rate: 0.7 }); break;
      case 'impact': if (has) { this.play('blast' + (1 + R(2)), t, { gain: 0.6 * v }); this.play('rock0', t, { gain: 0.35 * v }); } this._sub(t, 120, 40, 0.3, 0.4 * v); break;
      case 'hit': if (has) { this.play(Math.random() < 0.5 ? 'hitA' : 'hitB', t, { gain: 0.75 }); this.play('punch' + R(3), t, { gain: 0.45 }); } else this._noise(t, 0.12, 0.35, d, { bp: 500 }); break;
      case 'ko': if (has) { this.play('crunch0', t, { gain: 0.7 }); this.play('jingles_steel_9', t + 0.1, { gain: 0.45, rate: 0.8 }); } this._osc('sawtooth', 160, t, 0.6, 0.06, d); break;
      case 'revive': if (has) this.play('lbcharge', t, { gain: 0.5, verb: 0.4 }); [64, 67, 71, 76].forEach((n, i) => this.note('vns', n + 12, t + i * 0.06, { gain: 0.18, verb: 0.5, dest: d })); break;
      case 'call': if (has) { this.play('ping', t, { gain: 0.7 }); this.play('bong', t + 0.05, { gain: 0.35 }); } else this._osc('sine', 988, t, 0.12, 0.14, d); break;
      case 'ping': if (has) this.play('tick', t, { gain: 0.8 }); else this._osc('sine', 1568, t, 0.15, 0.08, d); break;
      case 'click': if (has) this.play('ui_click', t, { gain: 0.6 }); break;
      case 'heal': if (has) this.play('cure' + (R(2) ? 1 : 3), t, { gain: 0.55, verb: 0.3 }); [76, 79, 84].forEach((n, i) => this.note('vns', n, t + i * 0.05, { gain: 0.12, verb: 0.5, dest: d })); break;
      case 'tick': if (has) this.play('tick', t, { gain: 0.6 }); this.note('bell', 'A6', t, { gain: 0.15, dest: d }); break;
      case 'hover': if (has) this.play('ui_hover', t, { gain: 0.25 }); break;
      case 'ok': if (has) this.play('ui_ok', t, { gain: 0.6 }); break;
      case 'back': if (has) this.play('ui_back', t, { gain: 0.5 }); break;
      case 'err': if (has) this.play('ui_err', t, { gain: 0.5 }); break;
      case 'roll': if (has) { this.play('cloth', t, { gain: 0.6 }); this.play('step' + R(3), t + 0.12, { gain: 0.5 }); } else this._noise(t, 0.2, 0.18, d, { bp: 1400 }); break;
      case 'step': if (has) this.play('step' + R(3), t, { gain: 0.18 * v, rate: 0.9 + Math.random() * 0.2 }); break;
      case 'swing': if (has) this.play('swing' + (1 + R(6)), t, { gain: 0.45 * v, rate: 0.92 + Math.random() * 0.16 }); break;
      case 'strike': // my hit landing; perfect = crit / heavy
        if (has) {
          this.play(opts.magic ? 'magic' + (1 + R(2)) : opts.perfect ? 'heavy' + (1 + R(2)) : 'hitS' + (1 + R(2)), t, { gain: (opts.perfect ? 0.7 : 0.45) * v, rate: 0.95 + Math.random() * 0.1 });
          this.play('metal' + R(3), t, { gain: (opts.perfect ? 0.4 : 0.18) * v, rate: 1.2 });
          if (opts.perfect) this.note('bell', 'D6', t, { gain: 0.18, verb: 0.5, dest: d });
        }
        break;
      case 'miss': if (has) this.play('slash0', t, { gain: 0.25, rate: 1.3 }); break;
      case 'ward': if (has) { this.play('magic3', t, { gain: 0.6, verb: 0.4 }); this.play('ward', t, { gain: 0.3 }); } [72, 76, 79].forEach((n, i) => this._osc('sine', 440 * Math.pow(2, (n - 69) / 12), t + i * 0.04, 0.5, 0.04, d, { verb: 0.5 })); break;
      case 'cover': if (has) { this.play('block' + (1 + R(4)), t, { gain: 0.8 }); this.play('clash' + (1 + R(3)), t, { gain: 0.4 }); } break;
      case 'roar': if (has) this.play('roar', t, { gain: 0.9 * v, rate: opts.rate ?? 0.85, verb: 0.4 }); break;
      case 'summon': if (has) this.play('summon', t, { gain: 0.7, verb: 0.3 }); break;
      case 'skdie': if (has) this.play('skdie', t, { gain: 0.6, rate: 0.9 + Math.random() * 0.2 }); break;
      case 'skhurt': if (has) this.play('skhurt' + (1 + R(2)), t, { gain: 0.4, rate: 0.9 + Math.random() * 0.3 }); break;
      case 'raise': if (has) { this.play('restore', t, { gain: 0.7, verb: 0.5 }); this.play('cure5', t, { gain: 0.5 }); } break;
      case 'spawn': if (has) { this.play('summon', t, { gain: 0.7, verb: 0.3 }); this.play('rock0', t, { gain: 0.4 }); } break;
      case 'shatter': if (has) { this.play('roar', t + 0.25, { gain: 0.8, rate: 0.75, verb: 0.5 }); this.play('chunky', t, { gain: 0.7 }); this.play('glass0', t, { gain: 0.9 }); this.play('glass1', t + 0.12, { gain: 0.7 }); this.play('gong', t, { gain: 0.9, verb: 0.6 }); this.play('boom1', t, { gain: 0.8 }); } this._sub(t, 80, 25, 1.2, 0.5); break;
      case 'lbready': if (has) this.play('lbfull', t, { gain: 0.55, verb: 0.3 }); break;
      case 'lb': if (has) { this.play('chunky', t, { gain: 0.8 }); this.play('magic4', t, { gain: 0.6, verb: 0.5 }); this.play('crash', t, { gain: 0.7, verb: 0.5 }); this.play('timp_3', t, { gain: 1 }); this.play('lbfull', t, { gain: 0.6, rate: 0.8, verb: 0.5 }); ['D4', 'A4', 'D5'].forEach((n) => this.note('hrn', n, t, { gain: 0.35, dur: 1.6, verb: 0.6, dest: d })); } break;
      case 'perfect': if (has) this.play('jingles_steel_0', t, { gain: 0.5 }); break;
      case 'count': if (has) this.play(opts.n === 0 ? 'vo_go' : 'vo_' + opts.n, t, { gain: 0.9 }); if (has) this.play('timp_' + (opts.n === 0 ? 3 : 5), t, { gain: opts.n === 0 ? 0.9 : 0.5 }); break;
      case 'ready': if (has) this.play('vo_ready', t, { gain: 0.8 }); break;
      case 'vo': if (has) this.play('vo_' + opts.line, t, { gain: 0.85 }); break;
      case 'victory': this.fanfare(true); if (has) { this.play('bellarp', t + 0.4, { gain: 0.6, verb: 0.6 }); this.play('gong' in this.buf ? 'gong' : 'bong', t, { gain: 0.6, verb: 0.7 }); } break;
      case 'rewind': { const k = this._reversed('gong', 1.8); if (k) this.play(k, t + 0.35, { gain: 0.7, rate: 0.85, verb: 0.7 }); const k2 = this._reversed('bellhit0', 1.2); if (k2) this.play(k2, t + 0.9, { gain: 0.4, rate: 0.6, verb: 0.6 }); break; }
      case 'wipe': this.fanfare(false); if (has) this.play('bong', t + 0.2, { gain: 0.5, rate: 0.6, verb: 0.8 }); break;
      // ---- FFXIV-style marker cues: each kind of marker has its own sound, so you can tell
      // what is coming without looking (stack = rhythmic high pulses, buster = sharp warning tone,
      // spread = falling chimes, towers = a bell, raidwide = gong swell) ----
      case 'mk_stack': { const k = opts.you ? 1 : 0.6;
        for (let i = 0; i < 4; i++) { this._osc('sine', 1568, t + i * 0.09, 0.07, 0.07 * k, d); this._osc('triangle', 2093, t + i * 0.09, 0.05, 0.035 * k, d); }
        if (has) this.play('pbell', t, { gain: 0.35 * k, rate: 1.25, verb: 0.3 }); break; }
      case 'mk_buster': { const k = opts.you ? 1 : 0.55;
        this._osc('square', 1318, t, 0.12, 0.035 * k, d); this._osc('square', 1318, t + 0.16, 0.12, 0.035 * k, d); this._osc('sawtooth', 880, t + 0.16, 0.18, 0.03 * k, d);
        if (has) { this.play('mding' + (1 + R(4)), t, { gain: 0.45 * k, rate: 0.8 }); this.play('e_power', t, { gain: 0.3 * k, rate: 1.2 }); } break; }
      case 'mk_spread': [2637, 2093, 1568].forEach((f, i) => this._osc('sine', f, t + i * 0.07, 0.25, 0.05, d, { verb: 0.3 })); if (has) this.play('bding' + (1 + R(4)), t, { gain: 0.4, rate: 1.1 }); break;
      case 'mk_tower': if (has) { this.play('pbell', t, { gain: 0.5, verb: 0.5 }); this.play('e_charge', t, { gain: 0.25, rate: 0.8 }); } this._osc('sine', 196, t, 0.9, 0.05, d, { a: 0.15 }); break;
      case 'mk_summon': if (has) { this.play('summon', t, { gain: 0.45, rate: 0.85, verb: 0.4 }); this.play('creak', t + 0.1, { gain: 0.4 }); } break;
      case 'mk_raidwide': if (has) { this.play('gong_soft', t, { gain: 0.6, verb: 0.6 }); this.play('rumble', t, { gain: 0.5, fadeIn: 0.3 }); } this._sub(t, 55, 35, 1.4, 0.3); break;
      case 'mk_omen': if (has) this.play('e_charge', t, { gain: 0.22, rate: 1.3 }); this._noise(t, 0.35, 0.08, d, { bp: 1800, sweep: 600, q: 2 }); this._osc('sine', 2349, t, 0.15, 0.025, d); break;

      // ---- the Warden ----
      case 'b_windup':
        if (!has) break;
        if (opts.kind === 'cleave') { this.play('whoosh_air', t, { gain: 0.5, rate: 0.6 }); this.play('creak', t, { gain: 0.5, rate: 0.8 }); }
        else if (opts.kind === 'out') { this.play('e_chargeup', t, { gain: 0.5, rate: 0.8 }); this.play('rumble', t, { gain: 0.45 }); }
        else if (opts.kind === 'in') { this.play('bellarp', t, { gain: 0.45, rate: 0.7, verb: 0.5 }); this.play('e_charge', t, { gain: 0.35, rate: 0.7 }); }
        else if (opts.kind === 'buster') { this.play('e_power', t, { gain: 0.5, rate: 0.8 }); this.play('creak', t, { gain: 0.4 }); }
        else { this.play('fire_cast', t, { gain: 0.45, rate: 0.85, verb: 0.3 }); this.play('e_chargeup', t, { gain: 0.3 }); }
        break;
      case 'b_sweep': this._noise(t, 0.5, 0.3, d, { bp: 400, sweep: 2400, q: 0.8 });
        if (has) { this.play('wwhoosh' + (1 + R(3)), t, { gain: 0.8, rate: 0.7 }); this.play('metalhit', t + 0.08, { gain: 0.6, rate: 0.7 }); this.play('bellhit' + R(3), t + 0.05, { gain: 0.5, rate: 0.7, verb: 0.4 }); this.play('rockfall', t + 0.1, { gain: 0.35 }); }
        this._sub(t, 80, 35, 0.5, 0.4); break;
      case 'b_slam': if (has) { this.play('quake', t, { gain: 0.9 }); this.play('rockbreak', t, { gain: 0.8 }); this.play('expl' + (1 + R(2)), t, { gain: 0.7 }); this.play('timp_2', t, { gain: 0.8 }); this.play('rockfall', t + 0.25, { gain: 0.4 }); } this._sub(t, 90, 28, 0.9, 0.7); break;
      case 'b_toll': if (has) { this.note('bell', 'D4', t, { gain: 0.95, verb: 0.8, dest: d }); this.play('bellhit' + R(3), t, { gain: 0.7, rate: 0.55, verb: 0.6 }); this.play('gong', t, { gain: 0.55, verb: 0.6 }); this.play('e_boom', t + 0.05, { gain: 0.5 }); } this._sub(t, 65, 35, 1, 0.45); break;
      case 'b_spread': if (has) { for (let i = 0; i < 3; i++) this.play('fireball', t + i * 0.05, { gain: 0.45, rate: 0.85 + i * 0.12, pan: (i - 1) * 0.5 }); this.play('blast' + (1 + R(2)), t, { gain: 0.5 }); } this._sub(t, 110, 40, 0.35, 0.35); break;
      case 'b_stack': if (has) { this.play('cannonhit', t, { gain: 0.85 }); this.play('rockbreak2', t, { gain: 0.6 }); this.play('mding' + (1 + R(4)), t, { gain: 0.4, rate: 0.6, verb: 0.5 }); } this._sub(t, 100, 30, 0.7, 0.6); break;
      case 'b_towers': if (has) { this.play('bellhit1', t, { gain: 0.6, rate: 0.7, verb: 0.5 }); this.play('e_boom', t, { gain: 0.6 }); this.play('pbell', t, { gain: 0.5, rate: 0.75, verb: 0.6 }); } this._sub(t, 120, 50, 0.5, 0.35); break;
      case 'b_punch': if (has) { this.play('imp_metal', t, { gain: 0.9 }); this.play('heavy' + (1 + R(2)), t, { gain: 0.7, rate: 0.8 }); this.play('punch' + R(3), t, { gain: 0.5, rate: 0.7 }); this.play('clang', t, { gain: 0.35, rate: 0.7 }); } this._sub(t, 110, 35, 0.45, 0.6); break;
      case 'b_summon': if (has) { this.play('earthspell', t, { gain: 0.6 }); this.play('summon', t, { gain: 0.6, verb: 0.4 }); this.play('rockbreak2', t + 0.1, { gain: 0.4 }); } break;
      case 'b_final': if (has) { this.play('gong', t, { gain: 1, verb: 0.8 }); this.play('metalexpl', t, { gain: 0.9 }); this.play('quake', t, { gain: 0.9 }); this.note('bell', 'D3', t, { gain: 1, verb: 0.9, dest: d }); this.play('crash', t, { gain: 0.7, verb: 0.5 }); } this._sub(t, 60, 20, 2, 0.7); break;
      case 'b_land': if (has) { this.play('quake', t, { gain: 1 }); this.play('rockbreak', t, { gain: 0.9 }); this.play('expl' + (1 + R(2)), t, { gain: 0.8 }); this.play('timp_3', t, { gain: 1 }); this.play('crash', t, { gain: 0.5, verb: 0.5 }); this.play('rockfall', t + 0.3, { gain: 0.6 }); this.note('bell', 'D4', t + 0.02, { gain: 0.6, verb: 0.8, dest: d }); } this._sub(t, 80, 22, 1.2, 0.8); break;
      case 'b_dying': if (has) { this.play('creak', t, { gain: 0.7, rate: 0.7 }); this.play('metalhit', t + 0.3, { gain: 0.5, rate: 0.6 }); this.play('rumble', t, { gain: 0.6, fadeIn: 0.2 }); this.play('bellarp', t + 0.2, { gain: 0.4, rate: 0.5, verb: 0.7 }); } break;
      case 'b_burst': if (has) { this.play('metalexpl', t, { gain: 1 }); this.play('glassbreak', t, { gain: 0.8 }); this.play('gong', t, { gain: 0.9, verb: 0.8 }); this.play('expl1', t, { gain: 0.8 }); this.play('expl2', t + 0.12, { gain: 0.6 }); this.play('rockfall', t + 0.4, { gain: 0.6 }); } this._sub(t, 70, 20, 1.6, 0.8); break;

      // ---- party skills (v = 1 for me, quieter for allies) ----
      case 'whoosh': if (has) this.play(opts.heavy ? 'wwhoosh' + (1 + R(3)) : 'swing' + (1 + R(6)), t, { gain: (opts.heavy ? 0.5 : 0.4) * v, rate: (opts.heavy ? 0.8 : 1) + Math.random() * 0.15 }); break;
      case 'g_slash': if (has) { this.play('sclash' + (1 + R(2)), t, { gain: 0.55 * v, rate: 0.95 + Math.random() * 0.15 }); this.play('hitS' + (1 + R(2)), t, { gain: 0.4 * v }); } break;
      case 'g_finisher': if (has) { this.play('clang', t, { gain: 0.6 * v }); this.play('heavy' + (1 + R(2)), t, { gain: 0.6 * v }); this.play('sclash' + (1 + R(2)), t, { gain: 0.4 * v, rate: 0.8 }); this.note('bell', 'A5', t, { gain: 0.16 * v, verb: 0.5, dest: d }); } this._sub(t, 140, 50, 0.25, 0.3 * v); break;
      case 's_heavy': if (has) { this.play('chop', t, { gain: 0.55 * v, rate: 0.85 }); this.play('heavy' + (1 + R(2)), t, { gain: 0.55 * v }); this.play('imp_stone', t, { gain: 0.35 * v }); } this._sub(t, 120, 45, 0.25, 0.35 * v); break;
      case 's_spin': if (has) { this.play('wwhoosh' + (1 + R(3)), t - 0.1, { gain: 0.5 * v, rate: 1.1 }); this.play('heavy' + (1 + R(2)), t, { gain: 0.6 * v }); this.play('sclash' + (1 + R(2)), t + 0.06, { gain: 0.4 * v }); } this._sub(t, 130, 45, 0.3, 0.35 * v); break;
      case 'tap': if (has) this.play(opts.cls === 'medic' ? 'magic' + (1 + R(2)) : 'hitS' + (1 + R(2)), t, { gain: 0.22 * v, rate: 1.1 + Math.random() * 0.2 }); break;
      case 'm_cast': if (has) this.play('mag' + (1 + R(7)), t, { gain: 0.35 * v, rate: 1.1, verb: 0.3 }); break;
      case 'm_hit': if (has) { this.play('magic' + (1 + R(4)), t, { gain: 0.45 * v }); this.play('mding' + (1 + R(4)), t, { gain: 0.2 * v, rate: 1.4, verb: 0.4 }); } break;
      case 'm_mend': if (has) { this.play('cure' + (R(2) ? 1 : 5), t, { gain: 0.5 * v, verb: 0.4 }); this.play('bding' + (1 + R(4)), t + 0.15, { gain: 0.3 * v, rate: 1.3, verb: 0.5 }); } break;
      case 'r_shot': if (has) { this.play('latch', t, { gain: 0.42 * v, rate: 1.15 + Math.random() * 0.15 }); this.play('whoosh_air', t + 0.01, { gain: 0.3 * v, rate: 1.9 + Math.random() * 0.3 }); this.play('swing' + (1 + R(6)), t, { gain: 0.18 * v, rate: 1.7 }); } break;
      case 'r_shot_soft': if (has) { this.play('latch', t, { gain: 0.16 * v, rate: 1.3 }); this.play('whoosh_air', t, { gain: 0.12 * v, rate: 2.2 }); } break;
      case 's_leap': if (has) { this.play('whoosh_air', t, { gain: 0.5 * v, rate: 1.2 }); this.play('cloth', t, { gain: 0.35 * v }); } break;
      case 's_rend': if (has) { this.play('rockbreak', t, { gain: 0.6 * v }); this.play('heavy' + (1 + R(2)), t, { gain: 0.7 * v }); this.play('imp_stone', t, { gain: 0.5 * v }); this.play('chop', t, { gain: 0.4 * v, rate: 0.7 }); } this._sub(t, 120, 30, 0.5, 0.55 * v); break;
      case 'r_charge': if (has) this.play('e_chargeup', t, { gain: 0.45 * v, rate: 1.5 }); break;
      case 'r_snipe': if (has) { this.play('draw', t, { gain: 0.4 * v, rate: 1.3 }); this.play('wwhoosh2', t, { gain: 0.55 * v, rate: 1.3 }); this.play('heavy1', t + 0.03, { gain: 0.5 * v }); this.play('cannonhit', t + 0.04, { gain: 0.5 * v }); this.play('e_hit', t, { gain: 0.4 * v }); } this._sub(t, 150, 40, 0.35, 0.45 * v); break;
      case 'r_volley': if (has) { this.play('draw', t, { gain: 0.4 * v }); this.play('flight', t + 0.35, { gain: 0.45 * v, rate: 1.2 }); } break;
      case 'g_cover': if (has) { this.play('e_shield', t, { gain: 0.6 * v }); this.play('block' + (1 + R(4)), t, { gain: 0.6 * v }); this.play('clang', t + 0.03, { gain: 0.3 * v, rate: 1.2, verb: 0.3 }); } break;
      case 'g_rampart': if (has) { this.play('rockbreak2', t, { gain: 0.55 * v }); this.play('plate' + R(3), t, { gain: 0.6 * v }); this.play('block' + (1 + R(4)), t + 0.05, { gain: 0.5 * v }); } this._sub(t, 90, 40, 0.4, 0.35 * v); break;
      case 'g_rally': if (has) { this.play('bellarp', t + 0.3, { gain: 0.45 * v, verb: 0.5 }); this.play('e_power', t + 0.3, { gain: 0.4 * v }); } ['D4', 'A4', 'D5'].forEach((n, i) => this.note('hrn', n, t + 0.3 + i * 0.08, { gain: 0.22 * v, dur: 1, verb: 0.5, dest: d })); break;
      case 's_dash': if (has) { this.play('whoosh_air', t, { gain: 0.55 * v, rate: 1.4 }); this.play('e_teleport', t, { gain: 0.3 * v, rate: 1.3 }); } break;
      case 's_fury': if (has) { this.play('fire_whoosh', t, { gain: 0.6 * v }); this.play('e_power', t, { gain: 0.5 * v, rate: 0.8 }); this.play('roar', t, { gain: 0.15 * v, rate: 1.6 }); } this._sub(t, 100, 40, 0.5, 0.35 * v); break;
      case 'r_barrage': if (has) { this.play('latch', t, { gain: 0.5 * v }); this.play('e_power', t + 0.1, { gain: 0.45 * v, rate: 1.2 }); this.play('unsheathe', t, { gain: 0.35 * v }); } break;
      case 'lb_guard': if (has) { this.play('e_shield', t, { gain: 0.8, rate: 0.8 }); this.play('gong', t + 0.5, { gain: 0.7, verb: 0.6 }); this.play('quake', t + 0.5, { gain: 0.6 }); this.play('lbfull', t, { gain: 0.5, verb: 0.4 }); } ['D3', 'A3', 'D4', 'Fs4'].forEach((n, i) => this.note('hrn', n, t + 0.5 + i * 0.05, { gain: 0.3, dur: 2, verb: 0.6, dest: d })); break;
      case 'lb_medic': if (has) { this.play('restore', t, { gain: 0.6, verb: 0.6 }); this.play('bellarp', t + 0.3, { gain: 0.6, verb: 0.7 }); this.play('cure5', t + 0.7, { gain: 0.7, verb: 0.5 }); this.play('lbfull', t, { gain: 0.5, verb: 0.4 }); } [74, 78, 81, 86].forEach((n, i) => this.note('vns', n, t + 0.7 + i * 0.07, { gain: 0.2, dur: 2, verb: 0.7, dest: d })); break;
      case 'lb_charge': if (has) { this.play('lbcharge', t, { gain: 0.6, verb: 0.3 }); this.play('e_chargeup', t, { gain: 0.6 }); this.play('lbfull', t, { gain: 0.45, verb: 0.4 }); } break;
      case 'lb_beam': if (has) { this.play('beam', t, { gain: 0.8, rate: 0.8, verb: 0.4 }); this.play('e_boom', t, { gain: 0.7 }); this.play('wwhoosh3', t, { gain: 0.7, rate: 0.6 }); this.play('crash' in this.buf ? 'crash' : 'boom1', t + 0.05, { gain: 0.5, verb: 0.5 }); } this._sub(t, 140, 30, 0.9, 0.6); break;
      default: break;
    }
  }

  // ---------- voice (AI Caller, boss lines) ----------
  async initTts() {
    try { if (window.claude?.use) this.tts = await window.claude.use('tts'); } catch (e) { this.tts = null; }
  }
  // boss: the Warden. A slow, low, British voice with a bell struck under the line (Web Speech can't be
  // routed through WebAudio, so the room is faked: a low bell, a sub swell for the line's length, the music ducked)
  speak(text, { voice = 'rounded', rate = 1.25, pitch = 1.05, boss = false } = {}) {
    if (!this.enabled) return;
    const done = () => { this.speaking = false; this.duck(false); };
    this.speaking = true; this.duck(true);
    // some engines spell out capitals: read SILENCED as Silenced
    const said = text.replace(/\b([A-Z])([A-Z]{2,})\b/g, (w, a, b) => a + b.toLowerCase());
    if (boss) this._voiceBed(said, rate);
    if (this.tts) { this.tts.speak(said, { voice, rate: boss ? 0.85 : rate }).then(done, () => this._webSpeak(said, done, rate, pitch, boss)); return; }
    this._webSpeak(said, done, rate, pitch, boss);
  }
  _voiceBed(text, rate) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + 0.02, len = Math.min(6, (text.split(/\s+/).length * 0.42 + (text.match(/\.\.\./g) || []).length * 0.4) / Math.max(0.5, rate));
    if (this.sfxLoaded) { this.note('bell', 'D3', t, { gain: 0.35, verb: 0.8, dest: this.sfx }); this.play('gong_soft' in this.buf ? 'gong_soft' : 'gong', t, { gain: 0.25, rate: 0.5, verb: 0.8 }); }
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = 55; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.4);
    g.gain.setValueAtTime(0.12, t + len); g.gain.exponentialRampToValueAtTime(0.0001, t + len + 1.2);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + len + 1.3);
  }
  _bossVoice() {
    if (this._bv !== undefined) return this._bv;
    const vs = (typeof speechSynthesis !== 'undefined' && speechSynthesis.getVoices()) || [];
    if (!vs.length) return null;   // not loaded yet: try again next line
    const want = [/Google UK English Male/i, /\bDaniel\b/i, /Microsoft (George|Ryan)/i, /\bArthur\b/i];
    let v = null;
    for (const re of want) if ((v = vs.find((x) => re.test(x.name)))) break;
    v ||= vs.find((x) => /en-GB/i.test(x.lang) && /male|george|ryan|daniel|arthur/i.test(x.name)) || vs.find((x) => /en-GB/i.test(x.lang)) || null;
    return (this._bv = v);
  }
  _webSpeak(text, done, rate = 1.25, pitch = 1.05, boss = false) {
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = rate; u.pitch = pitch; u.onend = done; u.onerror = done;
      if (boss) { const v = this._bossVoice(); if (v) { u.voice = v; u.lang = v.lang; } }
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) { done(); }
  }
  // a buffer played backwards (the first `secs` of it): the hour rewinding
  _reversed(name, secs = 1.6) {
    const key = name + '~rev';
    if (this.buf[key]) return key;
    const b = this.buf[name]; if (!b || !this.ctx) return null;
    const n = Math.min(b.length, Math.floor(secs * b.sampleRate));
    const r = this.ctx.createBuffer(b.numberOfChannels, n, b.sampleRate);
    for (let c = 0; c < b.numberOfChannels; c++) {
      const src = b.getChannelData(c), dst = r.getChannelData(c);
      for (let j = 0; j < n; j++) dst[j] = src[n - 1 - j] * Math.min(1, j / (n * 0.15));
    }
    this.buf[key] = r; return key;
  }
}

export const audio = new Audio();
