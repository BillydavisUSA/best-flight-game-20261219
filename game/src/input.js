// Keyboard and mouse together: arrows or WASD fly, Shift/Ctrl work the
// throttle, and holding the mouse steers toward the pointer like a stick.

export function makeInput(canvas) {
  const keys = new Set();
  const mouse = { down: false, x: 0, y: 0 };
  const pressed = new Set();

  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    if (!e.repeat) pressed.add(e.key.toLowerCase());
    keys.add(e.key.toLowerCase());
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  canvas.addEventListener('pointerdown', (e) => { mouse.down = true; setMouse(e); });
  addEventListener('pointerup', () => { mouse.down = false; });
  canvas.addEventListener('pointermove', setMouse);
  function setMouse(e) {
    const r = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - r.left) / r.width * 2 - 1;
    mouse.y = (e.clientY - r.top) / r.height * 2 - 1;
  }

  const held = (...names) => names.some((n) => keys.has(n));
  return {
    controls() {
      let pitch = (held('arrowup', 'w') ? 1 : 0) - (held('arrowdown', 's') ? 1 : 0);
      let roll = (held('arrowright', 'd') ? 1 : 0) - (held('arrowleft', 'a') ? 1 : 0);
      if (mouse.down) {
        roll = Math.max(-1, Math.min(1, mouse.x * 1.6));
        pitch = Math.max(-1, Math.min(1, -mouse.y * 1.6));
      }
      const throttleDelta = (held('shift', 'e', '+', '=') ? 0.55 : 0)
        - (held('control', 'q', '-', '_') ? 0.55 : 0);
      return { pitch, roll, throttleDelta };
    },
    // One-shot key presses for menus, consumed by whoever asks first.
    takePress(...names) {
      for (const n of names) if (pressed.delete(n)) return true;
      return false;
    },
    clearPresses() { pressed.clear(); },
  };
}
