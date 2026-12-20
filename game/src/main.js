// Sunspill Skies: game loop and sortie logic. Twelve catalog sorties
// across four regions — thread the rings, manage weight, engine
// temperature and bingo fuel, and land at the primary or divert.
// Keyboard and mouse, synthesised sound, no network, no assets.

import { VIEW, SCORE, COURSE } from './config.js';
import { seedFromQuery, clamp } from './random.js';
import { MISSIONS, missionById } from './missions.js';
import { AIRCRAFT_CATALOG, UPGRADES, fuelNeeded, BINGO_RESERVE } from './catalog.js';
import { buildWorld, groundHeight } from './world.js';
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
  aircraftIdx: 0, upgrades: ['wxRadar'],
  world: null, plane: null, particles: [],
  score: 0, ringsThreaded: 0, elapsed: 0, time: 0,
  message: '', messageUntil: 0, flash: 0, result: null,
  camera: 'chase', stallWarnedAt: -9, rollout: 0,
  log: [], light: 'morning', profile: [],
  fdr: [], fdrEvents: [], fdrClock: 0,
  bingo: false, divert: false, fuelToPrimary: 0, fuelToAlternate: 0,
  lightningFlash: 0, bingoLogged: false, tempLogged: false,
};

const LIGHTS = ['morning', 'golden', 'dusk', 'storm', 'night', 'smoke'];

function logEvent(text, fdrLabel) {
  const stamp = `${Math.floor(state.elapsed / 60)}:${String(Math.floor(state.elapsed % 60)).padStart(2, '0')}`;
  state.log.push(`${stamp} ${text}`);
  if (state.log.length > 40) state.log.shift();
  if (fdrLabel) state.fdrEvents.push({ t: state.elapsed, label: fdrLabel });
}

function startSortie(mission, { demo = false } = {}) {
  state.mission = mission;
  state.world = buildWorld(seed, mission);
  const spec = AIRCRAFT_CATALOG[state.aircraftIdx];
  state.plane = newAircraft(mission, spec.id, state.upgrades);
  state.light = mission.light;
  state.particles = [];
  state.score = 0; state.ringsThreaded = 0; state.elapsed = 0;
  state.result = null; state.flash = 0; state.rollout = 0;
  state.log = []; state.profile = [];
  state.fdr = []; state.fdrEvents = []; state.fdrClock = 0;
  state.bingo = false; state.divert = false;
  state.bingoLogged = false; state.tempLogged = false;
  state.lightningFlash = 0;
  updateBingo();
  logEvent(`${mission.name} — airborne in ${spec.name}, ${state.plane.grossKg} kg gross`, 'TAKEOFF');
  state.message = demo ? '' : mission.brief;
  state.messageUntil = state.time + 4.5;
  if (!demo) state.mode = 'flying';
}

// Bingo fuel: fuel to the primary at the current burn and ground
// speed (headwind included) plus reserve. Below that, the HUD banner
// prices push-vs-divert; V commits to the alternate.
function updateBingo() {
  const { plane, world, mission } = state;
  if (!plane || !world) return;
  const burn = Math.max(0.05, plane.burnPerSec || 0.16);
  const distHome = Math.hypot(world.runway.z - plane.z, (world.runway.x - plane.x) / 3.28);
  const alt = world.alternate;
  const distAlt = alt ? Math.hypot(alt.z - plane.z, (alt.x - plane.x) / 3.28) : Infinity;
  state.fuelToPrimary = fuelNeeded(distHome, plane.speed, mission.headwind, burn) + BINGO_RESERVE;
  state.fuelToAlternate = fuelNeeded(distAlt, plane.speed, mission.headwind, burn) + BINGO_RESERVE;
  const was = state.bingo;
  state.bingo = !plane.grounded && plane.z < world.runway.z
    && plane.fuel < state.fuelToPrimary && plane.fuel > 0;
  if (state.bingo && !was && state.mode === 'flying' && !state.bingoLogged) {
    state.bingoLogged = true;
    logEvent(`BINGO FUEL — home needs ${Math.ceil(state.fuelToPrimary)}, have ${Math.round(plane.fuel)}`, 'BINGO');
    say('BINGO FUEL — push or divert [V]', 3);
    audio.stall();
  }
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
      logEvent(`ring ${state.ringsThreaded} threaded +${points}`);
      burst(VIEW.width / 2, VIEW.height * 0.46, 'rgb(255,210,62)');
      audio.ring(centre);
    } else {
      ring.state = 'missed';
      say(dist < ring.radius * 1.7 ? 'So close — ring missed' : 'Ring missed', 1.6);
      logEvent('ring missed');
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
  logEvent(`near miss +${SCORE.nearMiss}`);
  audio.nearMiss();
}

