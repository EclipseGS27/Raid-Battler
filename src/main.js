// Boot, menus, solo setup, online lobby and the frame loop.
import { World } from './game/world.js';
import { loadAssets } from './game/assets.js';
import { loadVfx } from './game/vfx.js';
import { applySkin } from './ui/skin.js';
import { Boss } from './game/boss.js';
import { Game } from './game/game.js';
import { Input } from './ui/input.js';
import { UI } from './ui/ui.js';
import { audio } from './audio/audio.js';
import { opts, setOpt, onOpt } from './options.js';
import { setOmenPatterns } from './game/telegraphs.js';
import { net } from './net/net.js';
import { CLASSES, CLASS_IDS, BOT_NAMES, MAX_PARTY, DIFFS } from './config.js';
import { randomSeed } from './util/rng.js';
import { esc, fmtTime } from './util/math.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const store = {
  get(k, d) { try { const v = localStorage.getItem('callit.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('callit.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
};

const ui = new UI();
let world;
try { world = new World($('view')); } catch (e) { world = null; }
const input = new Input($('view'));
let game = null;
let menuBoss = null;
let mode = null; // solo | online
const prefs = { name: store.get('name', ''), cls: store.get('cls', 'guard'), lead: store.get('lead', 3), muted: store.get('muted', false), diff: store.get('diff', store.get('pulls.normal', 0) || store.get('pulls.story', 0) ? 'normal' : 'story') };
if (!DIFFS[prefs.diff]) prefs.diff = 'normal';
let lastSolo = null;

// menus and HUD scale up with the window (1920x1080 ~1.42, 2560x1440 1.6)
const uiScale = () => document.documentElement.style.setProperty('--auto', Math.min(1.6, Math.max(1, Math.min(innerWidth / 1280, innerHeight / 760))).toFixed(3));
uiScale();
addEventListener('resize', () => { world?.resize(); uiScale(); });
const GFX = { high: 2, medium: 1, low: 0, auto: 2 };
world?.setQuality(params.get('lowfx') ? 0 : GFX[opts.graphics] ?? 2);
['s1', 's2', 's3', 's4'].forEach((k) => input.bindButton($(k), k));
input.bindButton($('sWind'), 'wind');
input.bindButton($('sRoll'), 'roll');
input.bindButton($('sRevive'), 'interact');
input.bindButton($('sLb'), 'lb');
ui.renderNow = () => world?.render();

// ---------- boot ----------
(async function boot() {
  applySkin().catch(() => {});
  await Promise.all([loadAssets((k) => ui.bootProgress(k)), loadVfx().catch((e) => console.warn('vfx textures failed', String(e)))]);
  if (!world) {
    document.querySelector('#boot .tag').textContent = 'One More Pull needs 3D graphics (WebGL), which this browser or device has turned off. Try a recent Chrome, Edge, Safari or Firefox.';
    document.querySelector('#boot .bar').style.display = 'none';
    console.info('models loaded: ' + window.__modelsLoaded);
    return;
  }
  world.dress();
  menuBoss = new Boss(world.scene, world);
  ui.show('title'); dailyNote();
  audio.setMuted(prefs.muted);
  $('bMute').textContent = prefs.muted ? 'Sound off' : 'Sound on';
  net.on(updateOnlineNote);
  net.init();
  audio.initTts();
  if (params.get('auto')) autoStart(params.get('auto'));
})();

function updateOnlineNote() {
  const el = $('onlineNote'), b = $('bOnline');
  if (net.available === null) { el.textContent = 'Checking online play…'; b.disabled = false; }
  else if (net.available) { el.textContent = 'Up to 4 players in a room. Bots fill the empty slots.'; b.disabled = false; }
  else { el.textContent = 'Online play works when the page is open on claude.ai and shared with your friends.'; b.disabled = true; }
  if (ui.current === 'lobby') renderLobby();
}

const unlock = () => { audio.unlock(); if (!game && audio.musicMode === 'off' && !prefs.muted) audio.startMusic('menu'); };
addEventListener('pointerdown', unlock, { once: false });
addEventListener('keydown', unlock, { once: false });
// menu sounds: confirm on primary buttons, back on back/quit, a soft tick on hover
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (/back|quit|close|swap/i.test(b.id) || /back/i.test(b.textContent)) audio.sfxAt('back');
  else if (b.classList.contains('primary') || /Go|Retry|Solo|Start|Ready/.test(b.id)) audio.sfxAt('ok');
  else audio.sfxAt('click');
});
let lastHover = null;
document.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return;
  const b = e.target.closest('button, .cls'); if (b === lastHover) return; lastHover = b;
  if (b && !b.disabled && !document.body.classList.contains('inFight')) audio.sfxAt('hover');
});

