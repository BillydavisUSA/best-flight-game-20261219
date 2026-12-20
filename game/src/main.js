// Sunspill Skies: game loop and sortie logic. Three missions down one
// valley — thread the rings, mind fuel and hull, and land at the field.
// Keyboard and mouse, synthesised sound, no network, no assets.

import { VIEW, SCORE, COURSE } from './config.js';
import { seedFromQuery, clamp } from './random.js';
import { MISSIONS, missionById } from './missions.js';
import { buildWorld } from './world.js';
import { newAircraft, stepAircraft, groundContact } from './aircraft.js';
import { makeInput, drawTouch } from './input.js';
import { makeAudio } from './audio.js';
import { drawScene } from './render.js';
import { drawHud } from './hud.js';
import { drawTitle, drawPause, drawResults } from './screens.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = makeInput(canvas);
const audio = makeAudio();
const seed = seedFromQuery();

function fitCanvas() {
  const scale = Math.min(innerWidth / VIEW.width, innerHeight / VIEW.height);
  canvas.style.width = `${Math.floor(VIEW.width * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.height * scale)}px`;
}
addEventListener('resize', fitCanvas);
fitCanvas();

const best = loadBest();
function loadBest() {
  try { return JSON.parse(localStorage.getItem('sunspill-best') ?? '{}'); }
  catch { return {}; }
}
function saveBest() {
  try { localStorage.setItem('sunspill-best', JSON.stringify(best)); } catch { /* private mode */ }
}

const state = {
  mode: 'title', selected: 0, mission: MISSIONS[0],
  world: null, plane: null, particles: [],
  score: 0, ringsThreaded: 0, elapsed: 0, time: 0,
  message: '', messageUntil: 0, flash: 0, result: null,
  camera: 'chase', stallWarnedAt: -9, rollout: 0,
};

function startSortie(mission, { demo = false } = {}) {
  state.mission = mission;
  state.world = buildWorld(seed, mission);
  state.plane = newAircraft(mission);
  state.particles = [];
  state.score = 0; state.ringsThreaded = 0; state.elapsed = 0;
  state.result = null; state.flash = 0; state.rollout = 0;
  state.message = demo ? '' : mission.brief;
  state.messageUntil = state.time + 4.5;
  if (!demo) state.mode = 'flying';
}

function say(text, seconds = 2.2) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}

function burst(x, y, colour, count = 26) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 190;
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30,
      life: 0.9, maxLife: 0.9, size: 3 + Math.random() * 5,
      colour: colour.replace(')', ',ALPHA)').replace('rgb', 'rgba'),
    });
  }
}

function checkRings(prevZ) {
  const { plane, world, mission } = state;
  for (const ring of world.rings) {
    if (ring.state !== 'waiting' || prevZ >= ring.z || plane.z < ring.z) continue;
    const dx = plane.x - ring.x, dy = plane.y - ring.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= ring.radius) {
      ring.state = 'threaded';
      state.ringsThreaded++;
      const centre = dist < 58;
      let points = SCORE.ring + (centre ? SCORE.ringCentreBonus : 0);
      if (mission.altitudeCap && plane.y > mission.altitudeCap) points = Math.round(points / 2);
      if (mission.altitudeCap && plane.y <= mission.altitudeCap) points += 40;
      state.score += points;
      say(centre ? `CENTRE! +${points}` : `Ring threaded +${points}`);
      burst(VIEW.width / 2, VIEW.height * 0.46, 'rgb(255,210,62)');
      audio.ring(centre);
    } else {
      ring.state = 'missed';
      say(dist < ring.radius * 1.7 ? 'So close — ring missed' : 'Ring missed', 1.6);
    }
  }
}

function checkObstacles(prevZ) {
  const { plane, world } = state;
  for (const obstacle of world.obstacles) {
    if (obstacle.counted || prevZ >= obstacle.z || plane.z < obstacle.z) continue;
    obstacle.counted = true;
    const dx = Math.abs(plane.x - obstacle.x);
    if (obstacle.kind === 'tower') {
      if (dx < obstacle.radius && plane.y < obstacle.height) return hitObstacle(26, 'Tower strike!');
      if (dx < obstacle.radius * 2.6 && plane.y < obstacle.height + 160) nearMiss();
    } else {
      const dist = Math.hypot(plane.x - obstacle.x, plane.y - obstacle.y);
      if (dist < obstacle.radius * 0.92) return hitObstacle(18, 'Balloon collision!');
      if (dist < obstacle.radius * 1.9) nearMiss();
    }
  }
}

function nearMiss() {
  state.score += SCORE.nearMiss;
  say(`Near miss +${SCORE.nearMiss}`, 1.4);
  audio.nearMiss();
}