function hitObstacle(damage, text) {
  state.plane.hull = Math.max(0, state.plane.hull - damage);
  state.flash = 1;
  state.plane.shake = 1;
  say(text, 2);
  logEvent(text.toLowerCase());
  audio.thud(true);
  burst(VIEW.width / 2, VIEW.height * 0.6, 'rgb(255,120,80)', 18);
  if (state.plane.hull <= 0) finishSortie(false, 'AIRCRAFT LOST', 'never arrived');
}

function finishSortie(landed, headline, touchdownText, smooth = false, diverted = false) {
  if (state.mode === 'results') return;
  if (landed) {
    // A diverted arrival pays 65% of the landing award: safe, not free.
    const landingPay = Math.round((SCORE.landing + (smooth ? SCORE.smoothLanding : 0))
      * (diverted ? 0.65 : 1));
    state.score += landingPay
      + Math.round(state.plane.fuel * SCORE.fuelBonusPerUnit)
      + Math.round(state.plane.hull * SCORE.hullBonusPerUnit);
    audio.fanfare();
  }
  state.result = { landed, headline, touchdownText, smooth, diverted };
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
  if (state.profile.length === 0 || plane.z - state.profile[state.profile.length - 1].z > 180) {
    state.profile.push({ z: plane.z, y: plane.y, speed: plane.speed });
  }
  const prevZ = plane.z;
  stepAircraft(plane, input.controls(), mission, state.time, dt);
  checkRings(prevZ);
  checkObstacles(prevZ);
  updateBingo();
  if (plane.overheated && !state.tempLogged) {
    state.tempLogged = true;
    logEvent(`engine temp ${Math.round(plane.engineTemp)}°C — power derating`, 'ENG TEMP');
    say('ENG TEMP — throttle back', 2.4);
  }
  if (!plane.overheated) state.tempLogged = false;
  // 4 Hz flight-data recorder for the debrief tracks.
  state.fdrClock += dt;
  if (state.fdrClock >= 0.25) {
    state.fdrClock = 0;
    state.fdr.push({
      t: state.elapsed, alt: plane.y, terrain: groundHeight(plane.x),
      ias: plane.speed, stall: plane.stallKt, fuel: plane.fuel,
      bingo: Math.min(plane.maxFuel, state.fuelToPrimary),
      temp: plane.engineTemp, g: plane.gLoad, x: plane.x, z: plane.z,
    });
    if (state.fdr.length > 2400) state.fdr.shift();
  }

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
  } else if (contact && contact.kind !== 'crash') {
    if (state.rollout === 0) {
      audio.thud(contact.hard);
      if (contact.hard) plane.hull = Math.max(5, plane.hull - 22);
      logEvent(`touchdown ${Math.round(contact.sink)} fpm at ${contact.stripName ?? 'a field'}`, 'TOUCHDOWN');
      say(contact.kind === 'landed'
        ? (contact.smooth ? 'Greased it on!' : 'Touchdown — home')
        : contact.kind === 'diverted'
          ? `Down safe at ${contact.stripName}`
          : 'Down in a field — walk to the runway', 3);
    }
    state.rollout += dt;
    plane.throttle = 0;
    plane.speed = Math.max(0, plane.speed - 26 * dt);
    plane.pitch *= 0.9; plane.bank *= 0.9;
    plane.z += plane.speed * 0.514 * dt;
    if (plane.speed < 9 || state.rollout > 4) {
      const diverted = contact.kind === 'diverted';
      const arrived = contact.kind === 'landed' || diverted;
      finishSortie(arrived,
        diverted ? 'DIVERTED — SAFE'
          : contact.kind === 'landed'
            ? (contact.smooth ? 'SMOOTH ARRIVAL' : 'HOME SAFE')
            : 'FIELD LANDING',
        `${Math.round(contact.sink)} fpm sink`, contact.smooth, diverted);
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
      // Mission card window: w 382, gap 22, y 122..280 (see screens.js).
      let picked = false;
      for (let slot = -1; slot <= 1; slot++) {
        const x = VIEW.width / 2 + slot * 404 - 191;
        if (p.x >= x && p.x <= x + 382 && p.y >= 122 && p.y <= 280) {
          state.selected = (state.selected + slot + MISSIONS.length) % MISSIONS.length;
          syncAircraftToMission();
          picked = true;
        }
      }
      // Hangar rows (left column of the briefing panel).
      AIRCRAFT_CATALOG.forEach((ac, i) => {
        const ry = 322 + 44 + i * 62;
        if (p.x >= 50 && p.x <= 406 && p.y >= ry && p.y <= ry + 56) {
          state.aircraftIdx = i; picked = true;
        }
      });
      if (!picked && p.y >= 682 && Math.abs(p.x - VIEW.width / 2) <= 220) {
        audio.unlock();
        startSortie(MISSIONS[state.selected]);
      }
    } else if (state.mode === 'paused') {
      state.mode = 'flying';
    } else if (state.mode === 'results') {
      if (p.y >= 640 && p.x < VIEW.width / 2) startSortie(state.mission);
      else if (p.y >= 640) {
        state.mode = 'title'; startSortie(MISSIONS[state.selected], { demo: true });
      }
    }
  }
}

