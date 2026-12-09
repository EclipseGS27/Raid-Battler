// Boot, menus, solo setup, online lobby and the frame loop.
import { World } from './game/world.js';
import { loadAssets } from './game/assets.js';
import { Boss } from './game/boss.js';
import { Game } from './game/game.js';
import { Input } from './ui/input.js';
import { UI } from './ui/ui.js';
import { audio } from './audio/audio.js';
import { net } from './net/net.js';
import { CLASSES, CLASS_IDS, BOT_NAMES, MAX_PARTY, DIFFS } from './config.js';
import { correctOrders } from './sim/fight.js';
import { randomSeed } from './util/rng.js';
import { esc } from './util/math.js';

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
let mode = null; // solo-call | solo-team | online
const prefs = { name: store.get('name', ''), cls: store.get('cls', 'guard'), lead: store.get('lead', 3), muted: store.get('muted', false), diff: store.get('diff', store.get('pulls.normal', 0) || store.get('pulls.story', 0) ? 'normal' : 'story') };
if (!DIFFS[prefs.diff]) prefs.diff = 'normal';
let lastSolo = null;

addEventListener('resize', () => world?.resize());
if (params.get('lowfx')) world?.setQuality(0);
input.bindButton($('aRoll'), 'roll');
input.bindButton($('aAbility'), 'ability');
input.bindButton($('aRevive'), 'interact');
input.bindButton($('aCall'), 'call');
input.bindButton($('bCall'), 'call');
input.bindButton($('aStrike'), 'strike');
ui.renderNow = () => world?.render();

