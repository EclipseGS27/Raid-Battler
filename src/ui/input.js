// Keyboard, gamepad and touch input, merged into one state object per frame.
export class Input {
  constructor(el) {
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered this frame
    this.touch = { id: null, ox: 0, oy: 0, x: 0, z: 0 };
    this.buttons = new Set(); // touch buttons held
    this.tapped = new Set();
    this.enabled = true;
    addEventListener('keydown', (e) => {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && this.enabled) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());
    // virtual stick on the left half of the play area
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || this.touch.id != null) return;
      if (e.clientX > innerWidth * 0.5) { this.tapped.add('strike'); return; }
      this.touch = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, z: 0 };
      this._stick(true, e.clientX, e.clientY);
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.touch.id) return;
      const dx = e.clientX - this.touch.ox, dy = e.clientY - this.touch.oy, r = 60;
      const l = Math.hypot(dx, dy);
      const k = l > r ? r / l : 1;
      this.touch.x = (dx * k) / r; this.touch.z = (dy * k) / r;
      this._stick(true, this.touch.ox, this.touch.oy, dx * k, dy * k);
    });
    const end = (e) => { if (e.pointerId === this.touch.id) { this.touch = { id: null, x: 0, z: 0 }; this._stick(false); } };
    addEventListener('pointerup', end); addEventListener('pointercancel', end);
    this.stickEl = document.getElementById('stick');
    // desktop: left click on the arena strikes
    el.addEventListener('mousedown', (e) => { if (e.button === 0) this.tapped.add('strike'); });
  }

  _stick(on, x, y, dx = 0, dy = 0) {
    if (!this.stickEl) return;
    this.stickEl.style.display = on ? 'block' : 'none';
    if (on) { this.stickEl.style.left = x + 'px'; this.stickEl.style.top = y + 'px'; this.stickEl.firstElementChild.style.transform = `translate(${dx}px, ${dy}px)`; }
  }

  bindButton(el, name) {
    const down = (e) => { e.preventDefault(); this.buttons.add(name); this.tapped.add(name); };
    const up = () => this.buttons.delete(name);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up); el.addEventListener('pointerleave', up); el.addEventListener('pointercancel', up);
  }

  state() {
    const k = this.keys, p = this.pressed, tp = this.tapped;
    let x = 0, z = 0;
    if (this.enabled) {
      if (k.has('a') || k.has('arrowleft')) x -= 1;
      if (k.has('d') || k.has('arrowright')) x += 1;
      if (k.has('w') || k.has('arrowup')) z -= 1;
      if (k.has('s') || k.has('arrowdown')) z += 1;
      x += this.touch.x; z += this.touch.z;
      const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null;
      if (gp) {
        const gx = gp.axes[0] || 0, gz = gp.axes[1] || 0;
        if (Math.hypot(gx, gz) > 0.2) { x += gx; z += gz; }
        this._gp = this._gp || {};
        const btn = (i) => !!gp.buttons[i]?.pressed;
        const edge = (i, name) => { const v = btn(i); if (v && !this._gp[i]) tp.add(name); this._gp[i] = v; };
        edge(0, 's1'); edge(2, 's2'); edge(3, 's3'); edge(1, 's4'); edge(5, 'roll'); edge(4, 'wind'); edge(6, 'lb'); edge(7, 's1');
      }
    }
    const s = {
      x, z,
      roll: p.has('shift') || p.has('l') || tp.has('roll'),

      // slot 1 also fires while held (Space/1/click), like a real hotbar spam
      slots: [p.has('1') || k.has(' ') || k.has('1') || tp.has('s1') || this.buttons.has('s1') || tp.has('strike'), p.has('2') || tp.has('s2'), p.has('3') || tp.has('s3'), p.has('4') || tp.has('s4')],
      lb: p.has('r') || tp.has('lb'),
      wind: p.has('f') || tp.has('wind'),
      interact: k.has('e') || this.buttons.has('interact'),
    };
    if (!this.enabled) { s.roll = s.lb = s.wind = false; s.slots = [false, false, false, false]; s.interact = false; }
    this.pressed.clear(); this.tapped.clear();
    return s;
  }
}