// ---------- title ----------
$('bSolo').onclick = () => openSetup('solo');
$('bOnline').onclick = () => { if (net.available === false) return; $('nameIn2').value = prefs.name; $('codeIn').value = store.get('code', ''); $('joinErr').textContent = net.available ? '' : 'Still connecting…'; ui.show('joinS'); };
$('bHow').onclick = () => $('howModal').classList.add('show');
$('bHowClose').onclick = () => $('howModal').classList.remove('show');

// ---------- options ----------
const OPT_ROWS = [
  ['graphics', 'Graphics', [['auto', 'Auto'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']]],
  ['shake', 'Screen shake', [[1, '100%'], [0.5, '50%'], [0, 'Off']]],
  ['camera', 'Camera moves', [[true, 'On'], [false, 'Off']], 'Cinematic pushes on big moments'],
  ['hitstop', 'Hit-stop', [[true, 'On'], [false, 'Off']], 'The freeze-frame on heavy hits'],
  ['flashes', 'Flashes', [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']]],
  ['patterns', 'Colour-blind omens', [[false, 'Off'], [true, 'Stripes']], 'Stripes on every damage area; red becomes magenta'],
  ['voice', 'Warden voice', [[true, 'On'], [false, 'Captions only']]],
  ['captionBox', 'Caption box', [[false, 'Off'], [true, 'On']]],
  ['hud', 'HUD size', [[1, '100%'], [1.25, '125%'], [1.5, '150%']]],
];
function applyOpts() {
  document.body.classList.toggle('capBox', !!opts.captionBox);
  document.body.style.setProperty('--hud', opts.hud);
  setOmenPatterns(opts.patterns);
}
function renderOpts() {
  $('optGrid').innerHTML = OPT_ROWS.map(([k, label, vals, help]) => `<div class="optRow"><span>${label}${help ? `<small>${help}</small>` : ''}</span><div class="seg">${vals.map(([v, t]) => `<button data-k="${k}" data-v='${JSON.stringify(v)}' aria-pressed="${opts[k] === v}">${t}</button>`).join('')}</div></div>`).join('');
  $('optGrid').querySelectorAll('button').forEach((b) => b.onclick = () => {
    const k = b.dataset.k, v = JSON.parse(b.dataset.v);
    setOpt(k, v); audio.sfxAt('click'); renderOpts();
    if (k === 'graphics' && !game) world?.setQuality({ high: 2, medium: 1, low: 0, auto: 2 }[v]);
  });
}
onOpt(applyOpts); applyOpts();
$('bOpts').onclick = () => { renderOpts(); $('optsModal').classList.add('show'); };
$('bOptsClose').onclick = () => $('optsModal').classList.remove('show');
$('bMute').onclick = () => { prefs.muted = !prefs.muted; store.set('muted', prefs.muted); audio.setMuted(prefs.muted); $('bMute').textContent = prefs.muted ? 'Sound off' : 'Sound on'; };

// ---------- solo setup ----------
// ---------- the Daily Toll: one seed per day for everyone, a pull history to share ----------
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dailySeed = () => `daily-${today()}`;
const dailyLog = () => store.get('daily.' + today(), []);
function dailyNote() {
  const log = dailyLog(), won = log.findIndex((r) => r.win);
  $('dailyNote').textContent = !log.length ? 'Today\'s fight, the same for everyone. Share how many pulls it took.'
    : won >= 0 ? `Cleared today on pull ${won + 1}. Go again for a faster time.` : `${log.length} pull${log.length > 1 ? 's' : ''} today · best: Warden at ${Math.min(...log.map((r) => r.pct)).toFixed(1)}%`;
}
const square = (r) => (r.win ? '🟩' : r.pct < 25 ? '🟨' : r.pct < 50 ? '🟧' : r.pct < 75 ? '🟥' : '⬛');
function resultText(g) {
  const win = g.over === 'victory', pct = (g.bossHp() / g.maxBossHp) * 100;
  const cls = CLASSES[g.members[g.me].cls].name;
  if (g.s.mode === 'daily') {
    const log = dailyLog(), won = log.findIndex((r) => r.win);
    return `One More Pull · Daily Toll ${today()}\n🔔 ${won >= 0 ? `Silenced the Bell on pull ${won + 1} (${fmtTime(log[won].t)})` : `Warden at ${Math.min(...log.map((r) => r.pct)).toFixed(1)}% after ${log.length} pull${log.length > 1 ? 's' : ''}`} as ${cls}\n${log.slice(0, 20).map(square).join('')}`;
  }
  return `One More Pull · ${g.diff.name} · pull ${g.s.pull ?? 1}\n🔔 ${win ? `Silenced the Bell in ${fmtTime(g.endT ?? g.t)}` : `Warden at ${pct.toFixed(1)}%`} as ${cls}${g.coreOpen ? ' · survived the Twelfth Toll' : ''}`;
}
$('bDaily').onclick = () => openSetup('daily');
$('bCopy').onclick = async () => {
  if (!game) return;
  const text = resultText(game);
  try { if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ text }); return; } } catch (e) { /* cancelled */ }
  try { await navigator.clipboard.writeText(text); ui.toast('Result copied. Paste it in your group chat!', 'good'); } catch (e) { prompt('Copy your result:', text); }
};

function openSetup(m) {
  mode = m;
  $('setupTitle').textContent = m === 'daily' ? `Daily Toll · ${today()}` : 'Solo raid';
  $('setupNote').textContent = m === 'daily' ? `Daily Toll · ${today()} · Normal. Same attacks, sides and targets for everyone today. Pick your class.` : 'Pick your class. Bots fill the other three roles.';
  $('diffPick').parentElement.style.display = m === 'daily' ? 'none' : '';
  $('nameIn').value = prefs.name;
  ui.classPicker($('classPick'), prefs.cls, (c) => { prefs.cls = c; store.set('cls', c); });
  ui.diffPicker($('diffPick'), prefs.diff, (d) => { prefs.diff = d; store.set('diff', d); pullNote(); });
  pullNote();
  ui.show('setup');
}
function pullNote() {
  if (mode === 'daily') { const log = dailyLog(); $('pullNote').textContent = log.length ? `Today: ${log.length} pull${log.length > 1 ? 's' : ''}${log.some((r) => r.win) ? ', cleared' : `, best: Warden at ${Math.min(...log.map((r) => r.pct)).toFixed(1)}%`}.` : 'Normal difficulty. Everyone gets the same fight today.'; return; }
  const p = store.get('pulls.' + prefs.diff, 0), b = store.get('best.' + prefs.diff, null), c = store.get('clears.' + prefs.diff, 0);
  $('pullNote').textContent = p ? `${DIFFS[prefs.diff].name}: ${p} pull${p > 1 ? 's' : ''} so far · ${c ? `${c} clear${c > 1 ? 's' : ''}` : `best: Warden at ${b?.toFixed(1)}%`}. The attack order is the same every pull: learn it.` : `${DIFFS[prefs.diff].name}: the attack order is the same every pull, so you can learn it. Sides and targets change.`;
}
$('bSetupBack').onclick = () => ui.show('title');
$('bSetupGo').onclick = () => {
  prefs.name = ($('nameIn').value.trim() || 'You').slice(0, 14); store.set('name', prefs.name);
  const go = () => startSolo(mode, mode === 'daily' ? dailySeed() : randomSeed());
  // the very first climb: three lines of why, before the bell drops
  if (!store.get('seenIntro', false) && !params.get('autoplay')) {
    store.set('seenIntro', true);
    const card = $('introCard'); card.classList.add('show'); audio.sfxAt('toll', { big: true });
    $('bIntroGo').onclick = () => { card.classList.remove('show'); audio.sfxAt('ok'); go(); };
    return;
  }
  go();
};

function soloMembers(myCls) {
  const others = CLASS_IDS.filter((c) => c !== myCls);
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  const members = [{ id: 'me', name: prefs.name || 'You', cls: myCls, bot: false }];
  for (let i = 0; i < 3; i++) members.push({ id: 'b' + i, name: names[i], cls: others[i], bot: true, owner: 'me' });
  return members;
}

function startSolo(m, seed, opts = {}) {
  mode = m;
  const members = lastSolo && opts.keepParty ? lastSolo.members : soloMembers(prefs.cls);
  lastSolo = { members, seed };
  const daily = m === 'daily';
  const diff = daily ? 'normal' : params.get('diff') && DIFFS[params.get('diff')] ? params.get('diff') : prefs.diff;
  let pull, best;
  if (daily) { const log = dailyLog(); pull = log.length + 1; best = log.length ? Math.min(...log.map((r) => r.pct)) : null; }
  else { pull = store.get('pulls.' + diff, 0) + 1; store.set('pulls.' + diff, pull); best = store.get('best.' + diff, null); }
  // what the Warden remembers: your first hour ever, how often you've cleared, whether anyone ever heard thirteen
  const allClears = Object.keys(DIFFS).reduce((a, d) => a + store.get('clears.' + d, 0), 0);
  const firstEver = !store.get('seenWarden', false); store.set('seenWarden', true);
  const clears = daily ? (dailyLog().some((r) => r.win) ? 1 : 0) : store.get('clears.' + diff, 0);
  launch({ mode: m, seed, diff, pull, best, members, firstEver, clears, firstClear: allClears === 0, day: daily ? today() : null, startAt: Date.now() + 4500, myIndex: 0, ownsBots: true, online: false, timeScale: +(params.get('speed') || 1), autoplay: !!params.get('autoplay') });
}

function launch(setup) {
  if (game) { game.dispose(); game = null; }
  setup.onOver = saveResult;
  world.resetFx?.();
  if (menuBoss) { world.scene.remove(menuBoss.root); menuBoss = null; }
  audio.unlock();
  audio.setLayer(0);
  audio.stopMusic();
  game = new Game(world, input, ui, setup);
  window.__game = game;
  const g0 = game;
  audio.setCues(game.groups.map((g) => ({ t: g.t, big: g.mechs.length > 1 || g.mechs.some((m) => ['shatter', 'enrage', 'adds'].includes(m.kind)) })));
  audio.startMusic('fight', () => g0.t, g0.timeScale === 1);
}

// ---------- in-fight quit ----------
$('bQuit').onclick = async () => {
  if (!game) return;
  if (!confirmQuit) { confirmQuit = true; $('bQuit').textContent = 'Sure? Tap again'; setTimeout(() => { confirmQuit = false; $('bQuit').textContent = 'Quit'; }, 2500); return; }
  confirmQuit = false; $('bQuit').textContent = 'Quit';
  const online = game.s.online;
  endGame();
  if (online) { net.set({ f: null, lob: lobbyState() }, true); ui.show('lobby'); renderLobby(); } else toMenu();
};
let confirmQuit = false;
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && game && !game.over) $('bQuit').click();
  // R: pull again straight from the results (solo), or skip the wipe pause
  if ((e.key === 'r' || e.key === 'R') && !e.repeat && game && !game.s.online && game.over && !e.target.closest?.('input')) {
    if (ui.current === 'results' || (game.over !== 'victory' && game.overT > 0.8)) $('bRetry').click();
  }
});

