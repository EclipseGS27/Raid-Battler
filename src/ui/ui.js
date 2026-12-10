// DOM user interface: screens, HUD (party, hotbar, cast bar), results, replay, share card.
import { CLASSES, CLASS_IDS, ARENA_R, DIFFS, GCD, SECOND_WIND } from '../config.js';
import { MECH_NAMES, mechName } from '../sim/fight.js';
import { fmtTime, esc, DIR4 } from '../util/math.js';
import { audio } from '../audio/audio.js';
import { opts as OPTS, flashK } from '../options.js';
import { icon } from './skin.js';

const $ = (id) => document.getElementById(id);
const CAST_VERB = { spread: 'spread out', stack: 'stack up', towers: 'one per pillar' };
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const ROLE_BADGE = { Tank: ['T', '#3d7bd9'], Healer: ['H', '#2fa86a'], Melee: ['D', '#c9433a'], Ranged: ['D', '#c9433a'] };
// plain-language advice for whatever just knocked you down
export function deathTip(reason = '', kind = '') {
  if (/Backswing/.test(reason)) return 'Backswing (blue): it hits the OTHER half, the one the bell leans away from.';
  if (/Clapper Sweep/.test(reason)) return 'Clapper Sweep hits the half the bell leans toward. Stand on the other half.';
  if (/Bronze Slam/.test(reason)) return 'Bronze Slam: get away from the bell (outside the inner ring).';
  if (/Edge Peal/.test(reason)) return 'Edge Peal: hug the bell (inside the inner ring).';
  if (/Discord/.test(reason)) return 'Discord: everyone has a circle. Keep 3 m apart.';
  if (/Concord/.test(reason)) return 'Concord: everyone stands together on the marked player to split the hit.';
  if (/Belfry|tower/i.test(reason)) return 'Belfry Pillars: each pillar needs one player standing in it, or everyone gets hurt.';
  if (/splash/.test(reason)) return 'Stonefist splashes 3 m around its target. Give them room.';
  if (/Stonefist/.test(reason)) return 'Stonefist: in phase 1 it hits the Guard, so Rampart it. Later its target runs out, and the Guard can Cover them.';
  if (/tenth toll|eleventh toll/.test(reason)) return 'On Savage, tolls X and XI hit too. Get Ward and Rally up by the tenth strike, not the twelfth.';
  if (/Twelfth/.test(reason)) return 'The Twelfth Toll: Ward, Rally, Rampart and Bronze Wall right before the twelfth strike.';
  if (/no Guard/.test(reason)) return 'The Warden swats whoever is closest. Let the Guard stand in front of it.';
  if (/swat/.test(reason)) return 'The Warden\'s swats add up. Medic: keep the Guard topped up.';
  if (/skeleton/.test(reason)) return 'Kill the skeletons before they reach the bell. Ranger\'s Volley clears them.';
  if (/Final Toll/.test(reason)) return 'Final Toll: the Warden has to fall before the timer runs out. More damage, fewer falls.';
  if (/Cracked/.test(reason)) return 'Cracked Bronze hits everyone. Top up before phase 2.';
  return kind ? '' : '';
}

export class UI {
  constructor() {
    this.screens = ['boot', 'title', 'setup', 'joinS', 'lobby', 'hud', 'results'];
    this.bannerTimer = null;
    this.hurtTimer = null;
    this.game = null;
    this.replayAnim = null;
    this.chip = 1;
  }

  show(name) {
    for (const s of this.screens) $(s).classList.toggle('show', s === name);
    this.current = name;
    document.body.classList.toggle('inFight', name === 'hud');
  }

  bootProgress(k) { $('bootBar').style.width = Math.round(k * 100) + '%'; }

  classPicker(el, selected, onPick) {
    el.innerHTML = CLASS_IDS.map((id) => {
      const c = CLASSES[id];
      return `<button class="cls" data-c="${id}" aria-pressed="${id === selected}"><span class="dot" style="background:${c.color}"></span><b>${c.name}</b><i class="role">${c.role} · ${c.hp} HP · ${c.range > 5 ? 'ranged' : 'melee'}</i><i>${esc(c.blurb)}</i><i class="kit">${c.skills.map((k) => esc(k.name)).join(' · ')}</i></button>`;
    }).join('');
    el.querySelectorAll('.cls').forEach((b) => b.addEventListener('click', () => {
      el.querySelectorAll('.cls').forEach((x) => x.setAttribute('aria-pressed', x === b));
      onPick(b.dataset.c);
    }));
  }