function hitObstacle(damage, text) {
  state.plane.hull = Math.max(0, state.plane.hull - damage);
  state.flash = 1;
  state.plane.shake = 1;
  say(text, 2);
  audio.thud(true);
  burst(VIEW.width / 2, VIEW.height * 0.6, 'rgb(255,120,80)', 18);
  if (state.plane.hull <= 0) finishSortie(false, 'AIRCRAFT LOST', 'never arrived');
}

function finishSortie(landed, headline, touchdownText, smooth = false) {
  if (state.mode === 'results') return;
  if (landed) {
    state.score += SCORE.landing + (smooth ? SCORE.smoothLanding : 0)
      + Math.round(state.plane.fuel * SCORE.fuelBonusPerUnit)
      + Math.round(state.plane.hull * SCORE.hullBonusPerUnit);
    audio.fanfare();
  }
  state.result = { landed, headline, touchdownText, smooth };
  state.mode = 'results';
  audio.engine(0, 0, false);
  if (!best[state.mission.id] || state.score > best[state.mission.id]) {
    best[state.mission.id] = state.score;
    saveBest();
  }
}

function stepFlying(dt) {
  const { plane, mission } = state;
  state.elapsed += dt;
  const prevZ = plane.z;
  stepAircraft(plane, input.controls(), mission, state.time, dt);
  checkRings(prevZ);
  checkObstacles(prevZ);

  if (plane.stalled && state.time - state.stallWarnedAt > 0.9) {
    state.stallWarnedAt = state.time;
    audio.stall();
  }
  // Wingtip trails at speed or under g.
  if (plane.speed > 128 || Math.abs(plane.bank) > 34) {
    for (const side of [-1, 1]) {
      state.particles.push({
        x: VIEW.width / 2 + side * 252 * Math.cos(plane.bank * Math.PI / 180),
        y: VIEW.height * 0.66 + side * 252 * Math.sin(plane.bank * Math.PI / 180) * 0.82 + 34,
        vx: -side * 12, vy: 66, life: 0.55, maxLife: 0.55, size: 4,
        colour: 'rgba(255,255,255,ALPHA)',
      });
    }
  }

  const contact = groundContact(plane, state.world);
  if (contact?.kind === 'crash') {
    plane.hull = 0; state.flash = 1; audio.thud(true);
    finishSortie(false, 'CRASHED', 'the valley floor');
  } else if (contact && (contact.kind === 'landed' || contact.kind === 'field-landing')) {
    if (state.rollout === 0) {
      audio.thud(contact.hard);
      if (contact.hard) plane.hull = Math.max(5, plane.hull - 22);
      say(contact.kind === 'landed'
        ? (contact.smooth ? 'Greased it on!' : 'Touchdown at Sunspill')
        : 'Down in a field — walk to the runway', 3);
    }
    state.rollout += dt;
    plane.throttle = 0;
    plane.speed = Math.max(0, plane.speed - 26 * dt);
    plane.pitch *= 0.9; plane.bank *= 0.9;
    plane.z += plane.speed * 0.514 * dt;
    if (plane.speed < 9 || state.rollout > 4) {
      const atField = contact.kind === 'landed';
      finishSortie(atField,
        atField ? (contact.smooth ? 'SMOOTH ARRIVAL' : 'HOME AT SUNSPILL') : 'FIELD LANDING',
        `${Math.round(contact.sink)} fpm sink`, contact.smooth);
    }
  }
  if (plane.z > COURSE.length + 5200 && state.mode === 'flying') {
    finishSortie(false, 'FLEW PAST THE FIELD', 'never put her down');
  }
  audio.engine(plane.throttle, plane.speed, true);
}

function stepTitle(dt) {
  // Attract mode: the aircraft flies itself down the valley behind the
  // mission cards, banking gently toward each ring.
  const { plane, world } = state;
  const ring = world.rings.find((r) => r.state === 'waiting');
  const targetX = ring ? ring.x : 0;
  const targetY = ring ? ring.y : 1200;
  const controls = {
    roll: clamp((targetX - plane.x) / 900, -0.7, 0.7),
    pitch: clamp((targetY - plane.y) / 700, -0.6, 0.6),
    throttleDelta: (0.62 - plane.throttle) * 2,
  };
  const prevZ = plane.z;
  stepAircraft(plane, controls, state.mission, state.time, dt);
  for (const r of world.rings) if (prevZ < r.z && plane.z >= r.z) r.state = 'threaded';
  if (plane.z > COURSE.length - 3200) startSortie(state.mission, { demo: true });
}

function handleTaps() {
  for (const p of input.takeTaps()) {
    if (state.mode === 'title') {
      // Mission cards: w 356, gap 26, y 196..392 (see screens.js).
      let picked = false;
      MISSIONS.forEach((mission, i) => {
        const x = VIEW.width / 2 + (i - 1) * 382 - 178;
        if (p.x >= x && p.x <= x + 356 && p.y >= 196 && p.y <= 392) {
          state.selected = i; picked = true;
        }
      });
      if (!picked && p.y >= 588 && p.y <= 672 && Math.abs(p.x - VIEW.width / 2) <= 190) {
        audio.unlock();
        startSortie(MISSIONS[state.selected]);
      }
    } else if (state.mode === 'paused') {
      state.mode = 'flying';
    } else if (state.mode === 'results') {
      if (p.y >= 612 && p.y <= 688 && p.x < VIEW.width / 2) startSortie(state.mission);
      else if (p.y >= 612 && p.y <= 688) {
        state.mode = 'title'; startSortie(MISSIONS[state.selected], { demo: true });
      }
    }
  }
}