// Selecting a sortie pre-selects its recommended aircraft; the pilot
// can still override with ↑↓ in the hangar.
function syncAircraftToMission() {
  const idx = AIRCRAFT_CATALOG.findIndex(
    (a) => a.id === MISSIONS[state.selected].aircraft);
  if (idx >= 0) state.aircraftIdx = idx;
}

function handleKeys() {
  handleTaps();
  if (input.takePress('m')) say(audio.toggleMute() ? 'Sound off' : 'Sound on', 1.2);
  if (state.mode === 'title') {
    if (input.takePress('arrowleft')) {
      state.selected = (state.selected + MISSIONS.length - 1) % MISSIONS.length;
      syncAircraftToMission();
    }
    if (input.takePress('arrowright')) {
      state.selected = (state.selected + 1) % MISSIONS.length;
      syncAircraftToMission();
    }
    if (input.takePress('arrowup')) {
      state.aircraftIdx = (state.aircraftIdx + AIRCRAFT_CATALOG.length - 1) % AIRCRAFT_CATALOG.length;
    }
    if (input.takePress('arrowdown')) {
      state.aircraftIdx = (state.aircraftIdx + 1) % AIRCRAFT_CATALOG.length;
    }
    for (const u of UPGRADES) {
      if (input.takePress(u.key)) {
        state.upgrades = state.upgrades.includes(u.id)
          ? state.upgrades.filter((id) => id !== u.id)
          : [...state.upgrades, u.id];
      }
    }
    if (input.takePress('enter', ' ')) {
      audio.unlock();
      startSortie(MISSIONS[state.selected]);
    }
  } else if (state.mode === 'flying') {
    if (input.takePress('v')) {
      state.divert = !state.divert;
      if (state.divert) {
        logEvent(`divert committed — ${state.world.alternate.name}`, 'DIVERT');
        say(`Diverting to ${state.world.alternate.name}`, 2.6);
      } else say('Pushing for the primary', 2);
    }
    if (input.takePress('p', 'escape')) state.mode = 'paused';
    if (input.takePress('r')) startSortie(state.mission);
    if (input.takePress('c')) {
      state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
      say(state.camera === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.2);
    }
    if (input.takePress('l')) {
      state.light = LIGHTS[(LIGHTS.indexOf(state.light) + 1) % LIGHTS.length];
      say(`${state.light[0].toUpperCase()}${state.light.slice(1)} light`, 1.2);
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

// Screenshot scenes: ?shot=storm|panels|title|end (plus legacy
// play|ring|land) pose exact, honest moments of the real game —
// real missions, real aircraft, real systems state — for the dossier.
function poseShotScene() {
  const shot = new URLSearchParams(location.search).get('shot');
  if (!shot) return false;
  if (shot === 'title') {
    state.selected = 11; // Bingo at Kestrel briefs the full decision
    syncAircraftToMission();
    state.upgrades = ['wxRadar', 'auxTank'];
    startSortie(MISSIONS[state.selected], { demo: true });
    state.mode = 'title';
    return true;
  }
  const shotMission = shot === 'storm' || shot === 'end' ? MISSIONS[11]
    : shot === 'panels' ? MISSIONS[7] : MISSIONS[0];
  state.selected = MISSIONS.indexOf(shotMission);
  syncAircraftToMission();
  startSortie(shotMission);
  const { plane, world } = state;
  if (shot === 'play' || shot === 'ring') {
    plane.z = world.rings[5].z - 330;
    plane.x = world.rings[5].x - 190;
    plane.y = world.rings[5].y + 60;
    plane.bank = 14; plane.pitch = -3; plane.speed = 132; plane.throttle = 0.74; plane.verticalSpeed = 6.5;
    plane.fuel = 64;
    for (let i = 0; i < 5; i++) world.rings[i].state = 'threaded';
    state.ringsThreaded = 5; state.score = 825; state.elapsed = 118;
    state.light = 'golden';
    state.log = ['0:00 Ring Run — airborne, systems nominal',
      '1:32 near miss +25', '1:58 ring 5 threaded +160'];
    say('Ring threaded +160', 99);
  } else if (shot === 'land') {
    plane.z = world.runway.z - 620;
    plane.x = 300; plane.y = 380; plane.bank = -9; plane.pitch = -5; plane.heading = 84;
    plane.speed = 96; plane.throttle = 0.34; plane.fuel = 38; plane.verticalSpeed = -7.2;
    for (const r of world.rings) r.state = 'threaded';
    state.ringsThreaded = world.rings.length; state.score = 1640; state.elapsed = 196;
    state.camera = 'cockpit'; state.light = 'golden';
    state.log = ['2:58 ring 12 threaded +160', '3:16 final approach RWY 09'];
    say('Runway in sight — land her', 99);
  } else if (shot === 'storm') {
    // Cover frame: storm cockpit on approach, bingo banner lit,
    // alternate strip ahead-right, lightning cell flashing.
    plane.z = world.alternate.z - 2400;
    plane.x = world.alternate.x - 620; plane.y = 920;
    plane.bank = -11; plane.pitch = -4; plane.heading = 97;
    plane.speed = 104; plane.throttle = 0.58; plane.verticalSpeed = -6.4;
    plane.fuel = 21; plane.hull = 118; plane.engineTemp = 104;
    plane.burnPerSec = 0.16;
    for (let i = 0; i < 4; i++) if (world.rings[i]) world.rings[i].state = 'threaded';
    state.ringsThreaded = 4; state.score = 1180; state.elapsed = 171;
    state.camera = 'cockpit'; state.light = 'storm';
    state.lightningFlash = 1;
    updateBingo();
    state.log = ['2:31 WX cell ahead — radar red', '2:44 BINGO FUEL — home needs 34, have 21',
      '2:51 crosswind gust 19 kt'];
    say('Lighthouse Strip ahead — 2.4 km', 99);
  } else if (shot === 'panels') {
    // Dense-systems frame: heavy water bomber low in wildfire smoke,
    // every panel alive — weight, stall, temperature, chart, log.
    const ring = world.rings[4] ?? world.rings[0];
    plane.z = ring.z - 420; plane.x = ring.x - 240; plane.y = ring.y + 40;
    plane.bank = 16; plane.pitch = -2; plane.speed = 112; plane.throttle = 0.86;
    plane.verticalSpeed = 3.8; plane.fuel = 98; plane.hull = 132;
    plane.engineTemp = 116; plane.overheated = true; plane.burnPerSec = 0.42;
    for (let i = 0; i < 4; i++) if (world.rings[i]) world.rings[i].state = 'threaded';
    state.ringsThreaded = 4; state.score = 1325; state.elapsed = 143;
    state.light = 'smoke';
    updateBingo();
    state.log = ['2:02 smoke column on the ridge', '2:17 ENG TEMP 116°C — power derating',
      '2:23 ring 4 threaded +160'];
    say('860 kg aboard — stall 66 kt', 99);
  } else if (shot === 'end') {
    for (const r of world.rings) r.state = 'threaded';
    state.ringsThreaded = world.rings.length - 1;
    state.score = 2860; state.elapsed = 238;
    plane.fuel = 14; plane.hull = 121; plane.engineTemp = 96;
    state.log = ['3:11 BINGO FUEL — home needs 34, have 21',
      '3:26 divert committed — Lighthouse Strip',
      '3:58 touchdown 240 fpm at Lighthouse Strip'];
    state.profile = world.rings.map((r, i) => ({
      z: r.z, y: r.y + (i % 3) * 90 - 60, speed: 112 + (i % 4) * 7,
    }));
    // Deterministic FDR trace of this posed sortie (4 Hz shape).
    state.fdr = [];
    for (let i = 0; i <= 120; i++) {
      const f = i / 120;
      state.fdr.push({
        t: f * 238,
        alt: 1850 - f * 1650 + Math.sin(f * 14) * 260 * (1 - f),
        terrain: Math.max(0, Math.sin(f * 9)) * 420,
        ias: 116 + Math.sin(f * 11) * 16 - f * 18,
        stall: plane.stallKt,
        fuel: 66 - f * 52,
        bingo: 44 - f * 30,
        temp: 84 + Math.sin(f * 8) * 12 + f * 26,
        g: 1 + Math.abs(Math.sin(f * 16)) * 0.8,
        x: Math.sin(f * 7) * 900, z: f * 13000,
      });
    }
    state.fdrEvents = [
      { t: 4, label: 'TAKEOFF' }, { t: 68, label: 'GUST 19KT' },
      { t: 132, label: 'ENG TEMP' }, { t: 191, label: 'BINGO' },
      { t: 206, label: 'DIVERT' }, { t: 234, label: 'TOUCHDOWN' },
    ];
    state.result = {
      landed: true, headline: 'DIVERTED — SAFE',
      touchdownText: '240 fpm sink', smooth: true, diverted: true,
    };
    state.mode = 'results';
  }
  const params = new URLSearchParams(location.search);
  const heading = Number(params.get('heading'));
  if (Number.isFinite(heading) && heading) plane.heading = heading;
  // Low-altitude test poses: ?shot=play&z=..&x=..&y=..&bank=..&pitch=..
  // &camera=cockpit lets a test pilot inspect skimming/takeoff/landing
  // rendering exactly, without flying there first.
  for (const key of ['z', 'x', 'y', 'bank', 'pitch', 'speed']) {
    const value = Number(params.get(key));
    if (params.has(key) && Number.isFinite(value)) plane[key] = value;
  }
  if (params.get('camera') === 'cockpit') state.camera = 'cockpit';
  if (params.get('light')) state.light = params.get('light');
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
  if (state.mode === 'title') {
    drawTitle(ctx, {
      selected: state.selected, best,
      aircraftIdx: state.aircraftIdx, upgrades: state.upgrades,
    });
  }
  if (state.mode === 'paused') drawPause(ctx, state);
  if (state.mode === 'results') drawResults(ctx, state);
  if (!posed) drawTouch(ctx, input, state.mode);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