// ---------- results ----------
// saved the moment the fight ends (Game._end), so pressing R through the pause loses nothing
function saveResult(g) {
  const d = g.diffId, pct = (g.bossHp() / g.maxBossHp) * 100;
  if (g.s.mode === 'daily') {
    const day = g.s.day || today(), log = store.get('daily.' + day, []);
    log.push({ win: g.over === 'victory', pct: +pct.toFixed(1), t: Math.round(g.endT ?? g.t) }); store.set('daily.' + day, log);
  } else if (!g.s.online) {
    if (g.over === 'victory') store.set('clears.' + d, store.get('clears.' + d, 0) + 1);
    const b = store.get('best.' + d, null); if (b == null || pct < b) store.set('best.' + d, pct);
  }
}
$('bShare').onclick = () => ui.shareCard();
$('bReplay').onclick = () => ui.playReplay();
$('bRetry').onclick = () => { if (!game) return; startSolo(game.s.mode, game.s.mode === 'daily' ? dailySeed() : randomSeed(), { keepParty: true }); };
$('bSwap').onclick = () => {
  if (!game) return;
  if (game.s.online) { endGame(); ui.show('lobby'); net.set({ go: null, lob: lobbyState() }, true); renderLobby(); return; }
  const m = game.s.mode; endGame(); openSetup(m === 'daily' ? 'daily' : 'solo');
};
$('bMenu').onclick = async () => { endGame(); if (net.online) await net.leave(); toMenu(); };

