// Test-only stand-in for the artifact `room` capability: tabs in one browser share presence
// over BroadcastChannel. Injected by the Playwright tests; never shipped.
(() => {
  const me = Math.random().toString(36).slice(2, 10);
  function makeRoom(chName) {
    const ch = new BroadcastChannel(chName);
    const map = new Map(); // peer -> {presence, updatedAt}
    let mine = {};
    const handlers = new Set();
    const snapshot = () => [...map.entries()].map(([peer, v]) => Object.freeze({ peer, by: null, isMe: peer === me, sameTab: peer === me, kind: 'viewer', guest: false, presence: v.presence, updatedAt: v.updatedAt }));
    let snap = [];
    const fire = () => { snap = snapshot(); for (const h of handlers) h({ peers: snap, joined: [], left: [], updated: [] }); };
    map.set(me, { presence: mine, updatedAt: Date.now() });
    ch.onmessage = (e) => {
      const d = e.data;
      if (d.type === 'p') { map.set(d.peer, { presence: d.presence, updatedAt: Date.now() }); fire(); }
      if (d.type === 'hello') ch.postMessage({ type: 'p', peer: me, presence: mine });
      if (d.type === 'bye') { map.delete(d.peer); fire(); }
    };
    ch.postMessage({ type: 'hello' });
    const beat = setInterval(() => ch.postMessage({ type: 'p', peer: me, presence: mine }), 700);
    const room = {
      name: chName,
      presence: async (patch) => { mine = { ...mine }; for (const [k, v] of Object.entries(patch)) { if (v === null) delete mine[k]; else mine[k] = v; } map.set(me, { presence: mine, updatedAt: Date.now() }); ch.postMessage({ type: 'p', peer: me, presence: mine }); fire(); },
      peers: () => snap,
      onPeers: (h) => { handlers.add(h); setTimeout(() => h({ peers: snapshot(), joined: snapshot(), left: [], updated: [] }), 0); return () => handlers.delete(h); },
      emit: async () => {}, on: () => () => {},
      connected: () => true, onConnection: (h) => { setTimeout(() => h(true)); return () => {}; },
      leave: async () => { clearInterval(beat); ch.postMessage({ type: 'bye', peer: me }); ch.close(); },
    };
    return room;
  }
  const lobby = { join: async (name) => makeRoom('mock-' + name), presence: async () => {}, peers: () => [], onPeers: () => () => {} };
  window.claude = { use: async (n) => (n === 'room' ? lobby : null) };
})();