  diffPicker(el, selected, onPick) {
    const notes = { story: 'The bell rings slowly. Learn the hour. Gentle hits, long casts, your tower is marked for you.', normal: 'The hour as Vael heard it. Mistakes hurt and stack Vulnerability; a sloppy party meets the Final Toll.', savage: 'The bell remembers you too. Full damage, shorter casts, and blue Backswings hit the OTHER half. Tolls X and XI land too, and Bronze Wall holds back only half.' };
    el.innerHTML = Object.entries(DIFFS).map(([id, d]) => `<button data-d="${id}" aria-pressed="${id === selected}">${d.name}</button>`).join('');
    const note = $('diffNote');
    const set = (id) => { el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.d === id)); if (note) note.textContent = notes[id]; onPick(id); };
    el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => set(b.dataset.d)));
    if (note) note.textContent = notes[selected];
  }

  toast(msg, kind = '') {
    const box0 = $('toasts');
    if ([...box0.children].some((c) => c.textContent === msg)) return;   // no duplicates
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = msg;
    const box = $('toasts');
    box.prepend(el);
    while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => el.remove(), 3000);
  }

  hurt(amount = 30) {
    if (amount < 15) return;   // chip damage gets a number, not a red screen
    $('vignette').style.setProperty('--hk', Math.min(1, amount / 70).toFixed(2));
    $('vignette').classList.add('hurt');
    clearTimeout(this.hurtTimer);
    this.hurtTimer = setTimeout(() => $('vignette').classList.remove('hurt'), 260);
  }

  // the Warden speaks: a caption, voiced for the big moments; a shout is a named attack (short, loud)
  bossLine(text, opts = {}) {
    const el = $('bossLine');
    if (opts.voice && this.voice !== false && OPTS.voice) audio.speak?.(text, { voice: 'deep', rate: /[A-Z]{3,}/.test(text) ? 0.72 : 0.8, pitch: 0.2, boss: true });
    if (opts.voice) this.voicedUntil = performance.now() + Math.max(3200, text.length * 75);
    el.innerHTML = `<small>The Bell Warden</small>${esc(text)}`;
    el.className = 'bossLine' + (opts.shout ? ' shout' : '');
    void el.offsetWidth; el.classList.add('show');
    clearTimeout(this.lineTimer); this.lineTimer = setTimeout(() => el.classList.remove('show'), opts.shout ? 2200 : Math.max(3200, text.length * 70));
  }
  // Story's lesson card: [[name, what to do], ...]; null hides it
  teach(list) {
    const el = $('teach'); if (!el) return;
    document.body.classList.toggle('teaching', !!list);
    if (!list) { el.classList.remove('show'); return; }
    el.innerHTML = `<small>New attack</small>${list.map(([n, d]) => `<b>${esc(n)}</b><span>${esc(d)}</span>`).join('')}`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    audio.sfxAt?.('lbready');
  }
  // a bot's speech bubble over its name tag; positions follow the hero each frame (updateBarks)
  bark(hero, text) {
    if (!hero) return;
    const box = $('barks'); if (!box) return;
    this.barks ||= [];
    const old = this.barks.find((b) => b.hero === hero); if (old) { old.el.remove(); this.barks.splice(this.barks.indexOf(old), 1); }
    const el = document.createElement('div'); el.className = 'bark'; el.textContent = text;
    box.appendChild(el);
    this.barks.push({ el, hero, until: performance.now() + 2600 + text.length * 40 });
  }
  updateBarks(camera) {
    if (!this.barks?.length) return;
    const now = performance.now(), w = innerWidth, h = innerHeight;
    this._v ||= camera.position.clone();
    for (const b of [...this.barks]) {
      if (now > b.until) { b.el.classList.add('out'); if (now > b.until + 300) { b.el.remove(); this.barks.splice(this.barks.indexOf(b), 1); } continue; }
      b.hero.group.getWorldPosition(this._v); this._v.y += 2.75; this._v.project(camera);
      b.el.style.transform = `translate(${((this._v.x + 1) / 2) * w}px, ${((1 - this._v.y) / 2) * h}px) translate(-50%, -100%)`;
      b.el.style.visibility = this._v.z > 1 ? 'hidden' : '';
    }
  }
  clearBarks() { for (const b of this.barks || []) b.el.remove(); this.barks = []; }
  flashWord(text, kind = '') {
    const el = $('flashWord');
    el.textContent = text; el.className = 'flashWord ' + kind;
    void el.offsetWidth; el.classList.add('show');
    clearTimeout(this.fwTimer); this.fwTimer = setTimeout(() => el.classList.remove('show'), 1300);
  }
  phaseCard(title, sub) {
    const el = $('phaseCard');
    el.querySelector('b').textContent = title; el.querySelector('span').textContent = sub;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 2200);
  }
  // the Twelfth Toll's count: a roman numeral per strike
  tollCount(k, line = '') {
    const el = $('tollCount'); if (!el) return;
    el.innerHTML = `${ROMAN[k] || k}`;
    const sub = $('tollLine');
    if (sub) { sub.textContent = line; sub.classList.add('show'); clearTimeout(this.tollLineT); this.tollLineT = setTimeout(() => sub.classList.remove('show'), k === 12 ? 2600 : 1400); }
    el.className = 'tollCount' + (k >= 10 ? ' late' : '') + (k === 12 ? ' last' : '');
    void el.offsetWidth; el.classList.add('show');
  }
  // a full-screen flash (the Final Toll, the bell bursting)
  whiteout(k = 1) {
    const el = $('whiteout'); if (!el) return;
    k = Math.min(0.6, k) * flashK(); if (k <= 0.02) return;
    el.style.setProperty('--k', k); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  }
  flashSlot(k, kind) {
    const el = $('s' + (k + 1)); if (!el) return;
    el.classList.remove('used', 'oor'); void el.offsetWidth; el.classList.add(kind);
  }

  // ---------- fight HUD ----------
  fightStart(game) {
    this._tollMode = false; this._pipK = -1; this._molten = null; this._killcam = null; document.body.classList.remove('killcam'); this._mit = ''; document.body.classList.remove('tollMode'); $('tollCount')?.classList.remove('show');
    clearTimeout(this.gradeT);
    this.game = game;
    this.show('hud');
    $('diffTag').textContent = game.diff.name;
    const def = CLASSES[game.members[game.me].cls];
    const cls = game.members[game.me].cls;
    const setIcon = (el, id) => { let ic = el.querySelector('.ic'); if (!ic) { ic = document.createElement('em'); ic.className = 'ic'; el.prepend(ic); } ic.innerHTML = icon(id); };
    def.skills.forEach((sk, k) => { const el = $('s' + (k + 1)); el.querySelector('b').textContent = sk.name; el.title = `${sk.name}: ${sk.text}${sk.cd ? ` (${sk.cd} s)` : ''}`; el.style.setProperty('--c', def.color); setIcon(el, `${cls}_${sk.id}`); });
    setIcon($('sWind'), 'wind'); setIcon($('sRoll'), 'roll'); setIcon($('sRevive'), 'revive'); setIcon($('sLb'), `${cls}_lb`);
    $('sWind').title = `Second Wind: heal 30% of your HP (${SECOND_WIND.cd} s)`;
    $('lbName').textContent = def.lb.name; $('sLb').title = `${def.lb.name}: ${def.lb.text}`;
    $('party').innerHTML = game.members.map((m, i) => { const [bl, bc] = ROLE_BADGE[CLASSES[m.cls].role] || ['?', '#666']; return `<div class="pm ${i === game.me ? 'me' : ''}" id="pm${i}" style="--c:${CLASSES[m.cls].color}"><div class="top"><span><em class="role" style="background:${bc}">${bl}</em>${esc(m.name)}</span><small>${CLASSES[m.cls].name}${m.bot ? ' · bot' : ''} <em class="st"></em></small></div><div class="hpb"><i></i><span></span></div></div>`; }).join('');
    this._lbSeg = 0;
    $('toasts').innerHTML = '';
    this.chip = 1;
  }

  fightUpdate(g) {
    const t = g.t;
    document.body.classList.toggle('fightDone', !!g.over);
    const cd = $('countdown');
    if (t < 0) {
      cd.classList.add('show');
      const touchHint = matchMedia('(pointer:coarse)').matches ? 'Drag on the left to move · tap the right side to attack' : 'Move WASD · attack Space / 1 · skills 2 3 4';
      cd.innerHTML = `${Math.max(1, Math.ceil(-t))}<small>${esc(g.diff.name)} · pull ${g.s.pull ?? 1}<br><span class="hint">${touchHint}</span></small>`;
    } else cd.classList.remove('show');
    const hp = g.bossHp() / g.maxBossHp;
    this.chip = Math.max(hp, this.chip - 0.0025);
    $('bossHp').style.transform = `scaleX(${hp})`;
    $('bossChip').style.transform = `scaleX(${this.chip})`;
    $('bossPct').textContent = (hp * 100).toFixed(hp < 0.1 ? 1 : 0) + '%' + (g.coreOpen && !g.over ? '  ·  CORE +50%' : '');
    if (!!g.coreOpen !== this._molten) { this._molten = !!g.coreOpen; document.querySelector('.bossBar')?.classList.toggle('molten', this._molten); }
    const kc = g.over === 'victory'; if (kc !== this._killcam) { this._killcam = kc; document.body.classList.toggle('killcam', kc); }
    $('timer').textContent = `${fmtTime(Math.max(0, t))} / ${fmtTime(g.enrageAt)}`;
    // cast bar: everyone sees the name and the fill, starting when the telegraph appears
    const next = g.groups.find((gg) => gg.t > t);
    const cast = $('cast');
    if (next && t > 0 && !g.over && next.t - t <= g.castLead(next)) {
      cast.classList.add('on');
      const lead = g.castLead(next);
      $('castFill').style.transform = `scaleX(${1 - (next.t - t) / lead})`;
      const hint = g.diffId !== 'savage';
      const nm = next.mechs.map((m) => mechName(m) + (hint && CAST_VERB[m.kind] ? ` · ${CAST_VERB[m.kind]}` : '')).join(' + ');
      if (nm !== this._castName) { this._castName = nm; $('castText').textContent = nm; }
      $('castLeft').textContent = (next.t - t).toFixed(1);
      cast.classList.toggle('blue', next.mechs.some((m) => m.rev));
    } else cast.classList.remove('on');
    // the Twelfth Toll gets its own HUD: twelve pips and what the party has up against it
    const tollMode = !!(next && next.mechs[0].kind === 'toll12' && t > 0 && !g.over && next.t - t <= g.castLead(next));
    if (tollMode !== this._tollMode) {
      this._tollMode = tollMode; document.body.classList.toggle('tollMode', tollMode);
      clearTimeout(this.tollHideT);
      if (!tollMode) this.tollHideT = setTimeout(() => $('tollCount')?.classList.remove('show'), g.over ? 0 : 2400);
    }
    if (tollMode) {
      const k = g.tollK || 0;
      if (k !== this._pipK) { this._pipK = k; [...$('tollPips').children].forEach((p, j) => p.className = j < k ? (j >= 9 ? 'on late' : 'on') : ''); }
      const up = (cls) => g.members.some((m, j) => m.cls === cls && !g.st[j].down);
      const myCls = g.members[g.me].cls, items = [];
      if (up('medic')) items.push(['Ward', g.st.some((o) => o.wardUntil >= t && o.wardFor.length), myCls === 'medic']);
      if (up('guard')) items.push(['Rally', g.st.some((o) => o.rallyUntil > t), myCls === 'guard'], ['Rampart', g.members.some((m, j) => m.cls === 'guard' && g.st[j].rampUntil > t), myCls === 'guard']);
      const lb = g.lbGauge(), wall = g.wallUntil > t;
      items.push(['Bronze Wall', wall, myCls === 'guard' && lb >= 100, wall ? '' : lb >= 100 ? ' (R!)' : ` (LB ${Math.floor(lb)}%)`]);
      const html = items.map(([n, ok, mine, extra = '']) => `<span class="${ok ? 'ok' : 'no'}${!ok && mine ? ' mine' : ''}">${n}${extra} ${ok ? '✓' : '✗'}</span>`).join('<b>·</b>');
      if (html !== this._mit) { $('mitList').innerHTML = html; this._mit = html; }
    }
    if (g.diffId !== 'savage' && t > 0 && !g.over) {
      const up = g.groups.filter((gg) => gg.t > t && (gg.t - t > g.castLead(gg)) && gg.t - t < 22).slice(0, 2);
      const nh = up.map((gg) => `<span>${esc(gg.mechs.map((m) => mechName(m)).join(' + '))} <b>${Math.ceil(gg.t - t - g.castLead(gg))}</b></span>`).join('');
      if (nh !== this._nh) { $('nextUp').innerHTML = nh; this._nh = nh; }
    } else if (this._nh) { $('nextUp').innerHTML = ''; this._nh = ''; }
    g.members.forEach((m, i) => {
      const el = $('pm' + i); if (!el) return;
      const s = g.st[i];
      el.classList.toggle('down', s.down);
      el.classList.toggle('isVuln', s.vuln > t);
      const st = s.down ? ['DOWN', 'down'] : s.vuln > t ? ['VULN', 'vuln'] : s.weakUntil > t ? ['WEAK', 'weak'] : g.st.some((w, j) => w.wardUntil >= t && w.wardFor.includes(i) && !s.absorbUsed?.has?.(`${j}:${w.wardUntil}`)) ? ['WARD', 'ward'] : ['', ''];
      const se = el.querySelector('.st'); if (se.textContent !== st[0]) { se.textContent = st[0]; se.className = 'st ' + st[1]; }
      el.querySelector('i').style.transform = `scaleX(${Math.max(0, s.hp / s.maxHp)})`;
      el.querySelector('.hpb span').textContent = s.down ? 'DOWN' : Math.ceil(s.hp);
    });
    // my bar, buffs, hotbar
    const me = g.st[g.me], def = CLASSES[g.members[g.me].cls];
    $('selfHp').style.transform = `scaleX(${Math.max(0, me.hp / me.maxHp)})`;
    $('selfHpT').textContent = `${Math.ceil(me.hp)} / ${me.maxHp}`;
    const buffs = [];
    if (me.rampUntil > t) buffs.push(['Rampart', me.rampUntil - t, 'b']);
    if (g.wallUntil > t) buffs.push(['Bronze Wall', g.wallUntil - t, 'b']);
    if (g.st.some((o) => o.rallyUntil > t && o.rallyFor.includes(g.me))) buffs.push(['Rally', Math.max(...g.st.map((o) => o.rallyUntil)) - t, 'b']);
    if (me.furyUntil > t) buffs.push(['Fury', me.furyUntil - t, 'p']);
    if (me.barrageUntil > t) buffs.push(['Barrage', me.barrageUntil - t, 'c']);
    if (g.st.some((w, j) => w.wardUntil >= t && w.wardFor.includes(g.me) && !me.absorbUsed.has(`${j}:${w.wardUntil}`))) buffs.push(['Ward', 0, 'g']);
    if (me.vuln > t) buffs.push(['Vulnerable +30%', me.vuln - t, 'r']);
    if (me.weakUntil > t) buffs.push(['Weakness', me.weakUntil - t, 'r']);
    if (g.coreOpen) buffs.push(['Core open: +50% damage', 0, 'p']);
    const bh = buffs.map(([n, left, c]) => `<span class="bf ${c}">${n}${left > 0 ? ' ' + Math.ceil(left) : ''}</span>`).join('');
    if (bh !== this._bh) { $('selfBuffs').innerHTML = bh; this._bh = bh; }
    def.skills.forEach((sk, k) => {
      const el = $('s' + (k + 1));
      const left = sk.gcd ? g.gcdLeft(g.me) : g.cdLeft(g.me, sk.id), tot = sk.gcd ? GCD : sk.cd;
      el.querySelector('i').style.setProperty('--p', `${(left / tot) * 100}%`);
      el.classList.toggle('cooling', left > 0);
      el.dataset.left = !sk.gcd && left > 0 ? Math.ceil(left) : '';
      if (sk.combo) el.querySelector('b').textContent = `${sk.name} ${(t - me.comboT > 6 ? 0 : me.combo) + 1}/3`;
    });
    const wl = Math.max(0, me.swAt - t);
    $('sWind').querySelector('i').style.setProperty('--p', `${(wl / SECOND_WIND.cd) * 100}%`); $('sWind').dataset.left = wl > 0 ? Math.ceil(wl) : '';
    const rl = Math.max(0, me.rollCd);
    $('sRoll').querySelector('i').style.setProperty('--p', `${(rl / 3) * 100}%`);
    const lb = g.lbGauge();
    $('lbFill').style.transform = `scaleX(${lb / 100})`;
    $('lb').classList.toggle('full', lb >= 100);
    const seg = Math.floor(lb / 33.34);
    if (seg > this._lbSeg && t > 0) { audio.sfxAt(seg >= 3 ? 'lbready' : 'tick'); if (seg >= 3) this.flashWord('LIMIT BREAK READY', 'gold'); }
    this._lbSeg = seg;
    $('sLb').classList.toggle('ready', lb >= 100);
    $('downNote').classList.toggle('show', me.down && !g.over);
    document.body.classList.toggle('meDown', !!me.down && !g.over);
    if (me.down && !g.over) {
      const key = me.lastHitBy + me.deaths;
      if (key !== this._downKey) {
        this._downKey = key;
        $('downWhy').textContent = `DOWN · ${me.lastHitBy || 'knocked out'}${me.lastHitAmt ? ` · ${me.lastHitAmt >= 9000 ? 'lethal' : '-' + me.lastHitAmt}` : ''}`;
        $('downTip').textContent = deathTip(me.lastHitBy, me.lastKind);
      }
      const mi = g.members.findIndex((m, j) => m.cls === 'medic' && j !== g.me && !g.st[j].down);
      const help = [];
      if (mi >= 0) { const cd = g.cdLeft(mi, 'raise'); help.push(cd > 0 ? `${g.members[mi].name} can Raise in ${Math.ceil(cd)} s` : `${g.members[mi].name} can Raise you now`); }
      const rv = g.st.findIndex((o) => o.rv && o.rv[0] === g.me);
      if (rv >= 0) help.push(`${g.members[rv].name} is reviving you ${Math.round(g.st[rv].rv[1] * 100)}%`);
      if (g.lbGauge() >= 100 && mi >= 0) help.push('Dawn Chorus (Medic LB) would bring everyone back');
      const hh = help.join(' · ');
      if (hh !== this._dh) { $('downHelp').textContent = hh; this._dh = hh; }
    }
  }

  // ---------- results ----------
  fightOver(g) {
    this.game = g;
    this.show('results');
    const win = g.over === 'victory';
    const pct = (g.bossHp() / g.maxBossHp) * 100;
    const deaths = g.st.reduce((a, s) => a + s.deaths, 0);
    const hits = g.st.reduce((a, s) => a + s.hits, 0);
    // grade: clear, speed, clean play
    let score = win ? 62 : Math.max(0, 50 - pct / 2);
    score += Math.max(0, 22 - hits * 1.5) - deaths * 4 + (win ? Math.max(0, (240 - (g.endT ?? g.t)) / 5) : 0);
    const grade = score >= 92 ? 'S' : score >= 78 ? 'A' : score >= 62 ? 'B' : score >= 40 ? 'C' : 'D';
    this.lastGrade = win ? grade : `${Math.round(pct)}%`;
    // a clear gets a letter after a beat of suspense; a wipe shows how far you got, not a scolding
    const ge = $('resGrade');
    if (win) { ge.textContent = '?'; ge.className = 'gradeBig suspense'; clearTimeout(this.gradeT); this.gradeT = setTimeout(() => { ge.textContent = grade; ge.className = 'gradeBig reveal g' + grade; audio.sfxAt(grade === 'S' ? 'perfect' : 'ok'); }, 800); }
    else if (pct < 5) { ge.innerHTML = `${pct.toFixed(1)}<small>% left</small>`; ge.className = 'gradeBig wipe close'; }
    else { ge.innerHTML = `${Math.round(100 - pct)}<small>% down</small>`; ge.className = 'gradeBig wipe'; }
    // progress against your best pull
    const done = 1 - pct / 100, best = g.s.best;
    $('resProgFill').style.width = `${(done * 100).toFixed(1)}%`;
    const pb = $('resProgBest'); pb.style.display = best != null && !win ? '' : 'none'; if (best != null) pb.style.left = `${100 - best}%`;
    $('resProgText').textContent = win ? `Cleared at ${fmtTime(g.endT ?? g.t)} · ${Math.max(0, Math.round(g.enrageAt - (g.endT ?? g.t)))} s before the Final Toll`
      : best == null ? `First pull: the Warden is ${(100 - pct).toFixed(1)}% of the way down`
      : pct < best ? `New best! ${(best - pct).toFixed(1)}% further than ever` : `Best pull: Warden at ${best.toFixed(1)}%`;
    // what killed us (or how the clear went), in plain words
    const dl = g.deathLog || [];
    const why = $('resWhy');
    if (!win && dl.length) {
      const early = dl.filter((d) => !/Final Toll/.test(d.reason));
      if (pct < 5 && dl.some((d) => /Final Toll/.test(d.reason))) {
        // a near miss is the story of the pull: say how close, and what the damage was lost to
        const c2 = {}; for (const d of early) { const k = String(d.reason).replace(/ \(.*\)/, ''); c2[k] = (c2[k] || 0) + 1; }
        const worst = Object.entries(c2).sort((a, b) => b[1] - a[1])[0];
        why.innerHTML = `<b>So close. The Warden had ${pct.toFixed(1)}% left.</b><span>${early.length ? `${early.length} fall${early.length > 1 ? 's' : ''} before the Final Toll cost the damage it needed${worst ? `, most to ${esc(worst[0])}` : ''}. One clean pull takes it.` : 'Nobody fell. Squeeze in a little more damage: hold the Limit Break for the core.'}</span>`;
        why.style.display = '';
      } else {
      const counts = {}; for (const d of dl) { const k = String(d.reason).replace(/ \(.*\)/, ''); counts[k] = (counts[k] || 0) + 1; }
      const [top, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      const first = dl[0];
      why.innerHTML = `<b>What killed us: ${esc(top)}${n > 1 ? ` ×${n}` : ''}</b><span>${esc(deathTip(dl.find((d) => d.reason.startsWith(top))?.reason || top))}</span><small>First fall: ${esc(g.members[first.i].name)} at ${fmtTime(first.t)} to ${esc(first.reason)}</small>`;
      why.style.display = '';
      }
    } else if (win) {
      const t12 = g.coreOpen;
      why.innerHTML = `<b>${t12 ? 'You survived the Twelfth Toll' : 'The Warden fell before the Twelfth Toll'}</b><span>${deaths ? `${deaths} fall${deaths > 1 ? 's' : ''} on the way.` : 'Nobody fell. Flawless.'} ${g.diffId === 'story' ? 'Ready for Normal?' : g.diffId === 'normal' ? 'Savage awaits: the bell has learned your steps.' : ''}</span>`;
      why.style.display = '';
    } else why.style.display = 'none';
    $('resTitle').textContent = win ? 'The hour ends' : 'The hour turns back';
    const pull = g.s.pull ?? 1;
    const lastDown = g.st.map((s, i) => ({ s, i })).filter((x) => x.s.lastHitBy).map((x) => `${g.members[x.i].name}: ${x.s.lastHitBy}`);
    const mode = g.s.mode === 'daily' ? 'Daily Toll' : g.diff.name;
    $('resSub').textContent = win
      ? `${mode} · pull ${pull} · cleared in ${fmtTime(g.endT ?? g.t)} · ${deaths} fall${deaths === 1 ? '' : 's'}`
      : `${mode} · pull ${pull}${pull > 1 ? ` · the hour has turned back ${pull - 1} time${pull > 2 ? 's' : ''}` : ''} · the Warden had ${pct.toFixed(1)}% left at ${fmtTime(g.endT ?? g.t)}${g.s.best != null ? ` · best ${g.s.best.toFixed(1)}%` : ''}`;
    // awards: funny, specific, earned
    const aw = [];
    const by = (f) => g.st.map((s, i) => ({ i, v: f(s, i) })).sort((a, b) => b.v - a.v)[0];
    const top = by((s) => s.dm); aw.push(['Bronze Breaker', `${g.members[top.i].name}: most damage`]);
    const hl = by((s) => s.healed); if (hl.v > 50) aw.push(['Lifeline', `${g.members[hl.i].name}: ${Math.round(hl.v)} healing`]);
    const fl = by((s) => s.deaths); if (fl.v >= 2) aw.push(['Floor inspector', `${g.members[fl.i].name}: down ${fl.v} times`]);
    const hb = by((s) => s.hits); if (hb.v >= 4) aw.push(['Hug the bell', `${g.members[hb.i].name}: took ${hb.v} big hits`]);
    const tk = by((s, i) => (g.members[i].cls === 'guard' ? s.taken : 0)); if (tk.v > 200) aw.push(['The Belfry Wall', `${g.members[tk.i].name}: soaked ${Math.round(tk.v)} damage`]);
    if (!hits && win) aw.push(['Perfect Pitch', 'nobody took a big hit']);
    if (g.coreOpen && !(g.deathLog || []).some((d) => /Twelfth/.test(d.reason))) aw.push(['Twelve for Twelve', 'nobody fell to the Twelfth Toll']);
    const rb = by((s) => s.raisedN || 0); if (rb.v >= 2) aw.push(['Rung Back', `${g.members[rb.i].name}: raised ${rb.v} times`]);
    const worst = Object.entries(g.hurtLog || {}).filter(([k]) => !/swat|Cracked|Final|soaked|shared|clean|covered/.test(k)).sort((a, b) => b[1] - a[1])[0];
    if (worst) aw.push(['Nemesis', `${worst[0]}: ${worst[1]} damage taken`]);
    if (!win && lastDown.length) aw.push(['Last words', lastDown[0]]);
    this.awards = aw;
    $('resAwards').innerHTML = aw.map(([a, b]) => `<div class="aw"><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('');
    const rows = g.members.map((m, i) => {
      const s = g.st[i];
      return `<tr><td><span style="color:${CLASSES[m.cls].color};font-weight:800">${esc(m.name)}</span> <small class="muted">${CLASSES[m.cls].role}${m.bot ? ' · bot' : ''}</small></td><td class="n">${Math.round(s.dm)}</td><td class="n">${Math.round(s.healed)}</td><td class="n">${s.hits}</td><td class="n">${s.deaths}</td></tr>`;
    }).join('');
    $('resTable').innerHTML = `<tr><th>Player</th><th style="text-align:right">Damage</th><th style="text-align:right">Healing</th><th style="text-align:right">Big hits</th><th style="text-align:right">Falls</th></tr>${rows}`;
    const top3 = Object.entries(g.hurtLog || {}).sort((a, b) => b[1] - a[1]).slice(0, 4);
    $('resCalls').innerHTML = `<h3>What hurt most</h3>${top3.map(([k, v]) => `<div class="g"><span>${esc(k)}</span><b>${v}</b></div>`).join('') || '<div class="g"><span>Nothing. Wow.</span></div>'}`;
    $('bSwap').textContent = g.s.online ? 'Back to lobby' : 'Change class';
    $('bRetry').style.display = g.s.online ? 'none' : '';
    this.drawReplay(g, null);
    $('replayNote').textContent = win ? '' : 'Watch who stood where when it went wrong.';
  }

  // a shareable PNG of the result
  shareCard() {
    const g = this.game; if (!g) return;
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    const x = c.getContext('2d');
    const grd = x.createLinearGradient(0, 0, 0, 1350); grd.addColorStop(0, '#2e1a33'); grd.addColorStop(1, '#120a18');
    x.fillStyle = grd; x.fillRect(0, 0, 1080, 1350);
    try { this.renderNow?.(); const v = document.getElementById('view'); const sw = v.width, sh = Math.min(v.height, sw * 640 / 1080); x.drawImage(v, 0, (v.height - sh) / 2, sw, sh, 0, 0, 1080, 640); } catch (e) { /* no frame */ }
    x.fillStyle = 'rgba(18,10,24,.55)'; x.fillRect(0, 0, 1080, 640);
    x.textAlign = 'center'; x.fillStyle = '#ffd04d'; x.font = '800 120px "Baloo 2",sans-serif'; x.fillText('One More Pull', 540, 170);
    x.fillStyle = '#fff'; x.font = '800 74px "Baloo 2",sans-serif'; x.fillText(g.over === 'victory' ? 'BELL SILENCED' : 'WIPE', 540, 300);
    x.font = '700 42px "Baloo 2",sans-serif'; x.fillStyle = '#e8d9ef'; x.fillText($('resSub').textContent, 540, 380);
    x.font = '800 260px "Baloo 2",sans-serif'; x.fillStyle = this.lastGrade === 'S' ? '#ffd04d' : '#fff'; x.fillText(this.lastGrade, 540, 620);
    x.textAlign = 'left'; let y = 730;
    x.font = '800 44px "Baloo 2",sans-serif';
    g.members.forEach((m, i) => { x.fillStyle = CLASSES[m.cls].color; x.fillText(`${m.name}  ·  ${CLASSES[m.cls].name}`, 90, y); x.fillStyle = '#e8d9ef'; x.textAlign = 'right'; x.fillText(`${Math.round(g.st[i].dm)} dmg${g.st[i].healed > 50 ? ` · ${Math.round(g.st[i].healed)} heal` : ''}`, 990, y); x.textAlign = 'left'; y += 64; });
    y += 20; x.font = '700 38px "Baloo 2",sans-serif';
    for (const [a, b] of (this.awards || []).slice(0, 5)) { x.fillStyle = '#ffd04d'; x.fillText(a, 90, y); x.fillStyle = '#fff'; x.fillText(b, 420, y); y += 56; }
    x.textAlign = 'center'; x.fillStyle = '#9a86a6'; x.font = '700 32px "Baloo 2",sans-serif'; x.fillText('Learn the dance. Wipe. Go again.', 540, 1310);
    c.toBlob((b) => {
      if (!b) return;
      const url = URL.createObjectURL(b);
      const a = document.createElement('a'); a.href = url; a.download = `one-more-pull-${g.over}-${Date.now()}.png`;
      document.body.appendChild(a); try { a.click(); } catch (e) { /* blocked */ } a.remove();
      // also show it, so it can be long-pressed or right-clicked to save where downloads are blocked
      let m = document.getElementById('cardModal');
      if (!m) { m = document.createElement('div'); m.id = 'cardModal'; m.className = 'modal show'; document.body.appendChild(m); m.onclick = () => m.classList.remove('show'); }
      m.innerHTML = `<div class="panel cardPanel"><img src="${url}" alt="Result card"><p class="muted tiny">Saved to your downloads if your browser allows it. Otherwise long-press or right-click the card to save it. Tap to close.</p></div>`;
      m.classList.add('show');
    }, 'image/png');
  }

  drawReplay(g, playT) {
    const cv = $('replay'), ctx = cv.getContext('2d');
    const W = cv.width, c = W / 2, R = W * 0.45 / ARENA_R;
    const frames = g.replay;
    if (!frames.length) return;
    const end = frames.at(-1).t, start = Math.max(frames[0].t, end - 10);
    const tt = playT ?? end;
    const f = frames.reduce((best, fr) => (Math.abs(fr.t - tt) < Math.abs(best.t - tt) ? fr : best), frames[0]);
    ctx.clearRect(0, 0, W, W);
    ctx.fillStyle = '#5c5267'; ctx.beginPath(); ctx.arc(c, c, ARENA_R * R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(217,169,43,.5)'; ctx.lineWidth = 2;
    for (const r of [4.3, 5.6]) { ctx.beginPath(); ctx.arc(c, c, r * R, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = '#c18a2c'; ctx.beginPath(); ctx.arc(c, c, 1.9 * R, 0, Math.PI * 2); ctx.fill();
    ctx.font = '800 16px "Baloo 2",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    [['A', 0, -1, '#ff5d5d'], ['B', 1, 0, '#ffd04d'], ['C', 0, 1, '#4da3ff'], ['D', -1, 0, '#c77dff']].forEach(([l, x, y, col]) => { ctx.fillStyle = col; ctx.fillText(l, c + x * 9.2 * R, c + y * 9.2 * R); });
    for (const gg of g.groups) {
      if (Math.abs(gg.t - f.t) > 0.6) continue;
      const a = 0.45 * (1 - Math.abs(gg.t - f.t) / 0.6);
      for (const m of gg.mechs) {
        ctx.fillStyle = `rgba(255,59,47,${a})`;
        if (m.kind === 'cleave') { const d = DIR4[m.dir]; const ang = Math.atan2(d.z, d.x); ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, ARENA_R * R, ang - Math.PI / 2, ang + Math.PI / 2); ctx.fill(); }
        if (m.kind === 'inout') { ctx.beginPath(); if (m.out) ctx.arc(c, c, 5.6 * R, 0, Math.PI * 2); else { ctx.arc(c, c, ARENA_R * R, 0, Math.PI * 2); ctx.moveTo(c + 4.3 * R, c); ctx.arc(c, c, 4.3 * R, 0, Math.PI * 2, true); } ctx.fill('evenodd'); }
        if (m.kind === 'towers') for (const w of m.towers) { ctx.fillStyle = `rgba(255,244,214,${a})`; ctx.beginPath(); ctx.arc(c + w.x * R, c + w.z * R, 1.7 * R, 0, Math.PI * 2); ctx.fill(); }
        if (m.kind === 'stack') { const p = f.p[m.target]; ctx.fillStyle = `rgba(255,208,77,${a})`; ctx.beginPath(); ctx.arc(c + p[0] * R, c + p[1] * R, 2.8 * R, 0, Math.PI * 2); ctx.fill(); }
        if (m.kind === 'spread') for (const p of f.p) { ctx.beginPath(); ctx.arc(c + p[0] * R, c + p[1] * R, 3 * R, 0, Math.PI * 2); ctx.fill(); }
        if (m.kind === 'buster') { const p = f.p[m.target]; ctx.beginPath(); ctx.arc(c + p[0] * R, c + p[1] * R, 3 * R, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.fillStyle = '#fff'; ctx.font = '700 14px "Baloo 2",sans-serif'; ctx.fillText(gg.mechs.map((m) => MECH_NAMES[m.kind]).join(' + '), c, W - 16);
    }
    f.p.forEach((p, i) => {
      ctx.fillStyle = p[2] ? '#6b6475' : CLASSES[g.members[i].cls].color;
      ctx.beginPath(); ctx.arc(c + p[0] * R, c + p[1] * R, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1e0f22'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = '700 12px "Baloo 2",sans-serif'; ctx.fillText(g.members[i].name, c + p[0] * R, c + p[1] * R - 14);
    });
    ctx.fillStyle = 'rgba(30,15,34,.85)'; ctx.fillRect(0, 0, W, 26);
    ctx.fillStyle = '#ffd04d'; ctx.textAlign = 'left'; ctx.font = '700 13px "Baloo 2",sans-serif';
    const near = g.groups.filter((gg) => gg.t <= f.t + 3 && gg.t > f.t - 1).at(0);
    ctx.fillText(near ? `${fmtTime(f.t)} · ${near.mechs.map((m) => mechName(m)).join(' + ')} ${near.t > f.t ? 'in ' + (near.t - f.t).toFixed(1) + ' s' : ''}` : fmtTime(f.t), 8, 14);
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(0, W - 4, W, 4);
    ctx.fillStyle = '#ffd04d'; ctx.fillRect(0, W - 4, W * ((f.t - start) / Math.max(0.1, end - start)), 4);
  }

  playReplay() {
    const g = this.game; if (!g || !g.replay.length) return;
    cancelAnimationFrame(this.replayAnim);
    const end = g.replay.at(-1).t, start = Math.max(g.replay[0].t, end - 10);
    const t0 = performance.now();
    const step = () => {
      const tt = start + (performance.now() - t0) / 1000;
      this.drawReplay(g, Math.min(end, tt));
      if (tt < end) this.replayAnim = requestAnimationFrame(step);
    };
    step();
  }
}