function endGame() { if (game) { game.dispose(); game = null; } world.resetFx?.(); }
function toMenu() {
  endGame();
  menuBoss = new Boss(world.scene, world);
  ui.show('title'); dailyNote();
  if (!prefs.muted) audio.startMusic('menu');
}

// ---------- online ----------
let lobbyCls = prefs.cls;
$('bJoinBack').onclick = () => ui.show('title');
$('bJoin').onclick = async () => {
  const code = $('codeIn').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'BELL';
  prefs.name = ($('nameIn2').value.trim() || 'Player').slice(0, 14); store.set('name', prefs.name); store.set('code', code);
  if (!net.available) { $('joinErr').textContent = 'Online play is not available in this view yet. Try again in a moment.'; return; }
  try {
    $('bJoin').disabled = true;
    await net.join(code);
    joinedAt = Date.now();
    $('lobbyCode').textContent = code;
    ui.classPicker($('classPick2'), lobbyCls, (c) => { lobbyCls = c; prefs.cls = c; store.set('cls', c); pushLobby(); });
    $('readyIn').checked = false;
    pushLobby();
    ui.show('lobby');
    renderLobby();
  } catch (e) {
    $('joinErr').textContent = 'Could not join: ' + (e?.code || e?.message || 'unknown error');
  } finally { $('bJoin').disabled = false; }
};
$('bLeave').onclick = async () => { await net.leave(); toMenu(); };
$('bNewCode').onclick = () => { const A = 'BCDFGHJKLMNPQRSTVWXZ'; let c = ''; for (let i = 0; i < 4; i++) c += A[Math.floor(Math.random() * A.length)]; $('codeIn').value = c; };
$('bCopyCode').onclick = async () => { const c = $('lobbyCode').textContent; try { await navigator.clipboard.writeText(c); ui.toast('Room code copied: ' + c, 'good'); } catch (e) { ui.toast('Room code: ' + c); } };
$('readyIn').onchange = pushLobby;
$('fillBots').onchange = renderLobby;

