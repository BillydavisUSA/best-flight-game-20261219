// All sound is synthesised: a puttering engine whose note follows the
// throttle, a soft chime through a ring, a thud for contact, and a
// warning warble when the wing is about to quit. M toggles mute.

export function makeAudio() {
  let ctx = null, engineOsc = null, engineGain = null, muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 420;
      engineGain = ctx.createGain(); engineGain.gain.value = 0;
      engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
      engineOsc.start();
      return true;
    } catch { return false; }
  }

  function tone(freq, seconds, type = 'sine', volume = 0.12, slideTo = null) {
    if (!ensure() || muted) return;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + seconds);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + seconds);
  }

  return {
    unlock: ensure,
    toggleMute() { muted = !muted; if (engineGain) engineGain.gain.value = 0; return muted; },
    get muted() { return muted; },
    engine(throttle, speed, flying) {
      if (!ctx || muted) return;
      const target = flying ? 0.018 + throttle * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.1);
      engineOsc.frequency.setTargetAtTime(52 + throttle * 74 + speed * 0.12, ctx.currentTime, 0.1);
    },
    ring(centre) { tone(centre ? 1180 : 880, 0.35, 'sine', 0.14, centre ? 1560 : 1170); },
    nearMiss() { tone(300, 0.18, 'triangle', 0.08, 520); },
    thud(hard) { tone(hard ? 70 : 110, 0.4, 'triangle', 0.2, 42); },
    stall() { tone(660, 0.14, 'square', 0.045); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) =>
      setTimeout(() => tone(f, 0.5, 'triangle', 0.12), i * 130)); },
  };
}