function handleKeys() {
  handleTaps();
  if (input.takePress('m')) say(audio.toggleMute() ? 'Sound off' : 'Sound on', 1.2);
  if (state.mode === 'title') {
    if (input.takePress('arrowleft', 'a')) state.selected = (state.selected + MISSIONS.length - 1) % MISSIONS.length;
    if (input.takePress('arrowright', 'd')) state.selected = (state.selected + 1) % MISSIONS.length;
    if (input.takePress('1')) state.selected = 0;
    if (input.takePress('2')) state.selected = 1;
    if (input.takePress('3')) state.selected = 2;
    if (input.takePress('enter', ' ')) {
      audio.unlock();
      startSortie(MISSIONS[state.selected]);
    }
  } else if (state.mode === 'flying') {
    if (input.takePress('p', 'escape')) state.mode = 'paused';
    if (input.takePress('r')) startSortie(state.mission);
    if (input.takePress('c')) {
      state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
      say(state.camera === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.2);
    }
  } else if (state.mode === 'paused') {
    if (input.takePress('p', 'enter')) state.mode = 'flying';
    if (input.takePress('r')) startSortie(state.mission);
    if (input.takePress('escape')) { state.mode = 'title'; startSortie(MISSIONS[state.selected], { demo: true }); }
  } else if (state.mode === 'results') {
    if (input.takePress('enter', 'r')) startSortie(state.mission);
    if (input.takePress('escape')) { state.mode = 'title'; startSortie(MISSIONS[state.selected], { demo: true }); }
  }
}

// Screenshot scenes: ?shot=title|play|ring|land|end poses an exact,
// honest moment of the real game for the dossier screenshots.
function poseShotScene() {
  const shot = new URLSearchParams(location.search).get('shot');
  if (!shot) return false;
  if (shot === 'title') { state.mode = 'title'; return true; }
  startSortie(MISSIONS[0]);
  const { plane, world } = state;
  if (shot === 'play' || shot === 'ring') {
    plane.z = world.rings[2].z - 330;
    plane.x = world.rings[2].x - 190;
    plane.y = world.rings[2].y + 60;
    plane.bank = 14; plane.pitch = -3; plane.speed = 132; plane.throttle = 0.74;
    plane.fuel = 76;
    world.rings[0].state = 'threaded'; world.rings[1].state = 'threaded';
    state.ringsThreaded = 2; state.score = 320; state.elapsed = 74;
    say('Ring threaded +160', 99);
  } else if (shot === 'land') {
    plane.z = world.runway.z - 620;
    plane.x = 300; plane.y = 380; plane.bank = -9; plane.pitch = -5; plane.heading = 84;
    plane.speed = 96; plane.throttle = 0.34; plane.fuel = 38;
    for (const r of world.rings) r.state = 'threaded';
    state.ringsThreaded = world.rings.length; state.score = 1640; state.elapsed = 196;
    say('Runway in sight — land her', 99);
  } else if (shot === 'end') {
    for (const r of world.rings) r.state = 'threaded';
    state.ringsThreaded = world.rings.length - 2;
    state.score = 2380; state.elapsed = 224;
    plane.fuel = 31; plane.hull = 86;
    state.result = { landed: true, headline: 'SMOOTH ARRIVAL', touchdownText: '210 fpm sink', smooth: true };
    state.mode = 'results';
  }
  const heading = Number(new URLSearchParams(location.search).get('heading'));
  if (Number.isFinite(heading) && heading) plane.heading = heading;
  return true;
}

startSortie(MISSIONS[0], { demo: true });
const posed = poseShotScene();
window.__sunspill = state; // playtest hook: lets a test pilot read the sortie

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.time += dt;
  state.flash = Math.max(0, state.flash - dt * 2.4);
  input.setMode(state.mode);
  handleKeys();
  if (!posed) {
    if (state.mode === 'title') stepTitle(dt);
    else if (state.mode === 'flying') stepFlying(dt);
  }
  for (const p of state.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt; p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);

  drawScene(ctx, state);
  if (state.mode === 'flying' || state.mode === 'paused') drawHud(ctx, state);
  if (state.mode === 'title') drawTitle(ctx, { selected: state.selected, best });
  if (state.mode === 'paused') drawPause(ctx);
  if (state.mode === 'results') drawResults(ctx, state);
  if (!posed) drawTouch(ctx, input, state.mode);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