let joinedAt = 0;
function lobbyState() { return { n: prefs.name, c: lobbyCls, r: $('readyIn').checked ? 1 : 0, j: joinedAt }; }
function pushLobby() { net.set({ lob: lobbyState(), f: null }, true); renderLobby(); }

function lobbyPeers() {
  // the first one into the room hosts (ties: lowest id)
  return net.peers().filter((p) => p.presence?.lob && p.kind === 'viewer').sort((a, b) => ((a.presence.lob.j || 9e15) - (b.presence.lob.j || 9e15)) || (a.peer < b.peer ? -1 : 1));
}
function leaderPeer() { return lobbyPeers()[0]; }

function renderLobby() {
  if (ui.current !== 'lobby' && !(game && game.s.online)) return;
  const peers = lobbyPeers();
  const lead = leaderPeer();
  const amLeader = lead && lead.isMe && lead.sameTab;
  $('lobbyList').innerHTML = peers.map((p) => {
    const l = p.presence.lob || {};
    const cls = CLASSES[l.c] ? l.c : 'guard';
    return `<li><span class="dot" style="background:${CLASSES[cls].color}"></span><span class="nm">${esc(String(l.n || 'Player').slice(0, 14))}${p.isMe && p.sameTab ? ' (you)' : ''}</span><span class="pill">${CLASSES[cls].name}</span>${l.r ? '<span class="pill ok">ready</span>' : ''}${p === lead ? '<span class="pill">host</span>' : ''}</li>`;
  }).join('') || '<li>Connecting…</li>';
  const slots = MAX_PARTY - peers.length;
  $('hostBox').classList.toggle('show', !!amLeader);
  $('lobbyNote').textContent = peers.length > MAX_PARTY ? `Only the first ${MAX_PARTY} players fight; the rest watch the next round.` : amLeader ? (slots > 0 && $('fillBots').checked ? `${slots} bot${slots > 1 ? 's' : ''} will fill the party.` : '') : 'Waiting for the host to start.';
  // follower: start when the leader posts a fight that includes me
  if (!amLeader && lead && lead.presence.go && (!game || (game.s.online && game.over && lead.presence.go.s !== game.s.seed))) {
    const go = lead.presence.go;
    if (go && go.s && go.s !== lastGoSeen) {
      lastGoSeen = go.s;
      if (game) endGame();
      startOnline(go, lead);
    }
  }
}
let lastGoSeen = null;
net.on(() => { if (ui.current === 'lobby' || (game && game.s.online && game.over)) renderLobby(); });

