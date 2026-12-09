// DOM user interface: screens, HUD, call deck, results, replay, share card.
import { CLASSES, CLASS_IDS, ARENA_R, BEAT, DIFFS } from '../config.js';
import { MECH_NAMES, correctOrders, orderText } from '../sim/fight.js';
import { fmtTime, esc, DIR4 } from '../util/math.js';
import { audio } from '../audio/audio.js';

const $ = (id) => document.getElementById(id);
const ICON = { gA: 'A', gB: 'B', gC: 'C', gD: 'D', in: 'IN', out: 'OUT', sp: 'SPREAD', tw: 'TOWERS', ad: 'SKELETONS', lb: 'RING' };
const SIDE = { N: 'north', E: 'east', S: 'south', W: 'west' };

// what the Caller is told about an attack: the facts, never the answer (Story adds the answer)
function mechTell(m, members) {
  const nm = (i) => members[i]?.name ?? `P${i + 1}`;
  switch (m.kind) {
    case 'cleave': return m.rev ? `<b class="blue">Blue sweep</b> lit on the ${SIDE[{ N: 'S', S: 'N', E: 'W', W: 'E' }[m.dir]]} half` : `<b>Sweep</b> hits the ${SIDE[m.dir]} half`;
    case 'inout': return m.out ? '<b>Slam</b> under the bell' : '<b>Edge ring</b> around the outside';
    case 'spread': return '<b>Circles</b> on everyone';
    case 'stack': return `<b>Split hit</b> on ${esc(nm(m.target))}`;
    case 'towers': return `<b>${m.towers.length} towers</b> need one player each`;
    case 'buster': return `<b>Hammer</b> on ${esc(nm(m.target))}`;
    case 'adds': return '<b>Skeletons</b> walk to the bell';
    case 'shatter': return '<b>Cracked Bronze</b>: unavoidable, Phase 2';
    case 'enrage': return '<b>Final Toll</b>';
    default: return '';
  }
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
      return `<button class="cls" data-c="${id}" aria-pressed="${id === selected}"><span class="dot" style="background:${c.color}"></span><b>${c.name}</b><i>${c.hp} HP · ${c.range > 5 ? 'ranged' : 'melee'}</i><i><b style="font-size:13px">${c.ability}:</b> ${esc(c.abilityText)}</i></button>`;
    }).join('');
    el.querySelectorAll('.cls').forEach((b) => b.addEventListener('click', () => {
      el.querySelectorAll('.cls').forEach((x) => x.setAttribute('aria-pressed', x === b));
      onPick(b.dataset.c);
    }));
  }

  diffPicker(el, selected, onPick) {
    const notes = { story: 'Gentle hits. Your call deck is pre-filled with the right call.', normal: 'You read the attack and build the call yourself. Bots trust you.', savage: 'Full damage, less warning, blue sweeps hit the OTHER half. Bots follow you off a cliff.' };
    el.innerHTML = Object.entries(DIFFS).map(([id, d]) => `<button data-d="${id}" aria-pressed="${id === selected}">${d.name}</button>`).join('');
    const note = $('diffNote');
    const set = (id) => { el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.d === id)); if (note) note.textContent = notes[id]; onPick(id); };
    el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => set(b.dataset.d)));
    if (note) note.textContent = notes[selected];
  }

  toast(msg, kind = '') {
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = msg;
    const box = $('toasts');
    box.prepend(el);
    while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => el.remove(), 3000);
  }

  hurt() {
    $('vignette').classList.add('hurt');
    clearTimeout(this.hurtTimer);
    this.hurtTimer = setTimeout(() => $('vignette').classList.remove('hurt'), 260);
  }

  callBanner(text, orders, who, { mine = false, you = false } = {}) {
    $('callWho').textContent = you ? `${who} · YOU!` : who;
    $('callText').textContent = text;
    $('callIcons').innerHTML = orders.map((o) => `<span class="ic ${o[0] === 'g' && o.length === 2 ? 'wm ' + o[1].toLowerCase() : ''}">${ICON[o] ?? (o.startsWith('st') ? 'ALL ON' : o.startsWith('ru') ? 'RUN' : o)}</span>`).join('');
    const b = $('callBanner');
    b.classList.remove('show', 'you'); void b.offsetWidth;
    b.classList.add('show'); b.classList.toggle('you', you);
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => b.classList.remove('show'), mine ? 1700 : 3000);
  }

  bossLine(text) {
    const el = $('bossLine');
    el.innerHTML = `<small>The Bell Warden</small>${esc(text)}`;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(this.lineTimer); this.lineTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }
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
  ringCall(ringT) { this.ringT = ringT; $('ringCall').classList.add('show'); }

  // rhythm feedback for my strikes
  beat(grade, combo) {
    const el = $('grade');
    el.textContent = grade === 'p' ? 'PERFECT' : grade === 'g' ? 'GOOD' : grade === 'o' ? 'OFF BEAT' : 'OUT OF RANGE';
    el.className = 'grade ' + grade; void el.offsetWidth; el.classList.add('show');
    $('combo').textContent = combo >= 3 ? `${combo} combo` : '';
    $('combo').classList.toggle('hot', combo >= 12);
  }
  onBeat(bi, g) {
    const dots = $('rhythm').querySelectorAll('.beats i');
    dots.forEach((d, k) => d.classList.toggle('on', k === ((bi % 4) + 4) % 4));
    const st = $('aStrike'); st.classList.remove('beat'); void st.offsetWidth; st.classList.add('beat');
    if (this.ringT != null) {
      const left = Math.round((this.ringT - bi * BEAT) / BEAT);
      if (left >= 1 && left <= 8) { $('ringCount').textContent = left <= 4 ? String(left) : '…'; if (left <= 4) audio.sfxAt('tick'); }
      if (left <= 0) { $('ringCount').textContent = 'RING!'; }
      if (left < -1) { $('ringCall').classList.remove('show'); this.ringT = null; }
    }
  }

  // ---------- fight HUD ----------
  fightStart(game) {
    this.game = game;
    this.show('hud');
    this.ringT = null;
    $('ringCall').classList.remove('show');
    document.body.classList.toggle('isCaller', game.isCaller);
    $('callerPanel').classList.toggle('show', game.isCaller);
    $('callDeck').classList.toggle('show', game.isCaller);
    $('diffTag').textContent = game.diff.name;
    $('abilityName').textContent = CLASSES[game.members[game.me].cls].ability;
    $('party').innerHTML = game.members.map((m, i) => `<div class="pm ${i === game.me ? 'me' : ''}" id="pm${i}" style="--c:${CLASSES[m.cls].color}"><div class="top"><span>${esc(m.name)}${i === game.callerIndex ? ' <span class="pill gold">Caller</span>' : ''}</span><small>${CLASSES[m.cls].name}${m.bot ? ' · bot' : ''} <em class="vuln" title="Vulnerable: next hit +30%">VULN</em></small></div><div class="hpb"><i></i></div></div>`).join('');
    // call deck target rows
    const tgt = (row, pre, label) => { $(row).innerHTML = `<span class="lbl">${label}</span>` + game.members.map((m, i) => `<button data-o="${pre}${i}" style="--c:${CLASSES[m.cls].color}" class="who">${esc(m.name)}</button>`).join(''); };
    tgt('deckStack', 'st', 'All on'); tgt('deckRun', 'ru', 'Run out');
    $('callDeck').querySelectorAll('button[data-o]').forEach((b) => { b.onpointerdown = (e) => { e.preventDefault(); game.toggleOrder(b.dataset.o); this._deck(game); }; });
    $('toasts').innerHTML = '';
    this._lastUpNext = '';
    this.chip = 1;
  }

  _deck(g) {
    const d = new Set(g.draft);
    $('callDeck').querySelectorAll('button[data-o]').forEach((b) => b.classList.toggle('on', d.has(b.dataset.o)));
    $('draftText').textContent = g.draft.length ? orderText(g.draft, g.members, { towerOwners: null }) : matchMedia('(pointer:coarse)').matches ? 'pick orders, then tap here' : 'pick orders, then F';
    $('deckLb').classList.toggle('ready', g.lbGauge() >= 100);
  }

  fightUpdate(g) {
    const t = g.t;
    const cd = $('countdown');
    if (t < 0) {
      cd.classList.add('show');
      const caller = g.members[g.callerIndex];
      const touchHint = matchMedia('(pointer:coarse)').matches ? '<br><span class="hint">Drag on the left to move · tap the right side to strike</span>' : '';
      cd.innerHTML = `${Math.max(1, Math.ceil(-t))}<small>${g.isCaller ? 'You are the Caller. Read the attacks, build the call, press F.' : caller.bot ? `${esc(caller.name)} (AI) is your Caller. Listen, and strike on the beat.` : `${esc(caller.name)} is your Caller. Listen, and strike on the beat.`}${touchHint}</small>`;
    } else cd.classList.remove('show');
    // boss hp with a white chip trail
    const hp = g.bossHp() / g.maxBossHp;
    this.chip = Math.max(hp, this.chip - 0.0025);
    $('bossHp').style.transform = `scaleX(${hp})`;
    $('bossChip').style.transform = `scaleX(${this.chip})`;
    $('bossPct').textContent = (hp * 100).toFixed(hp < 0.1 ? 1 : 0) + '%';
    $('timer').textContent = `${fmtTime(Math.max(0, t))} / ${fmtTime(g.enrageAt)}`;
    // cast bar: names for the Caller; the team sees the bar fill but not the name until late
    const next = g.groups.find((gg) => gg.t > t);
    const cast = $('cast');
    if (next && next.t - t < 2.2 && t > 0) {
      cast.classList.add('on');
      const k = 1 - (next.t - t) / 2.2;
      $('castFill').style.transform = `scaleX(${k})`;
      const name = next.mechs.map((m) => (m.rev && g.isCaller ? 'Reversed ' : '') + MECH_NAMES[m.kind]).join(' + ');
      $('castText').textContent = g.isCaller || next.t - t < 0.7 ? name : '? ? ? ?';
      cast.classList.toggle('hidden', !g.isCaller && next.t - t >= 0.7);
    } else cast.classList.remove('on');
    // party
    g.members.forEach((m, i) => {
      const el = $('pm' + i); if (!el) return;
      const s = g.st[i];
      el.classList.toggle('down', s.down);
      el.classList.toggle('isVuln', s.vuln > t);
      el.querySelector('i').style.transform = `scaleX(${Math.max(0, s.hp / s.maxHp)})`;
    });
    // abilities + limit gauge
    const me = g.st[g.me], def = CLASSES[g.members[g.me].cls];
    $('aRoll').querySelector('i').style.height = `${Math.max(0, me.rollCd / 3) * 100}%`;
    $('aAbility').querySelector('i').style.height = `${Math.max(0, me.abilityCd / def.abilityCd) * 100}%`;
    const lb = g.lbGauge();
    $('lbFill').style.transform = `scaleX(${lb / 100})`;
    $('lb').classList.toggle('full', lb >= 100);
    $('downNote').classList.toggle('show', me.down && !g.over);
    if (g.isCaller) {
      this._deck(g);
      const ups = g.groups.filter((gg) => gg.t > t).slice(0, 2);
      const html = ups.map((gg) => {
        const called = g.calls.get(gg.idx);
        const inWindow = gg.t - t <= g.callerLead;
        if (gg.t - t > g.callerLead + 5) return '';
        const dg = g.described(gg);
        const tells = dg.mechs.map((m) => mechTell(m, g.members)).filter(Boolean).join('<br>');
        const hint = g.diff.hint && inWindow ? `<div class="say">Call: "${esc(orderText(correctOrders(dg), g.members))}"</div>` : '';
        const status = called ? `<div class="called">${called.orders.length ? 'Called: ' + esc(orderText(called.orders, g.members)) : 'Called'}</div>` : '';
        return `<div class="nx ${called ? 'done' : inWindow ? 'live' : ''}"><div class="when">${inWindow ? 'in ' + (gg.t - t).toFixed(1) + ' s' : 'next'}</div>${inWindow ? `<div class="what">${tells}</div>${hint}${status}` : '<div class="what dim">Watch the Warden…</div>'}</div>`;
      }).join('');
      const out = html || '<div class="nx"><div class="what dim">Nothing in sight. Strike on the beat and fill the Limit gauge.</div></div>';
      if (out !== this._lastUpNext) { $('upNext').innerHTML = out; this._lastUpNext = out; }
      const pending = g.callable();
      $('bCall').classList.toggle('pulse', !!pending && g.draft.length > 0);
      $('aCall').classList.toggle('pulse', !!pending);
      // Story: pre-fill the right call when an attack comes into view
      if (g.diff.hint && pending && !g.draft.length && this._hinted !== pending.idx) { this._hinted = pending.idx; g.draft = correctOrders(g.described(pending)).filter((o) => o !== 'ad'); }
    }
  }

  // ---------- results ----------
  fightOver(g) {
    this.game = g;
    this.show('results');
    const win = g.over === 'victory';
    const pct = (g.bossHp() / g.maxBossHp) * 100;
    const calls = g.callLog.filter((c) => c.orders.length);
    const right = calls.filter((c) => c.right).length;
    const acc = calls.length ? right / calls.length : 0;
    const deaths = g.st.reduce((a, s) => a + s.deaths, 0);
    const perfect = g.st.reduce((a, s) => a + s.perfects, 0), strikes = g.st.reduce((a, s) => a + s.perfects + s.goods + s.offs, 0);
    // grade
    let score = win ? 60 : Math.max(0, 50 - pct / 2);
    score += acc * 20 - deaths * 4 + (strikes ? (perfect / strikes) * 10 : 0) + (win ? Math.max(0, (240 - g.t) / 6) : 0);
    const grade = score >= 92 ? 'S' : score >= 78 ? 'A' : score >= 62 ? 'B' : score >= 40 ? 'C' : 'D';
    this.lastGrade = grade;
    $('resGrade').textContent = grade; $('resGrade').className = 'gradeBig g' + grade;
    $('resTitle').textContent = win ? 'Bell silenced!' : 'Wipe';
    const pull = g.s.pull ?? 1;
    const lastDown = g.st.map((s, i) => ({ s, i })).filter((x) => x.s.lastHitBy).map((x) => `${g.members[x.i].name}: ${x.s.lastHitBy}`);
    $('resSub').textContent = win
      ? `${g.diff.name} · pull ${pull} · cleared in ${fmtTime(g.t)} · ${deaths} fall${deaths === 1 ? '' : 's'}`
      : `${g.diff.name} · pull ${pull} · the Warden had ${pct.toFixed(1)}% left at ${fmtTime(g.t)}${g.s.best != null ? ` · best ${g.s.best.toFixed(1)}%` : ''}`;
    // awards: funny, specific, earned
    const aw = [];
    const by = (f) => g.st.map((s, i) => ({ i, v: f(s, i) })).sort((a, b) => b.v - a.v)[0];
    const top = by((s) => s.dm); aw.push(['Bell ringer', `${g.members[top.i].name}: most damage`]);
    const pc = by((s) => s.maxCombo); if (pc.v >= 8) aw.push(['On the beat', `${g.members[pc.i].name}: ${pc.v} perfect in a row`]);
    const fl = by((s) => s.deaths); if (fl.v >= 2) aw.push(['Floor inspector', `${g.members[fl.i].name}: down ${fl.v} times`]);
    const hb = by((s) => s.hits); if (hb.v >= 4) aw.push(['Hug the bell', `${g.members[hb.i].name}: took ${hb.v} big hits`]);
    const wrong = calls.filter((c) => !c.right);
    const dueN = g.groups.filter((gg) => gg.t <= g.t && gg.mechs.some((m) => !['shatter', 'enrage'].includes(m.kind))).length;
    if (wrong.length) aw.push(['Caller confession', `${wrong.length} wrong call${wrong.length > 1 ? 's' : ''} out of ${calls.length}`]);
    else if (calls.length && calls.length >= dueN) aw.push(['Flawless voice', `all ${calls.length} attacks called right`]);
    else if (dueN) aw.push(['Quiet Caller', `${dueN - calls.length} of ${dueN} attacks not called`]);
    const rings = g.ringCalls.length; if (rings) aw.push(['Ring it!', `the bell was rung ${rings} time${rings > 1 ? 's' : ''}`]);
    if (!win && lastDown.length) aw.push(['Last words', lastDown[0]]);
    this.awards = aw;
    $('resAwards').innerHTML = aw.map(([a, b]) => `<div class="aw"><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('');
    const rows = g.members.map((m, i) => {
      const s = g.st[i];
      return `<tr><td><span style="color:${CLASSES[m.cls].color};font-weight:800">${esc(m.name)}</span>${i === g.callerIndex ? ' <span class="pill gold">Caller</span>' : ''}${m.bot ? ' <small class="muted">bot</small>' : ''}</td><td class="n">${Math.round(s.dm)}</td><td class="n">${s.perfects}</td><td class="n">${s.maxCombo}</td><td class="n">${s.hits}</td><td class="n">${s.deaths}</td></tr>`;
    }).join('');
    $('resTable').innerHTML = `<tr><th>Player</th><th style="text-align:right">Damage</th><th style="text-align:right">Perfect</th><th style="text-align:right">Best combo</th><th style="text-align:right">Big hits</th><th style="text-align:right">Falls</th></tr>${rows}`;
    const leads = calls.map((c) => c.lead);
    const avg = leads.length ? leads.reduce((a, b) => a + b, 0) / leads.length : 0;
    const due = g.groups.filter((gg) => gg.t <= g.t && gg.mechs.some((m) => !['shatter', 'enrage'].includes(m.kind))).length;
    $('resCalls').innerHTML = `<h3>Calls by ${esc(g.members[g.callerIndex].name)}</h3><div class="g"><span>Called</span><b>${calls.length} of ${due}</b></div><div class="g"><span>Right</span><b>${right} of ${calls.length}</b></div><div class="g"><span>Average warning</span><b>${avg.toFixed(1)} s</b></div>`;
    $('bSwap').textContent = g.s.mode === 'solo-call' ? 'Try as Team' : g.s.mode === 'solo-team' ? 'Try as Caller' : 'Back to lobby';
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
    x.textAlign = 'center'; x.fillStyle = '#ffd04d'; x.font = '800 120px "Baloo 2",sans-serif'; x.fillText('Call It!', 540, 170);
    x.fillStyle = '#fff'; x.font = '800 74px "Baloo 2",sans-serif'; x.fillText(g.over === 'victory' ? 'BELL SILENCED' : 'WIPE', 540, 300);
    x.font = '700 42px "Baloo 2",sans-serif'; x.fillStyle = '#e8d9ef'; x.fillText($('resSub').textContent, 540, 380);
    x.font = '800 260px "Baloo 2",sans-serif'; x.fillStyle = this.lastGrade === 'S' ? '#ffd04d' : '#fff'; x.fillText(this.lastGrade, 540, 620);
    x.textAlign = 'left'; let y = 730;
    x.font = '800 44px "Baloo 2",sans-serif';
    g.members.forEach((m, i) => { x.fillStyle = CLASSES[m.cls].color; x.fillText(`${m.name}${i === g.callerIndex ? '  (Caller)' : ''}`, 90, y); x.fillStyle = '#e8d9ef'; x.textAlign = 'right'; x.fillText(`${Math.round(g.st[i].dm)} dmg · ${g.st[i].perfects} perfect`, 990, y); x.textAlign = 'left'; y += 64; });
    y += 20; x.font = '700 38px "Baloo 2",sans-serif';
    for (const [a, b] of (this.awards || []).slice(0, 5)) { x.fillStyle = '#ffd04d'; x.fillText(a, 90, y); x.fillStyle = '#fff'; x.fillText(b, 420, y); y += 56; }
    x.textAlign = 'center'; x.fillStyle = '#9a86a6'; x.font = '700 32px "Baloo 2",sans-serif'; x.fillText('One player sees the future. Everyone else listens.', 540, 1310);
    c.toBlob((b) => {
      if (!b) return;
      const url = URL.createObjectURL(b);
      const a = document.createElement('a'); a.href = url; a.download = `call-it-${g.over}-${Date.now()}.png`;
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
    const recent = g.callLog.filter((cl) => cl.at <= f.t && cl.at > f.t - 4).at(-1);
    ctx.fillText(recent ? `Called ${(f.t - recent.at).toFixed(1)} s ago: ${orderText(recent.orders, g.members)}${recent.right ? '' : '  (wrong!)'}` : `${fmtTime(f.t)} · no recent call`, 8, 14);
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
