// Keyboard, mouse and touch together: arrows or WASD fly, Shift/Ctrl
// work the throttle, holding the mouse steers toward the pointer, and
// on touch screens a left thumb-stick steers, right-side buttons work
// the throttle, and corner buttons pause / camera / mute / restart.
// Touch UI only appears on coarse pointers or after the first touch,
// so desktop play and dossier screenshots stay clean.

const VIEW_W = 1280, VIEW_H = 720;
// Corner buttons (top-left), in view coordinates.
const BUTTONS = [
  { key: 'p', label: '❚❚', x: 16, y: 16, w: 76, h: 64 },
  { key: 'c', label: 'CAM', x: 102, y: 16, w: 76, h: 64 },
  { key: 'm', label: 'SND', x: 188, y: 16, w: 76, h: 64 },
  { key: 'r', label: '↻', x: 274, y: 16, w: 76, h: 64 },
];
// Throttle buttons (right edge, held).
const THROTTLE_UP = { x: 1168, y: 356, w: 96, h: 104 };
const THROTTLE_DN = { x: 1168, y: 476, w: 96, h: 104 };
const inBox = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

export function makeInput(canvas) {
  const keys = new Set();
  const mouse = { down: false, x: 0, y: 0 };
  const pressed = new Set();
  const taps = [];
  const touch = {
    active: typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches,
    joy: null,          // { id, ox, oy, dx, dy }
    throttleHeld: 0,    // -1, 0, +1
    throttleIds: new Map(),
  };

  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    if (!e.repeat) pressed.add(e.key.toLowerCase());
    keys.add(e.key.toLowerCase());
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

  function toView(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / r.width * VIEW_W,
      y: (e.clientY - r.top) / r.height * VIEW_H,
    };
  }
  function setMouse(e) {
    const p = toView(e);
    mouse.x = p.x / VIEW_W * 2 - 1;
    mouse.y = p.y / VIEW_H * 2 - 1;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      touch.active = true;
      e.preventDefault();
      const p = toView(e);
      if (mode === 'flying' || mode === 'paused') {
        const btn = BUTTONS.find((b) => inBox(p, b));
        if (btn) { pressed.add(btn.key); return; }
        if (inBox(p, THROTTLE_UP)) { touch.throttleIds.set(e.pointerId, 1); return; }
        if (inBox(p, THROTTLE_DN)) { touch.throttleIds.set(e.pointerId, -1); return; }
      }
      if (mode === 'flying' && p.x < VIEW_W * 0.55 && p.y > 240 && !touch.joy) {
        touch.joy = { id: e.pointerId, ox: p.x, oy: p.y, dx: 0, dy: 0 };
        return;
      }
      taps.push(p);
      return;
    }
    mouse.down = true; setMouse(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (touch.joy && e.pointerId === touch.joy.id) {
      const p = toView(e);
      touch.joy.dx = Math.max(-1, Math.min(1, (p.x - touch.joy.ox) / 95));
      touch.joy.dy = Math.max(-1, Math.min(1, (p.y - touch.joy.oy) / 95));
      e.preventDefault();
      return;
    }
    if (e.pointerType === 'mouse') setMouse(e);
  });
  const release = (e) => {
    if (touch.joy && e.pointerId === touch.joy.id) touch.joy = null;
    touch.throttleIds.delete(e.pointerId);
    if (e.pointerType === 'mouse') mouse.down = false;
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  const held = (...names) => names.some((n) => keys.has(n));
  let mode = 'title';
  return {
    touch,
    setMode(m) { mode = m; if (m !== 'flying') touch.joy = null; },
    controls() {
      let pitch = (held('arrowup', 'w') ? 1 : 0) - (held('arrowdown', 's') ? 1 : 0);
      let roll = (held('arrowright', 'd') ? 1 : 0) - (held('arrowleft', 'a') ? 1 : 0);
      if (mouse.down) {
        roll = Math.max(-1, Math.min(1, mouse.x * 1.6));
        pitch = Math.max(-1, Math.min(1, -mouse.y * 1.6));
      }
      if (touch.joy) {
        roll = touch.joy.dx;
        pitch = -touch.joy.dy;
      }
      let throttleTouch = 0;
      for (const v of touch.throttleIds.values()) throttleTouch += v;
      const throttleDelta = (held('shift', 'e', '+', '=') ? 0.55 : 0)
        - (held('control', 'q', '-', '_') ? 0.55 : 0)
        + Math.max(-1, Math.min(1, throttleTouch)) * 0.55;
      return { pitch, roll, throttleDelta };
    },
    // One-shot key presses for menus, consumed by whoever asks first.
    takePress(...names) {
      for (const n of names) if (pressed.delete(n)) return true;
      return false;
    },
    clearPresses() { pressed.clear(); },
    takeTaps() { return taps.splice(0); },
  };
}

// Touch overlay: joystick, throttle buttons, corner buttons, and
// big tap targets on title / pause / results screens.
export function drawTouch(ctx, input, mode) {
  if (!input.touch.active) return;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const pill = (b, label, font = '700 24px system-ui, sans-serif') => {
    ctx.fillStyle = 'rgba(10,24,40,0.55)';
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(180,220,255,0.65)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = font;
    ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  };
  if (mode === 'flying' || mode === 'paused') {
    for (const b of BUTTONS) pill(b, b.label, b.label.length > 1 ? '700 20px system-ui, sans-serif' : '700 26px system-ui, sans-serif');
    pill(THROTTLE_UP, 'THR +', '700 22px system-ui, sans-serif');
    pill(THROTTLE_DN, 'THR −', '700 22px system-ui, sans-serif');
    // Joystick: floating base where the thumb landed, else a hint ring.
    const joy = input.touch.joy;
    const bx = joy ? joy.ox : 170, by = joy ? joy.oy : 545;
    ctx.fillStyle = 'rgba(10,24,40,0.35)';
    ctx.beginPath(); ctx.arc(bx, by, 92, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(180,220,255,0.6)'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = 'rgba(255,210,62,0.85)';
    ctx.beginPath();
    ctx.arc(bx + (joy ? joy.dx * 58 : 0), by + (joy ? joy.dy * 58 : 0), 38, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.font = '700 17px system-ui, sans-serif';
    if (!joy) ctx.fillText('STEER', bx, by + 118);
  } else if (mode === 'title') {
    pill({ x: VIEW_W / 2 - 190, y: 588, w: 380, h: 84 }, '▶  TAP TO TAKE OFF', '800 30px system-ui, sans-serif');
    ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillText('Tap a mission card to choose', VIEW_W / 2, 568);
  } else if (mode === 'results') {
    pill({ x: VIEW_W / 2 - 330, y: 612, w: 310, h: 76 }, '↻  FLY AGAIN', '800 27px system-ui, sans-serif');
    pill({ x: VIEW_W / 2 + 20, y: 612, w: 310, h: 76 }, 'MISSIONS', '800 27px system-ui, sans-serif');
  }
  ctx.restore();
}