$('bStart').onclick = () => {
  const peers = lobbyPeers().slice(0, MAX_PARTY);
  const me = net.me();
  const members = peers.map((p) => ({ id: p.peer, name: String(p.presence.lob.n || 'Player').slice(0, 14), cls: CLASSES[p.presence.lob.c] ? p.presence.lob.c : 'guard', bot: false }));
  if ($('fillBots').checked) {
    const used = new Set(members.map((m) => m.cls));
    let k = 0;
    while (members.length < MAX_PARTY) {
      const cls = CLASS_IDS.find((c) => !used.has(c)) || CLASS_IDS[k % 4];
      used.add(cls);
      members.push({ id: 'bot' + k, name: BOT_NAMES[k], cls, bot: true, owner: me.peer });
      k++;
    }
  }
  if (members.length < 1) return;
  const go = { s: randomSeed(), at: Date.now() + 5500, m: members.map((m) => [m.id, m.name, m.cls, m.bot ? 1 : 0, m.owner || '']), d: $('diffIn2').value };
  lastGoSeen = go.s;
  net.set({ go }, true);
  startOnline(go, me);
};

function startOnline(go, leadPeer) {
  const members = (go.m || []).slice(0, MAX_PARTY).map(([id, name, cls, bot, owner]) => ({ id: String(id), name: String(name).slice(0, 14), cls: CLASSES[cls] ? cls : 'guard', bot: !!bot, owner: String(owner || '') }));
  const myPeer = net.myId();
  const myIndex = members.findIndex((m) => m.id === myPeer);
  if (myIndex < 0) { ui.toast('A fight started without you. You will join the next one.', 'warn'); return; }
  const offset = leadPeer.isMe ? 0 : net.clockOffset(leadPeer.peer);
  launch({ mode: 'online', seed: go.s, diff: DIFFS[go.d] ? go.d : 'normal', members, startAt: go.at + offset, myIndex, ownsBots: members.some((m) => m.bot && m.owner === myPeer), online: true, autoplay: !!params.get('autoplay') });
}

// ---------- auto start (testing) ----------
function autoStart(kind) {
  prefs.name = prefs.name || 'George';
  if (params.get('cls')) prefs.cls = params.get('cls');
  startSolo('solo', params.get('seed') || 'test');
}

// ---------- frame loop ----------
let last = performance.now();
let perf = { acc: 0, n: 0, scale: 1 };
function adaptQuality(dt) {
  // Auto graphics: trade resolution for frame rate (live, no recompile); never touches shadows mid-fight
  if (!world || opts.graphics !== 'auto' || params.get('lowfx')) return;
  perf.acc += dt; perf.n++;
  if (perf.acc < 2.5) return;
  const avg = perf.acc / perf.n; perf.acc = 0; perf.n = 0;
  if (avg > 0.024 && perf.scale > 0.6) { perf.scale = Math.max(0.6, perf.scale - 0.15); world.setResScale(perf.scale); }
  else if (avg < 0.0145 && perf.scale < 1) { perf.scale = Math.min(1, perf.scale + 0.1); world.setResScale(perf.scale); }
}
function frame(now) {
  const dt = (now - last) / 1000; last = now;
  adaptQuality(Math.min(dt, 0.5));
  if (game) {
    game.update(dt);
  } else {
    // menu: slow orbit around the idle boss
    const t = now / 1000;
    world.camTarget.set(0, 0, 0);
    world.camera.position.set(Math.sin(t * 0.08) * 15, 7.5 + Math.sin(t * 0.2), Math.cos(t * 0.08) * 15);
    world.camera.lookAt(0, 2.2, 0);
    menuBoss?.update(dt, t, null);
    for (const tl of world.torches) tl.light.intensity = tl.base * (0.85 + 0.15 * Math.sin(t * 9 + tl.phase));
  }
  world.render();
  requestAnimationFrame(frame);
}
if (world) requestAnimationFrame(frame);