// ---------- boot ----------
(async function boot() {
  await loadAssets((k) => ui.bootProgress(k));
  if (!world) {
    document.querySelector('#boot .tag').textContent = 'Call It! needs 3D graphics (WebGL), which this browser or device has turned off. Try a recent Chrome, Edge, Safari or Firefox.';
    document.querySelector('#boot .bar').style.display = 'none';
    console.info('models loaded: ' + window.__modelsLoaded);
    return;
  }
  menuBoss = new Boss(world.scene, world);
  ui.show('title');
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
  else if (net.available) { el.textContent = 'Same room code, same fight. Bring a voice call.'; b.disabled = false; }
  else { el.textContent = 'Online play works when the page is open on claude.ai and shared with your friends.'; b.disabled = true; }
  if (ui.current === 'lobby') renderLobby();
}

const unlock = () => { audio.unlock(); if (!game && audio.musicMode === 'off' && !prefs.muted) audio.startMusic('menu'); };
addEventListener('pointerdown', unlock, { once: false });
addEventListener('keydown', unlock, { once: false });
document.addEventListener('click', (e) => { if (e.target.closest('button')) audio.sfxAt('click'); });

// ---------- title ----------
$('bSoloCall').onclick = () => openSetup('solo-call');
$('bSoloTeam').onclick = () => openSetup('solo-team');
$('bOnline').onclick = () => { if (net.available === false) return; $('nameIn2').value = prefs.name; $('codeIn').value = store.get('code', ''); $('joinErr').textContent = net.available ? '' : 'Still connecting…'; ui.show('joinS'); };
$('bHow').onclick = () => $('howModal').classList.add('show');
$('bHowClose').onclick = () => $('howModal').classList.remove('show');
$('bMute').onclick = () => { prefs.muted = !prefs.muted; store.set('muted', prefs.muted); audio.setMuted(prefs.muted); $('bMute').textContent = prefs.muted ? 'Sound off' : 'Sound on'; };

// ---------- solo setup ----------
function openSetup(m) {
  mode = m;
  $('setupTitle').textContent = m === 'solo-call' ? 'Practice as Caller' : 'Practice as Team';
  $('setupNote').textContent = m === 'solo-call'
    ? 'You wear the crown. Attacks show up early on your screen. Build the call on the call deck (or keys 1-4, Z, X, C, V) and press F. Your three bots do exactly what you call, right or wrong.'
    : 'An AI Caller with a voice calls every attack. You only see a late flash yourself, so move on the call. Strike on the beat (Space, click, or tap the right side) to fill the Limit gauge.';
  $('nameIn').value = prefs.name;
  $('leadIn').value = String(prefs.lead);
  ui.classPicker($('classPick'), prefs.cls, (c) => { prefs.cls = c; store.set('cls', c); });
  ui.diffPicker($('diffPick'), prefs.diff, (d) => { prefs.diff = d; store.set('diff', d); pullNote(); });
  pullNote();
  ui.show('setup');
}
function pullNote() {
  const p = store.get('pulls.' + prefs.diff, 0), b = store.get('best.' + prefs.diff, null), c = store.get('clears.' + prefs.diff, 0);
  $('pullNote').textContent = p ? `${DIFFS[prefs.diff].name}: ${p} pull${p > 1 ? 's' : ''} so far · ${c ? `${c} clear${c > 1 ? 's' : ''}` : `best: Warden at ${b?.toFixed(1)}%`}. The attack order is the same every pull: learn it.` : `${DIFFS[prefs.diff].name}: the attack order is the same every pull, so you can learn it. Sides and targets change.`;
}
$('bSetupBack').onclick = () => ui.show('title');
$('bSetupGo').onclick = () => {
  prefs.name = ($('nameIn').value.trim() || 'You').slice(0, 14); store.set('name', prefs.name);
  prefs.lead = +$('leadIn').value; store.set('lead', prefs.lead);
  startSolo(mode, randomSeed());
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
  const callerIndex = m === 'solo-call' ? 0 : members.findIndex((x) => x.bot && x.cls === 'medic') >= 0 ? members.findIndex((x) => x.bot && x.cls === 'medic') : 1;
  lastSolo = { members, seed };
  const diff = params.get('diff') && DIFFS[params.get('diff')] ? params.get('diff') : prefs.diff;
  const pull = store.get('pulls.' + diff, 0) + 1; store.set('pulls.' + diff, pull);
  launch({ mode: m, seed, diff, pull, best: store.get('best.' + diff, null), members, callerIndex, callerLead: prefs.lead, startAt: Date.now() + 4500, myIndex: 0, ownsBots: true, online: false, timeScale: +(params.get('speed') || 1), autoplay: !!params.get('autoplay'), textCalls: true });
}

function launch(setup) {
  if (game) { game.dispose(); game = null; }
  if (menuBoss) { world.scene.remove(menuBoss.root); menuBoss = null; }
  audio.unlock();
  audio.setLayer(0);
  audio.stopMusic();
  game = new Game(world, input, ui, setup);
  window.__game = game;
  const g0 = game;
  audio.setCues(game.groups.map((g) => ({ t: g.t, big: g.mechs.length > 1 || g.mechs.some((m) => ['shatter', 'enrage', 'adds'].includes(m.kind)) })));
  audio.startMusic('fight', () => g0.t);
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
addEventListener('keydown', (e) => { if (e.key === 'Escape' && game && !game.over) $('bQuit').click(); });

// ---------- results ----------
const origOver = ui.fightOver.bind(ui);
ui.fightOver = (g) => {
  const d = g.diffId, pct = (g.bossHp() / g.maxBossHp) * 100;
  if (!g.s.online) {
    if (g.over === 'victory') store.set('clears.' + d, store.get('clears.' + d, 0) + 1);
    const b = store.get('best.' + d, null); if (b == null || pct < b) store.set('best.' + d, pct);
  }
  origOver(g);
};
$('bShare').onclick = () => ui.shareCard();
$('bReplay').onclick = () => ui.playReplay();
$('bRetry').onclick = () => { if (!game) return; startSolo(game.s.mode, randomSeed(), { keepParty: true }); };
$('bSwap').onclick = () => {
  if (!game) return;
  if (game.s.online) { endGame(); ui.show('lobby'); net.set({ go: null, lob: lobbyState() }, true); renderLobby(); return; }
  startSolo(game.s.mode === 'solo-call' ? 'solo-team' : 'solo-call', randomSeed(), { keepParty: true });
};
$('bMenu').onclick = async () => { endGame(); if (net.online) await net.leave(); toMenu(); };

function endGame() { if (game) { game.dispose(); game = null; } }
function toMenu() {
  endGame();
  menuBoss = new Boss(world.scene, world);
  ui.show('title');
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
    $('readyIn').checked = false; $('wantCall').checked = false;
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
$('wantCall').onchange = pushLobby;
$('readyIn').onchange = pushLobby;
$('fillBots').onchange = renderLobby;

let joinedAt = 0;
function lobbyState() { return { n: prefs.name, c: lobbyCls, call: $('wantCall').checked ? 1 : 0, r: $('readyIn').checked ? 1 : 0, j: joinedAt }; }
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
    return `<li><span class="dot" style="background:${CLASSES[cls].color}"></span><span class="nm">${esc(String(l.n || 'Player').slice(0, 14))}${p.isMe && p.sameTab ? ' (you)' : ''}</span><span class="pill">${CLASSES[cls].name}</span>${l.call ? '<span class="pill gold">wants to call</span>' : ''}${l.r ? '<span class="pill ok">ready</span>' : ''}${p === lead ? '<span class="pill">host</span>' : ''}</li>`;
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
  let callerIndex = members.findIndex((m, i) => !m.bot && peers[i]?.presence.lob.call);
  if (callerIndex < 0) callerIndex = members.findIndex((m) => m.bot);
  if (callerIndex < 0) callerIndex = 0;
  const go = { s: randomSeed(), at: Date.now() + 5500, m: members.map((m) => [m.id, m.name, m.cls, m.bot ? 1 : 0, m.owner || '']), c: callerIndex, l: +$('leadIn2').value, d: $('diffIn2').value, tc: $('textCalls').checked ? 1 : 0 };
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
  launch({ mode: 'online', seed: go.s, diff: DIFFS[go.d] ? go.d : 'normal', textCalls: go.tc !== 0, members, callerIndex: Math.max(0, Math.min(members.length - 1, go.c | 0)), callerLead: [2, 3, 4].includes(go.l) ? go.l : 3, startAt: go.at + offset, myIndex, ownsBots: members.some((m) => m.bot && m.owner === myPeer), online: true });
}

// ---------- auto start (testing) ----------
function autoStart(kind) {
  prefs.name = prefs.name || 'George';
  if (params.get('cls')) prefs.cls = params.get('cls');
  startSolo(kind === 'team' ? 'solo-team' : 'solo-call', params.get('seed') || 'test');
}

// ---------- frame loop ----------
let last = performance.now();
let perf = { acc: 0, n: 0, level: 2, checked: 0 };
function adaptQuality(dt) {
  // drop resolution / shadows on slow devices
  perf.acc += dt; perf.n++;
  if (perf.acc < 2.5) return;
  const avg = perf.acc / perf.n; perf.acc = 0; perf.n = 0;
  if (avg > 0.045 && perf.level > 0) { perf.level--; world.setQuality(perf.level); }
}
function frame(now) {
  const dt = (now - last) / 1000; last = now;
  adaptQuality(Math.min(dt, 0.5));
  if (game) {
    game.update(dt);
    if (params.get('autocall') && game.isCaller && !game.over) {
      const g = game.callable();
      if (g && g.t - game.t < game.callerLead - 0.3) { game.draft = correctOrders(game.described(g)); game.sendCall(); }
      if (game.lbGauge() >= 100 && !game.ringAt() && !game.groups.some((gg) => gg.t > game.t && gg.t - game.t < 4)) { game.draft = ['lb']; game.sendCall(); }
    }
  } else {
    // menu: slow orbit around the idle boss
    const t = now / 1000;
    world.camTarget.set(0, 0, 0);
    world.camera.position.set(Math.sin(t * 0.08) * 17, 9 + Math.sin(t * 0.2), Math.cos(t * 0.08) * 17);
    world.camera.lookAt(0, 2.2, 0);
    menuBoss?.update(dt, t, null);
    for (const tl of world.torches) tl.light.intensity = tl.base * (0.85 + 0.15 * Math.sin(t * 9 + tl.phase));
  }
  world.render();
  requestAnimationFrame(frame);
}
if (world) requestAnimationFrame(frame);
