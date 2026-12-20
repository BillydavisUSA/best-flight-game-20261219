// Chase-view renderer. The camera rides behind and above the aircraft;
// the valley, ridges, rings and runway are projected from the aircraft's
// position, the whole scene rolls gently against the bank, and the
// aircraft itself is drawn large in frame with a spinning prop, lit
// canopy and wingtip trails.

import { VIEW, COLOURS } from './config.js';
import { clamp } from './random.js';
import { weatherById } from './catalog.js';

const FT_PER_M = 3.28;
// Signed smallest angle from heading to a bearing, in [-180, 180).
// Everything distant anchors through this: raw (heading - 90) jumps
// by 360 when the compass wraps past north, teleporting the whole
// background from one edge of the screen to the other.
export function relBearing(bearing, heading) {
  return ((bearing - heading + 540) % 360) - 180;
}
// Screen x for a world bearing: focal-length pixels per degree, so
// distant objects parallax slowly and exit the edge they should.
const PX_PER_DEG = VIEW.fov * Math.PI / 180;
function bearingX(bearing, heading) {
  return VIEW.width / 2 + relBearing(bearing, heading) * PX_PER_DEG;
}

// Chase-camera height: the camera rides above the aircraft, and the
// lift grows as the aircraft gets low. Projecting from the aircraft's
// own altitude made the ground plane edge-on below ~300 ft — fields
// collapsed into one flat polygon, the runway shrank to a hairline at
// the horizon, and near objects ballooned then vanished at the near
// plane. With lift, low flight keeps a readable ground spread.
export function cameraLift(plane) {
  return clamp((720 - plane.y) * 0.42, 0, 270);
}

// Project a world point (z metres along course, x/y feet) to screen.
// Returns null behind the camera.
export function project(plane, z, x, y) {
  const dzFt = (z - plane.z) * FT_PER_M;
  if (dzFt < 60) return null;
  const scale = VIEW.fov / dzFt;
  const headingShift = -relBearing(90, plane.heading) * 9;
  const camY = plane.y + cameraLift(plane);
  return {
    x: VIEW.width / 2 + (x - plane.x) * scale - headingShift * Math.min(1, dzFt / 9000),
    y: VIEW.height * VIEW.horizon - (y - camY) * scale + plane.pitch * 3.2,
    scale, dzFt,
  };
}

// Ground polygons must clip at the near plane, not vanish: a field
// band, river ribbon or runway quad whose near edge is behind the
// camera still covers the foreground. Clamping z to just ahead of
// the camera approximates the clip; the canvas clips the rest.
const NEAR_M = 22; // metres; must clear project's 60 ft near plane
export function projectGround(plane, z, x, y = 0) {
  return project(plane, Math.max(z, plane.z + NEAR_M), x, y);
}

// Billboard objects (trees, houses, towers) fade out as they reach
// the camera instead of swelling to fill the screen and popping.
// Returns 0..1 alpha for a projected point.
export function nearAlpha(p, fadeFromFt = 1500, fadeToFt = 420) {
  if (!p) return 0;
  return clamp((p.dzFt - fadeToFt) / (fadeFromFt - fadeToFt), 0, 1);
}

export function drawScene(ctx, state) {
  const { plane, world, time } = state;
  ctx.save();
  // Gust shake, then the world rolls against the bank so a turn feels
  // like the horizon tilting, the way it does from the seat.
  if (plane.shake > 0.02) {
    ctx.translate(Math.sin(time * 31) * plane.shake * 5, Math.cos(time * 27) * plane.shake * 4);
  }
  ctx.translate(VIEW.width / 2, VIEW.height * VIEW.horizon);
  ctx.rotate(-plane.bank * Math.PI / 180 * 0.55);
  ctx.translate(-VIEW.width / 2, -VIEW.height * VIEW.horizon);

  drawSky(ctx, plane, time);
  drawDistantCloudBank(ctx, state);
  drawPeaks(ctx, state);
  drawGround(ctx, state);
  drawCloudShadows(ctx, state);
  // Aerial perspective over the far valley floor: distance blues
  // and lightens, so near fields pop against the far ones.
  // Haze is a distance effect: at skimming height it must not lay a
  // milky slab across the near ground (it hid the runway on final).
  const hazeAmt = clamp(plane.y / 1100, 0.12, 1);
  const apY = VIEW.height * VIEW.horizon + plane.pitch * 3.2;
  const ap = ctx.createLinearGradient(0, apY - 10, 0, apY + 230);
  ap.addColorStop(0, `rgba(178,206,232,${0.42 * hazeAmt})`);
  ap.addColorStop(0.45, `rgba(178,206,232,${0.16 * hazeAmt})`);
  ap.addColorStop(1, 'rgba(178,206,232,0)');
  ctx.fillStyle = ap;
  ctx.fillRect(-320, apY - 10, VIEW.width + 640, 240);
  // Horizon haze band where valley floor dissolves into distance.
  const hazeY = VIEW.height * VIEW.horizon + plane.pitch * 3.2;
  const haze = ctx.createLinearGradient(0, hazeY - 46, 0, hazeY + 60);
  haze.addColorStop(0, 'rgba(214,230,242,0)');
  haze.addColorStop(0.55, `rgba(214,230,242,${0.34 * hazeAmt})`);
  haze.addColorStop(1, 'rgba(214,230,242,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(-320, hazeY - 46, VIEW.width + 640, 106);
  drawClouds(ctx, state, false);
  drawCourseObjects(ctx, state);
  drawBirds(ctx, state);
  ctx.restore();

  drawAlternateStrip(ctx, state);
  drawParticles(ctx, state);
  drawAircraftShadow(ctx, state);
  if (state.camera === 'cockpit') drawCockpit(ctx, state);
  else drawAircraft(ctx, state);
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255,90,70,${state.flash * 0.28})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }
  // Morning grade: warm sunlight from the upper right, cool shadow
  // lower left, then a gentle vignette to seat the aircraft.
  const grade = ctx.createLinearGradient(VIEW.width, 0, 0, VIEW.height);
  grade.addColorStop(0, 'rgba(255,196,110,0.13)');
  grade.addColorStop(0.5, 'rgba(255,220,170,0.02)');
  grade.addColorStop(1, 'rgba(40,80,120,0.08)');
  ctx.fillStyle = grade;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const vig = ctx.createRadialGradient(
    VIEW.width / 2, VIEW.height * 0.52, VIEW.height * 0.42,
    VIEW.width / 2, VIEW.height * 0.52, VIEW.width * 0.72);
  vig.addColorStop(0, 'rgba(8,18,30,0)');
  vig.addColorStop(1, 'rgba(8,18,30,0.20)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawLightGrade(ctx, state.light ?? 'morning');
  drawAtmosphere(ctx, state);
}

// Time-of-day / weather grade (L key cycles all six catalog skies):
// golden warms, dusk cools into blue, storm drops a lead-grey deck,
// night goes near-black so the emissive lights carry the frame, and
// smoke turns the whole valley amber-brown. Grades are overlays only —
// the terrain, river and parallax maths underneath never changes.
const LIGHT_GRADES = {
  golden: ['rgba(255,140,40,0.20)', 'rgba(255,170,70,0.08)', 'rgba(120,50,90,0.16)'],
  dusk: ['rgba(30,40,110,0.34)', 'rgba(70,50,120,0.22)', 'rgba(10,16,50,0.38)'],
  storm: ['rgba(16,26,42,0.58)', 'rgba(38,54,72,0.46)', 'rgba(10,18,30,0.52)'],
  night: ['rgba(3,6,20,0.72)', 'rgba(8,16,42,0.62)', 'rgba(2,4,14,0.74)'],
  smoke: ['rgba(64,30,14,0.62)', 'rgba(138,64,24,0.50)', 'rgba(46,22,10,0.58)'],
};
function drawLightGrade(ctx, light) {
  const stops = LIGHT_GRADES[light];
  if (!stops) return;
  const g = ctx.createLinearGradient(0, 0, VIEW.width, VIEW.height);
  g.addColorStop(0, stops[0]);
  g.addColorStop(0.55, stops[1]);
  g.addColorStop(1, stops[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  if (light === 'dusk' || light === 'night' || light === 'storm') {
    // Airfield / village lights prick through the blue.
    ctx.fillStyle = 'rgba(255,210,120,0.85)';
    for (let i = 0; i < 46; i++) {
      const lx = (i * 173) % VIEW.width;
      const ly = VIEW.height * 0.52 + ((i * 97) % 190);
      ctx.beginPath(); ctx.arc(lx, ly, i % 5 === 0 ? 2.4 : 1.4, 0, 6.29); ctx.fill();
    }
  }
}

function drawSky(ctx, plane, time = 0) {
  const horizonY = VIEW.height * VIEW.horizon + plane.pitch * 3.2;
  // Layered morning atmosphere: deep zenith, clean mid blue, then a
  // warm apricot band melting into the horizon. Extra stops keep the
  // gradient from banding on the dossier JPEGs.
  const grad = ctx.createLinearGradient(0, -220, 0, horizonY + 60);
  grad.addColorStop(0, '#1d5da6');
  grad.addColorStop(0.3, COLOURS.skyTop);
  grad.addColorStop(0.55, '#5ea7d6');
  grad.addColorStop(0.78, COLOURS.skyMid);
  grad.addColorStop(0.93, '#cfe3ee');
  grad.addColorStop(1, COLOURS.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(-320, -320, VIEW.width + 640, horizonY + 380);

  // Sun fixed at a world bearing (SE, ahead-right on course): turning
  // swings it across the sky at focal rate, never glued to the glass.
  const sunX = bearingX(123, plane.heading), sunY = horizonY - 238;
  // Broad warm wash on the sun side of the sky, cool falloff opposite.
  const wash = ctx.createRadialGradient(sunX, sunY, 40, sunX, sunY, 760);
  wash.addColorStop(0, 'rgba(255,214,140,0.42)');
  wash.addColorStop(0.45, 'rgba(255,205,140,0.16)');
  wash.addColorStop(1, 'rgba(255,205,140,0)');
  ctx.fillStyle = wash;
  ctx.fillRect(-320, -320, VIEW.width + 640, horizonY + 380);

  drawCirrus(ctx, horizonY, time, plane.heading);
  drawSun(ctx, sunX, sunY, time);
}

// High cirrus: long, thin, wind-combed streaks far above the cumulus.
// Seeded so they hold still between frames, drifting only with time.
function drawCirrus(ctx, horizonY, time, heading) {
  ctx.save();
  for (let i = 0; i < 14; i++) {
    const seed = i * 17.31 + 4.7;
    const y = horizonY - 300 + hash01(seed) * 210;
    const len = 180 + hash01(seed + 1) * 420;
    // Anchored to a seeded world bearing with a slow wind drift in
    // degrees — no screen-space modulo, so a streak can never wrap
    // from the right edge to the left when the pilot turns.
    const bearing = hash01(seed + 2) * 360 + time * 0.02;
    const x = bearingX(bearing, heading);
    if (x < -len || x > VIEW.width + len) continue;
    const tilt = -0.06 + hash01(seed + 4) * 0.1;
    const alpha = 0.05 + hash01(seed + 5) * 0.13;
    // Each streak is a stack of offset wisps, brightest at its core.
    for (let k = 0; k < 4; k++) {
      const t = k / 3;
      ctx.fillStyle = `rgba(255,250,240,${alpha * (1 - t * 0.65)})`;
      ctx.beginPath();
      ctx.ellipse(x + (hash01(seed + k) - 0.5) * 40, y + k * 3.5,
        len * (0.55 + t * 0.3), 2.2 + t * 4.5, tilt, 0, 6.29);
      ctx.fill();
    }
    // Hooked fall-streak tail, the classic cirrus comma.
    ctx.strokeStyle = `rgba(255,250,240,${alpha * 0.8})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + len * 0.32, y + 2);
    ctx.quadraticCurveTo(x + len * 0.5, y + 14, x + len * 0.44, y + 30);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSun(ctx, sunX, sunY, time) {
  ctx.save();
  // Outer corona, then a tighter inner glow.
  const corona = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 300);
  corona.addColorStop(0, 'rgba(255,240,190,0.85)');
  corona.addColorStop(0.22, 'rgba(255,222,150,0.42)');
  corona.addColorStop(0.55, 'rgba(255,205,130,0.14)');
  corona.addColorStop(1, 'rgba(255,205,130,0)');
  ctx.fillStyle = corona;
  ctx.fillRect(sunX - 310, sunY - 310, 620, 620);
  // Faint diffraction rays, slowly breathing so stills stay honest.
  ctx.translate(sunX, sunY);
  ctx.rotate(0.35 + Math.sin(time * 0.05) * 0.01);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    const rayLen = i % 2 ? 95 : 150;
    const ray = ctx.createLinearGradient(30, 0, rayLen, 0);
    ray.addColorStop(0, 'rgba(255,236,180,0.18)');
    ray.addColorStop(1, 'rgba(255,236,180,0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(28, -3.2); ctx.lineTo(rayLen, 0); ctx.lineTo(28, 3.2);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Disc with limb shading: white-hot core easing to a golden rim.
  const disc = ctx.createRadialGradient(sunX - 8, sunY - 8, 4, sunX, sunY, 36);
  disc.addColorStop(0, '#fffef4');
  disc.addColorStop(0.55, COLOURS.sun);
  disc.addColorStop(0.88, '#ffd98a');
  disc.addColorStop(1, 'rgba(255,205,120,0.9)');
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.arc(sunX, sunY, 35, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(255,230,170,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(sunX, sunY, 36.5, 0, 6.29); ctx.stroke();
  // Subtle lens ghosts marching toward frame centre, kept faint so
  // they read as optics, not UI.
  const cx = VIEW.width / 2, cy = VIEW.height * 0.52;
  const ghosts = [
    { t: 0.42, r: 15, c: 'rgba(150,220,255,0.06)' },
    { t: 0.66, r: 27, c: 'rgba(255,205,150,0.05)' },
    { t: 0.92, r: 10, c: 'rgba(190,255,220,0.05)' },
    { t: 1.18, r: 40, c: 'rgba(255,190,160,0.03)' },
  ];
  for (const g of ghosts) {
    const gx = sunX + (cx - sunX) * g.t, gy = sunY + (cy - sunY) * g.t;
    ctx.fillStyle = g.c;
    ctx.beginPath(); ctx.arc(gx, gy, g.r, 0, 6.29); ctx.fill();
    ctx.strokeStyle = g.c.replace(/0\.\d+\)/, '0.16)');
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(gx, gy, g.r, 0, 6.29); ctx.stroke();
  }
}

// Far cumulus bank hugging the horizon behind the ridges: a seeded
// row of pale towers that parallaxes slowly against heading, giving
// the sky a back wall instead of empty gradient.
function drawDistantCloudBank(ctx, { plane, time }) {
  const horizonY = VIEW.height * VIEW.horizon + plane.pitch * 3.2;
  ctx.save();
  for (let i = 0; i < 16; i++) {
    const seed = i * 29.7 + 11.3;
    // Each tower sits at its own world bearing around the compass;
    // only those near the nose are on screen, sliding at focal rate.
    const bearing = i * 22.5 + hash01(seed) * 9;
    const x = bearingX(bearing, plane.heading) + Math.sin(time * 0.01 + seed) * 4;
    if (x < -320 || x > VIEW.width + 320) continue;
    const baseY = horizonY - 26 - hash01(seed + 1) * 46;
    const w = 120 + hash01(seed + 2) * 150;
    const h = 34 + hash01(seed + 3) * 52;
    for (let k = 0; k < 5; k++) {
      const t = k / 4 - 0.5;
      const px = x + t * w;
      const py = baseY - (1 - Math.abs(t) * 2) * h * 0.7 - hash01(seed + k) * 10;
      const r = w * (0.3 - Math.abs(t) * 0.13);
      const g = ctx.createRadialGradient(px + r * 0.3, py - r * 0.4, 4, px, py, r);
      g.addColorStop(0, 'rgba(255,250,238,0.55)');
      g.addColorStop(0.6, 'rgba(226,236,246,0.42)');
      g.addColorStop(1, 'rgba(196,214,234,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.66, 0, 0, 6.29); ctx.fill();
    }
    // Warm sunlit shoulder on the right flank of each tower.
    ctx.fillStyle = 'rgba(255,220,170,0.30)';
    ctx.beginPath();
    ctx.ellipse(x + w * 0.3, baseY - h * 0.55, w * 0.2, h * 0.3, -0.3, 0, 6.29);
    ctx.fill();
  }
  ctx.restore();
}

// Deterministic hash noise in [0,1): terrain detail must never swim
// between frames, so every ridge, field and grove keys off a seed.
function hash01(n) {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function drawPeaks(ctx, { plane, world }) {
  const sorted = [...world.peaks].sort((a, b) => b.z - a.z);
  for (const peak of sorted) {
    const base = project(plane, peak.z, peak.x, 0);
    if (!base || base.dzFt > 90000) continue;
    // A peak abeam the camera would fill the frame and pop at the
    // near plane; fade it out over the last stretch instead.
    ctx.globalAlpha = nearAlpha(base, 5200, 1500);
    if (ctx.globalAlpha <= 0.02) { ctx.globalAlpha = 1; continue; }
    const apex = project(plane, peak.z, peak.x, peak.height);
    const halfW = peak.width * base.scale;
    const far = base.dzFt > 26000;
    const baseY = base.y + 34;
    const rise = baseY - apex.y;
    // Irregular ridgeline: a main summit off-centre, a shoulder peak,
    // saddles and spurs, all seeded so the silhouette is stable.
    const summitT = 0.42 + hash01(peak.seed) * 0.2;
    const ridge = [];
    const steps = 24;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const envelope = Math.sin(Math.PI * Math.pow(t, 0.92)) ** 0.78;
      const shoulder = Math.exp(-((t - (summitT > 0.5 ? 0.2 : 0.82)) ** 2) / 0.012) * 0.42;
      // Two-scale jaggedness plus a cirque notch bitten out of one
      // flank, so no two silhouettes read as the same paper triangle.
      const cirque = Math.exp(-((t - (summitT > 0.5 ? 0.68 : 0.3)) ** 2) / 0.004) * 0.13;
      const jag = (hash01(peak.seed * 7 + s * 13) - 0.5) * 0.15
        + (hash01(peak.seed * 3 + s * 29) - 0.5) * 0.07
        + (hash01(peak.seed * 19 + s * 41) - 0.5) * 0.035;
      const h = Math.max(0.015, envelope * (1 + jag) + shoulder * envelope - cirque * envelope);
      ridge.push({
        x: base.x - halfW + t * halfW * 2,
        y: baseY - rise * Math.min(1.04, h),
        t, h,
      });
    }
    // Force the true summit at its seeded position.
    const si = Math.round(summitT * steps);
    ridge[si] = { ...ridge[si], y: apex.y, h: 1 };
    const traceRidge = (from, to) => {
      ctx.beginPath();
      ctx.moveTo(ridge[from].x, baseY);
      for (let s = from; s <= to; s++) ctx.lineTo(ridge[s].x, ridge[s].y);
      ctx.lineTo(ridge[to].x, baseY);
      ctx.closePath();
    };
    // Body with a vertical gradient: hazy crest, darker foot.
    const body = ctx.createLinearGradient(0, apex.y, 0, baseY);
    if (far) {
      body.addColorStop(0, '#7d9cbd'); body.addColorStop(0.55, COLOURS.farPeak);
      body.addColorStop(1, '#4c6a86');
    } else {
      body.addColorStop(0, '#55748f'); body.addColorStop(0.5, COLOURS.nearPeak);
      body.addColorStop(1, '#2c4459');
    }
    ctx.fillStyle = body;
    traceRidge(0, steps); ctx.fill();
    // Rock facets: alternating sunlit (right) and shadow (left) planes
    // between ridge points, clipped to the silhouette.
    ctx.save();
    traceRidge(0, steps); ctx.clip();
    for (let s = 0; s < steps; s++) {
      const a = ridge[s], b = ridge[s + 1];
      const sunlit = b.y < a.y || hash01(peak.seed + s * 5) > 0.62;
      ctx.fillStyle = sunlit
        ? `rgba(255,214,160,${far ? 0.10 : 0.17})`
        : `rgba(14,28,44,${far ? 0.10 : 0.20})`;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.lineTo(b.x + (b.x - ridge[si].x) * 0.24, baseY);
      ctx.lineTo(a.x + (a.x - ridge[si].x) * 0.24, baseY);
      ctx.closePath(); ctx.fill();
    }
    // Gullies running down from saddles, and strata bands.
    ctx.strokeStyle = `rgba(16,30,46,${far ? 0.14 : 0.26})`;
    ctx.lineWidth = Math.max(1, halfW * 0.014);
    for (let s = 2; s < steps - 1; s += 2) {
      const a = ridge[s];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + rise * 0.05);
      ctx.quadraticCurveTo(a.x + (hash01(peak.seed + s) - 0.5) * halfW * 0.16,
        a.y + rise * 0.42, a.x + (a.x - ridge[si].x) * 0.3, baseY);
      ctx.stroke();
    }
    // Strata bands follow the ridge profile (offset down the slope),
    // dipping and rising with the rock instead of ruling straight
    // horizontal lines across the face.
    for (const t of [0.24, 0.4, 0.55, 0.7, 0.84]) {
      ctx.strokeStyle = t % 0.3 < 0.15
        ? 'rgba(226,238,248,0.20)' : 'rgba(20,36,52,0.20)';
      ctx.lineWidth = Math.max(1, halfW * 0.010);
      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const wob = (hash01(peak.seed * 11 + s * 7 + t * 100) - 0.5) * rise * 0.02;
        const ry = ridge[s].y + (baseY - ridge[s].y) * t + wob;
        if (s === 0) ctx.moveTo(ridge[s].x, ry);
        else ctx.lineTo(ridge[s].x, ry);
      }
      ctx.stroke();
    }
    // Spur ribs radiating from the summit: a sunlit crest line with
    // a shadowed face beside it, giving the massif real structure.
    for (const dir of [-1, 1]) {
      for (let rib = 1; rib <= 3; rib++) {
        const endS = clamp(si + dir * rib * 4, 0, steps);
        const ex = ridge[endS].x + dir * halfW * 0.10;
        ctx.strokeStyle = `rgba(255,224,178,${far ? 0.12 : 0.22})`;
        ctx.lineWidth = Math.max(1, halfW * 0.012);
        ctx.beginPath();
        ctx.moveTo(ridge[si].x, ridge[si].y + rise * 0.04);
        ctx.quadraticCurveTo(
          ridge[si].x + (ex - ridge[si].x) * 0.45,
          ridge[si].y + rise * (0.18 + rib * 0.1), ex, baseY);
        ctx.stroke();
        ctx.strokeStyle = `rgba(12,26,42,${far ? 0.10 : 0.18})`;
        ctx.beginPath();
        ctx.moveTo(ridge[si].x + dir * halfW * 0.03, ridge[si].y + rise * 0.05);
        ctx.quadraticCurveTo(
          ridge[si].x + (ex - ridge[si].x) * 0.5 + dir * halfW * 0.04,
          ridge[si].y + rise * (0.2 + rib * 0.1), ex + dir * halfW * 0.05, baseY);
        ctx.stroke();
      }
    }
    // Scree fans at the foot.
    ctx.fillStyle = `rgba(168,164,148,${far ? 0.18 : 0.30})`;
    for (let s = 2; s < steps; s += 3) {
      const a = ridge[s];
      ctx.beginPath();
      ctx.moveTo(a.x - halfW * 0.05, baseY);
      ctx.lineTo(a.x, baseY - rise * 0.16);
      ctx.lineTo(a.x + halfW * 0.09, baseY);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // Snow only above the snowline, hugging the ridge shape with
    // tongues down the gullies — not a white paper cap.
    if (peak.height > 2150) {
      const snowY = apex.y + rise * (0.20 + hash01(peak.seed * 5) * 0.08);
      ctx.save();
      traceRidge(0, steps); ctx.clip();
      ctx.fillStyle = far ? 'rgba(238,244,248,0.82)' : 'rgba(238,244,248,0.94)';
      ctx.beginPath();
      let started = false;
      for (let s = 0; s <= steps; s++) {
        const tongue = (hash01(peak.seed * 17 + s * 3) - 0.5) * rise * 0.09;
        const y = Math.min(ridge[s].y + rise * 0.02, snowY + tongue);
        if (!started) { ctx.moveTo(ridge[s].x, y); started = true; }
        else ctx.lineTo(ridge[s].x, y);
      }
      ctx.lineTo(base.x + halfW, apex.y - rise * 0.05);
      ctx.lineTo(base.x - halfW, apex.y - rise * 0.05);
      ctx.closePath(); ctx.fill();
      // Blue shadow on the west snowfield, following the ridge down
      // to the summit divide (not a rectangle), warm rim on the east.
      ctx.fillStyle = 'rgba(150,180,215,0.42)';
      ctx.beginPath();
      ctx.moveTo(base.x - halfW, apex.y - rise * 0.05);
      ctx.lineTo(ridge[si].x, apex.y - rise * 0.02);
      for (let s = si; s >= 0; s--) {
        const tongue = (hash01(peak.seed * 17 + s * 3) - 0.5) * rise * 0.09;
        ctx.lineTo(ridge[s].x, Math.min(ridge[s].y + rise * 0.02, snowY + tongue));
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,214,160,0.55)';
      ctx.lineWidth = Math.max(1, halfW * 0.008);
      ctx.beginPath();
      for (let s = si; s <= steps; s++) {
        if (s === si) ctx.moveTo(ridge[s].x, ridge[s].y);
        else ctx.lineTo(ridge[s].x, ridge[s].y);
      }
      ctx.stroke();
      // Crevasse ticks across the snowfield.
      ctx.strokeStyle = 'rgba(120,160,200,0.5)';
      ctx.lineWidth = Math.max(0.8, halfW * 0.006);
      for (let s = 2; s < steps - 1; s += 3) {
        if (ridge[s].y > snowY) continue;
        const cxp = ridge[s].x, cyp = ridge[s].y + rise * 0.07;
        ctx.beginPath();
        ctx.moveTo(cxp - halfW * 0.035, cyp);
        ctx.lineTo(cxp + halfW * 0.035, cyp + rise * 0.015);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Treeline skirt: a jagged forest edge where rock meets valley.
    ctx.fillStyle = far ? 'rgba(74,110,84,0.6)' : 'rgba(46,82,52,0.85)';
    ctx.beginPath();
    ctx.moveTo(base.x - halfW, baseY);
    for (let s = 0; s <= 22; s++) {
      const t = s / 22;
      const tx = base.x - halfW + t * halfW * 2;
      const edge = Math.sin(Math.PI * t) ** 0.7;
      const ty = baseY - rise * 0.10 * edge
        - hash01(peak.seed * 23 + s * 7) * rise * 0.045;
      ctx.lineTo(tx, ty);
    }
    ctx.lineTo(base.x + halfW, baseY);
    ctx.closePath(); ctx.fill();
    // Individual conifers pricking up along the treeline, denser in
    // the gullies, so the forest edge reads as trees not a green band.
    if (!far) {
      for (let s = 0; s <= 30; s++) {
        const t = s / 30;
        if (hash01(peak.seed * 31 + s * 11) < 0.3) continue;
        const tx = base.x - halfW + t * halfW * 2;
        const edge = Math.sin(Math.PI * t) ** 0.7;
        const ty = baseY - rise * 0.10 * edge
          - hash01(peak.seed * 23 + Math.round(t * 22) * 7) * rise * 0.045;
        const th = Math.max(2, rise * (0.028 + hash01(peak.seed + s * 3) * 0.03));
        ctx.fillStyle = s % 2 ? 'rgba(34,70,40,0.95)' : 'rgba(46,88,48,0.95)';
        ctx.beginPath();
        ctx.moveTo(tx - th * 0.32, ty + th * 0.2);
        ctx.lineTo(tx, ty - th);
        ctx.lineTo(tx + th * 0.32, ty + th * 0.2);
        ctx.closePath(); ctx.fill();
      }
      // Talus apron: pale broken rock spilling from the gully mouths
      // over the treeline skirt.
      ctx.fillStyle = 'rgba(172,168,154,0.4)';
      for (let s = 3; s < steps; s += 5) {
        const a = ridge[s];
        ctx.beginPath();
        ctx.moveTo(a.x - halfW * 0.045, baseY);
        ctx.lineTo(a.x, baseY - rise * 0.13);
        ctx.lineTo(a.x + halfW * 0.075, baseY);
        ctx.closePath(); ctx.fill();
      }
    }
    // Aerial perspective: far peaks dissolve into the sky haze.
    if (far) {
      ctx.fillStyle = `rgba(190,214,235,${Math.min(0.42, (base.dzFt - 26000) / 90000)})`;
      traceRidge(0, steps); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// River centreline, feet across the valley at course distance z (m).
// Layered harmonics with incommensurate wavelengths give irregular
// meanders — long sweeping bends, tighter kinks, straight reaches —
// never a canal. From 11.8 km the channel is eased west to run beside
// the airfield (runway at 15 km, x = 0), so water never clips the
// strip, threshold or approach path.
export function riverX(z) {
  const meander = Math.sin(z / 3900 + 0.6) * 1420
    + Math.sin(z / 1490 + 2.1) * 560
    + Math.sin(z / 640 + 4.0) * 185
    + Math.sin(z / 290 + 1.0) * 42
    - 260;
  const t = clamp((z - 11800) / 2400, 0, 1);
  const ease = t * t * (3 - 2 * t);
  const besideStrip = -2080 + Math.sin(z / 2600) * 160 + Math.sin(z / 940) * 45;
  return meander * (1 - ease) + besideStrip * ease;
}

// Half-width in feet: wide slow pools on bends, narrow riffles on the
// straights, gently varying so no two reaches match.
function riverHalfWidth(z) {
  return 62 + Math.sin(z / 1500 + 1.2) * 20 + Math.sin(z / 620) * 9;
}

// True when a ground object at (x feet, z metres) would sit in the
// channel, on the gravel shore, or in the wet floodplain — the spot
// where bankside trees, hedges, bales and the like used to be sliced
// in half by the water ribbon drawn over them. Also covers the
// western tributary and the oxbow crescent. `margin` is extra feet
// of clearance for the object's own radius.
function nearWater(x, z, margin = 0) {
  if (Math.abs(x - riverX(z)) < riverHalfWidth(z) * 2.5 + 70 + margin) return true;
  // Tributary: source west of the join at z = 10100.
  if (z > 8800 && z < 10200) {
    const t = clamp((z - 8890) / 1210, 0, 1);
    const tribX = riverX(10100) - (1 - t) * 2400
      + Math.sin(t * 9 - 1) * 130 * (1 - t);
    if (Math.abs(x - tribX) < 150 + margin) return true;
  }
  // Oxbow crescent east of the channel at z = 7800.
  const ox = (x - (riverX(7800) + 640)) / (520 + margin);
  const oz = (z - 7800) / 430;
  if (ox * ox + oz * oz < 1) return true;
  return false;
}

function drawGround(ctx, { plane, world, time }) {
  // Base fill so the near ground never shows sky through a gap.
  const horizonY = VIEW.height * VIEW.horizon + plane.pitch * 3.2;
  ctx.fillStyle = COLOURS.fieldB;
  ctx.fillRect(-320, horizonY - 6, VIEW.width + 640, VIEW.height - horizonY + 340);
  // Field bands rushing under the aircraft, far to near. Each band is a
  // trapezoid between two course distances, split into fields whose
  // colours checker along and across, with a river winding through.
  const step = 420;
  const startZ = Math.floor(plane.z / step) * step;
  for (let i = 46; i >= 0; i--) {
    const z0 = startZ + i * step, z1 = z0 + step;
    // Field span is world-anchored: centring it on plane.x made every
    // boundary swim sideways as the aircraft steered. Near edge clips
    // at the camera instead of dropping the whole foreground band.
    const nearL = projectGround(plane, z0, -15000, 0);
    const nearR = projectGround(plane, z0, 15000, 0);
    const farL = projectGround(plane, z1, -15000, 0);
    const farR = projectGround(plane, z1, 15000, 0);
    if (!nearL || !farL) continue;
    const bandIndex = Math.floor(z0 / step);
    // Patchwork: greens, wheat gold, ploughed umber and pale pasture,
    // chosen per field; boundaries wander instead of a rigid grid.
    const fields = [COLOURS.fieldA, COLOURS.fieldB, COLOURS.fieldC, '#c9b458',
      COLOURS.fieldD, '#8a6b42', '#9dbb63', '#5f9440'];
    const splits = 10;
    const edges = [0];
    for (let s = 1; s < splits; s++) {
      edges.push(s / splits + (hash01(bandIndex * 1.3 + s * 7) - 0.5) * 0.055);
    }
    edges.push(1);
    for (let s = 0; s < splits; s++) {
      const t0 = edges[s], t1 = edges[s + 1];
      const lerpPt = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      const a = lerpPt(nearL, nearR, t0), b = lerpPt(nearL, nearR, t1);
      const c = lerpPt(farR, farL, 1 - t1), d = lerpPt(farR, farL, 1 - t0);
      // Airfield grass stays green: no wheat or ploughed bands under
      // the approach or around the strip.
      const crop = z0 > 13100
        ? [0, 1, 4, 6][Math.floor(hash01(bandIndex * 3.1 + s * 13.7) * 4)]
        : Math.floor(hash01(bandIndex * 3.1 + s * 13.7) * fields.length);
      ctx.fillStyle = fields[crop];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
      ctx.closePath(); ctx.fill();
      // Uneven growth: a soft lighter/darker wash over part of each
      // field so no parcel reads as flat colour.
      const wash = hash01(bandIndex * 9.7 + s * 5.1);
      if (wash > 0.35) {
        const mx = (a.x + b.x + c.x + d.x) / 4, my = (a.y + b.y + c.y + d.y) / 4;
        const shrink = 0.45 + wash * 0.3;
        ctx.fillStyle = wash > 0.68 ? 'rgba(255,246,200,0.13)' : 'rgba(24,52,26,0.14)';
        ctx.beginPath();
        for (const p of [a, b, c, d]) {
          const px = mx + (p.x - mx) * shrink, py = my + (p.y - my) * shrink;
          if (p === a) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.fill();
      }
      if (i < 20) {
        // Crop rows: direction alternates by field, tone by crop —
        // dark furrows on ploughed soil, pale stubble on wheat.
        const along = hash01(bandIndex + s * 3) > 0.5;
        ctx.strokeStyle = crop === 5 ? 'rgba(52,36,20,0.35)'
          : crop === 3 ? 'rgba(255,240,190,0.4)' : 'rgba(255,246,205,0.18)';
        ctx.lineWidth = clamp(5 * (nearL.scale || 0.01), 0.8, 5);
        for (const t of [0.08, 0.2, 0.32, 0.44, 0.56, 0.68, 0.8, 0.92]) {
          ctx.beginPath();
          if (along) {
            ctx.moveTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
            ctx.lineTo(d.x + (c.x - d.x) * t, d.y + (c.y - d.y) * t);
          } else {
            ctx.moveTo(a.x + (d.x - a.x) * t, a.y + (d.y - a.y) * t);
            ctx.lineTo(b.x + (c.x - b.x) * t, b.y + (c.y - b.y) * t);
          }
          ctx.stroke();
        }
        // Hedgerow seam with a darker tree line on the boundary.
        ctx.strokeStyle = 'rgba(38,66,30,0.5)';
        ctx.lineWidth = clamp(11 * (nearL.scale || 0.01), 1, 9);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(d.x, d.y); ctx.stroke();
        ctx.strokeStyle = 'rgba(70,120,52,0.55)';
        ctx.lineWidth = clamp(5 * (nearL.scale || 0.01), 0.8, 5);
        ctx.beginPath(); ctx.moveTo(a.x, a.y - 1); ctx.lineTo(d.x, d.y - 1); ctx.stroke();
        // Hedgerow bushes: knobbly seeded blobs along the seam, with
        // gaps where a gate or track breaks through.
        if (i < 14) {
          for (let hb = 0; hb < 6; hb++) {
            const ht = (hb + hash01(bandIndex * 3.3 + s * 11 + hb)) / 6;
            if (hash01(bandIndex + s * 7 + hb * 13) < 0.18) continue;
            // Hedge stops at the bank: no bush sliced by the water.
            const bushX = -15000 + edges[s] * 30000;
            if (nearWater(bushX, z0 + ht * step, 60)) continue;
            const hx = a.x + (d.x - a.x) * ht, hy = a.y + (d.y - a.y) * ht;
            if (hx < -90 || hx > VIEW.width + 90 || hy > VIEW.height + 60) continue;
            const hr = clamp((26 + hash01(hb * 7 + s) * 22) * (nearL.scale || 0.01), 1.2, 34);
            // Layered bush: dark core, mid leaves, sunlit top, and
            // hawthorn blossom / berry flecks on some stretches.
            ctx.fillStyle = 'rgba(34,64,30,0.95)';
            ctx.beginPath(); ctx.ellipse(hx, hy - hr * 0.28, hr * 1.05, hr * 0.6, 0, 0, 6.29); ctx.fill();
            ctx.fillStyle = hb % 2 ? 'rgba(46,86,38,0.95)' : 'rgba(58,104,44,0.95)';
            ctx.beginPath(); ctx.ellipse(hx - hr * 0.18, hy - hr * 0.42, hr * 0.78, hr * 0.52, 0, 0, 6.29); ctx.fill();
            ctx.beginPath(); ctx.ellipse(hx + hr * 0.42, hy - hr * 0.36, hr * 0.6, hr * 0.44, 0, 0, 6.29); ctx.fill();
            ctx.fillStyle = 'rgba(150,200,104,0.55)';
            ctx.beginPath(); ctx.ellipse(hx + hr * 0.3, hy - hr * 0.68, hr * 0.48, hr * 0.27, 0, 0, 6.29); ctx.fill();
            if (hr > 4 && hash01(bandIndex * 3 + s * 17 + hb * 7) > 0.55) {
              ctx.fillStyle = hb % 3 ? 'rgba(250,246,230,0.85)' : 'rgba(214,72,60,0.9)';
              for (let fl = 0; fl < 4; fl++) {
                ctx.beginPath();
                ctx.arc(hx + (hash01(fl * 11 + hb) - 0.5) * hr * 1.5,
                  hy - hr * (0.35 + hash01(fl * 7 + s) * 0.5),
                  Math.max(0.7, hr * 0.09), 0, 6.29);
                ctx.fill();
              }
            }
            // Occasional standard tree rising out of the hedge line.
            if (hb === 2 && hash01(bandIndex * 19 + s * 23) > 0.62) {
              ctx.strokeStyle = '#5a4632'; ctx.lineWidth = Math.max(0.8, hr * 0.14);
              ctx.beginPath(); ctx.moveTo(hx, hy - hr * 0.4); ctx.lineTo(hx, hy - hr * 1.5); ctx.stroke();
              ctx.fillStyle = 'rgba(52,96,40,0.95)';
              ctx.beginPath(); ctx.arc(hx, hy - hr * 1.85, hr * 0.85, 0, 6.29); ctx.fill();
              ctx.fillStyle = 'rgba(160,210,110,0.5)';
              ctx.beginPath(); ctx.arc(hx + hr * 0.28, hy - hr * 2.05, hr * 0.45, 0, 6.29); ctx.fill();
            }
          }
        }
      }
    }
    // Near-ground grass texture: seeded light/dark tuft flecks that
    // give the foreground scale as it rushes past.
    if (i < 9) {
      for (let g = 0; g < 26; g++) {
        const gh = hash01(bandIndex * 131.7 + g * 17.3);
        const gx = (hash01(bandIndex * 57.1 + g * 29.7) - 0.5) * 9000;
        const gz = z0 + gh * step;
        if (gz > 14200 && Math.abs(gx) < 1000) continue;
        if (nearWater(gx, gz, 20)) continue;
        const p = project(plane, gz, gx, 0);
        if (!p) continue;
        const gs = clamp(30 * p.scale, 1, 24);
        ctx.fillStyle = g % 3 ? 'rgba(28,64,30,0.28)' : 'rgba(190,224,140,0.30)';
        ctx.beginPath(); ctx.ellipse(p.x, p.y, gs, gs * 0.26, 0, 0, 6.29); ctx.fill();
      }
    }
    // Occasional irrigation circle, a pale disc with a hub and spoke.
    if (i < 18 && bandIndex % 11 === 5) {
      const cx = (hash01(bandIndex * 7) - 0.5) * 5200;
      if (Math.abs(cx) > 900 && !nearWater(cx, z0 + step / 2, 620)) {
        const p = project(plane, z0 + step / 2, cx, 0);
        if (p && p.dzFt > 900) {
          const r = 620 * p.scale;
          ctx.fillStyle = 'rgba(122,178,84,0.75)';
          ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.34, 0, 0, 6.29); ctx.fill();
          ctx.strokeStyle = 'rgba(240,246,220,0.65)';
          ctx.lineWidth = Math.max(1, 7 * p.scale);
          ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.34, 0, 0, 6.29); ctx.stroke();
          // Centre-pivot rig: truss arm on wheeled towers, drop
          // sprinklers misting, and the pivot tower at the hub.
          const armEndX = p.x + r * 0.92, armEndY = p.y - r * 0.21;
          ctx.strokeStyle = 'rgba(210,218,224,0.95)';
          ctx.lineWidth = Math.max(1, 8 * p.scale);
          ctx.beginPath(); ctx.moveTo(p.x, p.y - r * 0.09); ctx.lineTo(armEndX, armEndY - r * 0.09); ctx.stroke();
          ctx.lineWidth = Math.max(0.7, 4.5 * p.scale);
          for (let seg = 1; seg <= 4; seg++) {
            const t = seg / 4;
            const tx = p.x + (armEndX - p.x) * t, ty = p.y + (armEndY - p.y) * t;
            ctx.beginPath();
            ctx.moveTo(tx, ty - r * 0.09); ctx.lineTo(tx - r * 0.05, ty);
            ctx.moveTo(tx, ty - r * 0.09); ctx.lineTo(tx + r * 0.05, ty);
            ctx.stroke();
            ctx.fillStyle = '#3c4148';
            ctx.beginPath(); ctx.arc(tx - r * 0.05, ty, Math.max(1, r * 0.028), 0, 6.29); ctx.fill();
            ctx.beginPath(); ctx.arc(tx + r * 0.05, ty, Math.max(1, r * 0.028), 0, 6.29); ctx.fill();
          }
          ctx.fillStyle = 'rgba(220,240,255,0.5)';
          for (let drop = 1; drop <= 6; drop++) {
            const t = drop / 7;
            const tx = p.x + (armEndX - p.x) * t, ty = p.y + (armEndY - p.y) * t;
            ctx.beginPath();
            ctx.ellipse(tx, ty - r * 0.02, r * 0.055, r * 0.028, 0, 0, 6.29);
            ctx.fill();
          }
          ctx.fillStyle = '#8d979f';
          ctx.fillRect(p.x - r * 0.025, p.y - r * 0.13, r * 0.05, r * 0.13);
        }
      }
    }
    // A farm track crossing the valley every few bands, with a pale
    // dust centreline.
    if (i < 24 && bandIndex % 6 === 2) {
      const l0 = projectGround(plane, z0, -7000, 0), r0 = projectGround(plane, z0, 7000, 0);
      if (l0 && r0) {
        ctx.strokeStyle = 'rgba(196,172,122,0.85)';
        ctx.lineWidth = Math.min(16, Math.max(1, 46 * l0.scale));
        ctx.beginPath(); ctx.moveTo(l0.x, l0.y); ctx.lineTo(r0.x, r0.y); ctx.stroke();
        ctx.strokeStyle = 'rgba(240,226,190,0.7)';
        ctx.lineWidth = Math.min(5, Math.max(0.6, 14 * l0.scale));
        ctx.beginPath(); ctx.moveTo(l0.x, l0.y); ctx.lineTo(r0.x, r0.y); ctx.stroke();
      }
    }
    // Bare-earth scars: gateways, worn corners and dirt aprons where
    // machinery turns, breaking up the green.
    if (i < 14) {
      for (let scar = 0; scar < 3; scar++) {
        const sx = (hash01(bandIndex * 83.1 + scar * 21.7) - 0.5) * 8200;
        if (Math.abs(sx) < 650) continue;
        const sz = z0 + hash01(bandIndex * 43.7 + scar * 33.3) * step;
        if (nearWater(sx, sz, 150)) continue;
        const p = project(plane, sz, sx, 0);
        if (!p) continue;
        const r = clamp(150 * p.scale, 2, 90);
        ctx.fillStyle = scar % 2 ? 'rgba(160,132,92,0.55)' : 'rgba(128,104,72,0.5)';
        ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.3, 0.2, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(96,76,50,0.45)';
        ctx.beginPath(); ctx.ellipse(p.x + r * 0.25, p.y, r * 0.5, r * 0.16, 0.2, 0, 6.29); ctx.fill();
      }
    }
    // Stock ponds in field corners: muddy rim, still water, a pale
    // sky reflection streak.
    if (i < 18 && bandIndex % 9 === 4) {
      const px = (hash01(bandIndex * 71.9) - 0.5) * 7200;
      if (Math.abs(px) > 900 && !nearWater(px, z0 + step * 0.5, 340)) {
        const p = project(plane, z0 + step * 0.5, px, 0);
        if (p && p.dzFt > 650) {
          const r = Math.max(3, 300 * p.scale);
          ctx.fillStyle = 'rgba(146,124,88,0.9)';
          ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 1.14, r * 0.4, 0, 0, 6.29); ctx.fill();
          ctx.fillStyle = '#5d97bd';
          ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.33, 0, 0, 6.29); ctx.fill();
          ctx.fillStyle = 'rgba(225,244,255,0.65)';
          ctx.beginPath(); ctx.ellipse(p.x + r * 0.22, p.y - r * 0.08, r * 0.45, r * 0.1, 0, 0, 6.29); ctx.fill();
          // Lily pads, a ripple ring and reed clumps with cattails
          // around the far shore.
          if (r > 8) {
            ctx.fillStyle = 'rgba(70,130,66,0.9)';
            for (const [lx, ly, lr] of [[-0.4, 0.05, 0.16], [-0.12, -0.1, 0.12], [0.42, 0.1, 0.13]]) {
              ctx.beginPath();
              ctx.ellipse(p.x + r * lx, p.y + r * ly, r * lr, r * lr * 0.42, 0, 0.5, 5.8);
              ctx.lineTo(p.x + r * lx, p.y + r * ly);
              ctx.closePath(); ctx.fill();
            }
            ctx.fillStyle = '#f2a7bb';
            ctx.beginPath(); ctx.arc(p.x - r * 0.38, p.y + r * 0.02, r * 0.05, 0, 6.29); ctx.fill();
            ctx.strokeStyle = 'rgba(240,250,255,0.55)';
            ctx.lineWidth = Math.max(0.7, r * 0.03);
            ctx.beginPath(); ctx.ellipse(p.x + r * 0.1, p.y, r * 0.3, r * 0.1, 0, 0, 6.29); ctx.stroke();
            for (let reed = 0; reed < 7; reed++) {
              const rx = p.x + (reed / 6 - 0.5) * r * 1.7;
              const ry = p.y - r * 0.3 + Math.abs(reed / 6 - 0.5) * r * 0.22;
              const rh = r * (0.34 + hash01(reed * 7 + bandIndex) * 0.2);
              ctx.strokeStyle = 'rgba(74,120,58,0.95)';
              ctx.lineWidth = Math.max(0.8, r * 0.035);
              ctx.beginPath();
              ctx.moveTo(rx, ry);
              ctx.quadraticCurveTo(rx + r * 0.04, ry - rh * 0.6, rx + r * 0.1, ry - rh);
              ctx.stroke();
              if (reed % 2 === 0) {
                ctx.fillStyle = '#6d4a2c';
                ctx.fillRect(rx + r * 0.085, ry - rh, Math.max(1.4, r * 0.045), rh * 0.34);
              }
            }
          }
        }
      }
    }
    // Grazing cattle on pasture bands: tiny bodies with heads down,
    // white/brown/black, each casting a dot shadow.
    if (i < 15 && bandIndex % 5 === 3) {
      for (let cow = 0; cow < 7; cow++) {
        const cx = (hash01(bandIndex * 61.7 + cow * 13.9) - 0.5) * 6800;
        if (Math.abs(cx) < 800) continue;
        const cz = z0 + hash01(bandIndex * 37.3 + cow * 27.7) * step;
        if (nearWater(cx, cz, 60)) continue;
        const p = project(plane, cz, cx, 0);
        if (!p) continue;
        if (p.dzFt < 520) continue;
        const s = clamp(40 * p.scale, 1.2, 42);
        ctx.fillStyle = 'rgba(30,50,28,0.35)';
        ctx.beginPath(); ctx.ellipse(p.x + s * 0.3, p.y, s * 0.8, s * 0.18, 0, 0, 6.29); ctx.fill();
        const coat = ['#f0ead8', '#8a5a38', '#3a3430'][cow % 3];
        const facing = hash01(bandIndex * 3 + cow * 7) > 0.5 ? 1 : -1;
        // Legs first, body over them; tail with a dark switch.
        ctx.strokeStyle = coat; ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(0.8, s * 0.11);
        for (const lx of [-0.42, -0.24, 0.3, 0.46]) {
          ctx.beginPath();
          ctx.moveTo(p.x + lx * s * facing, p.y - s * 0.34);
          ctx.lineTo(p.x + lx * s * facing, p.y);
          ctx.stroke();
        }
        ctx.lineWidth = Math.max(0.7, s * 0.07);
        ctx.beginPath();
        ctx.moveTo(p.x - s * 0.6 * facing, p.y - s * 0.55);
        ctx.quadraticCurveTo(p.x - s * 0.72 * facing, p.y - s * 0.3, p.x - s * 0.68 * facing, p.y - s * 0.12);
        ctx.stroke(); ctx.lineCap = 'butt';
        ctx.fillStyle = '#2e2620';
        ctx.beginPath(); ctx.arc(p.x - s * 0.68 * facing, p.y - s * 0.1, s * 0.09, 0, 6.29); ctx.fill();
        ctx.fillStyle = coat;
        ctx.beginPath(); ctx.ellipse(p.x, p.y - s * 0.46, s * 0.64, s * 0.35, 0, 0, 6.29); ctx.fill();
        // Sunlit back, shaded belly, shoulder hump.
        ctx.fillStyle = 'rgba(255,244,214,0.45)';
        ctx.beginPath(); ctx.ellipse(p.x, p.y - s * 0.66, s * 0.5, s * 0.15, 0, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(40,30,22,0.22)';
        ctx.beginPath(); ctx.ellipse(p.x, p.y - s * 0.26, s * 0.52, s * 0.14, 0, 0, 6.29); ctx.fill();
        // Head down grazing: muzzle, ears, horns, ear tag.
        const hx2 = p.x + s * 0.78 * facing, hy2 = p.y - s * 0.24;
        ctx.fillStyle = coat;
        ctx.beginPath(); ctx.ellipse(hx2, hy2, s * 0.24, s * 0.17, facing * 0.5, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(232,180,170,0.9)';
        ctx.beginPath(); ctx.ellipse(hx2 + s * 0.16 * facing, hy2 + s * 0.1, s * 0.1, s * 0.07, 0, 0, 6.29); ctx.fill();
        ctx.strokeStyle = '#e8e0cc'; ctx.lineWidth = Math.max(0.7, s * 0.06);
        ctx.beginPath();
        ctx.moveTo(hx2 - s * 0.05 * facing, hy2 - s * 0.14);
        ctx.quadraticCurveTo(hx2 - s * 0.2 * facing, hy2 - s * 0.3, hx2 - s * 0.3 * facing, hy2 - s * 0.24);
        ctx.stroke();
        if (s > 6) {
          ctx.fillStyle = '#f2c94c';
          ctx.fillRect(hx2 - s * 0.12 * facing, hy2 - s * 0.08, s * 0.09, s * 0.12);
        }
        if (cow % 3 === 0) {
          ctx.fillStyle = '#4a3a2c';
          ctx.beginPath(); ctx.ellipse(p.x - s * 0.15, p.y - s * 0.52, s * 0.27, s * 0.19, 0.2, 0, 6.29); ctx.fill();
          ctx.beginPath(); ctx.ellipse(p.x + s * 0.3, p.y - s * 0.4, s * 0.16, s * 0.12, -0.3, 0, 6.29); ctx.fill();
        }
      }
    }
    // Round hay bales scattered on stubble fields, each with a
    // spiral face and a short shadow.
    if (i < 16 && bandIndex % 4 === 1) {
      for (let hb = 0; hb < 5; hb++) {
        const bx = (hash01(bandIndex * 41.3 + hb * 19.7) - 0.5) * 7600;
        if (Math.abs(bx) < 700) continue;
        const bz = z0 + hash01(bandIndex * 23.9 + hb * 31.1) * step;
        if (nearWater(bx, bz, 70)) continue;
        const p = project(plane, bz, bx, 0);
        if (!p) continue;
        if (p.dzFt < 480) continue;
        const r = clamp(34 * p.scale, 1.4, 40);
        ctx.fillStyle = 'rgba(60,48,24,0.35)';
        ctx.beginPath(); ctx.ellipse(p.x + r * 0.5, p.y, r * 1.05, r * 0.26, 0, 0, 6.29); ctx.fill();
        // Cylindrical bale: shaded barrel side, spiral end face,
        // twine bands and loose straw at the foot.
        ctx.fillStyle = '#c39f4a';
        ctx.beginPath();
        ctx.ellipse(p.x + r * 0.34, p.y - r * 0.72, r * 0.72, r * 0.72, 0, -1.35, 1.35);
        ctx.lineTo(p.x - r * 0.34, p.y);
        ctx.lineTo(p.x - r * 0.34, p.y - r * 1.44);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#e3c06a';
        ctx.beginPath(); ctx.arc(p.x - r * 0.34, p.y - r * 0.72, r * 0.72, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(255,240,190,0.55)';
        ctx.beginPath(); ctx.arc(p.x - r * 0.5, p.y - r * 0.98, r * 0.4, 0, 6.29); ctx.fill();
        ctx.strokeStyle = 'rgba(150,112,44,0.85)';
        ctx.lineWidth = Math.max(0.7, r * 0.13);
        for (const rr of [0.55, 0.38, 0.2]) {
          ctx.beginPath(); ctx.arc(p.x - r * 0.34, p.y - r * 0.72, r * rr, 0.4, 5.6); ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(120,88,34,0.75)';
        ctx.lineWidth = Math.max(0.7, r * 0.1);
        for (const bx of [0.02, 0.34, 0.66]) {
          ctx.beginPath();
          ctx.moveTo(p.x - r * 0.34 + r * bx, p.y - r * 1.4);
          ctx.lineTo(p.x - r * 0.34 + r * bx, p.y - r * 0.04);
          ctx.stroke();
        }
        if (r > 5) {
          ctx.strokeStyle = 'rgba(226,196,110,0.9)';
          ctx.lineWidth = Math.max(0.7, r * 0.07);
          for (let st = 0; st < 5; st++) {
            const sx2 = p.x + (hash01(hb * 13 + st * 7) - 0.5) * r * 2.2;
            ctx.beginPath();
            ctx.moveTo(sx2, p.y + r * 0.06);
            ctx.lineTo(sx2 + r * 0.42, p.y - r * 0.05);
            ctx.stroke();
          }
        }
      }
    }
    // Tree clusters, placed by a hash of the band so they never swim.
    // Groves cluster around seeded centres, a riparian line follows
    // both river banks, and lone field trees dot the pasture.
    if (i < 26) {
      const groveX = (hash01(bandIndex * 5.3) - 0.5) * 6800;
      for (let t = 0; t < 15; t++) {
        const hash = hash01(bandIndex * 127.1 + t * 311.7);
        let treeX, treeZ = z0 + hash * step;
        if (t < 4) { // riparian trees on dry ground behind the shore,
          // clear of the floodplain so the water never slices the trunk
          treeX = riverX(treeZ) + (t % 2 ? 1 : -1)
            * (riverHalfWidth(treeZ) * 2.5 + 130 + hash * 150);
        } else if (t < 8) { // grove around the band's centre
          treeX = groveX + (hash - 0.5) * 900;
          treeZ = z0 + hash01(bandIndex + t * 7) * step;
        } else {
          treeX = (hash - 0.5) * 8600;
        }
        if (t >= 4 && nearWater(treeX, treeZ, 90)) continue;
        if (Math.abs(treeX) < 460) continue;
        if (treeZ > 14200 && Math.abs(treeX) < 900) continue; // airfield clear
        const p = project(plane, treeZ, treeX, 0);
        if (!p) continue;
        const treeAlpha = nearAlpha(p, 1700, 460);
        if (treeAlpha <= 0.02) continue;
        ctx.globalAlpha = treeAlpha;
        const s = clamp((78 + hash * 55) * p.scale, 1.5, 175);
        // Ground shadow, trunk, then a layered pine/broadleaf canopy
        // with a sunlit crown.
        // Morning shadow thrown west, longer than the canopy is wide.
        ctx.fillStyle = 'rgba(30,52,28,0.32)';
        ctx.beginPath(); ctx.ellipse(p.x - s * 0.55, p.y + s * 0.04, s * 1.05, s * 0.17, 0.06, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(30,52,28,0.22)';
        ctx.beginPath(); ctx.ellipse(p.x - s * 1.15, p.y + s * 0.08, s * 0.55, s * 0.11, 0.06, 0, 6.29); ctx.fill();
        // Tapered trunk with a root flare, bark shading and two
        // forking limbs reaching into the canopy.
        ctx.fillStyle = '#6b5138';
        ctx.beginPath();
        ctx.moveTo(p.x - s * 0.09, p.y);
        ctx.quadraticCurveTo(p.x - s * 0.035, p.y - s * 0.3, p.x - s * 0.025, p.y - s * 0.52);
        ctx.lineTo(p.x + s * 0.025, p.y - s * 0.52);
        ctx.quadraticCurveTo(p.x + s * 0.04, p.y - s * 0.28, p.x + s * 0.1, p.y);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,226,180,0.35)';
        ctx.fillRect(p.x + s * 0.01, p.y - s * 0.5, Math.max(0.6, s * 0.025), s * 0.48);
        ctx.strokeStyle = '#5a4632'; ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(0.8, s * 0.055);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s * 0.42);
        ctx.quadraticCurveTo(p.x - s * 0.22, p.y - s * 0.58, p.x - s * 0.34, p.y - s * 0.78);
        ctx.moveTo(p.x, p.y - s * 0.48);
        ctx.quadraticCurveTo(p.x + s * 0.2, p.y - s * 0.64, p.x + s * 0.32, p.y - s * 0.84);
        ctx.stroke(); ctx.lineCap = 'butt';
        if (hash > 0.55) {
          // Pine: four drooping tiers, dark undersides, sunlit east
          // needles and a bare leader tip.
          for (let tier = 0; tier < 4; tier++) {
            const tw = s * (0.74 - tier * 0.16), ty = p.y - s * (0.32 + tier * 0.3);
            ctx.fillStyle = tier % 2 ? '#2f5228' : '#385f2e';
            ctx.beginPath();
            ctx.moveTo(p.x - tw, ty);
            ctx.quadraticCurveTo(p.x - tw * 0.4, ty - s * 0.34, p.x, ty - s * 0.52);
            ctx.quadraticCurveTo(p.x + tw * 0.4, ty - s * 0.34, p.x + tw, ty);
            ctx.quadraticCurveTo(p.x, ty + s * 0.1, p.x - tw, ty);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = 'rgba(168,216,118,0.42)';
            ctx.beginPath();
            ctx.moveTo(p.x, ty - s * 0.52);
            ctx.quadraticCurveTo(p.x + tw * 0.45, ty - s * 0.32, p.x + tw * 0.92, ty - s * 0.02);
            ctx.quadraticCurveTo(p.x + tw * 0.3, ty - s * 0.08, p.x, ty - s * 0.2);
            ctx.closePath(); ctx.fill();
          }
          ctx.strokeStyle = '#4c3a28'; ctx.lineWidth = Math.max(0.7, s * 0.04);
          ctx.beginPath(); ctx.moveTo(p.x, p.y - s * 1.62); ctx.lineTo(p.x, p.y - s * 1.78); ctx.stroke();
        } else if (hash > 0.46) {
          // Lombardy poplar: a tall flame of leaves, riparian accent.
          const lean = (hash - 0.5) * s * 0.14;
          ctx.fillStyle = '#426f30';
          ctx.beginPath();
          ctx.moveTo(p.x - s * 0.26, p.y - s * 0.3);
          ctx.quadraticCurveTo(p.x - s * 0.34, p.y - s * 1.15, p.x + lean, p.y - s * 1.92);
          ctx.quadraticCurveTo(p.x + s * 0.34, p.y - s * 1.15, p.x + s * 0.26, p.y - s * 0.3);
          ctx.quadraticCurveTo(p.x, p.y - s * 0.16, p.x - s * 0.26, p.y - s * 0.3);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(170,220,120,0.45)';
          ctx.beginPath();
          ctx.moveTo(p.x + lean, p.y - s * 1.92);
          ctx.quadraticCurveTo(p.x + s * 0.3, p.y - s * 1.2, p.x + s * 0.2, p.y - s * 0.45);
          ctx.quadraticCurveTo(p.x + s * 0.05, p.y - s * 1.1, p.x + lean, p.y - s * 1.92);
          ctx.closePath(); ctx.fill();
        } else {
          // Broadleaf variety: deep green oak, fresh lime, and the
          // odd copper beech turning early. Canopy built from leaf
          // clusters so the silhouette is knobbly, not three circles.
          const base = hash > 0.4 ? '#9a5a30' : hash > 0.26 ? '#5c8a38' : '#3f6b2e';
          const lite = hash > 0.4 ? 'rgba(226,150,84,0.55)' : 'rgba(168,216,116,0.55)';
          ctx.fillStyle = base;
          const blobs = [[0, -0.78, 0.56], [-0.42, -0.48, 0.4], [0.44, -0.5, 0.42],
            [-0.24, -0.94, 0.38], [0.28, -0.96, 0.36], [0, -0.42, 0.44]];
          for (const [bx, by, br] of blobs) {
            ctx.beginPath(); ctx.arc(p.x + bx * s, p.y + by * s, br * s, 0, 6.29); ctx.fill();
          }
          // Shaded belly and sunlit crown clusters.
          ctx.fillStyle = 'rgba(20,42,22,0.30)';
          ctx.beginPath(); ctx.ellipse(p.x - s * 0.08, p.y - s * 0.42, s * 0.52, s * 0.24, 0, 0, 6.29); ctx.fill();
          ctx.fillStyle = lite;
          for (const [bx, by, br] of [[0.24, -1.0, 0.3], [0.5, -0.68, 0.24], [-0.05, -1.14, 0.22]]) {
            ctx.beginPath(); ctx.arc(p.x + bx * s, p.y + by * s, br * s, 0, 6.29); ctx.fill();
          }
          // Leaf speckle where the tree is big enough to read it.
          if (s > 9) {
            for (let lf = 0; lf < 7; lf++) {
              const la = hash01(bandIndex * 7 + t * 31 + lf * 13) * 6.28;
              const lr = (0.25 + hash01(lf * 7 + t) * 0.45) * s;
              ctx.fillStyle = lf % 2 ? 'rgba(230,246,180,0.5)' : 'rgba(24,52,26,0.4)';
              ctx.beginPath();
              ctx.arc(p.x + Math.cos(la) * lr + s * 0.08, p.y - s * 0.72 + Math.sin(la) * lr * 0.72,
                Math.max(0.8, s * 0.05), 0, 6.29);
              ctx.fill();
            }
          }
        }
        // Dappled light at the drip line.
        if (s > 7) {
          ctx.fillStyle = 'rgba(220,240,170,0.30)';
          for (let dp = 0; dp < 3; dp++) {
            ctx.beginPath();
            ctx.ellipse(p.x - s * (0.3 + dp * 0.4), p.y + s * 0.05,
              s * 0.16, s * 0.045, 0.06, 0, 6.29);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      }
    }
  }
  drawNearGround(ctx, plane);
  drawFoothills(ctx, plane);
  drawOutcrops(ctx, plane);
  drawValleyRoad(ctx, plane);
  drawRiver(ctx, plane, time || 0);
  drawSettlements(ctx, plane);
  drawRunway(ctx, plane, world);
}

// Near-ground detail: the 420 m field bands are far too coarse for
// the foreground at low altitude — one flat polygon filled the whole
// lower screen. This world-anchored cell layer (geometric z spacing,
// 500 ft lateral cells) lays patchwork tints, crop rows and grass
// flecks over the nearest 1.4 km so the ground rushes past with
// scale at any height. Cells skip water and the runway strip; the
// river/road/runway paint over them afterwards.
function drawNearGround(ctx, plane) {
  const edges = [22, 32, 46, 68, 100, 150, 225, 335, 500, 750, 1100, 1450];
  const cellW = 500;
  const xFrom = Math.floor((plane.x - 5200) / cellW) * cellW;
  for (let r = edges.length - 2; r >= 0; r--) {
    const z0 = plane.z + edges[r], z1 = plane.z + edges[r + 1];
    // World row id from the far edge so tints hold still as we fly.
    const rowId = Math.floor(z1 / 60);
    for (let cx = xFrom; cx < plane.x + 5200; cx += cellW) {
      const midX = cx + cellW / 2, midZ = (z0 + z1) / 2;
      if (nearWater(midX, midZ, 40)) continue;
      if (midZ > 14100 && Math.abs(midX) < 1150) continue;
      const p00 = projectGround(plane, z0, cx, 0);
      const p01 = projectGround(plane, z0, cx + cellW, 0);
      const p11 = projectGround(plane, z1, cx + cellW, 0);
      const p10 = projectGround(plane, z1, cx, 0);
      if (!p00 || !p01 || !p11 || !p10) continue;
      if (p10.y < -40 && p11.y < -40) continue;
      const h = hash01(rowId * 131.7 + cx * 0.013);
      const fade = clamp(1 - edges[r] / 1500, 0.25, 1);
      ctx.fillStyle = h > 0.62
        ? `rgba(255,246,196,${0.13 * fade})`
        : h > 0.3 ? `rgba(26,58,28,${0.12 * fade})`
          : `rgba(120,170,80,${0.10 * fade})`;
      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y); ctx.lineTo(p01.x, p01.y);
      ctx.lineTo(p11.x, p11.y); ctx.lineTo(p10.x, p10.y);
      ctx.closePath(); ctx.fill();
      // Cell seams: the longitudinal edge reads as a furrow/hedge
      // line converging ahead, the transverse edge as a track.
      ctx.strokeStyle = `rgba(34,64,30,${0.20 * fade})`;
      ctx.lineWidth = clamp(7 * p10.scale, 0.7, 3);
      ctx.beginPath(); ctx.moveTo(p00.x, p00.y); ctx.lineTo(p10.x, p10.y); ctx.stroke();
      if (r < 7) {
        ctx.strokeStyle = `rgba(52,84,38,${0.13 * fade})`;
        ctx.beginPath(); ctx.moveTo(p10.x, p10.y); ctx.lineTo(p11.x, p11.y); ctx.stroke();
        // Crop rows inside the cell, along the course.
        ctx.strokeStyle = h > 0.5
          ? `rgba(255,244,200,${0.13 * fade})` : `rgba(24,52,26,${0.13 * fade})`;
        ctx.lineWidth = clamp(4 * p10.scale, 0.6, 3);
        for (const t of [0.25, 0.5, 0.75]) {
          const a = projectGround(plane, z0, cx + cellW * t, 0);
          const b = projectGround(plane, z1, cx + cellW * t, 0);
          if (!a || !b) continue;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }
  }
  // Grass flecks on a world grid, jittered by hash: foreground scale
  // cues that stream past without swimming.
  for (let gz = Math.floor(plane.z / 42) * 42; gz < plane.z + 760; gz += 42) {
    for (let gx = -4200; gx <= 4200; gx += 300) {
      const h = hash01(gz * 0.37 + gx * 0.011);
      if (h < 0.42) continue;
      const x = gx + (h - 0.5) * 190;
      const z = gz + hash01(gx * 0.017 + gz) * 30;
      if (nearWater(x, z, 16)) continue;
      if (z > 14100 && Math.abs(x) < 1000) continue;
      const p = project(plane, z, x, 0);
      if (!p || p.y > VIEW.height + 30) continue;
      const s = clamp(26 * p.scale, 1, 20);
      ctx.fillStyle = h > 0.72 ? 'rgba(196,228,146,0.34)' : 'rgba(26,62,30,0.30)';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, s, s * 0.24, 0, 0, 6.29); ctx.fill();
    }
  }
}

// Rolling foothills shouldering the valley: the flat field floor rises
// through grassy, tree-speckled slopes into the peaks, instead of the
// mountains sitting on a billiard table. Heights are a smooth seeded
// profile of distance, so the slopes never swim.
function hillHeight(z, side) {
  const base = 620
    + Math.sin(z / 2900 + side * 1.7) * 300
    + Math.sin(z / 1230 + side * 4.1) * 170
    + Math.sin(z / 470 + side) * 60;
  return Math.max(260, base);
}

function drawFoothills(ctx, plane) {
  const step = 420;
  const startZ = Math.floor(plane.z / step) * step;
  for (const side of [-1, 1]) {
    for (let i = 38; i >= 0; i--) {
      const z0 = startZ + i * step, z1 = z0 + step;
      const prof = (z, t) => hillHeight(z, side) * (t * t * 1.9);
      const pts = [];
      for (const [z, t] of [[z0, 0], [z0, 0.45], [z0, 1], [z1, 1], [z1, 0.45], [z1, 0]]) {
        const x = side * (2320 + t * 3100);
        pts.push(projectGround(plane, z, x, prof(z, t)));
      }
      if (pts.some((p) => !p)) continue;
      const shade = 0.5 + hash01(Math.floor(z0 / step) * 3 + side) * 0.5;
      const grad = ctx.createLinearGradient(pts[0].x, pts[0].y, pts[2].x, pts[2].y);
      grad.addColorStop(0, `rgb(${Math.round(104 * shade + 30)},${Math.round(150 * shade + 34)},${Math.round(66 * shade + 22)})`);
      grad.addColorStop(1, side > 0 ? '#4d7a4a' : '#3d6a44');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.closePath(); ctx.fill();
      // Contour shading lines following the slope.
      if (i < 24) {
        ctx.strokeStyle = 'rgba(34,64,36,0.25)';
        ctx.lineWidth = clamp(6 * pts[0].scale, 1, 5);
        for (const t of [0.3, 0.62]) {
          const a = projectGround(plane, z0, side * (2320 + t * 3100), prof(z0, t));
          const b = projectGround(plane, z1, side * (2320 + t * 3100), prof(z1, t));
          if (!a || !b) continue;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
        // Scree apron where slope meets field: pale stony fan.
        if (hash01(Math.floor(z0 / step) * 6.1 + side * 4) > 0.5) {
          const sp = project(plane, z0 + step / 2, side * 2380, 6);
          if (sp) {
            const sw = clamp(520 * sp.scale, 3, 220);
            ctx.fillStyle = 'rgba(172,166,148,0.5)';
            ctx.beginPath();
            ctx.moveTo(sp.x - sw / 2, sp.y);
            ctx.lineTo(sp.x, sp.y - sw * 0.16);
            ctx.lineTo(sp.x + sw / 2, sp.y);
            ctx.closePath(); ctx.fill();
          }
        }
        // Erosion gullies: dark streaks running down the fall line.
        ctx.strokeStyle = 'rgba(52,72,44,0.4)';
        for (let gl = 0; gl < 3; gl++) {
          const gz = z0 + hash01(z0 * 0.013 + gl * 19 + side) * step;
          const gt = 0.95;
          const top = project(plane, gz, side * (2320 + gt * 3100), prof(gz, gt));
          const bot = project(plane, gz + 60, side * (2320 + 0.18 * 3100), prof(gz, 0.18));
          if (!top || !bot || top.dzFt < 700) continue;
          ctx.lineWidth = clamp(9 * top.scale, 0.8, 6);
          ctx.beginPath(); ctx.moveTo(top.x, top.y);
          ctx.quadraticCurveTo((top.x + bot.x) / 2 + side * 6, (top.y + bot.y) / 2, bot.x, bot.y);
          ctx.stroke();
        }
        // Tree speckle thickening with height: forest takes over.
        for (let s = 0; s < 13; s++) {
          const h1 = hash01(z0 * 0.01 + s * 17 + side * 3);
          const t = 0.25 + h1 * 0.75;
          const z = z0 + hash01(z0 * 0.02 + s * 7) * step;
          const p = project(plane, z, side * (2320 + t * 3100), prof(z, t));
          if (!p || p.dzFt < 600) continue;
          const r = clamp(46 * p.scale, 1.2, 34);
          ctx.fillStyle = h1 > 0.5 ? 'rgba(38,78,40,0.85)' : 'rgba(54,96,46,0.85)';
          ctx.beginPath();
          ctx.moveTo(p.x - r, p.y); ctx.lineTo(p.x, p.y - r * 1.9); ctx.lineTo(p.x + r, p.y);
          ctx.closePath(); ctx.fill();
        }
      }
    }
  }
}

// Rocky outcrops breaking through the foothill grass, seeded per
// band so they hold still, with a pale sunlit top edge.
function drawOutcrops(ctx, plane) {
  const step = 420;
  const startZ = Math.floor(plane.z / step) * step;
  for (const side of [-1, 1]) {
    for (let i = 20; i >= 0; i--) {
      const z0 = startZ + i * step;
      const band = Math.floor(z0 / step);
      if (hash01(band * 3.7 + side * 9) < 0.45) continue;
      const t = 0.55 + hash01(band * 5.1 + side) * 0.4;
      const z = z0 + hash01(band * 7.3) * step;
      const prof = hillHeight(z, side) * (t * t * 1.9);
      const p = project(plane, z, side * (2320 + t * 3100), prof);
      if (!p || p.dzFt < 700) continue;
      const w = clamp(260 * p.scale, 2, 190), h = w * 0.42;
      ctx.fillStyle = 'rgba(96,102,110,0.92)';
      ctx.beginPath();
      ctx.moveTo(p.x - w / 2, p.y);
      ctx.lineTo(p.x - w * 0.22, p.y - h);
      ctx.lineTo(p.x + w * 0.18, p.y - h * 0.82);
      ctx.lineTo(p.x + w / 2, p.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(196,202,208,0.85)';
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.22, p.y - h);
      ctx.lineTo(p.x + w * 0.18, p.y - h * 0.82);
      ctx.lineTo(p.x + w * 0.05, p.y - h * 0.55);
      ctx.lineTo(p.x - w * 0.3, p.y - h * 0.6);
      ctx.closePath(); ctx.fill();
    }
  }
}

// The river, drawn as layered ribbons following the meandering
// centreline at 90 m sampling: wet floodplain, gravel shore, water,
// and the deep thalweg hugging the outside of each bend. Bank offsets
// are perpendicular to the flow in world space, widths vary by reach,
// and the inner bank of a bend grows a pale point bar — the way a real
// river sorts its sediment.
function riverBankPoint(plane, z, offsetFt) {
  const dz = 60; // metres, for the tangent
  const dxFt = riverX(z + dz) - riverX(z - dz);
  const dzFt = dz * 2 * FT_PER_M;
  const len = Math.hypot(dxFt, dzFt);
  // Normal to the flow, in (x feet, z metres) world units.
  const nx = dzFt / len, nz = -dxFt / len / FT_PER_M;
  return projectGround(plane, z + nz * offsetFt, riverX(z) + nx * offsetFt, 0);
}

function riverRibbon(ctx, plane, widthFn, zFrom, zTo) {
  const left = [], right = [];
  // Adaptive sampling: 90 m steps chord across bends in the near
  // field and the ribbon edge visibly facets at low altitude.
  let z = Math.max(zFrom, plane.z + NEAR_M);
  while (z <= zTo) {
    const ahead = z - plane.z;
    const stepZ = ahead < 320 ? 20 : ahead < 1300 ? 48 : 90;
    const w = widthFn(z);
    const l = riverBankPoint(plane, z, -w.left);
    const r = riverBankPoint(plane, z, w.right);
    if (l && r) { left.push(l); right.push(r); }
    z += stepZ;
  }
  if (left.length < 2) return false;
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (const p of left) ctx.lineTo(p.x, p.y);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.closePath();
  return true;
}

// Bend curvature sign: positive when the channel turns right, so the
// deep water and cut bank sit on the left, point bar on the right.
function riverBend(z) {
  return clamp((riverX(z + 420) - 2 * riverX(z) + riverX(z - 420)) / 260, -1, 1);
}

function drawRiver(ctx, plane, time) {
  const zFrom = Math.floor((plane.z - 400) / 90) * 90;
  const zTo = plane.z + 17500;
  // Floodplain: dark wet meadow wider than the channel, irregular edge.
  ctx.fillStyle = 'rgba(52,96,52,0.55)';
  riverRibbon(ctx, plane, (z) => {
    const w = riverHalfWidth(z) * 2.5 + Math.sin(z / 380) * 26;
    return { left: w, right: w * (0.85 + hash01(Math.floor(z / 700)) * 0.3) };
  }, zFrom, zTo);
  ctx.fill();
  // Gravel shore, wider on the inside of bends (point bars).
  ctx.fillStyle = 'rgba(219,202,160,0.95)';
  riverRibbon(ctx, plane, (z) => {
    const bend = riverBend(z), hw = riverHalfWidth(z);
    return {
      left: hw + 20 + Math.max(0, -bend) * 46,
      right: hw + 20 + Math.max(0, bend) * 46,
    };
  }, zFrom, zTo);
  ctx.fill();
  // Water body with a horizon-to-foreground depth gradient.
  const horizonY = VIEW.height * VIEW.horizon + plane.pitch * 3.2;
  const water = ctx.createLinearGradient(0, horizonY, 0, VIEW.height);
  water.addColorStop(0, '#8fc3e0'); water.addColorStop(0.35, '#5799c6');
  water.addColorStop(0.75, COLOURS.river); water.addColorStop(1, '#2a648f');
  ctx.fillStyle = water;
  riverRibbon(ctx, plane, (z) => {
    const hw = riverHalfWidth(z);
    return { left: hw, right: hw };
  }, zFrom, zTo);
  ctx.fill();
  // Thalweg: the deep, dark thread offset toward the cut bank.
  ctx.fillStyle = 'rgba(24,72,110,0.55)';
  riverRibbon(ctx, plane, (z) => {
    const bend = riverBend(z), hw = riverHalfWidth(z);
    const shift = -bend * hw * 0.42;
    return { left: hw * 0.52 - shift, right: hw * 0.52 + shift };
  }, zFrom, zTo);
  ctx.fill();
  // Shallow sunlit margin on the point-bar side.
  ctx.fillStyle = 'rgba(168,216,238,0.5)';
  riverRibbon(ctx, plane, (z) => {
    const bend = riverBend(z), hw = riverHalfWidth(z);
    return bend > 0
      ? { left: hw * 0.55, right: hw * 0.97 }
      : { left: hw * 0.97, right: hw * 0.55 };
  }, zFrom, zTo);
  ctx.fill();
  drawTributaries(ctx, plane);
  drawOxbow(ctx, plane);
  // Flow lines: dashed curves following the channel, drifting with
  // time so the current reads as moving water.
  ctx.lineCap = 'round';
  for (const frac of [-0.45, 0, 0.45]) {
    ctx.strokeStyle = frac === 0 ? 'rgba(235,250,255,0.5)' : 'rgba(210,238,252,0.32)';
    ctx.beginPath();
    let pen = false;
    for (let z = zFrom; z < plane.z + 11000; z += 110) {
      const p = riverBankPoint(plane, z, frac * riverHalfWidth(z));
      if (!p) { pen = false; continue; }
      const dash = Math.floor((z + time * 260) / 340) % 2 === 0;
      if (dash && pen) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
      pen = dash;
      ctx.lineWidth = clamp(8 * p.scale, 0.7, 6);
    }
    ctx.stroke();
  }
  // Sun glitter sparkles, seeded so they shimmer in place.
  for (let z = Math.floor(plane.z / 170) * 170; z < plane.z + 8000; z += 170) {
    const h = hash01(z * 0.017);
    if (h < 0.45) continue;
    const twinkle = 0.5 + 0.5 * Math.sin(time * 3 + z * 0.05);
    const p = riverBankPoint(plane, z, (h - 0.5) * riverHalfWidth(z) * 1.3);
    if (!p) continue;
    ctx.fillStyle = `rgba(255,252,235,${0.25 + twinkle * 0.5})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, clamp(15 * p.scale, 1, 22), clamp(4 * p.scale, 0.6, 7), 0, 0, 6.29);
    ctx.fill();
  }
  ctx.lineCap = 'butt';
  // Reed beds and willow scrub along both banks.
  for (let z = Math.floor(plane.z / 95) * 95; z < plane.z + 10000; z += 95) {
    for (const side of [-1, 1]) {
      const h = hash01(z * 0.021 + side * 3);
      if (h < 0.3) continue;
      const p = riverBankPoint(plane, z, side * (riverHalfWidth(z) + 30 + h * 34));
      if (!p || p.dzFt < 430) continue;
      const s = clamp(40 * p.scale, 1.4, 46);
      ctx.strokeStyle = h > 0.75 ? 'rgba(96,138,62,0.9)' : 'rgba(64,112,52,0.9)';
      ctx.lineWidth = Math.max(0.8, s * 0.16);
      for (const lean of [-0.35, 0, 0.35]) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.quadraticCurveTo(p.x + lean * s * 0.4, p.y - s * 0.7, p.x + lean * s, p.y - s * 1.15);
        ctx.stroke();
      }
      if (h > 0.86) { // willow blob
        ctx.fillStyle = 'rgba(74,124,58,0.92)';
        ctx.beginPath(); ctx.ellipse(p.x, p.y - s * 0.9, s * 0.85, s * 0.62, 0, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(150,196,104,0.7)';
        ctx.beginPath(); ctx.ellipse(p.x + s * 0.25, p.y - s * 1.15, s * 0.45, s * 0.3, 0, 0, 6.29); ctx.fill();
      }
    }
  }
  // Point-bar scroll ridges: pale arcs recording old shorelines on
  // the inside of bends.
  ctx.strokeStyle = 'rgba(196,178,138,0.65)';
  ctx.lineCap = 'round';
  for (let z = Math.floor(plane.z / 480) * 480; z < plane.z + 10000; z += 480) {
    const bend = riverBend(z);
    if (Math.abs(bend) < 0.35) continue;
    const side = bend > 0 ? 1 : -1;
    for (const extra of [34, 58]) {
      const a = riverBankPoint(plane, z, side * (riverHalfWidth(z) + extra));
      const b = riverBankPoint(plane, z + 260, side * (riverHalfWidth(z + 260) + extra));
      if (!a || !b) continue;
      ctx.lineWidth = clamp(7 * a.scale, 0.8, 5);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  ctx.lineCap = 'butt';
  // Boulders in the shallows: grey backs breaking the surface with
  // a white riffle collar downstream.
  for (let z = Math.floor(plane.z / 620) * 620; z < plane.z + 9000; z += 620) {
    const h = hash01(z * 0.031);
    if (h < 0.35) continue;
    const p = riverBankPoint(plane, z, (h - 0.5) * riverHalfWidth(z) * 1.1);
    if (!p || p.dzFt < 460) continue;
    const r = clamp(26 * p.scale, 1.2, 34);
    ctx.fillStyle = 'rgba(240,250,255,0.75)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + r * 0.3, r * 1.5, r * 0.42, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#7c858e';
    ctx.beginPath(); ctx.ellipse(p.x, p.y - r * 0.25, r, r * 0.62, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(210,218,224,0.8)';
    ctx.beginPath(); ctx.ellipse(p.x + r * 0.3, p.y - r * 0.5, r * 0.45, r * 0.26, 0, 0, 6.29); ctx.fill();
  }
  drawRiverBridge(ctx, plane);
}

// One tributary stream joining from the western foothills, tapering
// to a thread at its source, with a pale confluence fan. (The eastern
// branch was removed: it cut across the fields like a canal.)
function drawTributaries(ctx, plane) {
  const joins = [
    { zJoin: 10100, side: -1, len: 2200 },
  ];
  for (const trib of joins) {
    if (trib.zJoin < plane.z - 600 || trib.zJoin > plane.z + 14000) continue;
    const left = [], right = [];
    for (let s = 0; s <= 20; s++) {
      const t = s / 20; // 0 at source, 1 at confluence
      const z = trib.zJoin - (1 - t) * trib.len * 0.55;
      const x = riverX(trib.zJoin) + trib.side * (1 - t) * 2400
        + Math.sin(t * 9 + trib.side) * 130 * (1 - t);
      const hw = 6 + t * t * 34;
      const l = projectGround(plane, z, x - hw, 0);
      const r = projectGround(plane, z, x + hw, 0);
      if (l && r) { left.push(l); right.push(r); }
    }
    if (left.length < 2) continue;
    ctx.fillStyle = 'rgba(219,202,160,0.85)';
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (const p of left) ctx.lineTo(p.x, p.y);
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(92,158,198,0.92)';
    ctx.beginPath();
    const mid = left.map((p, i) => ({ x: (p.x + right[i].x) / 2, y: (p.y + right[i].y) / 2 }));
    ctx.moveTo(mid[0].x, mid[0].y);
    for (const p of mid) ctx.lineTo(p.x, p.y);
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(92,158,198,0.92)'; ctx.stroke();
  }
}

// An oxbow lake: a crescent of still, darker water beside the channel
// where an old meander was cut off, ringed with reeds.
function drawOxbow(ctx, plane) {
  const zc = 7800;
  if (zc < plane.z - 800 || zc > plane.z + 13000) return;
  const cx = riverX(zc) + 640;
  const pts = [];
  for (let a = 0; a <= 20; a++) {
    const t = a / 20 * Math.PI * 1.5 + 0.6;
    const x = cx + Math.cos(t) * 430;
    const z = zc + Math.sin(t) * 330;
    const p = projectGround(plane, z, x, 0);
    if (p) pts.push(p);
  }
  if (pts.length < 3) return;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(219,202,160,0.9)';
  ctx.lineWidth = clamp(130 * (pts[10]?.scale || 0.02), 2, 90);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(46,110,152,0.95)';
  ctx.lineWidth = clamp(96 * (pts[10]?.scale || 0.02), 1.6, 68);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(200,232,248,0.5)';
  ctx.lineWidth = clamp(26 * (pts[10]?.scale || 0.02), 1, 22);
  ctx.beginPath();
  ctx.moveTo(pts[2].x, pts[2].y);
  for (const p of pts.slice(2, 14)) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

// Farm bridges where each cross-valley track meets the river (tracks
// run at bandIndex % 6 === 2, i.e. every 2520 m from z = 840): deck,
// rails, piers and a shadow on the water, so no track dives into the
// channel and reappears on the far bank.
function drawRiverBridge(ctx, plane) {
  for (const z of [840, 3360, 5880, 8400, 10920]) {
    drawOneBridge(ctx, plane, z);
  }
}

function drawOneBridge(ctx, plane, z) {
  if (z < plane.z - 400 || z > plane.z + 12000) return;
  const cx = riverX(z);
  const hw = riverHalfWidth(z) + 150;
  const a = project(plane, z - 42, cx - hw, 26);
  const b = project(plane, z - 42, cx + hw, 26);
  const c = project(plane, z + 42, cx + hw, 26);
  const d = project(plane, z + 42, cx - hw, 26);
  if (!a || !b || !c || !d) return;
  const bridgeAlpha = nearAlpha(a, 1500, 420);
  if (bridgeAlpha <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = bridgeAlpha;
  // Shadow on the water, offset downstream.
  ctx.fillStyle = 'rgba(20,50,70,0.35)';
  ctx.beginPath();
  ctx.moveTo(a.x + 8, a.y + 12); ctx.lineTo(b.x + 8, b.y + 12);
  ctx.lineTo(c.x + 8, c.y + 12); ctx.lineTo(d.x + 8, d.y + 12);
  ctx.closePath(); ctx.fill();
  // Stone abutments on both banks and two piers in the shallows,
  // drawn before the deck so the deck rests on them.
  for (const px of [cx - hw + 40, cx - riverHalfWidth(z) * 0.45,
    cx + riverHalfWidth(z) * 0.45, cx + hw - 40]) {
    const top = project(plane, z, px, 26);
    const foot = project(plane, z, px, 0);
    if (!top || !foot) continue;
    const pw = Math.max(2, 46 * foot.scale);
    // Tapered stone pier: sunlit face, shaded flank, block courses,
    // a cutwater nose and a foam collar where the current splits.
    ctx.fillStyle = '#7d7a70';
    ctx.beginPath();
    ctx.moveTo(top.x - pw / 2, top.y);
    ctx.lineTo(top.x + pw / 2, top.y);
    ctx.lineTo(foot.x + pw * 0.62, foot.y + pw * 0.3);
    ctx.lineTo(foot.x - pw * 0.62, foot.y + pw * 0.3);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a3a094';
    ctx.beginPath();
    ctx.moveTo(top.x + pw * 0.08, top.y);
    ctx.lineTo(top.x + pw / 2, top.y);
    ctx.lineTo(foot.x + pw * 0.62, foot.y + pw * 0.3);
    ctx.lineTo(foot.x + pw * 0.1, foot.y + pw * 0.3);
    ctx.closePath(); ctx.fill();
    if (pw > 5) {
      ctx.strokeStyle = 'rgba(70,68,60,0.55)';
      ctx.lineWidth = Math.max(0.7, pw * 0.07);
      for (const t of [0.33, 0.66]) {
        const yy = top.y + (foot.y - top.y) * t;
        ctx.beginPath();
        ctx.moveTo(top.x - pw * (0.5 + t * 0.12), yy);
        ctx.lineTo(top.x + pw * (0.5 + t * 0.12), yy);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(96,124,72,0.65)';
      ctx.fillRect(foot.x - pw * 0.62, foot.y + pw * 0.12, pw * 1.24, pw * 0.18);
    }
    ctx.fillStyle = 'rgba(240,250,255,0.6)';
    ctx.beginPath();
    ctx.ellipse(foot.x, foot.y + pw * 0.34, pw * 0.95, pw * 0.24, 0, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,250,255,0.5)';
    ctx.lineWidth = Math.max(0.7, pw * 0.09);
    ctx.beginPath();
    ctx.ellipse(foot.x, foot.y + pw * 0.4, pw * 1.35, pw * 0.34, 0, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
  // Deck with plank stripes.
  ctx.fillStyle = '#9a7c56';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,50,30,0.55)';
  ctx.lineWidth = Math.max(0.8, 5 * a.scale);
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    ctx.beginPath();
    ctx.moveTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    ctx.lineTo(d.x + (c.x - d.x) * t, d.y + (c.y - d.y) * t);
    ctx.stroke();
  }
  // Wheel-worn tracks along the deck and a pale dust centre.
  for (const t of [0.3, 0.7]) {
    ctx.strokeStyle = 'rgba(62,44,26,0.4)';
    ctx.lineWidth = Math.max(1, 13 * a.scale);
    ctx.beginPath();
    ctx.moveTo(a.x + (d.x - a.x) * t, a.y + (d.y - a.y) * t);
    ctx.lineTo(b.x + (c.x - b.x) * t, b.y + (c.y - b.y) * t);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(232,214,176,0.45)';
  ctx.lineWidth = Math.max(1, 10 * a.scale);
  ctx.beginPath();
  ctx.moveTo(a.x + (d.x - a.x) * 0.5, a.y + (d.y - a.y) * 0.5);
  ctx.lineTo(b.x + (c.x - b.x) * 0.5, b.y + (c.y - b.y) * 0.5);
  ctx.stroke();
  // Fascia beam under the near edge, in shadow.
  ctx.fillStyle = 'rgba(74,54,34,0.95)';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  ctx.lineTo(b.x, b.y + Math.max(2, 30 * a.scale));
  ctx.lineTo(a.x, a.y + Math.max(2, 30 * a.scale));
  ctx.closePath(); ctx.fill();
  // Rails both sides with posts.
  ctx.strokeStyle = '#6d543a';
  ctx.lineWidth = Math.max(1, 7 * a.scale);
  ctx.beginPath(); ctx.moveTo(a.x, a.y - 6 * a.scale * 8); ctx.lineTo(b.x, b.y - 6 * b.scale * 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(d.x, d.y - 6 * d.scale * 8); ctx.lineTo(c.x, c.y - 6 * c.scale * 8); ctx.stroke();
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    for (const [p, q] of [[a, b], [d, c]]) {
      const x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 48 * a.scale); ctx.stroke();
      // Post caps catching the sun.
      ctx.fillStyle = '#8a6f4d';
      ctx.beginPath();
      ctx.arc(x, y - 50 * a.scale, Math.max(1, 9 * a.scale), 0, 6.29);
      ctx.fill();
    }
  }
  // Mid rail and diagonal braces between posts.
  ctx.strokeStyle = 'rgba(109,84,58,0.85)';
  ctx.lineWidth = Math.max(0.8, 5 * a.scale);
  for (const [p, q] of [[a, b], [d, c]]) {
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 26 * a.scale); ctx.lineTo(q.x, q.y - 26 * a.scale);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const t0 = i / 6, t1 = (i + 1) / 6;
      ctx.beginPath();
      ctx.moveTo(p.x + (q.x - p.x) * t0, p.y + (q.y - p.y) * t0 - 4 * a.scale);
      ctx.lineTo(p.x + (q.x - p.x) * t1, p.y + (q.y - p.y) * t1 - 46 * a.scale);
      ctx.stroke();
    }
  }
  ctx.restore();
}


// Valley road on the east bank side, a pale ribbon with a dashed
// centreline, easing away before the airfield like the river.
function drawValleyRoad(ctx, plane) {
  const roadX = (z) => {
    const base = 1780 + Math.sin(z / 3400 + 2) * 260 + Math.sin(z / 1100) * 90;
    const t = clamp((z - 12400) / 2000, 0, 1);
    return base * (1 - t) + 2350 * t;
  };
  const ribbon = (halfFt) => {
    const left = [], right = [];
    let z = Math.max(Math.floor((plane.z - 300) / 180) * 180, plane.z + NEAR_M);
    while (z < plane.z + 16000) {
      const l = projectGround(plane, z, roadX(z) - halfFt, 0);
      const r = projectGround(plane, z, roadX(z) + halfFt, 0);
      if (l && r) { left.push(l); right.push(r); }
      z += z - plane.z < 500 ? 36 : z - plane.z < 1800 ? 90 : 180;
    }
    if (left.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (const p of left) ctx.lineTo(p.x, p.y);
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
    ctx.closePath(); ctx.fill();
  };
  // Gravel shoulder, then asphalt with worn wheel tracks, solid edge
  // lines and a dashed centreline; patches and cracks break it up.
  ctx.fillStyle = 'rgba(150,138,112,0.95)';
  ribbon(52);
  ctx.fillStyle = '#6d737b';
  ribbon(40);
  ctx.fillStyle = 'rgba(52,58,66,0.55)';
  ribbon(31);
  for (const side of [-1, 1]) {
    ctx.strokeStyle = 'rgba(244,241,228,0.8)';
    ctx.lineCap = 'round';
    ctx.beginPath();
    let pen = false;
    for (let z = Math.floor((plane.z - 200) / 180) * 180; z < plane.z + 13000; z += 180) {
      const p = project(plane, z, roadX(z) + side * 34, 0);
      if (!p) { pen = false; continue; }
      if (pen) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
      pen = true;
      ctx.lineWidth = clamp(6 * p.scale, 0.7, 5);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(246,220,120,0.9)';
  ctx.lineCap = 'round';
  for (let z = Math.floor(plane.z / 300) * 300; z < plane.z + 12000; z += 300) {
    const a = project(plane, z, roadX(z), 0);
    const b = project(plane, z + 140, roadX(z + 140), 0);
    if (!a || !b) continue;
    ctx.lineWidth = clamp(7 * a.scale, 0.7, 6);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (let i = 0; i < 26; i++) {
    const pz = Math.floor(plane.z / 900) * 900 + hash01(i * 37) * 11000;
    const p = project(plane, pz, roadX(pz) + (hash01(i * 41) - 0.5) * 44, 0);
    if (!p || p.dzFt > 15000) continue;
    ctx.fillStyle = i % 3 ? 'rgba(30,36,44,0.30)' : 'rgba(160,168,176,0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, clamp(42 * p.scale, 1.5, 46), clamp(16 * p.scale, 0.8, 18), 0, 0, 6.29);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(24,30,38,0.5)';
  for (let i = 0; i < 12; i++) {
    let pz = Math.floor(plane.z / 1200) * 1200 + hash01(i * 43) * 10000;
    let px = roadX(pz) + (hash01(i * 47) - 0.5) * 50;
    let p = project(plane, pz, px, 0);
    if (!p || p.dzFt > 14000) continue;
    ctx.lineWidth = Math.max(0.7, 4 * p.scale);
    ctx.beginPath(); ctx.moveTo(p.x, p.y);
    for (let s = 0; s < 4; s++) {
      pz += 30 + hash01(i + s) * 50;
      px += (hash01(i * 3 + s) - 0.5) * 26;
      p = project(plane, pz, px, 0);
      if (p) ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  // Drainage ditch and hedge along the west verge.
  for (const [off, colour, wFt] of [[-62, 'rgba(70,110,140,0.55)', 7], [-84, 'rgba(52,92,44,0.75)', 13]]) {
    ctx.strokeStyle = colour;
    ctx.lineCap = 'round';
    ctx.beginPath();
    let pen = false;
    for (let z = Math.floor((plane.z - 200) / 200) * 200; z < plane.z + 13000; z += 200) {
      const p = project(plane, z, roadX(z) + off + Math.sin(z / 700) * 6, 0);
      if (!p) { pen = false; continue; }
      if (pen) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
      pen = true;
      ctx.lineWidth = clamp(wFt * p.scale, 0.8, 7);
    }
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  // Telegraph poles marching along the east verge, wires sagging
  // between crossarms.
  let prevTop = null;
  for (let z = Math.floor(plane.z / 520) * 520; z < plane.z + 12000; z += 520) {
    const base = project(plane, z, roadX(z) + 78, 0);
    const top = project(plane, z, roadX(z) + 78, 150);
    if (!base || !top || base.dzFt < 520) { prevTop = null; continue; }
    // Tapered pole with a sunlit edge, crossarm braces, glass
    // insulators and a transformer can on every fourth pole.
    ctx.strokeStyle = 'rgba(70,56,40,0.95)';
    ctx.lineWidth = Math.max(0.9, 9 * base.scale);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,226,180,0.4)';
    ctx.lineWidth = Math.max(0.6, 3.5 * base.scale);
    ctx.beginPath();
    ctx.moveTo(base.x + Math.max(0.6, 3 * base.scale), base.y);
    ctx.lineTo(top.x + Math.max(0.6, 3 * base.scale), top.y);
    ctx.stroke();
    const arm = Math.max(2, 52 * base.scale);
    ctx.strokeStyle = 'rgba(70,56,40,0.95)';
    ctx.lineWidth = Math.max(0.9, 7 * base.scale);
    ctx.beginPath(); ctx.moveTo(top.x - arm / 2, top.y); ctx.lineTo(top.x + arm / 2, top.y); ctx.stroke();
    ctx.lineWidth = Math.max(0.7, 4 * base.scale);
    ctx.beginPath();
    ctx.moveTo(top.x - arm / 2, top.y);
    ctx.lineTo(top.x, top.y + Math.max(2, 34 * base.scale));
    ctx.lineTo(top.x + arm / 2, top.y);
    ctx.stroke();
    for (const fx of [-0.5, 0.5]) {
      ctx.fillStyle = '#9fd4e8';
      ctx.beginPath();
      ctx.arc(top.x + fx * arm, top.y - Math.max(1, 8 * base.scale),
        Math.max(0.9, 7 * base.scale), 0, 6.29);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(top.x + fx * arm - Math.max(0.5, 2 * base.scale),
        top.y - Math.max(1.4, 11 * base.scale), Math.max(0.6, 3 * base.scale), 0, 6.29);
      ctx.fill();
    }
    if (Math.round(z / 520) % 4 === 1 && base.scale > 0.014) {
      const tw = Math.max(3, 44 * base.scale), th = Math.max(5, 78 * base.scale);
      ctx.fillStyle = '#6d7a72';
      ctx.fillRect(top.x + arm * 0.08, top.y + th * 0.12, tw, th);
      ctx.fillStyle = 'rgba(255,252,240,0.35)';
      ctx.fillRect(top.x + arm * 0.08 + tw * 0.55, top.y + th * 0.12, tw * 0.24, th);
      ctx.strokeStyle = 'rgba(40,48,44,0.7)';
      ctx.lineWidth = Math.max(0.7, 3.5 * base.scale);
      for (let fin = 1; fin < 4; fin++) {
        ctx.beginPath();
        ctx.moveTo(top.x + arm * 0.08 + tw * fin / 4, top.y + th * 0.16);
        ctx.lineTo(top.x + arm * 0.08 + tw * fin / 4, top.y + th * 1.08);
        ctx.stroke();
      }
      ctx.fillStyle = '#4c5650';
      ctx.beginPath(); ctx.ellipse(top.x + arm * 0.08 + tw / 2, top.y + th * 0.12, tw / 2, tw * 0.18, 0, 0, 6.29); ctx.fill();
    }
    if (prevTop) {
      ctx.strokeStyle = 'rgba(40,44,50,0.55)';
      ctx.lineWidth = Math.max(0.6, 3.5 * base.scale);
      for (const fx of [-0.5, 0.5]) {
        ctx.beginPath();
        ctx.moveTo(prevTop.x + fx * prevTop.arm, prevTop.y);
        ctx.quadraticCurveTo((prevTop.x + top.x) / 2 + fx * arm,
          (prevTop.y + top.y) / 2 + Math.max(2, 26 * base.scale),
          top.x + fx * arm, top.y);
        ctx.stroke();
      }
    }
    prevTop = { x: top.x, y: top.y, arm };
  }
}

// Farmsteads and a small village: whitewashed houses with pitched
// roofs, a red barn, silo and church spire, each with a ground shadow.
function drawSettlements(ctx, plane) {
  const sites = [
    { z: 3600, x: -1650, n: 5, seed: 11 },
    { z: 7200, x: 2050, n: 8, seed: 23, village: true },
    { z: 11200, x: -1900, n: 5, seed: 37 },
  ];
  for (const site of sites) {
    if (site.z < plane.z - 700 || site.z > plane.z + 13500) continue;
    for (let i = 0; i < site.n; i++) {
      const h1 = hash01(site.seed + i * 7), h2 = hash01(site.seed + i * 13);
      const x = site.x + (h1 - 0.5) * 760;
      const z = site.z + (h2 - 0.5) * 900;
      drawHouse(ctx, plane, z, x, 0.8 + h1 * 0.5, i, site);
    }
    // Paddock fences ringing the settlement: posts and two rails.
    for (const fx of [-560, 560]) {
      let prev = null;
      for (let fz = site.z - 620; fz <= site.z + 620; fz += 124) {
        const fp = project(plane, fz, site.x + fx, 0);
        const ft = project(plane, fz, site.x + fx, 42);
        if (!fp || !ft || fp.dzFt < 560) { prev = null; continue; }
        // Weathered posts: shaded flank, sunlit edge, pointed cap;
        // stouter corner posts where the fence turns.
        const corner = Math.abs(fz - (site.z - 620)) < 1 || Math.abs(fz - (site.z + 620)) < 1;
        ctx.strokeStyle = 'rgba(96,76,52,0.95)';
        ctx.lineWidth = Math.max(0.8, (corner ? 11 : 7) * fp.scale);
        ctx.beginPath(); ctx.moveTo(fp.x, fp.y); ctx.lineTo(ft.x, ft.y); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,226,180,0.45)';
        ctx.lineWidth = Math.max(0.6, 3 * fp.scale);
        ctx.beginPath();
        ctx.moveTo(fp.x + Math.max(0.6, 3 * fp.scale), fp.y);
        ctx.lineTo(ft.x + Math.max(0.6, 3 * fp.scale), ft.y);
        ctx.stroke();
        ctx.fillStyle = '#7a6248';
        ctx.beginPath();
        ctx.moveTo(ft.x - Math.max(1, 7 * fp.scale), ft.y);
        ctx.lineTo(ft.x, ft.y - Math.max(1.4, 12 * fp.scale));
        ctx.lineTo(ft.x + Math.max(1, 7 * fp.scale), ft.y);
        ctx.closePath(); ctx.fill();
        if (prev) {
          ctx.lineWidth = Math.max(0.7, 5 * fp.scale);
          for (const t of [0.45, 0.9]) {
            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y + (prev.topY - prev.y) * t);
            ctx.lineTo(fp.x, fp.y + (ft.y - fp.y) * t);
            ctx.stroke();
          }
        }
        prev = { x: fp.x, y: fp.y, topY: ft.y };
      }
    }
    // Village life: a tractor by the barn, washing on a line, a
    // well with a little roof, and woodpiles against the fences.
    const tp = project(plane, site.z - 180, site.x + 300, 0);
    if (tp && tp.scale > 0.014 && tp.dzFt > 620) {
      const s3 = clamp(210 * tp.scale, 4, 150);
      ctx.fillStyle = 'rgba(30,50,30,0.32)';
      ctx.beginPath(); ctx.ellipse(tp.x + s3 * 0.1, tp.y, s3 * 0.55, s3 * 0.1, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#3f7a34';
      ctx.fillRect(tp.x - s3 * 0.34, tp.y - s3 * 0.34, s3 * 0.62, s3 * 0.24);
      ctx.fillStyle = '#35682c';
      ctx.fillRect(tp.x - s3 * 0.3, tp.y - s3 * 0.68, s3 * 0.34, s3 * 0.36);
      ctx.fillStyle = '#bfe0ee';
      ctx.fillRect(tp.x - s3 * 0.26, tp.y - s3 * 0.64, s3 * 0.26, s3 * 0.2);
      ctx.fillStyle = '#2a2e34';
      ctx.beginPath(); ctx.arc(tp.x - s3 * 0.2, tp.y - s3 * 0.14, s3 * 0.15, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.arc(tp.x + s3 * 0.3, tp.y - s3 * 0.09, s3 * 0.1, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#e8b13c';
      ctx.beginPath(); ctx.arc(tp.x - s3 * 0.2, tp.y - s3 * 0.14, s3 * 0.06, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.arc(tp.x + s3 * 0.3, tp.y - s3 * 0.09, s3 * 0.04, 0, 6.29); ctx.fill();
      ctx.strokeStyle = '#2a2e34'; ctx.lineWidth = Math.max(0.9, s3 * 0.035);
      ctx.beginPath(); ctx.moveTo(tp.x + s3 * 0.16, tp.y - s3 * 0.34); ctx.lineTo(tp.x + s3 * 0.16, tp.y - s3 * 0.62); ctx.stroke();
    }
    const wp2 = project(plane, site.z + 260, site.x + 140, 0);
    if (wp2 && wp2.scale > 0.014 && wp2.dzFt > 620) {
      const s4 = clamp(120 * wp2.scale, 3, 95);
      ctx.fillStyle = '#8d8a80';
      ctx.fillRect(wp2.x - s4 * 0.3, wp2.y - s4 * 0.42, s4 * 0.6, s4 * 0.42);
      ctx.fillStyle = '#a8a49a';
      ctx.fillRect(wp2.x - s4 * 0.3, wp2.y - s4 * 0.42, s4 * 0.6, s4 * 0.1);
      ctx.strokeStyle = '#6d543a'; ctx.lineWidth = Math.max(0.9, s4 * 0.07);
      ctx.beginPath();
      ctx.moveTo(wp2.x - s4 * 0.34, wp2.y - s4 * 0.4); ctx.lineTo(wp2.x - s4 * 0.34, wp2.y - s4 * 1.05);
      ctx.moveTo(wp2.x + s4 * 0.34, wp2.y - s4 * 0.4); ctx.lineTo(wp2.x + s4 * 0.34, wp2.y - s4 * 1.05);
      ctx.stroke();
      ctx.fillStyle = '#a8583c';
      ctx.beginPath();
      ctx.moveTo(wp2.x - s4 * 0.48, wp2.y - s4 * 1.02);
      ctx.lineTo(wp2.x, wp2.y - s4 * 1.34);
      ctx.lineTo(wp2.x + s4 * 0.48, wp2.y - s4 * 1.02);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(60,44,30,0.85)'; ctx.lineWidth = Math.max(0.7, s4 * 0.04);
      ctx.beginPath(); ctx.moveTo(wp2.x, wp2.y - s4 * 1.05); ctx.lineTo(wp2.x, wp2.y - s4 * 0.58); ctx.stroke();
      ctx.fillStyle = '#5d7a8a';
      ctx.beginPath();
      ctx.moveTo(wp2.x - s4 * 0.11, wp2.y - s4 * 0.58);
      ctx.lineTo(wp2.x + s4 * 0.11, wp2.y - s4 * 0.58);
      ctx.lineTo(wp2.x + s4 * 0.08, wp2.y - s4 * 0.4);
      ctx.lineTo(wp2.x - s4 * 0.08, wp2.y - s4 * 0.4);
      ctx.closePath(); ctx.fill();
    }
    // Washing line between two poles, shirts billowing west.
    const wl0 = project(plane, site.z - 420, site.x - 240, 86);
    const wl1 = project(plane, site.z - 420, site.x + 60, 86);
    if (wl0 && wl1 && wl0.scale > 0.014 && wl0.dzFt > 620) {
      ctx.strokeStyle = 'rgba(240,244,248,0.85)';
      ctx.lineWidth = Math.max(0.7, 3.5 * wl0.scale);
      ctx.beginPath();
      ctx.moveTo(wl0.x, wl0.y);
      ctx.quadraticCurveTo((wl0.x + wl1.x) / 2, (wl0.y + wl1.y) / 2 + Math.max(2, 22 * wl0.scale), wl1.x, wl1.y);
      ctx.stroke();
      const cloth = ['#f4f1e4', '#7fb2d9', '#e26a7a', '#f2d98c'];
      for (let ci = 0; ci < 4; ci++) {
        const t = 0.14 + ci * 0.22;
        const cxp = wl0.x + (wl1.x - wl0.x) * t;
        const cyp = wl0.y + (wl1.y - wl0.y) * t + Math.sin(t * Math.PI) * Math.max(2, 22 * wl0.scale);
        const cw2 = Math.max(2, 44 * wl0.scale), ch2 = Math.max(3, 56 * wl0.scale);
        ctx.fillStyle = cloth[ci];
        ctx.beginPath();
        ctx.moveTo(cxp - cw2 / 2, cyp);
        ctx.lineTo(cxp + cw2 / 2, cyp);
        ctx.quadraticCurveTo(cxp + cw2 * 0.3, cyp + ch2, cxp - cw2 * 0.62, cyp + ch2 * 0.92);
        ctx.closePath(); ctx.fill();
      }
    }
    if (site.village) {
      drawHouse(ctx, plane, site.z + 120, site.x - 260, 1.5, 99, site); // church
      // Silo beside the village.
      const p = project(plane, site.z - 320, site.x + 420, 0);
      if (p && p.dzFt > 620) {
        const w = clamp(62 * p.scale, 2, 70), h = clamp(300 * p.scale, 4, 320);
        ctx.fillStyle = 'rgba(30,50,30,0.3)';
        ctx.beginPath(); ctx.ellipse(p.x + w * 0.4, p.y, w * 0.9, w * 0.22, 0, 0, 6.29); ctx.fill();
        ctx.fillStyle = '#cfd6da';
        ctx.fillRect(p.x - w / 2, p.y - h, w, h);
        ctx.fillStyle = '#9aa6ad';
        ctx.beginPath(); ctx.ellipse(p.x, p.y - h, w / 2, w * 0.32, 0, Math.PI, 0); ctx.fill();
        ctx.strokeStyle = 'rgba(90,100,108,0.6)';
        ctx.lineWidth = Math.max(0.7, 4 * p.scale);
        for (const t of [0.3, 0.55, 0.8]) {
          ctx.beginPath(); ctx.moveTo(p.x - w / 2, p.y - h * t); ctx.lineTo(p.x + w / 2, p.y - h * t); ctx.stroke();
        }
        // Sunlit flank, vertical seams, caged ladder, filler pipe
        // and a roof hatch with a vent cap.
        ctx.fillStyle = 'rgba(255,252,240,0.4)';
        ctx.fillRect(p.x + w * 0.12, p.y - h, w * 0.26, h);
        ctx.fillStyle = 'rgba(70,84,96,0.28)';
        ctx.fillRect(p.x - w / 2, p.y - h, w * 0.2, h);
        ctx.strokeStyle = 'rgba(90,100,108,0.5)';
        for (const fx of [-0.25, 0, 0.25]) {
          ctx.beginPath(); ctx.moveTo(p.x + w * fx, p.y - h); ctx.lineTo(p.x + w * fx, p.y); ctx.stroke();
        }
        if (w > 9) {
          ctx.strokeStyle = 'rgba(70,80,90,0.9)';
          ctx.lineWidth = Math.max(0.8, 4 * p.scale);
          for (const fx of [0.34, 0.48]) {
            ctx.beginPath(); ctx.moveTo(p.x + w * fx, p.y); ctx.lineTo(p.x + w * fx, p.y - h * 0.96); ctx.stroke();
          }
          for (let rung = 0; rung < 9; rung++) {
            const ry = p.y - h * (0.08 + rung * 0.1);
            ctx.beginPath(); ctx.moveTo(p.x + w * 0.34, ry); ctx.lineTo(p.x + w * 0.48, ry); ctx.stroke();
          }
          ctx.strokeStyle = 'rgba(120,132,142,0.8)';
          for (let hoop = 0; hoop < 4; hoop++) {
            ctx.beginPath();
            ctx.ellipse(p.x + w * 0.41, p.y - h * (0.3 + hoop * 0.2), w * 0.11, h * 0.035, 0, 0, 6.29);
            ctx.stroke();
          }
        }
        ctx.strokeStyle = '#8d979f';
        ctx.lineWidth = Math.max(1, 9 * p.scale);
        ctx.beginPath();
        ctx.moveTo(p.x - w * 0.62, p.y);
        ctx.lineTo(p.x - w * 0.62, p.y - h * 0.92);
        ctx.quadraticCurveTo(p.x - w * 0.62, p.y - h * 1.04, p.x - w * 0.2, p.y - h * 1.05);
        ctx.stroke();
        ctx.fillStyle = '#7c8892';
        ctx.fillRect(p.x - w * 0.12, p.y - h * 1.16, w * 0.24, h * 0.07);
      }
    }
  }
}

function drawHouse(ctx, plane, z, x, scaleMul, i, site) {
  if (nearWater(x, z, 220)) return; // never build in the floodplain
  const p = project(plane, z, x, 0);
  if (!p) return;
  const houseAlpha = nearAlpha(p, 1900, 520);
  if (houseAlpha <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = houseAlpha;
  // Garden plot behind the house: striped vegetable rows and a
  // pale path to the door, grounding the building in its yard.
  const g0 = projectGround(plane, z - 90, x - 130 * scaleMul, 0);
  const g1 = projectGround(plane, z - 90, x + 130 * scaleMul, 0);
  const g2 = projectGround(plane, z + 150, x + 130 * scaleMul, 0);
  const g3 = projectGround(plane, z + 150, x - 130 * scaleMul, 0);
  if (g0 && g1 && g2 && g3) {
    ctx.fillStyle = i % 2 ? 'rgba(96,140,66,0.85)' : 'rgba(122,158,78,0.85)';
    ctx.beginPath();
    ctx.moveTo(g0.x, g0.y); ctx.lineTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y); ctx.lineTo(g3.x, g3.y);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(70,104,48,0.7)';
    ctx.lineWidth = Math.max(0.7, 6 * p.scale);
    for (const t of [0.22, 0.42, 0.62, 0.82]) {
      ctx.beginPath();
      ctx.moveTo(g0.x + (g1.x - g0.x) * t, g0.y + (g1.y - g0.y) * t);
      ctx.lineTo(g3.x + (g2.x - g3.x) * t, g3.y + (g2.y - g3.y) * t);
      ctx.stroke();
    }
  }
  const w = clamp(150 * scaleMul * p.scale, 2.5, 230);
  const wallH = w * 0.52;
  const roofH = w * 0.42;
  const barn = i === 2;
  const church = i === 99;
  ctx.fillStyle = 'rgba(30,50,30,0.32)';
  ctx.beginPath(); ctx.ellipse(p.x + w * 0.3, p.y, w * 0.72, w * 0.16, 0, 0, 6.29); ctx.fill();
  // Side wall (shaded) and front wall (sunlit).
  ctx.fillStyle = barn ? '#8e3b2c' : '#ddd3bc';
  ctx.beginPath();
  ctx.moveTo(p.x - w / 2, p.y); ctx.lineTo(p.x - w / 2, p.y - wallH);
  ctx.lineTo(p.x, p.y - wallH - roofH * 0.4); ctx.lineTo(p.x, p.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = barn ? '#b04a34' : '#f4ecd8';
  ctx.beginPath();
  ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - wallH - roofH * 0.4);
  ctx.lineTo(p.x + w / 2, p.y - wallH); ctx.lineTo(p.x + w / 2, p.y);
  ctx.closePath(); ctx.fill();
  // Pitched roof, sunlit right slope.
  ctx.fillStyle = church ? '#4a5a6a' : barn ? '#6d4a38' : '#a8583c';
  ctx.beginPath();
  ctx.moveTo(p.x - w * 0.58, p.y - wallH);
  ctx.lineTo(p.x, p.y - wallH - roofH);
  ctx.lineTo(p.x + w * 0.58, p.y - wallH);
  ctx.lineTo(p.x + w * 0.4, p.y - wallH + roofH * 0.16);
  ctx.lineTo(p.x, p.y - wallH - roofH * 0.62);
  ctx.lineTo(p.x - w * 0.4, p.y - wallH + roofH * 0.16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,220,180,0.35)';
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - wallH - roofH);
  ctx.lineTo(p.x + w * 0.58, p.y - wallH);
  ctx.lineTo(p.x + w * 0.4, p.y - wallH + roofH * 0.16);
  ctx.lineTo(p.x, p.y - wallH - roofH * 0.62);
  ctx.closePath(); ctx.fill();
  // Roof tiles: courses following both slopes, ridge cap, eaves
  // shadow line and a gutter downpipe.
  if (w > 10) {
    ctx.strokeStyle = 'rgba(60,32,22,0.35)';
    ctx.lineWidth = Math.max(0.7, w * 0.018);
    for (const t of [0.25, 0.5, 0.75]) {
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.58 + w * 0.58 * t, p.y - wallH - roofH * t + roofH * 0.16 * (1 - t));
      ctx.lineTo(p.x, p.y - wallH - roofH * 0.62 - roofH * 0.38 * t);
      ctx.lineTo(p.x + w * 0.58 - w * 0.58 * t, p.y - wallH - roofH * t + roofH * 0.16 * (1 - t));
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,230,200,0.55)';
    ctx.lineWidth = Math.max(0.8, w * 0.03);
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.06, p.y - wallH - roofH * 0.99);
    ctx.lineTo(p.x + w * 0.06, p.y - wallH - roofH * 0.99);
    ctx.stroke();
    ctx.fillStyle = 'rgba(40,30,24,0.35)';
    ctx.fillRect(p.x - w * 0.52, p.y - wallH - w * 0.02, w * 1.04, Math.max(1, w * 0.035));
    ctx.strokeStyle = 'rgba(90,100,108,0.85)';
    ctx.lineWidth = Math.max(0.7, w * 0.025);
    ctx.beginPath();
    ctx.moveTo(p.x + w * 0.48, p.y - wallH);
    ctx.lineTo(p.x + w * 0.48, p.y - w * 0.03);
    ctx.stroke();
  }
  // Stone foundation course and corner quoins.
  ctx.fillStyle = 'rgba(120,110,96,0.9)';
  ctx.fillRect(p.x - w / 2, p.y - wallH * 0.14, w, wallH * 0.14);
  if (w > 12) {
    ctx.fillStyle = 'rgba(255,252,240,0.55)';
    for (const qx of [-0.5, 0.44]) {
      for (let q = 0; q < 3; q++) {
        ctx.fillRect(p.x + w * qx, p.y - wallH * (0.3 + q * 0.26), w * 0.06, wallH * 0.13);
      }
    }
  }
  // Chimney with a lazy smoke wisp drifting west.
  if (!church && w > 8) {
    ctx.fillStyle = '#9a8a7a';
    ctx.fillRect(p.x + w * 0.22, p.y - wallH - roofH * 0.98, w * 0.09, roofH * 0.42);
    ctx.fillStyle = 'rgba(240,244,248,0.5)';
    for (let sm = 0; sm < 3; sm++) {
      ctx.beginPath();
      ctx.ellipse(p.x + w * (0.26 - sm * 0.16), p.y - wallH - roofH * (1.08 + sm * 0.22),
        w * (0.07 + sm * 0.05), w * (0.045 + sm * 0.03), 0, 0, 6.29);
      ctx.fill();
    }
  }
  if (church) {
    // Spire with a weathervane.
    ctx.fillStyle = '#e9e2d0';
    ctx.fillRect(p.x - w * 0.13, p.y - wallH - roofH * 1.5, w * 0.26, roofH * 1.1);
    ctx.fillStyle = '#3d4c5c';
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.18, p.y - wallH - roofH * 1.5);
    ctx.lineTo(p.x, p.y - wallH - roofH * 2.5);
    ctx.lineTo(p.x + w * 0.18, p.y - wallH - roofH * 1.5);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#f2d98c'; ctx.lineWidth = Math.max(1, w * 0.03);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - wallH - roofH * 2.5);
    ctx.lineTo(p.x, p.y - wallH - roofH * 2.75);
    ctx.moveTo(p.x - w * 0.07, p.y - wallH - roofH * 2.68);
    ctx.lineTo(p.x + w * 0.07, p.y - wallH - roofH * 2.68);
    ctx.stroke();
    // Clock face and arched stained-glass window on the tower.
    if (w > 14) {
      const clockY = p.y - wallH - roofH * 1.22, clockR = w * 0.085;
      ctx.fillStyle = '#f8f4e6';
      ctx.beginPath(); ctx.arc(p.x, clockY, clockR, 0, 6.29); ctx.fill();
      ctx.strokeStyle = '#3d4c5c'; ctx.lineWidth = Math.max(0.8, w * 0.018);
      ctx.beginPath(); ctx.arc(p.x, clockY, clockR, 0, 6.29); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x, clockY); ctx.lineTo(p.x, clockY - clockR * 0.72);
      ctx.moveTo(p.x, clockY); ctx.lineTo(p.x + clockR * 0.55, clockY + clockR * 0.3);
      ctx.stroke();
      ctx.fillStyle = '#7fb2d9';
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.055, p.y - wallH * 0.55);
      ctx.lineTo(p.x - w * 0.055, p.y - wallH * 1.02);
      ctx.quadraticCurveTo(p.x, p.y - wallH * 1.22, p.x + w * 0.055, p.y - wallH * 1.02);
      ctx.lineTo(p.x + w * 0.055, p.y - wallH * 0.55);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(226,106,122,0.75)';
      ctx.beginPath(); ctx.arc(p.x, p.y - wallH * 0.92, w * 0.032, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(242,217,140,0.8)';
      ctx.fillRect(p.x - w * 0.04, p.y - wallH * 0.78, w * 0.08, wallH * 0.16);
    }
  }
  // Woodpile against the wall: stacked log ends with growth rings.
  if (!church && w > 16 && i % 2 === 0) {
    const pileX = p.x - w * 0.62, pileY = p.y;
    for (let row = 0; row < 3; row++) {
      for (let log = 0; log < 4 - (row === 2 ? 1 : 0); log++) {
        const lx = pileX + log * w * 0.075 + row * w * 0.03;
        const ly = pileY - w * 0.045 - row * w * 0.075;
        ctx.fillStyle = '#c8a878';
        ctx.beginPath(); ctx.arc(lx, ly, w * 0.037, 0, 6.29); ctx.fill();
        ctx.strokeStyle = 'rgba(120,88,52,0.8)';
        ctx.lineWidth = Math.max(0.6, w * 0.012);
        ctx.beginPath(); ctx.arc(lx, ly, w * 0.037, 0, 6.29); ctx.stroke();
        ctx.beginPath(); ctx.arc(lx, ly, w * 0.018, 0, 6.29); ctx.stroke();
      }
    }
  }
  // Windows catching the morning sun: frames, mullions, sills,
  // flower boxes; barn gets sliding doors with X-bracing instead.
  if (w > 9 && barn) {
    ctx.fillStyle = '#7c3226';
    ctx.fillRect(p.x - w * 0.3, p.y - wallH * 0.86, w * 0.6, wallH * 0.86);
    ctx.strokeStyle = '#e8dcc4'; ctx.lineWidth = Math.max(0.9, w * 0.035);
    ctx.strokeRect(p.x - w * 0.3, p.y - wallH * 0.86, w * 0.6, wallH * 0.86);
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.3, p.y - wallH * 0.86); ctx.lineTo(p.x + w * 0.3, p.y);
    ctx.moveTo(p.x + w * 0.3, p.y - wallH * 0.86); ctx.lineTo(p.x - w * 0.3, p.y);
    ctx.moveTo(p.x, p.y - wallH * 0.86); ctx.lineTo(p.x, p.y);
    ctx.stroke();
    // Hay loft hatch under the gable.
    ctx.fillStyle = '#5d4630';
    ctx.fillRect(p.x - w * 0.09, p.y - wallH - roofH * 0.34, w * 0.18, roofH * 0.3);
    ctx.strokeStyle = '#e8dcc4'; ctx.lineWidth = Math.max(0.8, w * 0.025);
    ctx.strokeRect(p.x - w * 0.09, p.y - wallH - roofH * 0.34, w * 0.18, roofH * 0.3);
  } else if (w > 9) {
    for (const wx of [-0.34, 0.2]) {
      ctx.fillStyle = '#fffaf0';
      ctx.fillRect(p.x + w * wx - w * 0.02, p.y - wallH * 0.76, w * 0.17, wallH * 0.38);
      ctx.fillStyle = church ? '#7fb2d9' : '#ffe9a8';
      ctx.fillRect(p.x + w * wx, p.y - wallH * 0.72, w * 0.13, wallH * 0.3);
      ctx.strokeStyle = 'rgba(90,70,50,0.8)';
      ctx.lineWidth = Math.max(0.7, w * 0.02);
      ctx.beginPath();
      ctx.moveTo(p.x + w * (wx + 0.065), p.y - wallH * 0.72);
      ctx.lineTo(p.x + w * (wx + 0.065), p.y - wallH * 0.42);
      ctx.moveTo(p.x + w * wx, p.y - wallH * 0.57);
      ctx.lineTo(p.x + w * (wx + 0.13), p.y - wallH * 0.57);
      ctx.stroke();
      // Flower box with geranium dots.
      ctx.fillStyle = '#6d4a38';
      ctx.fillRect(p.x + w * wx - w * 0.015, p.y - wallH * 0.42, w * 0.16, wallH * 0.09);
      ctx.fillStyle = '#d94f43';
      for (let fl = 0; fl < 3; fl++) {
        ctx.beginPath();
        ctx.arc(p.x + w * (wx + 0.03 + fl * 0.05), p.y - wallH * 0.44,
          Math.max(0.8, w * 0.022), 0, 6.29);
        ctx.fill();
      }
    }
    // Panelled door with a step, knob and porch light.
    ctx.fillStyle = church ? '#4a3a2c' : '#7a4a34';
    ctx.fillRect(p.x - w * 0.07, p.y - wallH * 0.62, w * 0.14, wallH * 0.62);
    ctx.strokeStyle = 'rgba(40,26,18,0.7)';
    ctx.lineWidth = Math.max(0.7, w * 0.02);
    ctx.strokeRect(p.x - w * 0.045, p.y - wallH * 0.56, w * 0.09, wallH * 0.2);
    ctx.strokeRect(p.x - w * 0.045, p.y - wallH * 0.3, w * 0.09, wallH * 0.2);
    ctx.fillStyle = '#f2d98c';
    ctx.beginPath(); ctx.arc(p.x + w * 0.045, p.y - wallH * 0.34, Math.max(0.8, w * 0.018), 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(150,140,124,0.95)';
    ctx.fillRect(p.x - w * 0.11, p.y - wallH * 0.06, w * 0.22, wallH * 0.06);
    // Climbing roses up the sunlit corner.
    ctx.strokeStyle = 'rgba(62,110,48,0.9)';
    ctx.lineWidth = Math.max(0.8, w * 0.03);
    ctx.beginPath();
    ctx.moveTo(p.x + w * 0.46, p.y);
    ctx.quadraticCurveTo(p.x + w * 0.4, p.y - wallH * 0.5, p.x + w * 0.47, p.y - wallH * 0.92);
    ctx.stroke();
    ctx.fillStyle = '#e26a7a';
    for (let rs = 0; rs < 4; rs++) {
      ctx.beginPath();
      ctx.arc(p.x + w * (0.43 + (rs % 2) * 0.05), p.y - wallH * (0.25 + rs * 0.2),
        Math.max(0.8, w * 0.026), 0, 6.29);
      ctx.fill();
    }
  }
  void site;
  ctx.restore();
}


function drawRunway(ctx, plane, world) {
  const { runway } = world;
  // Clip, don't drop: over the threshold / on rollout the near edge
  // is behind the camera and the strip must still fill the foreground.
  const a = projectGround(plane, runway.z, runway.x - runway.width / 2, 0);
  const b = projectGround(plane, runway.z, runway.x + runway.width / 2, 0);
  const c = projectGround(plane, runway.z + runway.length, runway.x + runway.width / 2, 0);
  const d = projectGround(plane, runway.z + runway.length, runway.x - runway.width / 2, 0);
  if (!a || !b || !c || !d) return;
  if (plane.z > runway.z + runway.length + 700) return;
  // Airfield groundworks first, under the strip: mown grass stripes,
  // a taxiway to an apron with a hangar, and a windsock.
  const quad = (z0, x0, z1, x1, fill) => {
    if (z1 < plane.z + NEAR_M) return; // wholly behind the camera
    const p = [projectGround(plane, z0, x0, 0), projectGround(plane, z0, x1, 0),
      projectGround(plane, z1, x1, 0), projectGround(plane, z1, x0, 0)];
    if (p.some((q) => !q)) return;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(p[0].x, p[0].y);
    for (const q of p.slice(1)) ctx.lineTo(q.x, q.y);
    ctx.closePath(); ctx.fill();
  };
  for (let i = 0; i < 10; i++) {
    const z0 = runway.z - 500 + i * 330;
    quad(z0, runway.x - 1050, z0 + 330, runway.x + 1050,
      i % 2 ? 'rgba(150,200,100,0.5)' : 'rgba(84,140,62,0.45)');
  }
  // Orange cones marking the grass parking row west of the strip.
  for (let i = 0; i < 7; i++) {
    const cp = project(plane, runway.z + 420 + i * 260, runway.x - 620, 0);
    if (!cp) continue;
    if (cp.dzFt < 500) continue;
    const cw = clamp(30 * cp.scale, 1.6, 34), ch = cw * 1.5;
    ctx.fillStyle = 'rgba(30,50,30,0.3)';
    ctx.beginPath(); ctx.ellipse(cp.x + cw * 0.4, cp.y, cw * 0.8, cw * 0.2, 0, 0, 6.29); ctx.fill();
    // Cone with a square rubber base, shaded flank, reflective
    // band and a worn tip.
    ctx.fillStyle = '#3c4148';
    ctx.beginPath(); ctx.ellipse(cp.x, cp.y, cw * 0.72, cw * 0.2, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.moveTo(cp.x - cw / 2, cp.y); ctx.lineTo(cp.x - cw * 0.07, cp.y - ch);
    ctx.lineTo(cp.x + cw * 0.07, cp.y - ch); ctx.lineTo(cp.x + cw / 2, cp.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(120,40,20,0.4)';
    ctx.beginPath();
    ctx.moveTo(cp.x - cw / 2, cp.y); ctx.lineTo(cp.x - cw * 0.07, cp.y - ch);
    ctx.lineTo(cp.x, cp.y - ch); ctx.lineTo(cp.x, cp.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f8f4e6';
    ctx.beginPath();
    ctx.moveTo(cp.x - cw * 0.31, cp.y - ch * 0.42);
    ctx.lineTo(cp.x + cw * 0.31, cp.y - ch * 0.42);
    ctx.lineTo(cp.x + cw * 0.22, cp.y - ch * 0.66);
    ctx.lineTo(cp.x - cw * 0.22, cp.y - ch * 0.66);
    ctx.closePath(); ctx.fill();
  }
  // Paved shoulders either side of the strip, then the blast pad
  // before the threshold with bold yellow chevrons and slab joints.
  for (const side of [-1, 1]) {
    quad(runway.z - 420, runway.x + side * runway.width / 2,
      runway.z + runway.length + 260, runway.x + side * (runway.width / 2 + 62),
      '#585f68');
    quad(runway.z - 420, runway.x + side * (runway.width / 2 + 54),
      runway.z + runway.length + 260, runway.x + side * (runway.width / 2 + 62),
      'rgba(246,205,70,0.55)');
  }
  quad(runway.z - 420, runway.x - runway.width / 2, runway.z, runway.x + runway.width / 2, '#464c54');
  for (let z = runway.z - 420; z < runway.z; z += 105) {
    quad(z - 3, runway.x - runway.width / 2, z + 3, runway.x + runway.width / 2,
      'rgba(18,22,28,0.45)');
  }
  ctx.strokeStyle = 'rgba(246,205,70,0.95)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const z = runway.z - 392 + i * 128;
    const l = project(plane, z, runway.x - 118, 0);
    const m = project(plane, z + 92, runway.x, 0);
    const r = project(plane, z, runway.x + 118, 0);
    if (!l || !m || !r) continue;
    ctx.lineWidth = clamp(15 * l.scale, 1.2, 13);
    ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(m.x, m.y); ctx.lineTo(r.x, r.y); ctx.stroke();
  }
  ctx.lineCap = 'butt';
  // Far-end blast pad beyond the red end lights.
  quad(runway.z + runway.length, runway.x - runway.width / 2,
    runway.z + runway.length + 260, runway.x + runway.width / 2, '#464c54');
  // Taxiway east to the apron: asphalt with edge stripes, a curving
  // yellow centreline, blue edge lights and a hold-short bar; the
  // apron is concrete slabs with joints, tie-downs and oil stains.
  quad(runway.z + 1500, runway.x + runway.width / 2, runway.z + 1720, runway.x + 980, '#4c535c');
  quad(runway.z + 1250, runway.x + 980, runway.z + 2050, runway.x + 1650, '#767c84');
  for (let z = runway.z + 1250; z <= runway.z + 2050; z += 200) {
    quad(z - 3, runway.x + 980, z + 3, runway.x + 1650, 'rgba(30,36,44,0.45)');
  }
  for (let x = runway.x + 1140; x < runway.x + 1650; x += 165) {
    quad(runway.z + 1250, x - 3, runway.z + 2050, x + 3, 'rgba(30,36,44,0.40)');
  }
  for (let i = 0; i < 8; i++) {
    const oz = runway.z + 1330 + hash01(i * 23) * 620;
    const ox = runway.x + 1060 + hash01(i * 29) * 500;
    const p = project(plane, oz, ox, 0);
    if (!p) continue;
    ctx.fillStyle = 'rgba(22,26,32,0.30)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, Math.max(2, 70 * p.scale), Math.max(1, 26 * p.scale), 0, 0, 6.29);
    ctx.fill();
  }
  for (let i = 0; i < 6; i++) {
    const p = project(plane, runway.z + 1400 + (i % 3) * 240,
      runway.x + 1120 + Math.floor(i / 3) * 330, 0);
    if (!p) continue;
    ctx.strokeStyle = 'rgba(246,205,70,0.75)';
    ctx.lineWidth = Math.max(1, 7 * p.scale);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, Math.max(2, 52 * p.scale), Math.max(1, 20 * p.scale), 0, 0, 6.29);
    ctx.stroke();
  }
  for (const dz of [1512, 1708]) {
    quad(runway.z + dz, runway.x + runway.width / 2, runway.z + dz + 10,
      runway.x + 980, 'rgba(246,205,70,0.8)');
  }
  // Hold-short: double yellow bars with ladder rungs before the strip.
  for (const dx of [235, 262]) {
    quad(runway.z + 1500, runway.x + dx, runway.z + 1720, runway.x + dx + 12,
      'rgba(246,205,70,0.95)');
  }
  for (let z = runway.z + 1510; z < runway.z + 1710; z += 36) {
    quad(z, runway.x + 247, z + 14, runway.x + 262, 'rgba(246,205,70,0.95)');
  }
  ctx.strokeStyle = 'rgba(246,205,70,0.95)';
  ctx.lineCap = 'round';
  ctx.beginPath();
  let taxiPen = false;
  for (let x = runway.x + 60; x <= runway.x + 1320; x += 90) {
    const curve = Math.sin((x - runway.x) / 1320 * Math.PI) * 46;
    const p = project(plane, runway.z + 1610 + curve, x, 0);
    if (!p) { taxiPen = false; continue; }
    if (taxiPen) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
    taxiPen = true;
    ctx.lineWidth = Math.max(1, 9 * p.scale);
  }
  ctx.stroke();
  ctx.lineCap = 'butt';
  for (let x = runway.x + 220; x <= runway.x + 960; x += 185) {
    for (const dz of [1492, 1728]) {
      const p = project(plane, runway.z + dz, x, 9);
      if (!p) continue;
      ctx.fillStyle = '#5aa2ff';
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, 13 * p.scale), 0, 6.29); ctx.fill();
      ctx.fillStyle = '#eaf4ff';
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.8, 6 * p.scale), 0, 6.29); ctx.fill();
    }
  }
  // Hangar: arched roof, big doors, a parked taildragger silhouette.
  const hp = project(plane, runway.z + 1650, runway.x + 1420, 0);
  if (hp) {
    const w = clamp(520 * hp.scale, 4, 430), h = clamp(230 * hp.scale, 3, 200);
    ctx.fillStyle = 'rgba(30,50,30,0.3)';
    ctx.beginPath(); ctx.ellipse(hp.x + w * 0.2, hp.y, w * 0.62, w * 0.1, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#b9c2c9';
    ctx.beginPath();
    ctx.moveTo(hp.x - w / 2, hp.y);
    ctx.quadraticCurveTo(hp.x - w / 2, hp.y - h, hp.x, hp.y - h);
    ctx.quadraticCurveTo(hp.x + w / 2, hp.y - h, hp.x + w / 2, hp.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8d979f';
    ctx.beginPath();
    ctx.moveTo(hp.x - w * 0.38, hp.y);
    ctx.quadraticCurveTo(hp.x - w * 0.38, hp.y - h * 0.82, hp.x, hp.y - h * 0.84);
    ctx.quadraticCurveTo(hp.x + w * 0.38, hp.y - h * 0.82, hp.x + w * 0.38, hp.y);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(70,80,90,0.7)';
    ctx.lineWidth = Math.max(0.8, 5 * hp.scale);
    for (const t of [-0.19, 0, 0.19]) {
      ctx.beginPath();
      ctx.moveTo(hp.x + w * t, hp.y);
      ctx.lineTo(hp.x + w * t, hp.y - h * 0.8);
      ctx.stroke();
    }
    // Corrugated cladding ribs following the arch, sunlit crown,
    // shaded west flank, and a personnel door with a window strip.
    ctx.strokeStyle = 'rgba(255,252,240,0.35)';
    ctx.lineWidth = Math.max(0.7, 4 * hp.scale);
    for (let rib = -5; rib <= 5; rib++) {
      const rx = hp.x + w * rib * 0.085;
      const ry = hp.y - h * (0.98 - Math.pow(Math.abs(rib) / 6, 2) * 0.55);
      ctx.beginPath(); ctx.moveTo(rx, hp.y); ctx.lineTo(rx, ry); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(70,84,96,0.30)';
    ctx.beginPath();
    ctx.moveTo(hp.x - w / 2, hp.y);
    ctx.quadraticCurveTo(hp.x - w / 2, hp.y - h, hp.x - w * 0.18, hp.y - h * 0.98);
    ctx.lineTo(hp.x - w * 0.18, hp.y);
    ctx.closePath(); ctx.fill();
    if (w > 26) {
      ctx.fillStyle = '#5d6a74';
      ctx.fillRect(hp.x + w * 0.3, hp.y - h * 0.42, w * 0.09, h * 0.42);
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(hp.x + w * 0.315, hp.y - h * 0.38, w * 0.06, h * 0.12);
      // Painted sign board over the doors.
      ctx.fillStyle = '#274b63';
      ctx.fillRect(hp.x - w * 0.24, hp.y - h * 0.9, w * 0.48, h * 0.13);
      ctx.fillStyle = '#f4f1e4';
      ctx.font = `800 ${Math.max(6, h * 0.1)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('SUNSPILL', hp.x, hp.y - h * 0.83);
    }
    ctx.fillStyle = '#e4572e';
    ctx.fillRect(hp.x - w * 0.06, hp.y - h * 1.04, w * 0.12, h * 0.1);
    // Parked taildragger on the apron beside the hangar: fuselage,
    // wing, tail and prop disc, chocks at the wheels.
    const pp = project(plane, runway.z + 1380, runway.x + 1180, 0);
    if (pp && pp.scale > 0.012) {
      const s2 = Math.max(4, 300 * pp.scale);
      ctx.fillStyle = 'rgba(26,36,44,0.35)';
      ctx.beginPath(); ctx.ellipse(pp.x + s2 * 0.12, pp.y, s2 * 0.62, s2 * 0.1, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#d8452e';
      ctx.beginPath();
      ctx.moveTo(pp.x - s2 * 0.52, pp.y - s2 * 0.16);
      ctx.quadraticCurveTo(pp.x, pp.y - s2 * 0.34, pp.x + s2 * 0.5, pp.y - s2 * 0.3);
      ctx.lineTo(pp.x + s2 * 0.52, pp.y - s2 * 0.14);
      ctx.quadraticCurveTo(pp.x, pp.y - s2 * 0.08, pp.x - s2 * 0.44, pp.y - s2 * 0.06);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f4f1e4';
      ctx.beginPath();
      ctx.moveTo(pp.x - s2 * 0.08, pp.y - s2 * 0.26);
      ctx.lineTo(pp.x + s2 * 0.34, pp.y - s2 * 0.52);
      ctx.lineTo(pp.x + s2 * 0.46, pp.y - s2 * 0.46);
      ctx.lineTo(pp.x + s2 * 0.1, pp.y - s2 * 0.2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#31556e';
      ctx.beginPath(); ctx.ellipse(pp.x + s2 * 0.08, pp.y - s2 * 0.3, s2 * 0.13, s2 * 0.07, -0.2, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#d8452e';
      ctx.beginPath();
      ctx.moveTo(pp.x - s2 * 0.52, pp.y - s2 * 0.16);
      ctx.lineTo(pp.x - s2 * 0.62, pp.y - s2 * 0.42);
      ctx.lineTo(pp.x - s2 * 0.44, pp.y - s2 * 0.4);
      ctx.lineTo(pp.x - s2 * 0.38, pp.y - s2 * 0.18);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(40,44,50,0.75)';
      ctx.lineWidth = Math.max(1, s2 * 0.03);
      ctx.beginPath();
      ctx.moveTo(pp.x + s2 * 0.54, pp.y - s2 * 0.48);
      ctx.lineTo(pp.x + s2 * 0.54, pp.y - s2 * 0.02);
      ctx.stroke();
      ctx.fillStyle = '#2a2e34';
      for (const wx of [0.18, 0.36]) {
        ctx.beginPath(); ctx.arc(pp.x + s2 * wx, pp.y - s2 * 0.05, s2 * 0.055, 0, 6.29); ctx.fill();
      }
      ctx.fillStyle = '#e8b13c';
      ctx.fillRect(pp.x + s2 * 0.1, pp.y - s2 * 0.045, s2 * 0.07, s2 * 0.045);
      ctx.fillRect(pp.x + s2 * 0.4, pp.y - s2 * 0.045, s2 * 0.07, s2 * 0.045);
    }
    // Fuel drums and crates stacked by the hangar wall.
    for (let dr = 0; dr < 3; dr++) {
      const dp = project(plane, runway.z + 1560 + dr * 46, runway.x + 1080, 0);
      if (!dp) continue;
      const dw = Math.max(2, 52 * dp.scale), dh = Math.max(3, 86 * dp.scale);
      ctx.fillStyle = ['#b03a2c', '#31556e', '#5d7a3a'][dr];
      ctx.fillRect(dp.x - dw / 2, dp.y - dh, dw, dh);
      ctx.fillStyle = 'rgba(255,252,240,0.35)';
      ctx.fillRect(dp.x + dw * 0.12, dp.y - dh, dw * 0.2, dh);
      ctx.strokeStyle = 'rgba(30,36,44,0.55)';
      ctx.lineWidth = Math.max(0.7, 4 * dp.scale);
      for (const t of [0.3, 0.62]) {
        ctx.beginPath(); ctx.moveTo(dp.x - dw / 2, dp.y - dh * t); ctx.lineTo(dp.x + dw / 2, dp.y - dh * t); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(220,226,232,0.8)';
      ctx.beginPath(); ctx.ellipse(dp.x, dp.y - dh, dw / 2, dw * 0.16, 0, 0, 6.29); ctx.fill();
    }
  }
  // Windsock on its pole beside the threshold, streaming with gusts.
  const wp = project(plane, runway.z + 260, runway.x - runway.width / 2 - 330, 0);
  if (wp) {
    const poleH = clamp(190 * wp.scale, 4, 190);
    // Segmented pole with guy wires, a swivel frame and a striped
    // circular marker at the base.
    ctx.strokeStyle = 'rgba(90,100,110,0.75)';
    ctx.lineWidth = Math.max(0.7, 4 * wp.scale);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(wp.x, wp.y - poleH * 0.72);
      ctx.lineTo(wp.x + side * poleH * 0.52, wp.y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#e8eef4';
    ctx.lineWidth = Math.max(1, 7 * wp.scale);
    ctx.beginPath(); ctx.moveTo(wp.x, wp.y); ctx.lineTo(wp.x, wp.y - poleH); ctx.stroke();
    ctx.strokeStyle = '#d8452e';
    ctx.lineWidth = Math.max(1, 8 * wp.scale);
    for (const t of [0.3, 0.62]) {
      ctx.beginPath();
      ctx.moveTo(wp.x, wp.y - poleH * t);
      ctx.lineTo(wp.x, wp.y - poleH * (t + 0.14));
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(60,68,78,0.9)';
    ctx.lineWidth = Math.max(0.8, 5 * wp.scale);
    ctx.beginPath();
    ctx.ellipse(wp.x + Math.max(2, 26 * wp.scale), wp.y - poleH,
      Math.max(1.4, 15 * wp.scale), poleH * 0.1, 0, 0, 6.29);
    ctx.stroke();
    const markerR = Math.max(3, 82 * wp.scale);
    ctx.strokeStyle = 'rgba(244,241,228,0.85)';
    ctx.lineWidth = Math.max(1, 9 * wp.scale);
    ctx.beginPath(); ctx.ellipse(wp.x, wp.y, markerR, markerR * 0.3, 0, 0, 6.29); ctx.stroke();
    ctx.strokeStyle = 'rgba(228,87,46,0.8)';
    ctx.setLineDash([Math.max(3, 34 * wp.scale), Math.max(3, 34 * wp.scale)]);
    ctx.beginPath(); ctx.ellipse(wp.x, wp.y, markerR, markerR * 0.3, 0, 0, 6.29); ctx.stroke();
    ctx.setLineDash([]);
    const sockLen = Math.max(4, 150 * wp.scale);
    const droop = poleH * 0.22;
    for (let i = 0; i < 4; i++) {
      const t0 = i / 4, t1 = (i + 1) / 4;
      ctx.fillStyle = i % 2 ? '#f4f1e4' : '#e4572e';
      ctx.beginPath();
      ctx.moveTo(wp.x + sockLen * t0, wp.y - poleH + droop * t0 * t0 - poleH * 0.09 * (1 - t0));
      ctx.lineTo(wp.x + sockLen * t1, wp.y - poleH + droop * t1 * t1 - poleH * 0.09 * (1 - t1));
      ctx.lineTo(wp.x + sockLen * t1, wp.y - poleH + droop * t1 * t1 + poleH * 0.09 * (1 - t1));
      ctx.lineTo(wp.x + sockLen * t0, wp.y - poleH + droop * t0 * t0 + poleH * 0.09 * (1 - t0));
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(30,50,30,0.3)';
    ctx.beginPath(); ctx.ellipse(wp.x + sockLen * 0.4, wp.y, sockLen * 0.55, Math.max(1, 12 * wp.scale), 0, 0, 6.29); ctx.fill();
  }
  // Asphalt: sun-bleached gradient, then slab joints, tar seams,
  // repair patches and aggregate speckle so the surface reads as
  // pavement, not a grey ribbon.
  const asphalt = ctx.createLinearGradient(0, c.y, 0, a.y);
  asphalt.addColorStop(0, '#565d66');
  asphalt.addColorStop(0.55, COLOURS.runway);
  asphalt.addColorStop(1, '#2f343b');
  ctx.fillStyle = asphalt;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
  ctx.closePath(); ctx.fill();
  const stripQuad = (z0, x0, z1, x1, fill) => quad(z0, x0, z1, x1, fill);
  // Transverse construction joints every 150 m.
  for (let z = runway.z + 150; z < runway.z + runway.length; z += 150) {
    stripQuad(z - 4, runway.x - runway.width / 2, z + 4, runway.x + runway.width / 2,
      'rgba(18,22,28,0.5)');
    stripQuad(z + 4, runway.x - runway.width / 2, z + 9, runway.x + runway.width / 2,
      'rgba(210,218,226,0.16)');
  }
  // Longitudinal paving seams.
  for (const fx of [-0.33, 0.33]) {
    stripQuad(runway.z, runway.x + fx * runway.width - 3,
      runway.z + runway.length, runway.x + fx * runway.width + 3,
      'rgba(18,22,28,0.42)');
  }
  // Darker wheel-polished lanes either side of the centreline.
  for (const fx of [-0.16, 0.16]) {
    stripQuad(runway.z + 300, runway.x + fx * runway.width - 26,
      runway.z + runway.length - 300, runway.x + fx * runway.width + 26,
      'rgba(16,20,26,0.20)');
  }
  // Repair patches: seeded rectangles, slightly off-tone.
  for (let i = 0; i < 14; i++) {
    const pz = runway.z + 200 + hash01(i * 31 + 7) * (runway.length - 500);
    const px = runway.x + (hash01(i * 47 + 3) - 0.5) * runway.width * 0.78;
    const pw = 34 + hash01(i * 13) * 60, pl = 60 + hash01(i * 19) * 130;
    stripQuad(pz, px - pw / 2, pz + pl, px + pw / 2,
      i % 2 ? 'rgba(24,28,34,0.34)' : 'rgba(120,128,138,0.22)');
  }
  // Aggregate speckle and hairline cracks, denser near the camera.
  for (let i = 0; i < 260; i++) {
    const pz = runway.z + hash01(i * 3.7) * runway.length;
    const px = runway.x + (hash01(i * 9.1) - 0.5) * runway.width * 0.96;
    const p = project(plane, pz, px, 0);
    if (!p || p.dzFt > 16000) continue;
    const s = clamp(9 * p.scale, 0.7, 11);
    ctx.fillStyle = hash01(i * 5.3) > 0.5
      ? 'rgba(205,214,224,0.30)' : 'rgba(12,16,22,0.34)';
    ctx.fillRect(p.x, p.y, s, s * 0.55);
  }
  ctx.strokeStyle = 'rgba(14,18,24,0.55)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 10; i++) {
    let pz = runway.z + 260 + hash01(i * 41) * (runway.length - 700);
    let px = runway.x + (hash01(i * 53) - 0.5) * runway.width * 0.8;
    let p = project(plane, pz, px, 0);
    if (!p) continue;
    ctx.lineWidth = Math.max(0.7, 5 * p.scale);
    ctx.beginPath(); ctx.moveTo(p.x, p.y);
    for (let s = 0; s < 5; s++) {
      pz += 26 + hash01(i * 7 + s) * 40;
      px += (hash01(i * 11 + s * 3) - 0.5) * 46;
      p = project(plane, pz, px, 0);
      if (p) ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  // Painted markings, slightly weathered: edge stripes, eight
  // threshold bars, designation "09", aiming-point and touchdown-zone
  // bars, then centreline dashes — the pilot's aiming picture.
  const paint = (z0, x0, z1, x1, alpha = 0.96) =>
    stripQuad(z0, x0, z1, x1, `rgba(244,241,228,${alpha})`);
  for (const side of [-1, 1]) {
    paint(runway.z + 24, runway.x + side * (runway.width / 2 - 14),
      runway.z + runway.length - 24, runway.x + side * (runway.width / 2 - 4), 0.92);
  }
  for (let i = 0; i < 8; i++) {
    const bx = runway.x - runway.width / 2 + 24 + i * ((runway.width - 48) / 7);
    paint(runway.z + 46, bx - 10, runway.z + 286, bx + 10);
  }
  // Designation numerals, foreshortened onto the pavement.
  const numBase = project(plane, runway.z + 330, runway.x, 0);
  const numTop = project(plane, runway.z + 620, runway.x, 0);
  if (numBase && numTop) {
    const wHalf = Math.abs(project(plane, runway.z + 475, runway.x + 62, 0)?.x - numBase.x) || 10;
    ctx.save();
    ctx.translate(numBase.x, numBase.y);
    ctx.transform(1, 0, (numTop.x - numBase.x) / Math.max(1, numBase.y - numTop.y), 1, 0, 0);
    ctx.fillStyle = 'rgba(244,241,228,0.95)';
    ctx.font = `900 ${Math.max(6, (numBase.y - numTop.y) * 1.15)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.save();
    ctx.scale(Math.max(0.2, (wHalf * 2) / Math.max(6, (numBase.y - numTop.y) * 0.82)), 1);
    ctx.fillText('09', 0, 0);
    ctx.restore(); ctx.restore();
  }
  // Aiming-point bars and touchdown-zone pairs.
  for (const side of [-1, 1]) {
    paint(runway.z + 760, runway.x + side * 62 - 17, runway.z + 1010, runway.x + side * 62 + 17);
    for (const dz of [1180, 1420, 1660]) {
      paint(runway.z + dz, runway.x + side * 58 - 13, runway.z + dz + 150, runway.x + side * 58 + 13, 0.9);
    }
  }
  for (let z = runway.z + 680; z < runway.z + runway.length - 160; z += 240) {
    paint(z, runway.x - 9, z + 120, runway.x + 9, 0.94);
  }
  // Rubber deposits: dark streaks where tyres kiss, heaviest in the
  // touchdown zone, feathering down the strip.
  for (let i = 0; i < 90; i++) {
    const pz = runway.z + 700 + Math.pow(hash01(i * 3.1), 1.6) * 1250;
    const side = i % 2 ? 1 : -1;
    const px = runway.x + side * (34 + hash01(i * 7.7) * 30);
    const len = 90 + hash01(i * 5.9) * 240;
    stripQuad(pz, px - 7, pz + len, px + 7, `rgba(10,12,16,${0.10 + hash01(i) * 0.16})`);
  }
  // Faded paint wear: asphalt showing through the threshold bars.
  for (let i = 0; i < 60; i++) {
    const pz = runway.z + 50 + hash01(i * 13.3) * 230;
    const px = runway.x + (hash01(i * 17.9) - 0.5) * runway.width * 0.9;
    const p = project(plane, pz, px, 0);
    if (!p) continue;
    ctx.fillStyle = 'rgba(52,58,66,0.35)';
    ctx.fillRect(p.x, p.y, clamp(12 * p.scale, 0.8, 14), clamp(7 * p.scale, 0.6, 9));
  }
  // Edge lights on short posts with a warm halo, amber over the last
  // stretch, green threshold bar and red runway-end bar.
  const lamp = (p, colour, rFt = 17) => {
    if (!p) return;
    const r = clamp(rFt * p.scale, 1.6, 17);
    const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.4);
    halo.addColorStop(0, colour);
    halo.addColorStop(1, 'rgba(255,233,168,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fffbe8';
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.55, 0, 6.29); ctx.fill();
  };
  for (let z = runway.z; z <= runway.z + runway.length; z += 200) {
    for (const side of [-1, 1]) {
      const base = project(plane, z, runway.x + side * (runway.width / 2 + 26), 0);
      const p = project(plane, z, runway.x + side * (runway.width / 2 + 26), 12);
      if (!p || !base) continue;
      ctx.strokeStyle = 'rgba(40,46,54,0.85)';
      ctx.lineWidth = Math.max(0.8, 6 * p.scale);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      lamp(p, z > runway.z + runway.length - 650
        ? 'rgba(255,176,66,0.85)' : 'rgba(255,233,168,0.85)');
    }
  }
  for (let i = 0; i < 9; i++) {
    const fx = -1 + i / 4;
    lamp(project(plane, runway.z - 8, runway.x + fx * runway.width / 2, 10),
      'rgba(80,255,150,0.9)', 15);
    lamp(project(plane, runway.z + runway.length + 8, runway.x + fx * runway.width / 2, 10),
      'rgba(255,75,62,0.9)', 15);
  }
  // PAPI units in dark housings beside the aiming point: two white,
  // two red when on glidepath. REIL strobes flank the threshold.
  for (let i = 0; i < 4; i++) {
    const p = project(plane, runway.z + 860, runway.x - runway.width / 2 - 95 - i * 52, 16);
    if (!p) continue;
    const w = Math.max(3, 44 * p.scale), h = Math.max(2, 30 * p.scale);
    ctx.fillStyle = '#22282f';
    ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
    lamp({ ...p, y: p.y - h * 0.1 }, i < 2 ? 'rgba(255,255,255,0.95)' : 'rgba(255,75,62,0.95)', 15);
  }
  for (const side of [-1, 1]) {
    lamp(project(plane, runway.z + 20, runway.x + side * (runway.width / 2 + 70), 18),
      'rgba(255,255,255,0.95)', 19);
  }
  // Approach light system: centreline bars stepping out from the
  // threshold on low masts, with a crossbar — the ladder of light a
  // pilot picks up on final.
  for (let i = 1; i <= 7; i++) {
    const lz = runway.z - i * 190;
    const mast = project(plane, lz, runway.x, 0);
    const barY = 16 + i * 5;
    for (const fx of [-52, -26, 0, 26, 52]) {
      lamp(project(plane, lz, runway.x + fx, barY), 'rgba(255,246,214,0.9)', 13);
    }
    if (mast) {
      const top = project(plane, lz, runway.x, barY);
      ctx.strokeStyle = 'rgba(50,58,68,0.8)';
      ctx.lineWidth = Math.max(0.8, 6 * mast.scale);
      ctx.beginPath(); ctx.moveTo(mast.x, mast.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    }
    if (i === 4) {
      for (let fx = -150; fx <= 150; fx += 38) {
        if (Math.abs(fx) < 60) continue;
        lamp(project(plane, lz, runway.x + fx, barY), 'rgba(255,246,214,0.9)', 13);
      }
    }
  }
  // Distance-remaining signs: black boards, yellow numerals.
  for (let i = 0; i < 4; i++) {
    const sz = runway.z + 500 + i * 500;
    const p = project(plane, sz, runway.x - runway.width / 2 - 105, 26);
    if (!p) continue;
    if (p.dzFt < 520) continue;
    const w = clamp(86 * p.scale, 7, 92), h = clamp(58 * p.scale, 5, 64);
    ctx.fillStyle = '#14181e';
    ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
    ctx.strokeStyle = 'rgba(246,205,70,0.85)';
    ctx.lineWidth = Math.max(0.8, 4 * p.scale);
    ctx.strokeRect(p.x - w / 2, p.y - h / 2, w, h);
    if (w > 13) {
      ctx.fillStyle = '#f6cd46';
      ctx.font = `800 ${h * 0.72}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(4 - i), p.x, p.y + 1);
    }
  }
}

// Cumulus are pre-rendered once per seed into offscreen sprites:
// the cauliflower shading is far too gradient-heavy to repaint every
// frame, and a sprite also keeps a bank's shape stable as it drifts.
const cloudSprites = new Map();
function cloudSprite(cloud) {
  const key = cloud.seed;
  if (cloudSprites.has(key)) return cloudSprites.get(key);
  const W = 420, H = 220, cx = W / 2, cy = H * 0.58, w = 150;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const puffAt = (i) => {
    const t = cloud.puff > 1 ? i / (cloud.puff - 1) - 0.5 : 0;
    return {
      x: cx + t * w * 1.5,
      y: cy + Math.sin(cloud.seed + i * 2.1) * w * 0.08
        - (1 - Math.abs(t) * 2) * w * 0.17,
      r: w * (0.38 - Math.abs(t) * 0.2) * (0.85 + hash01(cloud.seed + i) * 0.35),
    };
  };
  // Shadow shelf with dissolving lower edge.
  const shelf = ctx.createLinearGradient(0, cy - w * 0.05, 0, cy + w * 0.34);
  shelf.addColorStop(0, 'rgba(190,205,228,0.75)');
  shelf.addColorStop(0.55, 'rgba(150,172,204,0.62)');
  shelf.addColorStop(1, 'rgba(150,172,204,0)');
  ctx.fillStyle = shelf;
  ctx.beginPath(); ctx.ellipse(cx, cy + w * 0.15, w * 0.95, w * 0.2, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(165,185,214,0.55)';
  for (let i = 0; i < cloud.puff; i++) {
    const q = puffAt(i);
    ctx.beginPath();
    ctx.ellipse(q.x, cy + w * 0.17, q.r * 0.62, q.r * 0.3, 0, 0, 6.29);
    ctx.fill();
  }
  // Cauliflower towers: seeded sub-puffs, cool back row then the
  // sunlit front row, each shaded toward the sun (upper right).
  for (const row of [0, 1]) {
    for (let i = 0; i < cloud.puff; i++) {
      const q = puffAt(i);
      for (let k = 0; k < 3; k++) {
        const sd = cloud.seed * 7 + i * 13 + k * 3 + row * 101;
        const sx = q.x + (hash01(sd) - 0.5) * q.r * 1.15 + (row ? q.r * 0.1 : -q.r * 0.14);
        const sy = q.y - hash01(sd + 1) * q.r * 0.5 + (row ? q.r * 0.16 : -q.r * 0.1);
        const sr = q.r * (0.42 + hash01(sd + 2) * 0.34);
        const g = ctx.createRadialGradient(
          sx + sr * 0.35, sy - sr * 0.45, sr * 0.1, sx, sy, sr);
        if (row) {
          g.addColorStop(0, 'rgba(255,255,253,0.98)');
          g.addColorStop(0.55, 'rgba(246,249,252,0.95)');
          g.addColorStop(1, 'rgba(198,213,233,0.92)');
        } else {
          g.addColorStop(0, 'rgba(244,248,252,0.95)');
          g.addColorStop(1, 'rgba(188,205,229,0.9)');
        }
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(sx, sy, sr, sr * 0.82, 0, 0, 6.29); ctx.fill();
      }
    }
  }
  // Silver lining on sun-side tower tops + peach bounce below.
  ctx.strokeStyle = 'rgba(255,226,175,0.75)';
  ctx.lineCap = 'round';
  for (let i = 0; i < cloud.puff; i++) {
    const q = puffAt(i);
    ctx.lineWidth = Math.max(1, q.r * 0.07);
    ctx.beginPath();
    ctx.ellipse(q.x, q.y - q.r * 0.28, q.r * 0.78, q.r * 0.62, 0, -1.25, -0.15);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,214,180,0.20)';
  ctx.beginPath(); ctx.ellipse(cx + w * 0.2, cy + w * 0.24, w * 0.7, w * 0.1, 0, 0, 6.29); ctx.fill();
  // Detached wisps trailing downwind.
  for (let i = 0; i < 3; i++) {
    const wx = cx + (hash01(cloud.seed * 3 + i) - 0.35) * w * 2.2;
    const wy = cy + w * (0.2 + hash01(cloud.seed + i * 9) * 0.24);
    ctx.fillStyle = `rgba(255,252,246,${0.34 - i * 0.08})`;
    ctx.beginPath(); ctx.ellipse(wx, wy, w * (0.34 - i * 0.06), w * 0.055, -0.04, 0, 6.29); ctx.fill();
  }
  cloudSprites.set(key, c);
  return c;
}

function drawClouds(ctx, { plane, world, time }, foreground) {
  const sorted = [...world.clouds].sort((a, b) => b.z - a.z);
  const sunX = bearingX(123, plane.heading);
  const sunY = VIEW.height * VIEW.horizon + plane.pitch * 3.2 - 238;
  for (const cloud of sorted) {
    if (hash01(cloud.seed * 1.37) < 0.34) continue;
    const drift = Math.sin(time * 0.05 + cloud.seed) * 60
      + Math.sin(time * 0.013 + cloud.seed * 0.7) * 140;
    const p = project(plane, cloud.z, cloud.x + drift, cloud.y);
    if (!p || p.dzFt > 46000) continue;
    const w = Math.min(1180 * cloud.scale * p.scale, 760);
    if (w < 7 || p.dzFt < 2600 || p.x < -w * 1.7 || p.x > VIEW.width + w * 1.7) continue;
    if (Math.hypot(p.x - sunX, p.y - sunY) < w * 0.85 + 70) continue;
    // Aerial perspective: far banks melt toward the horizon haze.
    ctx.save();
    ctx.globalAlpha = clamp(1.15 - p.dzFt / 52000, 0.32, 1);
    const dw = w * 2.8, dh = dw * (220 / 420);
    ctx.drawImage(cloudSprite(cloud), p.x - dw / 2, p.y - dh * 0.58, dw, dh);
    ctx.restore();
  }
  void foreground;
}

// Cloud shadows drifting over the fields, offset away from the sun
// (upper right, so shadows fall lower-left), shaped like the bank
// above them rather than plain discs.
function drawCloudShadows(ctx, { plane, world, time }) {
  for (const cloud of world.clouds) {
    if (cloud.z < plane.z - 500 || cloud.z > plane.z + 13000) continue;
    const drift = Math.sin(time * 0.05 + cloud.seed) * 60
      + Math.sin(time * 0.013 + cloud.seed * 0.7) * 140;
    const p = project(plane, cloud.z + 650, cloud.x + drift - 1150, 0);
    if (!p || p.dzFt > 30000 || p.dzFt < 900) continue;
    const r = Math.min(1250 * cloud.scale * p.scale, 620);
    if (r < 8) continue;
    const strength = clamp(0.36 - p.dzFt / 60000, 0.12, 0.33);
    for (let i = 0; i < cloud.puff; i++) {
      const t = cloud.puff > 1 ? i / (cloud.puff - 1) - 0.5 : 0;
      const px = p.x + t * r * 1.5;
      const py = p.y + Math.sin(cloud.seed + i * 2.1) * r * 0.05;
      const pr = r * (0.42 - Math.abs(t) * 0.18);
      const g = ctx.createRadialGradient(px, py, pr * 0.1, px, py, pr);
      g.addColorStop(0, `rgba(22,46,32,${strength})`);
      g.addColorStop(0.7, `rgba(22,46,32,${strength * 0.55})`);
      g.addColorStop(1, 'rgba(22,46,32,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 0.3, 0, 0, 6.29); ctx.fill();
    }
  }
}

function drawCourseObjects(ctx, state) {
  const { plane, world, time } = state;
  const items = [
    ...world.rings.map((r) => ({ z: r.z, draw: () => drawRing(ctx, state, r) })),
    ...world.obstacles.map((o) => ({ z: o.z, draw: () => drawObstacle(ctx, state, o) })),
  ].sort((a, b) => b.z - a.z);
  for (const item of items) {
    if (item.z < plane.z - 80 || item.z > plane.z + 15000) continue;
    item.draw();
  }
  void time;
}

function drawRing(ctx, { plane, world, time }, ring) {
  const p = project(plane, ring.z, ring.x, ring.y);
  if (!p) return;
  const radius = ring.radius * p.scale;
  if (radius < 2) return;
  const isNext = world.rings.find((r) => r.state === 'waiting') === ring;
  const colour = ring.state === 'threaded' ? COLOURS.ringDone
    : ring.state === 'missed' ? 'rgba(160,170,180,0.5)'
    : isNext ? COLOURS.ringNext : COLOURS.ring;
  ctx.save();
  // Fade as the gate reaches the camera: a 150 ft ring at the near
  // plane otherwise becomes a screen-filling band that pops out.
  ctx.globalAlpha = nearAlpha(p, 850, 190);
  if (ctx.globalAlpha <= 0.02) { ctx.restore(); return; }
  if (isNext) {
    ctx.shadowColor = colour;
    ctx.shadowBlur = 18 + Math.sin(time * 5) * 7;
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = clamp(17 * p.scale, 2, 26);
  ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, 6.29); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = clamp(4 * p.scale, 1, 7);
  ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, 6.29); ctx.stroke();
  // Inner guide ring and tick marks: the centre-bonus zone is visible,
  // and the gate reads as built hardware, not a halo.
  ctx.strokeStyle = isNext ? 'rgba(255,240,190,0.55)' : 'rgba(255,255,255,0.28)';
  ctx.lineWidth = clamp(3 * p.scale, 1, 6);
  ctx.setLineDash([clamp(26 * p.scale, 3, 42), clamp(18 * p.scale, 3, 30)]);
  ctx.beginPath(); ctx.arc(p.x, p.y, radius * 0.55, time * 0.4, time * 0.4 + 6.29); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = colour;
  ctx.lineWidth = clamp(7 * p.scale, 1.4, 12);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * 6.283;
    ctx.beginPath();
    ctx.moveTo(p.x + Math.cos(a) * radius * 0.93, p.y + Math.sin(a) * radius * 0.93);
    ctx.lineTo(p.x + Math.cos(a) * radius * 1.07, p.y + Math.sin(a) * radius * 1.07);
    ctx.stroke();
  }
  // Corner flags waving so the ring reads as a gate, not a halo.
  for (const a of [0.78, 2.36, 3.92, 5.5]) {
    const fx = p.x + Math.cos(a) * radius, fy = p.y + Math.sin(a) * radius;
    ctx.fillStyle = colour;
    const s = clamp(26 * p.scale, 2, 40);
    const wave = Math.sin(time * 7 + a * 3) * s * 0.14;
    ctx.beginPath();
    ctx.moveTo(fx, fy); ctx.lineTo(fx + s, fy + s * 0.32 + wave); ctx.lineTo(fx, fy + s * 0.64);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(fx, fy + s * 0.3, Math.max(1, s * 0.1), 0, 6.29); ctx.fill();
  }
  if (isNext && p.dzFt < 16000 && plane.z > 10) {
    const metres = Math.max(0, Math.round(ring.z - plane.z));
    ctx.font = `700 ${Math.max(13, Math.min(22, radius * 0.24))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,22,36,0.65)';
    const label = `NEXT RING ${metres} m`;
    const w = ctx.measureText(label).width + 18;
    ctx.beginPath(); ctx.roundRect(p.x - w / 2, p.y - radius - 38, w, 26, 7); ctx.fill();
    ctx.fillStyle = COLOURS.ringNext;
    ctx.fillText(label, p.x, p.y - radius - 20);
  }
  ctx.restore();
}

function drawObstacle(ctx, { plane, time }, obstacle) {
  if (obstacle.kind === 'tower') {
    const base = project(plane, obstacle.z, obstacle.x, 0);
    const top = project(plane, obstacle.z, obstacle.x, obstacle.height);
    if (!base || !top) return;
    const towerAlpha = nearAlpha(base, 1800, 480);
    if (towerAlpha <= 0.02) return;
    ctx.save();
    ctx.globalAlpha = towerAlpha;
    const w = clamp(120 * base.scale, 2, 150);
    // Gravel compound, fence line and the mast's long morning shadow.
    ctx.fillStyle = 'rgba(196,182,150,0.75)';
    ctx.beginPath(); ctx.ellipse(base.x, base.y, w * 3.1, w * 0.62, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(110,96,72,0.8)';
    ctx.lineWidth = Math.max(0.8, 5 * base.scale);
    ctx.beginPath(); ctx.ellipse(base.x, base.y, w * 3.1, w * 0.62, 0, 0, 6.29); ctx.stroke();
    ctx.strokeStyle = 'rgba(30,50,34,0.35)';
    ctx.lineWidth = Math.max(1.4, 16 * base.scale);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(base.x - (base.y - top.y) * 0.55, base.y + w * 0.5);
    ctx.stroke();
    // Concrete footings where the legs and guy anchors meet ground.
    ctx.fillStyle = '#b8bcc0';
    for (const fx of [-1, 1, -2.6, 2.6]) {
      ctx.beginPath();
      ctx.ellipse(base.x + fx * w, base.y, Math.max(1.6, w * 0.32), Math.max(0.8, w * 0.11), 0, 0, 6.29);
      ctx.fill();
    }
    // Lattice mast: two legs, horizontal rings and X-bracing in
    // every panel, sunlit east leg, shaded west leg, climbing pegs.
    const legX = (t, side) => base.x + side * w * (1 - t) + (top.x - base.x) * t;
    const legY = (t) => base.y + (top.y - base.y) * t;
    ctx.lineCap = 'round';
    for (const [side, colour] of [[-1, '#4c3a28'], [1, '#7a5f42']]) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = Math.max(1.3, 12 * base.scale);
      ctx.beginPath(); ctx.moveTo(legX(0, side), legY(0)); ctx.lineTo(top.x, top.y); ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      const t0 = i / 5, t1 = (i + 1) / 5;
      ctx.strokeStyle = 'rgba(90,70,50,0.95)';
      ctx.lineWidth = Math.max(0.9, 6.5 * base.scale);
      ctx.beginPath();
      ctx.moveTo(legX(t0, -1), legY(t0)); ctx.lineTo(legX(t0, 1), legY(t0));
      ctx.moveTo(legX(t0, -1), legY(t0)); ctx.lineTo(legX(t1, 1), legY(t1));
      ctx.moveTo(legX(t0, 1), legY(t0)); ctx.lineTo(legX(t1, -1), legY(t1));
      ctx.stroke();
      // Anti-climb pegs up the east leg.
      if (base.scale > 0.02) {
        ctx.strokeStyle = 'rgba(60,48,36,0.8)';
        ctx.lineWidth = Math.max(0.7, 4 * base.scale);
        for (let pg = 1; pg <= 3; pg++) {
          const t = t0 + (t1 - t0) * pg / 4;
          ctx.beginPath();
          ctx.moveTo(legX(t, 1), legY(t));
          ctx.lineTo(legX(t, 1) + Math.max(2, 26 * base.scale), legY(t));
          ctx.stroke();
        }
      }
    }
    ctx.lineCap = 'butt';
    // Red/white aviation bands on the upper mast.
    for (const [t, colour] of [[0.82, '#d8452e'], [0.9, '#f4f1e4'], [0.97, '#d8452e']]) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = Math.max(1.4, 15 * base.scale);
      ctx.beginPath();
      ctx.moveTo(legX(t, -1) + (top.x - legX(t, -1)) * 0.4, legY(t));
      ctx.lineTo(legX(t, 1) + (top.x - legX(t, 1)) * 0.4, legY(t));
      ctx.stroke();
    }
    // Cross-arms with insulators, a dish, guy wires and a hut at the
    // foot: a radio mast, not a stick.
    const armY = top.y + (base.y - top.y) * 0.14;
    const armW = Math.max(3, 150 * base.scale);
    // Two cross-arms with diagonal braces and hanging insulator
    // strings (stacked discs) at each conductor point.
    for (const [ay, aw] of [[armY, armW], [armY + (base.y - top.y) * 0.13, armW * 0.72]]) {
      ctx.strokeStyle = '#4a3826';
      ctx.lineWidth = Math.max(1.2, 9 * base.scale);
      ctx.beginPath(); ctx.moveTo(top.x - aw, ay); ctx.lineTo(top.x + aw, ay); ctx.stroke();
      ctx.lineWidth = Math.max(0.8, 5 * base.scale);
      ctx.beginPath();
      ctx.moveTo(top.x - aw, ay); ctx.lineTo(top.x, ay + (base.y - top.y) * 0.09);
      ctx.moveTo(top.x + aw, ay); ctx.lineTo(top.x, ay + (base.y - top.y) * 0.09);
      ctx.stroke();
      for (const t of [-0.88, -0.42, 0.42, 0.88]) {
        const ix = top.x + aw * t;
        for (let disc = 0; disc < 3; disc++) {
          ctx.fillStyle = disc % 2 ? '#c9d6e2' : '#eef3f8';
          ctx.beginPath();
          ctx.ellipse(ix, ay + Math.max(2, (13 + disc * 12) * base.scale),
            Math.max(1.2, 13 * base.scale), Math.max(0.8, 6 * base.scale), 0, 0, 6.29);
          ctx.fill();
        }
      }
    }
    // Microwave dish with feed arm, plus a panel antenna array.
    const dishY = top.y + (base.y - top.y) * 0.4;
    ctx.fillStyle = '#d7e2ec';
    ctx.beginPath();
    ctx.ellipse(top.x + armW * 0.55, dishY, Math.max(2, 52 * base.scale),
      Math.max(1.4, 34 * base.scale), -0.5, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,104,118,0.8)';
    ctx.lineWidth = Math.max(0.8, 4.5 * base.scale);
    ctx.beginPath();
    ctx.ellipse(top.x + armW * 0.55, dishY, Math.max(2, 52 * base.scale),
      Math.max(1.4, 34 * base.scale), -0.5, 0, 6.29);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(top.x + armW * 0.55, dishY);
    ctx.lineTo(top.x + armW * 0.78, dishY - Math.max(2, 30 * base.scale));
    ctx.stroke();
    ctx.fillStyle = '#eef3f8';
    for (const px of [-0.34, -0.2]) {
      const pw2 = Math.max(2, 26 * base.scale), ph2 = Math.max(4, 105 * base.scale);
      ctx.fillRect(top.x + armW * px - pw2 / 2, dishY - ph2 / 2, pw2, ph2);
      ctx.fillStyle = 'rgba(150,168,184,0.7)';
      ctx.fillRect(top.x + armW * px + pw2 * 0.18, dishY - ph2 / 2, pw2 * 0.32, ph2);
      ctx.fillStyle = '#eef3f8';
    }
    // Feeder cables drooping from the arms to the hut.
    ctx.strokeStyle = 'rgba(36,40,46,0.65)';
    ctx.lineWidth = Math.max(0.7, 4 * base.scale);
    for (const t of [-0.42, 0.42]) {
      ctx.beginPath();
      ctx.moveTo(top.x + armW * t, armY + Math.max(2, 40 * base.scale));
      ctx.quadraticCurveTo(top.x + armW * t * 0.6, (armY + base.y) / 2,
        base.x + w * 0.9, base.y - Math.max(2, 80 * base.scale));
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(70,56,40,0.55)';
    ctx.lineWidth = Math.max(0.8, 4 * base.scale);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(top.x, top.y + (base.y - top.y) * 0.3);
      ctx.lineTo(base.x + side * w * 2.6, base.y);
      ctx.stroke();
    }
    // Equipment hut: shaded/sunlit walls, corrugated roof, louvred
    // door, cable trunking and a warning sign.
    const hutW = Math.max(3, 170 * base.scale), hutH = Math.max(2, 80 * base.scale);
    const hutX = base.x + w * 0.4;
    ctx.fillStyle = '#77603f';
    ctx.fillRect(hutX, base.y - hutH, hutW * 0.42, hutH);
    ctx.fillStyle = '#9a7f56';
    ctx.fillRect(hutX + hutW * 0.42, base.y - hutH, hutW * 0.58, hutH);
    ctx.fillStyle = '#5d4630';
    ctx.beginPath();
    ctx.moveTo(hutX - hutW * 0.08, base.y - hutH);
    ctx.lineTo(hutX + hutW / 2, base.y - hutH * 1.55);
    ctx.lineTo(hutX + hutW * 1.08, base.y - hutH);
    ctx.lineTo(hutX + hutW * 0.86, base.y - hutH * 0.92);
    ctx.lineTo(hutX + hutW / 2, base.y - hutH * 1.34);
    ctx.lineTo(hutX + hutW * 0.14, base.y - hutH * 0.92);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40,30,20,0.45)';
    ctx.lineWidth = Math.max(0.7, 4 * base.scale);
    for (let rib = 1; rib < 5; rib++) {
      ctx.beginPath();
      ctx.moveTo(hutX + hutW * rib / 5, base.y - hutH * 0.94);
      ctx.lineTo(hutX + hutW / 2 + (hutW * rib / 5 - hutW / 2) * 0.3, base.y - hutH * 1.42);
      ctx.stroke();
    }
    if (hutW > 12) {
      ctx.fillStyle = '#4c3a28';
      ctx.fillRect(hutX + hutW * 0.58, base.y - hutH * 0.78, hutW * 0.24, hutH * 0.78);
      ctx.strokeStyle = 'rgba(220,226,232,0.65)';
      ctx.lineWidth = Math.max(0.7, 3.5 * base.scale);
      for (let lv = 0; lv < 4; lv++) {
        ctx.beginPath();
        ctx.moveTo(hutX + hutW * 0.61, base.y - hutH * (0.68 - lv * 0.14));
        ctx.lineTo(hutX + hutW * 0.79, base.y - hutH * (0.68 - lv * 0.14));
        ctx.stroke();
      }
      // Yellow warning triangle on the compound fence line.
      const signX = base.x - w * 2.2, signY = base.y - Math.max(3, 52 * base.scale);
      ctx.strokeStyle = '#6d5a40'; ctx.lineWidth = Math.max(0.8, 5 * base.scale);
      ctx.beginPath(); ctx.moveTo(signX, base.y); ctx.lineTo(signX, signY); ctx.stroke();
      ctx.fillStyle = '#f2c94c';
      const ss = Math.max(2.4, 30 * base.scale);
      ctx.beginPath();
      ctx.moveTo(signX, signY - ss); ctx.lineTo(signX + ss * 0.62, signY);
      ctx.lineTo(signX - ss * 0.62, signY); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2a2a2a';
      ctx.beginPath();
      ctx.moveTo(signX + ss * 0.08, signY - ss * 0.72);
      ctx.lineTo(signX - ss * 0.16, signY - ss * 0.3);
      ctx.lineTo(signX + ss * 0.02, signY - ss * 0.3);
      ctx.lineTo(signX - ss * 0.1, signY - ss * 0.08);
      ctx.lineTo(signX + ss * 0.2, signY - ss * 0.42);
      ctx.lineTo(signX + ss * 0.04, signY - ss * 0.42);
      ctx.closePath(); ctx.fill();
    }
    // Blinking beacon with halo: the reason you see the tower in time.
    if (Math.sin(time * 4 + obstacle.z) > 0) {
      const br = Math.max(2, 20 * base.scale);
      ctx.fillStyle = 'rgba(255,75,62,0.3)';
      ctx.beginPath(); ctx.arc(top.x, top.y - 4, br * 2.1, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#ff4b3e';
      ctx.beginPath(); ctx.arc(top.x, top.y - 4, br, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#ffe2de';
      ctx.beginPath(); ctx.arc(top.x - br * 0.3, top.y - 4 - br * 0.3, br * 0.35, 0, 6.29); ctx.fill();
    }
    ctx.restore();
    return;
  }
  // Balloon: striped envelope, rigging and basket, drifting on the wind.
  const bob = Math.sin(time * 0.6 + obstacle.z * 0.01) * 26;
  // Wind drift as a slow sine sway, never a modulo sawtooth that
  // teleports the balloon back upwind every cycle.
  const sway = Math.sin(time * 0.045 + obstacle.z * 0.01) * 150 * Math.sign(obstacle.drift || 1);
  const p = project(plane, obstacle.z, obstacle.x + sway, obstacle.y + bob);
  if (!p) return;
  const balloonAlpha = nearAlpha(p, 1500, 420);
  if (balloonAlpha <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = balloonAlpha;
  const r = Math.min(obstacle.radius * p.scale, 260);
  if (r < 3) { ctx.restore(); return; }
  // Balloon's shadow sliding over the fields below, offset from the sun.
  const shadow = project(plane, obstacle.z + 260,
    obstacle.x + sway - 420, 0);
  if (shadow) {
    // Soft double shadow: faint wide penumbra, darker core.
    ctx.fillStyle = 'rgba(26,48,34,0.16)';
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, Math.max(4, 210 * shadow.scale),
      Math.max(1.6, 60 * shadow.scale), 0, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = 'rgba(26,48,34,0.30)';
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, Math.max(3, 140 * shadow.scale),
      Math.max(1.2, 40 * shadow.scale), 0, 0, 6.29);
    ctx.fill();
  }
  ctx.save();
  // Classic teardrop envelope: round crown, tapering throat.
  const envelope = () => {
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r);
    ctx.bezierCurveTo(p.x + r * 0.86, p.y - r * 0.92, p.x + r * 0.9, p.y - r * 0.1, p.x + r * 0.52, p.y + r * 0.62);
    ctx.quadraticCurveTo(p.x + r * 0.34, p.y + r * 0.92, p.x + r * 0.2, p.y + r);
    ctx.lineTo(p.x - r * 0.2, p.y + r);
    ctx.quadraticCurveTo(p.x - r * 0.34, p.y + r * 0.92, p.x - r * 0.52, p.y + r * 0.62);
    ctx.bezierCurveTo(p.x - r * 0.9, p.y - r * 0.1, p.x - r * 0.86, p.y - r * 0.92, p.x, p.y - r);
    ctx.closePath();
  };
  envelope(); ctx.clip();
  ctx.fillStyle = obstacle.hue; ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
  // Alternating gore panels with curved seams following the taper.
  ctx.fillStyle = 'rgba(255,250,238,0.92)';
  for (const t of [-0.55, 0, 0.55]) {
    ctx.beginPath();
    ctx.moveTo(p.x + t * r - r * 0.13, p.y - r);
    ctx.quadraticCurveTo(p.x + t * r * 1.18 - r * 0.1, p.y, p.x + t * r * 0.42 - r * 0.05, p.y + r);
    ctx.lineTo(p.x + t * r * 0.42 + r * 0.16, p.y + r);
    ctx.quadraticCurveTo(p.x + t * r * 1.18 + r * 0.18, p.y, p.x + t * r + r * 0.15, p.y - r);
    ctx.closePath(); ctx.fill();
  }
  // Crown cap and horizontal load tapes.
  ctx.fillStyle = 'rgba(70,40,25,0.35)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y - r * 0.94, r * 0.3, r * 0.1, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(90,50,30,0.30)';
  ctx.lineWidth = Math.max(0.8, r * 0.028);
  for (const ty of [-0.55, -0.05, 0.42]) {
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + r * ty, r * (0.86 - Math.abs(ty) * 0.22), r * 0.16, 0, 0.15, Math.PI - 0.15);
    ctx.stroke();
  }
  // Gore seams, equator band, sun highlight and shaded belly give the
  // envelope volume.
  ctx.strokeStyle = 'rgba(90,50,30,0.35)';
  ctx.lineWidth = Math.max(0.8, r * 0.03);
  for (const t of [-0.78, -0.28, 0.28, 0.78]) {
    ctx.beginPath();
    ctx.moveTo(p.x + t * r * 0.82, p.y - r);
    ctx.quadraticCurveTo(p.x + t * r * 1.05, p.y, p.x + t * r * 0.5, p.y + r);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(70,40,25,0.28)';
  ctx.fillRect(p.x - r, p.y + r * 0.55, r * 2, r * 0.5);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath(); ctx.ellipse(p.x + r * 0.3, p.y - r * 0.45, r * 0.22, r * 0.34, 0.4, 0, 6.29); ctx.fill();
  // Rim light on the sun side, cool shade opposite.
  ctx.strokeStyle = 'rgba(255,236,190,0.65)';
  ctx.lineWidth = Math.max(1, r * 0.045);
  ctx.beginPath();
  ctx.moveTo(p.x + r * 0.18, p.y - r * 0.98);
  ctx.bezierCurveTo(p.x + r * 0.84, p.y - r * 0.9, p.x + r * 0.88, p.y - r * 0.12, p.x + r * 0.52, p.y + r * 0.6);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(80,48,32,0.55)';
  ctx.lineWidth = Math.max(1, r * 0.035);
  envelope(); ctx.stroke();
  // Suspension cables fanning from the throat to the basket rim,
  // with the burner block between them.
  ctx.strokeStyle = 'rgba(60,44,30,0.85)';
  ctx.lineWidth = Math.max(0.8, 4 * p.scale);
  ctx.beginPath();
  for (const t of [-0.42, -0.2, 0.2, 0.42]) {
    ctx.moveTo(p.x + r * t * 0.62, p.y + r * 0.9);
    ctx.lineTo(p.x + r * t * 0.48, p.y + r * 1.3);
  }
  ctx.stroke();
  ctx.fillStyle = '#3c4148';
  ctx.fillRect(p.x - r * 0.09, p.y + r * 1.16, r * 0.18, r * 0.12);
  ctx.fillStyle = '#8d979f';
  ctx.fillRect(p.x - r * 0.09, p.y + r * 1.16, r * 0.18, r * 0.04);
  // Burner flame flicker and a woven basket with a rim.
  if (Math.sin(time * 11 + obstacle.z) > 0.2) {
    ctx.fillStyle = 'rgba(255,170,60,0.9)';
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.07, p.y + r * 1.26);
    ctx.lineTo(p.x, p.y + r * 0.98);
    ctx.lineTo(p.x + r * 0.07, p.y + r * 1.26);
    ctx.closePath(); ctx.fill();
  }
  // Woven basket: tapered walls, horizontal weave, vertical stakes,
  // padded rim, sandbags and two passenger silhouettes.
  if (r > 16) {
    for (const [px2, coat2] of [[-0.09, '#31556e'], [0.1, '#a83e32']]) {
      ctx.fillStyle = coat2;
      ctx.beginPath();
      ctx.ellipse(p.x + r * px2, p.y + r * 1.3, r * 0.085, r * 0.11, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#e8b48c';
      ctx.beginPath(); ctx.arc(p.x + r * px2, p.y + r * 1.17, r * 0.055, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#4a3423';
      ctx.beginPath(); ctx.arc(p.x + r * px2, p.y + r * 1.14, r * 0.055, Math.PI, 0); ctx.fill();
    }
  }
  ctx.fillStyle = '#7a5a36';
  ctx.beginPath();
  ctx.moveTo(p.x - r * 0.22, p.y + r * 1.28);
  ctx.lineTo(p.x + r * 0.22, p.y + r * 1.28);
  ctx.lineTo(p.x + r * 0.18, p.y + r * 1.6);
  ctx.lineTo(p.x - r * 0.18, p.y + r * 1.6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,226,180,0.30)';
  ctx.beginPath();
  ctx.moveTo(p.x + r * 0.05, p.y + r * 1.28);
  ctx.lineTo(p.x + r * 0.22, p.y + r * 1.28);
  ctx.lineTo(p.x + r * 0.18, p.y + r * 1.6);
  ctx.lineTo(p.x + r * 0.04, p.y + r * 1.6);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(50,34,20,0.65)';
  ctx.lineWidth = Math.max(0.8, r * 0.025);
  for (const t of [1.36, 1.44, 1.52]) {
    ctx.beginPath();
    ctx.moveTo(p.x - r * (0.22 - (t - 1.28) * 0.12), p.y + r * t);
    ctx.lineTo(p.x + r * (0.22 - (t - 1.28) * 0.12), p.y + r * t);
    ctx.stroke();
  }
  for (const t of [-0.14, -0.05, 0.05, 0.14]) {
    ctx.beginPath();
    ctx.moveTo(p.x + r * t, p.y + r * 1.29);
    ctx.lineTo(p.x + r * t * 0.85, p.y + r * 1.59);
    ctx.stroke();
  }
  ctx.fillStyle = '#966f42';
  ctx.fillRect(p.x - r * 0.24, p.y + r * 1.24, r * 0.48, r * 0.075);
  ctx.fillStyle = '#8a7a5c';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(p.x + side * r * 0.25, p.y + r * 1.42, r * 0.06, r * 0.1, side * 0.25, 0, 6.29);
    ctx.fill();
  }
  ctx.restore();
}

function drawBirds(ctx, { plane, world, time }) {
  for (const flock of world.birds) {
    const p = project(plane, flock.z + Math.sin(time * 0.2 + flock.phase) * 220,
      flock.x + Math.cos(time * 0.16 + flock.phase) * 260,
      flock.y + Math.sin(time * 0.7 + flock.phase) * 36);
    if (!p || p.dzFt > 20000) continue;
    const size = clamp(26 * p.scale, 2, 15);
    const alpha = clamp(1.1 - p.dzFt / 20000, 0.25, 0.9);
    ctx.strokeStyle = `rgba(28,44,60,${alpha})`;
    ctx.lineCap = 'round';
    for (let i = 0; i < flock.count; i++) {
      // Loose V echelon, each bird offset and phase-shifted so the
      // flock ripples instead of flapping in lockstep.
      const rank = Math.ceil(i / 2), side = i % 2 ? 1 : -1;
      const bx = p.x + (i === 0 ? 0 : side * rank * size * 2.3)
        + Math.sin(time * 1.3 + i * 1.7) * size * 0.3;
      const by = p.y + rank * size * 0.95
        + Math.cos(time * 1.1 + i * 2.3) * size * 0.25;
      const flap = Math.sin(time * 9 + flock.phase * 4 + i * 0.9) * size * 0.6;
      const glide = Math.sin(time * 0.5 + i) > 0.72 ? 0.25 : 1;
      ctx.lineWidth = Math.max(1, size * 0.15);
      ctx.beginPath();
      ctx.moveTo(bx - size, by - flap * glide);
      ctx.quadraticCurveTo(bx - size * 0.4, by + size * 0.16, bx, by);
      ctx.quadraticCurveTo(bx + size * 0.4, by + size * 0.16, bx + size, by - flap * glide);
      ctx.stroke();
      // Tiny body tick so near birds read as birds, not checkmarks.
      if (size > 6) {
        ctx.fillStyle = `rgba(28,44,60,${alpha})`;
        ctx.beginPath(); ctx.ellipse(bx, by, size * 0.16, size * 0.1, 0, 0, 6.29); ctx.fill();
      }
    }
  }
}

function drawParticles(ctx, { particles }) {
  for (const particle of particles) {
    const t = particle.life / particle.maxLife;
    ctx.fillStyle = particle.colour.replace('ALPHA', String(t * 0.85));
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size * (1.6 - t), 0, 6.29);
    ctx.fill();
  }
}

function drawAircraftShadow(ctx, { plane }) {
  if (plane.y > 2600) return;
  const p = project(plane, plane.z + 260, plane.x, 0);
  if (!p) return;
  const fade = clamp(1 - plane.y / 2600, 0, 0.55);
  const size = clamp(150 - plane.y * 0.035, 58, 150);
  ctx.fillStyle = `rgba(20,40,25,${fade})`;
  ctx.beginPath();
  ctx.ellipse(p.x - size * 0.35, p.y, size, size * 0.18, 0, 0, 6.29);
  ctx.ellipse(p.x - size * 0.35, p.y, size * 0.27, size * 0.36, 0, 0, 6.29);
  ctx.fill();
}

// The aircraft, seen from behind-above: broad wing with orange tips,
// striped fuselage, glass canopy catching the sun, tail feathers and a
// translucent prop disc. It banks and pitches with the flight model.
export function drawAircraft(ctx, { plane, time }) {
  const cx = VIEW.width / 2;
  const cy = VIEW.height * 0.645 + plane.pitch * 1.6 + Math.sin(time * 2.1) * 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.bank * Math.PI / 180 * 0.82);
  const squash = 1 - Math.abs(plane.pitch) * 0.006;
  ctx.scale(0.84, 0.84 * squash);

  // Wingtip trails are spawned by the game loop; here, the wing itself.
  const wing = ctx.createLinearGradient(-260, 0, 260, 0);
  wing.addColorStop(0, COLOURS.accent);
  wing.addColorStop(0.16, COLOURS.hull);
  wing.addColorStop(0.5, '#ffffff');
  wing.addColorStop(0.84, COLOURS.hull);
  wing.addColorStop(1, COLOURS.accent);
  ctx.fillStyle = wing;
  // Tapered, gently swept planform with rounded tips: root chord is
  // deep, tip chord shallow, leading edge sweeps back toward the tail.
  ctx.beginPath();
  ctx.moveTo(-258, 6);
  ctx.quadraticCurveTo(-282, 16, -276, 34);
  ctx.quadraticCurveTo(-272, 48, -250, 50);
  ctx.lineTo(-74, 34); ctx.lineTo(74, 34); ctx.lineTo(250, 50);
  ctx.quadraticCurveTo(272, 48, 276, 34);
  ctx.quadraticCurveTo(282, 16, 258, 6);
  ctx.lineTo(96, -34); ctx.lineTo(-96, -34);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,60,80,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  // Dihedral break shading at the root fairing and a soft shadow the
  // fuselage casts across the centre section.
  ctx.fillStyle = 'rgba(70,100,130,0.18)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 40, -32); ctx.lineTo(side * 96, -32);
    ctx.lineTo(side * 88, 34); ctx.lineTo(side * 42, 34);
    ctx.closePath(); ctx.fill();
  }
  // Winglets: small orange fences standing at each tip.
  for (const side of [-1, 1]) {
    const wg = ctx.createLinearGradient(side * 250, 0, side * 282, 0);
    wg.addColorStop(0, '#ff8a4d'); wg.addColorStop(1, '#c23d16');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.moveTo(side * 252, 48);
    ctx.lineTo(side * 274, 30);
    ctx.lineTo(side * 280, -2);
    ctx.lineTo(side * 266, 2);
    ctx.lineTo(side * 258, 34);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,35,15,0.45)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  // Wing shading: sunlit leading edge, shaded trailing third, panel
  // seams, rivet rows, flap/aileron split and roundels with a ring.
  for (const side of [-1, 1]) {
    ctx.fillStyle = 'rgba(90,120,150,0.20)';
    ctx.beginPath();
    ctx.moveTo(side * 72, 30); ctx.lineTo(side * 252, 52);
    ctx.lineTo(side * 244, 38); ctx.lineTo(side * 80, 16);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(side * 98, -30);
    ctx.quadraticCurveTo(side * 190, -12, side * 258, 8); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,60,80,0.35)'; ctx.lineWidth = 1.6;
    for (const t of [0.3, 0.52, 0.74]) {
      ctx.beginPath();
      ctx.moveTo(side * (96 + 162 * t), -34 + 40 * t);
      ctx.lineTo(side * (74 + 176 * t), 34 + 16 * t);
      ctx.stroke();
    }
    // Flap/aileron hinge line; the aileron itself deflects against the
    // bank so a turn shows working control surfaces.
    ctx.beginPath();
    ctx.moveTo(side * 112, 2); ctx.lineTo(side * 244, 32); ctx.stroke();
    const deflect = clamp(-side * plane.bank * 0.22, -9, 9);
    ctx.fillStyle = 'rgba(70,100,130,0.28)';
    ctx.beginPath();
    ctx.moveTo(side * 178, 18);
    ctx.lineTo(side * 246, 33);
    ctx.lineTo(side * 250, 47 + deflect);
    ctx.lineTo(side * 180, 36 + deflect * 0.6);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40,60,80,0.45)';
    ctx.beginPath();
    ctx.moveTo(side * 178, 18); ctx.lineTo(side * 180, 36 + deflect * 0.6);
    ctx.stroke();
    // Fuel cap and a walkway strip at the root.
    ctx.strokeStyle = 'rgba(40,60,80,0.5)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(side * 132, -2, 6, 0, 6.29); ctx.stroke();
    ctx.beginPath(); ctx.arc(side * 132, -2, 2.2, 0, 6.29); ctx.stroke();
    ctx.fillStyle = 'rgba(50,66,82,0.3)';
    ctx.beginPath();
    ctx.moveTo(side * 56, 6); ctx.lineTo(side * 98, 10);
    ctx.lineTo(side * 96, 26); ctx.lineTo(side * 58, 26);
    ctx.closePath(); ctx.fill();
    // Spanwise spar lines and a second rivet row along the rear spar.
    ctx.strokeStyle = 'rgba(40,60,80,0.22)'; ctx.lineWidth = 1.2;
    for (const t of [0.3, 0.62]) {
      ctx.beginPath();
      ctx.moveTo(side * 100, -34 + 68 * t);
      ctx.quadraticCurveTo(side * 185, -20 + 62 * t, side * 256, 4 + 42 * t);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(40,60,80,0.4)';
    for (let i = 0; i < 11; i++) {
      const t = i / 10;
      ctx.beginPath();
      ctx.arc(side * (108 + 142 * t), 16 + 20 * t, 1.3, 0, 6.29);
      ctx.fill();
    }
    // Flap track fairings: three small canoe bumps under the hinge.
    ctx.fillStyle = 'rgba(90,120,150,0.4)';
    for (const fx of [126, 152, 178]) {
      ctx.beginPath();
      ctx.ellipse(side * fx, 14 + (fx - 112) * 0.23, 4, 10, side * 0.2, 0, 6.29);
      ctx.fill();
    }
    // Landing/taxi light in the leading edge, lit amber.
    if (side < 0) {
      ctx.fillStyle = '#3a4a5a';
      ctx.beginPath(); ctx.ellipse(side * 150, -13, 12, 5.5, side * -0.22, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.ellipse(side * 150, -13, 8, 3.6, side * -0.22, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(255,233,168,0.3)';
      ctx.beginPath(); ctx.ellipse(side * 150, -13, 16, 8, side * -0.22, 0, 6.29); ctx.fill();
    }
    // Stall strip and tie-down ring near the tip.
    ctx.strokeStyle = 'rgba(40,60,80,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 226, -2); ctx.lineTo(side * 244, 4); ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(side * 238, 30, 4, 0, 6.29); ctx.stroke();
    ctx.fillStyle = 'rgba(40,60,80,0.45)';
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      ctx.beginPath();
      ctx.arc(side * (104 + 150 * t), -18 + 38 * t, 1.5, 0, 6.29);
      ctx.fill();
    }
    ctx.fillStyle = COLOURS.accent;
    ctx.beginPath(); ctx.arc(side * 196, 24, 16, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(side * 196, 24, 10.5, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#2e6fb7';
    ctx.beginPath(); ctx.arc(side * 196, 24, 5.5, 0, 6.29); ctx.fill();
    // Nav light: red port, green starboard, strobe blink.
    const nav = side < 0 ? '#ff4b3e' : '#3ee06f';
    ctx.fillStyle = nav;
    ctx.beginPath(); ctx.arc(side * 266, 24, 5, 0, 6.29); ctx.fill();
    if (Math.sin(time * 5.2) > 0.92) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(side * 266, 24, 7, 0, 6.29); ctx.fill();
    }
  }

  // Tailplane with orange tips, elevator hinge and trim tab; fin with
  // a sunburst flash and registration, nearer the camera and lower.
  const tailGrad = ctx.createLinearGradient(-96, 0, 96, 0);
  tailGrad.addColorStop(0, COLOURS.accent);
  tailGrad.addColorStop(0.22, COLOURS.hull);
  tailGrad.addColorStop(0.5, '#ffffff');
  tailGrad.addColorStop(0.78, COLOURS.hull);
  tailGrad.addColorStop(1, COLOURS.accent);
  ctx.fillStyle = tailGrad;
  ctx.beginPath();
  ctx.moveTo(-118, 100);
  ctx.quadraticCurveTo(-126, 112, -112, 118);
  ctx.lineTo(-34, 122); ctx.lineTo(34, 122); ctx.lineTo(112, 118);
  ctx.quadraticCurveTo(126, 112, 118, 100);
  ctx.lineTo(36, 78); ctx.lineTo(-36, 78);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // Elevator hinge, deflecting with pitch; trim tab and mass balance.
  const elev = clamp(plane.pitch * 0.35, -7, 7);
  ctx.fillStyle = 'rgba(70,100,130,0.25)';
  ctx.beginPath();
  ctx.moveTo(-112, 110); ctx.lineTo(112, 110);
  ctx.lineTo(108, 119 + elev); ctx.lineTo(-108, 119 + elev);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,60,80,0.4)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-112, 110); ctx.lineTo(112, 110); ctx.stroke();
  ctx.strokeRect(34, 110, 34, 8 + elev * 0.5);
  for (const side of [-1, 1]) {
    ctx.fillStyle = COLOURS.accent;
    ctx.beginPath(); ctx.arc(side * 104, 108, 5, 0, 6.29); ctx.fill();
    // Tailplane spar line, rib stitching and horn balance at the tip.
    ctx.strokeStyle = 'rgba(40,60,80,0.3)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(side * 38, 92); ctx.lineTo(side * 112, 106); ctx.stroke();
    ctx.fillStyle = 'rgba(40,60,80,0.4)';
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      ctx.beginPath();
      ctx.arc(side * (48 + 58 * t), 94 + 11 * t, 1.2, 0, 6.29);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(70,100,130,0.35)';
    ctx.beginPath();
    ctx.moveTo(side * 96, 104); ctx.lineTo(side * 116, 108);
    ctx.lineTo(side * 114, 117); ctx.lineTo(side * 98, 112);
    ctx.closePath(); ctx.fill();
  }
  // Dorsal fillet sweeping into a taller fin with a rudder hinge.
  const finGrad = ctx.createLinearGradient(0, 30, 0, 122);
  finGrad.addColorStop(0, '#ff8a4d'); finGrad.addColorStop(1, COLOURS.accent);
  ctx.fillStyle = finGrad;
  ctx.beginPath();
  ctx.moveTo(-6, 122);
  ctx.quadraticCurveTo(-4, 78, 2, 34);
  ctx.quadraticCurveTo(4, 26, 10, 30);
  ctx.lineTo(20, 58); ctx.lineTo(16, 122);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,35,15,0.55)'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(13, 52); ctx.lineTo(10, 118); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.moveTo(2, 40); ctx.lineTo(8, 34); ctx.lineTo(12, 70); ctx.lineTo(6, 76);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,35,15,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(6, 74, 7, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * 6.283 + 0.4;
    ctx.beginPath();
    ctx.moveTo(6 + Math.cos(a) * 9, 74 + Math.sin(a) * 9);
    ctx.lineTo(6 + Math.cos(a) * 13, 74 + Math.sin(a) * 13);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(-2, 108); ctx.rotate(-Math.PI / 2);
  ctx.font = '800 10px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText('SS-20', 0, 3);
  ctx.restore();

  // Fuselage: a tapered body from tail (near) to nose (far, up-screen).
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, COLOURS.hullShade);
  body.addColorStop(0.42, '#ffffff');
  body.addColorStop(1, COLOURS.hullShade);
  ctx.fillStyle = body;
  // Slimmer, longer body: narrow cowl at the nose, widest at the
  // cabin, tapering to a fine tail cone — an aeroplane, not an egg.
  ctx.beginPath();
  ctx.moveTo(0, -130);
  ctx.bezierCurveTo(26, -118, 38, -84, 41, -34);
  ctx.bezierCurveTo(43, 8, 38, 52, 28, 88);
  ctx.bezierCurveTo(20, 112, 10, 122, 0, 124);
  ctx.bezierCurveTo(-10, 122, -20, 112, -28, 88);
  ctx.bezierCurveTo(-38, 52, -43, 8, -41, -34);
  ctx.bezierCurveTo(-38, -84, -26, -118, 0, -130);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // Cowl cheeks and cooling slots either side of the spinner.
  for (const side of [-1, 1]) {
    ctx.fillStyle = 'rgba(70,100,130,0.22)';
    ctx.beginPath(); ctx.ellipse(side * 24, -102, 11, 20, side * 0.25, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(40,60,80,0.55)'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(side * (16 + i * 6), -92);
      ctx.lineTo(side * (18 + i * 6), -78);
      ctx.stroke();
    }
    // Cabin door outline, handle and step below the wing root.
    ctx.strokeStyle = 'rgba(40,60,80,0.4)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(side * 38, -18);
    ctx.quadraticCurveTo(side * 42, 14, side * 36, 44);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(40,60,80,0.7)'; ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(side * 34, 18); ctx.lineTo(side * 40, 18); ctx.stroke();
    ctx.fillStyle = '#33475c';
    ctx.fillRect(side > 0 ? 40 : -52, 52, 12, 4);
  }
  // Baggage door on the rear fuselage with a latch.
  ctx.strokeStyle = 'rgba(40,60,80,0.4)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(-17, 66, 34, 30, 5); ctx.stroke();
  ctx.fillStyle = 'rgba(40,60,80,0.6)';
  ctx.beginPath(); ctx.arc(0, 81, 2.6, 0, 6.29); ctx.fill();
  // Side cheatlines sweeping from cowl to tail, rear cabin windows,
  // fresh-air vents and exhaust staining behind the cowl flaps.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = COLOURS.accent; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side * 30, -96);
    ctx.quadraticCurveTo(side * 42, -20, side * 34, 58);
    ctx.quadraticCurveTo(side * 28, 92, side * 14, 112);
    ctx.stroke();
    ctx.strokeStyle = '#2e6fb7'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 25, -96);
    ctx.quadraticCurveTo(side * 37, -20, side * 29, 58);
    ctx.stroke();
    ctx.fillStyle = 'rgba(23,56,79,0.9)';
    ctx.beginPath(); ctx.ellipse(side * 33, 30, 6, 13, side * 0.1, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(side * 33, 30, 6, 13, side * 0.1, 0, 6.29); ctx.stroke();
    ctx.fillStyle = 'rgba(60,50,45,0.28)';
    ctx.beginPath(); ctx.ellipse(side * 30, -58, 7, 26, side * 0.15, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(40,60,80,0.5)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(side * (30 + i * 4), 52);
      ctx.lineTo(side * (30 + i * 4), 62);
      ctx.stroke();
    }
  }
  // GPS blade antenna, ELT whip and a wire aerial to the fin.
  ctx.fillStyle = '#e8eef4';
  ctx.beginPath();
  ctx.moveTo(-4, 34); ctx.lineTo(0, 20); ctx.lineTo(5, 34);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,60,80,0.45)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.strokeStyle = 'rgba(30,45,60,0.6)'; ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(0, 24);
  ctx.quadraticCurveTo(3, 52, 6, 44);
  ctx.stroke();
  ctx.strokeStyle = '#33475c'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(12, 58); ctx.lineTo(16, 42); ctx.stroke();
  // Racing stripe down the spine, flanked by pinstripes, with panel
  // seams, a dorsal antenna, pitot and exhaust stubs for scale.
  ctx.fillStyle = COLOURS.accent;
  ctx.beginPath();
  ctx.moveTo(-5, -124); ctx.lineTo(5, -124);
  ctx.quadraticCurveTo(9, -20, 10, 62);
  ctx.lineTo(6, 112); ctx.lineTo(-6, 112); ctx.lineTo(-10, 62);
  ctx.quadraticCurveTo(-9, -20, -5, -124);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#2e6fb7'; ctx.lineWidth = 2.2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 9, -116);
    ctx.quadraticCurveTo(side * 14, -10, side * 11, 104); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(40,60,80,0.28)'; ctx.lineWidth = 1.4;
  for (const y of [-88, 26, 58, 88]) {
    ctx.beginPath();
    ctx.moveTo(-34 + Math.abs(y) * 0.08, y);
    ctx.quadraticCurveTo(0, y + 7, 34 - Math.abs(y) * 0.08, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(-24, -6, 7, 62, 0.08, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#33475c'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 44); ctx.lineTo(0, 24); ctx.stroke();
  ctx.fillStyle = '#ff4b3e';
  ctx.beginPath(); ctx.arc(0, 22, 3.2, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(40,60,80,0.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-38, -58); ctx.lineTo(-58, -70); ctx.stroke();
  ctx.fillStyle = '#4a4a52';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(side * 35, -76, 4, 8, side * 0.4, 0, 6.29); ctx.fill();
  }

  // Fin redrawn over the tail cone so the orange rudder, sunburst and
  // registration stay visible from the chase camera.
  ctx.fillStyle = finGrad;
  ctx.beginPath();
  ctx.moveTo(-5, 122);
  ctx.quadraticCurveTo(-3, 80, 3, 38);
  ctx.quadraticCurveTo(5, 30, 11, 34);
  ctx.lineTo(19, 60); ctx.lineTo(15, 122);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,35,15,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.strokeStyle = 'rgba(90,35,15,0.55)';
  ctx.beginPath(); ctx.moveTo(13, 54); ctx.lineTo(10, 118); ctx.stroke();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath(); ctx.arc(7, 72, 6.5, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 1.8;
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * 6.283 + 0.4;
    ctx.beginPath();
    ctx.moveTo(7 + Math.cos(a) * 8.5, 72 + Math.sin(a) * 8.5);
    ctx.lineTo(7 + Math.cos(a) * 12, 72 + Math.sin(a) * 12);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(1, 108); ctx.rotate(-Math.PI / 2);
  ctx.font = '800 9px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText('SS-20', 0, 3);
  ctx.restore();
  // Rudder trim tab, hinge fairings, tail position light and the
  // mooring tie ring at the tail cone tip.
  ctx.strokeStyle = 'rgba(90,35,15,0.6)'; ctx.lineWidth = 1.3;
  ctx.strokeRect(11, 92, 5, 18);
  ctx.fillStyle = 'rgba(90,35,15,0.55)';
  for (const hy of [62, 84, 106]) {
    ctx.beginPath(); ctx.ellipse(11.5, hy, 2.4, 4, 0, 0, 6.29); ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(6, 124, 3, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.beginPath(); ctx.arc(6, 124, 6, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(40,60,80,0.65)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(-4, 126, 4, 0, 6.29); ctx.stroke();
  // Fixed gear fairings peeking below the wing roots, wheel spats with
  // a dark tyre slot — she lands on these.
  for (const side of [-1, 1]) {
    ctx.fillStyle = COLOURS.hullShade;
    ctx.beginPath(); ctx.ellipse(side * 84, 42, 9, 20, side * 0.12, 0, 6.29); ctx.fill();
    ctx.fillStyle = COLOURS.accent;
    ctx.beginPath(); ctx.ellipse(side * 84, 48, 7.5, 13, side * 0.12, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#22303e';
    ctx.beginPath(); ctx.ellipse(side * 85, 56, 4, 8, side * 0.12, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.ellipse(side * 81, 38, 3, 9, side * 0.12, 0, 6.29); ctx.fill();
  }

  // Canopy with a sun glint.
  const glass = ctx.createLinearGradient(-30, -70, 30, 10);
  glass.addColorStop(0, '#7fc4e8'); glass.addColorStop(0.5, COLOURS.glass); glass.addColorStop(1, '#0e2436');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -88);
  ctx.bezierCurveTo(20, -82, 27, -56, 26, -26);
  ctx.bezierCurveTo(25, 2, 14, 18, 0, 20);
  ctx.bezierCurveTo(-14, 18, -25, 2, -26, -26);
  ctx.bezierCurveTo(-27, -56, -20, -82, 0, -88);
  ctx.closePath(); ctx.fill();
  // Pilot silhouette: helmet, headset band and shoulders under glass.
  ctx.fillStyle = 'rgba(16,30,44,0.88)';
  ctx.beginPath(); ctx.arc(0, -26, 13, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -2, 19, 13, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#e8eef4';
  ctx.beginPath(); ctx.arc(0, -29, 13, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
  ctx.fillStyle = '#e4572e';
  ctx.fillRect(-2.5, -42, 5, 12);
  ctx.strokeStyle = '#f2f7fb'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, -26, 13.5, Math.PI * 0.15, Math.PI * 0.85, true); ctx.stroke();
  // Frame rails, windscreen split and sun glint over the top.
  ctx.strokeStyle = 'rgba(16,32,48,0.85)'; ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(0, -88);
  ctx.bezierCurveTo(20, -82, 27, -56, 26, -26);
  ctx.bezierCurveTo(25, 2, 14, 18, 0, 20);
  ctx.bezierCurveTo(-14, 18, -25, 2, -26, -26);
  ctx.bezierCurveTo(-27, -56, -20, -82, 0, -88);
  ctx.stroke();
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-23, -60); ctx.quadraticCurveTo(0, -52, 23, -60);
  ctx.moveTo(0, -88); ctx.lineTo(0, -58);
  ctx.moveTo(-25, -6); ctx.quadraticCurveTo(0, 2, 25, -6);
  ctx.stroke();
  // Headrest and seat-back hints behind the pilot.
  ctx.fillStyle = 'rgba(120,60,40,0.85)';
  ctx.beginPath(); ctx.roundRect(-9, -14, 18, 12, 4); ctx.fill();
  // Harness straps over the shoulders, a cream scarf, and arms to the
  // stick: the pilot is flying her, not riding.
  ctx.strokeStyle = '#d8c690'; ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-11, -12); ctx.lineTo(3, 6);
  ctx.moveTo(11, -12); ctx.lineTo(-3, 6);
  ctx.stroke();
  ctx.fillStyle = '#c8a24a';
  ctx.beginPath(); ctx.arc(0, 2, 3.4, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#f2e3c2'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-8, -16);
  ctx.quadraticCurveTo(-16, -6 + Math.sin(time * 6) * 2, -13, 4);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(16,30,44,0.85)'; ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(-14, -8); ctx.lineTo(-7, -30);
  ctx.moveTo(14, -8); ctx.lineTo(7, -30);
  ctx.stroke();
  // Instrument coaming ahead of the pilot, a rear view mirror and a
  // sun visor strip on the windscreen.
  ctx.fillStyle = '#14242f';
  ctx.beginPath(); ctx.ellipse(0, -64, 17, 8, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,210,62,0.8)';
  for (const dx of [-10, -3, 4, 11]) {
    ctx.beginPath(); ctx.arc(dx, -64, 1.6, 0, 6.29); ctx.fill();
  }
  ctx.fillStyle = '#22303e';
  ctx.beginPath(); ctx.roundRect(-8, -84, 16, 7, 3); ctx.fill();
  ctx.fillStyle = '#bfe0f2';
  ctx.beginPath(); ctx.roundRect(-6, -82.5, 12, 4, 2); ctx.fill();
  ctx.fillStyle = 'rgba(20,36,47,0.55)';
  ctx.beginPath(); ctx.ellipse(0, -76, 17, 6, 0, Math.PI, 0); ctx.fill();
  // Canopy rails, locks and a sliding-track line along both sills.
  ctx.strokeStyle = 'rgba(16,32,48,0.7)'; ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 27, -44);
    ctx.quadraticCurveTo(side * 28, -8, side * 20, 16);
    ctx.stroke();
    ctx.fillStyle = '#c8a24a';
    ctx.beginPath(); ctx.arc(side * 26, -18, 2.6, 0, 6.29); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-11, -58, 7, 20, 0.35, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(190,230,255,0.35)';
  ctx.beginPath(); ctx.ellipse(13, -30, 6, 30, -0.18, 0, 6.29); ctx.fill();

  // Propeller disc at the nose, blurred by speed.
  ctx.save();
  ctx.translate(0, -128);
  const disc = ctx.createRadialGradient(0, 0, 6, 0, 0, 88);
  disc.addColorStop(0, 'rgba(30,40,52,0.05)');
  disc.addColorStop(0.8, 'rgba(30,40,52,0.14)');
  disc.addColorStop(1, 'rgba(30,40,52,0.02)');
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.ellipse(0, 0, 88, 21, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(240,248,255,0.45)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, 0, 88, 21, 0, 0, 6.29); ctx.stroke();
  // Blade-pass streaks sweeping the disc.
  ctx.strokeStyle = 'rgba(30,40,52,0.28)'; ctx.lineWidth = 5;
  for (const off of [0, 2.1, 4.2]) {
    const a0 = plane.propAngle * 0.7 + off;
    ctx.beginPath();
    ctx.ellipse(0, 0, 70, 16, 0, a0, a0 + 0.9);
    ctx.stroke();
  }
  // Two blurred blades with pale tips, angle from the flight model.
  ctx.rotate(Math.sin(plane.propAngle) * 0.3);
  for (const side of [-1, 1]) {
    const blade = ctx.createLinearGradient(0, 0, side * 74, 0);
    blade.addColorStop(0, 'rgba(28,38,50,0.75)');
    blade.addColorStop(0.82, 'rgba(28,38,50,0.5)');
    blade.addColorStop(0.9, 'rgba(255,210,62,0.75)');
    blade.addColorStop(1, 'rgba(255,210,62,0.35)');
    ctx.fillStyle = blade;
    ctx.beginPath();
    ctx.moveTo(side * 8, -4);
    ctx.quadraticCurveTo(side * 54, -10, side * 84, -2);
    ctx.quadraticCurveTo(side * 54, 7, side * 8, 5);
    ctx.closePath(); ctx.fill();
    // Root cuff and a small maker's logo disc on each blade.
    ctx.fillStyle = 'rgba(20,30,42,0.85)';
    ctx.beginPath(); ctx.ellipse(side * 16, 0, 9, 5.5, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,210,62,0.9)';
    ctx.beginPath(); ctx.arc(side * 58, -1, 3.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(20,30,42,0.9)';
    ctx.beginPath(); ctx.arc(side * 58, -1, 1.6, 0, 6.29); ctx.fill();
  }
  ctx.restore();
  // Spinner cone with a highlight and backplate.
  ctx.fillStyle = '#22303e';
  ctx.beginPath(); ctx.ellipse(0, -124, 16, 10, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(200,215,228,0.8)';
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * 6.283;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 12, -124 + Math.sin(a) * 6.5, 1.3, 0, 6.29);
    ctx.fill();
  }
  const spinner = ctx.createRadialGradient(-4, -133, 2, 0, -127, 13);
  spinner.addColorStop(0, '#ffe2d2'); spinner.addColorStop(0.45, COLOURS.accent);
  spinner.addColorStop(1, '#8f2f14');
  ctx.fillStyle = spinner;
  ctx.beginPath();
  ctx.moveTo(-10, -120);
  ctx.quadraticCurveTo(-9, -136, 0, -140);
  ctx.quadraticCurveTo(9, -136, 10, -120);
  ctx.quadraticCurveTo(0, -115, -10, -120);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-3.5, -132, 2.6, 5, 0.3, 0, 6.29); ctx.fill();
  // Cowl fastener row, air intake scoop and blade cuffs with logos.
  ctx.fillStyle = 'rgba(40,60,80,0.55)';
  for (let i = 0; i < 7; i++) {
    const t = i / 6 - 0.5;
    ctx.beginPath();
    ctx.arc(t * 52, -108 + Math.abs(t) * 14, 1.5, 0, 6.29);
    ctx.fill();
  }
  ctx.fillStyle = '#2c3e4f';
  ctx.beginPath(); ctx.ellipse(0, -106, 9, 5, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#101c28';
  ctx.beginPath(); ctx.ellipse(0, -106, 6, 3.2, 0, 0, 6.29); ctx.fill();

  // Exhaust pipes curling from the cowl, heat tint and wisps when the
  // throttle is open.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#5a4a42'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * 30, -84);
    ctx.quadraticCurveTo(side * 42, -70, side * 40, -54);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150,110,90,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 31, -82);
    ctx.quadraticCurveTo(side * 41, -70, side * 39, -56);
    ctx.stroke();
  }
  if (plane.throttle > 0.5 && plane.fuel > 0) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const t = (time * 2.2 + i / 3 + (side > 0 ? 0.17 : 0)) % 1;
        ctx.fillStyle = `rgba(240,244,248,${0.32 * (1 - t)})`;
        ctx.beginPath();
        ctx.arc(side * (40 + t * 10), -48 + t * 74, 4 + t * 12, 0, 6.29);
        ctx.fill();
      }
    }
  }
  // Final lighting pass: warm rim light on the sun side (right),
  // ambient occlusion where fuselage meets wing, and a specular
  // sweep across the centre section so the airframe feels rounded.
  ctx.strokeStyle = 'rgba(255,214,150,0.75)'; ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(96, -32);
  ctx.quadraticCurveTo(190, -14, 258, 8);
  ctx.stroke();
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(34, -96);
  ctx.quadraticCurveTo(43, -20, 34, 62);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(36, 80); ctx.lineTo(112, 100); ctx.stroke();
  ctx.fillStyle = 'rgba(40,60,80,0.20)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 52, 2, 16, 40, side * 0.1, 0, 6.29);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(-70, -30); ctx.lineTo(30, -30);
  ctx.lineTo(-30, 32); ctx.lineTo(-96, 28);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.moveTo(60, -30); ctx.lineTo(110, -26);
  ctx.lineTo(60, 32); ctx.lineTo(20, 32);
  ctx.closePath(); ctx.fill();
  // Soft shadow the tailplane throws on the rear fuselage.
  ctx.fillStyle = 'rgba(40,60,80,0.18)';
  ctx.beginPath(); ctx.ellipse(0, 92, 26, 10, 0, 0, 6.29); ctx.fill();
  ctx.restore();
}

// Cockpit view (C key): nose, coaming and a lit instrument panel with
// round dials, so the second camera still shows a flown aircraft.
function drawCockpit(ctx, state) {
  const { plane, world } = state;
  const w = VIEW.width, h = VIEW.height;
  ctx.fillStyle = '#22303e';
  ctx.beginPath();
  ctx.moveTo(0, h); ctx.lineTo(0, h - 150);
  ctx.quadraticCurveTo(w * 0.3, h - 215, w / 2, h - 205);
  ctx.quadraticCurveTo(w * 0.7, h - 215, w, h - 150);
  ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  // Nose and prop arc ahead.
  ctx.fillStyle = COLOURS.hull;
  ctx.beginPath(); ctx.ellipse(w / 2, h - 205, 120, 42, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = COLOURS.accent;
  ctx.fillRect(w / 2 - 12, h - 247, 24, 44);
  ctx.strokeStyle = 'rgba(30,40,52,0.4)'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.ellipse(w / 2, h - 238, 210, 30, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  // Windscreen pillars.
  ctx.strokeStyle = '#18242f'; ctx.lineWidth = 20;
  ctx.beginPath();
  ctx.moveTo(70, h - 140); ctx.lineTo(300, 60);
  ctx.moveTo(w - 70, h - 140); ctx.lineTo(w - 300, 60);
  ctx.stroke();
  // Round dials: rev counter, oil, amps — lit amber.
  const dials = [
    [w / 2 - 330, h - 92, 'RPM', plane.throttle],
    [w / 2 + 330, h - 92, 'FUEL', plane.fuel / 100],
    [w / 2 - 210, h - 78, 'OIL', 0.72],
    [w / 2 + 210, h - 78, 'AMPS', 0.58],
  ];
  for (const [x, y, label, frac] of dials) {
    ctx.fillStyle = '#0d1a26';
    ctx.beginPath(); ctx.arc(x, y, 44, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#c8a24a'; ctx.lineWidth = 3; ctx.stroke();
    const a = Math.PI * 0.75 + frac * Math.PI * 1.5;
    ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * 34, y + Math.sin(a) * 34); ctx.stroke();
    ctx.fillStyle = '#e8dcc0'; ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.fillText(label, x, y + 30);
  }
  // GPS moving-map in the centre stack: valley, rings, runway, aircraft.
  const gx = w / 2 - 86, gy = h - 168, gw = 172, gh = 132;
  ctx.fillStyle = '#0a141f';
  ctx.beginPath(); ctx.roundRect(gx - 8, gy - 8, gw + 16, gh + 16, 12); ctx.fill();
  ctx.strokeStyle = '#c8a24a'; ctx.lineWidth = 2; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(gx, gy, gw, gh, 8); ctx.clip();
  ctx.fillStyle = '#17351f'; ctx.fillRect(gx, gy, gw, gh);
  ctx.strokeStyle = 'rgba(120,220,150,0.35)'; ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(gx + gw * i / 4, gy); ctx.lineTo(gx + gw * i / 4, gy + gh); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(gx, gy + gh * i / 4); ctx.lineTo(gx + gw, gy + gh * i / 4); ctx.stroke();
  }
  const mpx = (wx) => gx + gw / 2 + clamp(wx / 3200, -1, 1) * gw * 0.42;
  const mpy = (wz) => gy + gh - clamp(wz / 15000, 0, 1) * (gh - 10) - 5;
  ctx.strokeStyle = '#57b6e8'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let z = 0; z <= 15000; z += 900) {
    const rx = mpx(-1500 + Math.sin(z / 2100) * 520 - Math.max(0, z - 11800) * 0.22);
    if (z === 0) ctx.moveTo(rx, mpy(z)); else ctx.lineTo(rx, mpy(z));
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,190,80,0.9)'; ctx.lineWidth = 1.6; ctx.setLineDash([4, 3]);
  ctx.beginPath(); ctx.moveTo(mpx(0), mpy(0));
  if (world) {
    for (const r of world.rings) ctx.lineTo(mpx(r.x), mpy(r.z));
    ctx.lineTo(mpx(world.runway.x ?? 0), mpy(world.runway.z));
  }
  ctx.stroke(); ctx.setLineDash([]);
  if (world) {
    for (const r of world.rings) {
      ctx.strokeStyle = r.state === 'threaded' ? '#57d977' : '#ffd23e'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(mpx(r.x), mpy(r.z), 3.6, 0, 6.29); ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(mpx(world.runway.x ?? 0) - 2, mpy(world.runway.z) - 7, 4, 11);
  }
  ctx.save(); ctx.translate(mpx(plane.x), mpy(plane.z));
  ctx.rotate((plane.heading - 90) * Math.PI / 180);
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-6, -4.5); ctx.lineTo(-3, 0); ctx.lineTo(-6, 4.5);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#9fe8a8'; ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.fillText('GPS · VALLEY', gx + 7, gy + 15);
  ctx.restore();
  // Annunciator strip: real warnings, lit only when true.
  const lamps = [
    ['STALL', plane.stalled, '#ff5a4e'],
    [state.bingo ? 'BINGO' : 'LOW FUEL', state.bingo || plane.fuel < 18,
      state.bingo ? '#ff5a4e' : '#ffcf3f'],
    ['ENG TEMP', (plane.engineTemp ?? 0) > 112, '#ff8a3d'],
    ['PAPI', plane.y < 900, '#ffd23e'],
  ];
  lamps.forEach(([label, on, colour], i) => {
    const lx = w / 2 - 330 + i * 92, ly = h - 188;
    ctx.fillStyle = on ? colour : 'rgba(30,44,58,0.9)';
    ctx.beginPath(); ctx.roundRect(lx, ly, 82, 24, 6); ctx.fill();
    ctx.fillStyle = on ? '#14202e' : 'rgba(200,220,238,0.45)';
    ctx.font = '800 12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(label, lx + 41, ly + 16);
  });
  // Throttle quadrant + yoke, moving with the real controls.
  const qx = w - 128, qy = h - 196;
  ctx.fillStyle = '#16222e';
  ctx.beginPath(); ctx.roundRect(qx, qy, 84, 150, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(200,220,238,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.strokeStyle = '#8fa8ba'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(qx + 42, qy + 24); ctx.lineTo(qx + 42, qy + 118); ctx.stroke();
  const leverY = qy + 118 - plane.throttle * 94;
  ctx.fillStyle = '#e4572e';
  ctx.beginPath(); ctx.arc(qx + 42, leverY, 15, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.fillText('THR', qx + 42, qy + 142);
  ctx.save();
  ctx.translate(w / 2, h - 6);
  ctx.rotate(plane.bank * Math.PI / 180 * 0.7);
  ctx.strokeStyle = '#101a24'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-118, -34); ctx.quadraticCurveTo(-60, -62, 0, -58);
  ctx.quadraticCurveTo(60, -62, 118, -34);
  ctx.stroke();
  ctx.fillStyle = '#1c2c3c';
  ctx.beginPath(); ctx.arc(0, -56, 21, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffd23e'; ctx.font = '900 13px system-ui, sans-serif';
  ctx.fillText('SS', 0, -51);
  ctx.restore();
}

// ------------------------------------------------------------------
// Atmosphere overlay (catalog weather, drawn last): rain slanted by
// the crosswind, lightning cells, emissive airfield lights, wildfire
// smoke columns and a dark storm deck. Pure overlay — it reads the
// same projection as everything else and touches no terrain maths,
// so the low-altitude / river / parallax fixes cannot regress here.
function glowDot(ctx, x, y, r, colour) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
  g.addColorStop(0, colour);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r * 4, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#fffbe8';
  ctx.beginPath(); ctx.arc(x, y, Math.max(1.2, r * 0.55), 0, 6.29); ctx.fill();
  ctx.restore();
}

function drawStripLights(ctx, plane, strip, colour, count = 9) {
  for (let i = 0; i <= count; i++) {
    const z = strip.z + (strip.length * i) / count;
    for (const side of [-1, 1]) {
      const p = project(plane, z, strip.x + side * strip.width / 2, 6);
      if (!p || p.x < -40 || p.x > VIEW.width + 40 || p.y > VIEW.height) continue;
      glowDot(ctx, p.x, p.y, clamp(900 / p.dzFt, 1.4, 5), colour);
    }
  }
  // Threshold greens + PAPI pair (two red, two white) at the near end.
  const th = project(plane, strip.z, strip.x, 6);
  if (th && th.x > -60 && th.x < VIEW.width + 60) {
    glowDot(ctx, th.x - 14, th.y, 3.4, 'rgba(60,255,140,0.85)');
    glowDot(ctx, th.x + 14, th.y, 3.4, 'rgba(60,255,140,0.85)');
    const papi = ['rgba(255,70,60,0.9)', 'rgba(255,70,60,0.9)',
      'rgba(255,250,230,0.9)', 'rgba(255,250,230,0.9)'];
    papi.forEach((c, i) => glowDot(ctx, th.x - 52 + i * 13, th.y - 4, 2.6, c));
  }
}

// The alternate strip itself: a plain projected quad with edge lights,
// drawn in world space so the divert target is a place, not a marker.
function drawAlternateStrip(ctx, state) {
  const { plane, world } = state;
  const strip = world?.alternate;
  if (!strip) return;
  const corners = [
    projectGround(plane, strip.z, strip.x - strip.width / 2),
    projectGround(plane, strip.z, strip.x + strip.width / 2),
    projectGround(plane, strip.z + strip.length, strip.x + strip.width / 2),
    projectGround(plane, strip.z + strip.length, strip.x - strip.width / 2),
  ];
  if (corners.some((p) => !p)) return;
  ctx.save();
  ctx.fillStyle = 'rgba(52,56,60,0.92)';
  ctx.beginPath();
  corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,240,200,0.75)'; ctx.lineWidth = 1.6;
  ctx.setLineDash([7, 6]);
  const a = projectGround(plane, strip.z, strip.x);
  const b = projectGround(plane, strip.z + strip.length, strip.x);
  if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  ctx.setLineDash([]);
  ctx.restore();
}

function drawAtmosphere(ctx, state) {
  const { plane, world, time } = state;
  const wx = weatherById(state.mission?.weather ?? state.light ?? 'morning');
  const light = state.light ?? wx.sky;
  const dark = light === 'storm' || light === 'night' || light === 'dusk';
  ctx.save();

  // Storm deck: a bruised cloud ceiling pressing on the horizon.
  if (light === 'storm' || light === 'night') {
    const deck = ctx.createLinearGradient(0, 0, 0, VIEW.height * 0.42);
    deck.addColorStop(0, light === 'night' ? 'rgba(2,4,14,0.85)' : 'rgba(18,28,42,0.78)');
    deck.addColorStop(1, 'rgba(20,30,46,0)');
    ctx.fillStyle = deck;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height * 0.42);
    for (let i = 0; i < 9; i++) {
      const cx = ((i * 271 + Math.sin(time * 0.05 + i) * 22) % (VIEW.width + 260)) - 130;
      const cy = 26 + hash01(i * 7.3) * 92;
      const r = 130 + hash01(i * 3.1) * 150;
      const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, r);
      g.addColorStop(0, light === 'night' ? 'rgba(10,16,34,0.55)' : 'rgba(30,42,60,0.5)');
      g.addColorStop(1, 'rgba(20,30,46,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.36, 0, 0, 6.29); ctx.fill();
    }
  }
  if (light === 'night') {
    // Stars through breaks in the deck + a cold moon.
    ctx.fillStyle = 'rgba(230,240,255,0.8)';
    for (let i = 0; i < 70; i++) {
      const sx = hash01(i * 13.7) * VIEW.width;
      const sy = hash01(i * 5.9) * VIEW.height * 0.34;
      ctx.globalAlpha = 0.25 + hash01(i * 2.3) * 0.6;
      ctx.fillRect(sx, sy, 1.7, 1.7);
    }
    ctx.globalAlpha = 1;
    glowDot(ctx, VIEW.width * 0.82, 74, 13, 'rgba(190,214,255,0.75)');
  }

  // Wildfire: orange cores and wind-bent smoke columns at the seeded
  // fire points, projected like any other world object.
  if (world?.firePoints?.length && (light === 'smoke' || state.mission?.type === 'fire')) {
    for (const fire of world.firePoints) {
      const p = project(plane, fire.z, fire.x, 40);
      if (!p || p.x < -160 || p.x > VIEW.width + 160) continue;
      const s = clamp(5200 / p.dzFt, 0.25, 2.4) * fire.scale;
      glowDot(ctx, p.x, p.y, 10 * s, 'rgba(255,110,30,0.8)');
      glowDot(ctx, p.x + 12 * s, p.y - 4 * s, 6 * s, 'rgba(255,170,60,0.85)');
      for (let k = 0; k < 6; k++) {
        const t = k / 5;
        const sx = p.x + t * (46 + (state.mission?.wind ?? 0) * 4) * s
          + Math.sin(time * 0.7 + fire.seed + k) * 5 * s;
        const sy = p.y - (26 + t * 150) * s;
        const r = (17 + t * 44) * s;
        const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
        g.addColorStop(0, `rgba(38,28,24,${0.42 - t * 0.2})`);
        g.addColorStop(1, 'rgba(38,28,24,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.72, 0.25, 0, 6.29); ctx.fill();
      }
    }
  }

  // Emissive airfield lights take over as the light fails.
  if (dark || light === 'smoke') {
    if (world?.runway) drawStripLights(ctx, plane, world.runway, 'rgba(255,196,90,0.8)');
    if (world?.alternate) drawStripLights(ctx, plane, world.alternate, 'rgba(120,220,255,0.8)', 6);
  }

  // Lightning: cells flash on a seeded rhythm; a posed or triggered
  // flash (state.lightningFlash) forces the bolt for the frame.
  const boltCycle = Math.sin(time * 0.9) * Math.sin(time * 0.37 + 2.1);
  const flashing = (state.lightningFlash ?? 0) > 0
    || (wx.lightning > 0 && boltCycle > 0.965);
  if (wx.lightning > 0 && flashing) {
    ctx.fillStyle = 'rgba(210,226,255,0.20)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height * 0.6);
    const bx = VIEW.width * (0.24 + hash01(Math.floor(time * 2) * 3.7) * 0.52);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(240,248,255,0.95)';
    ctx.lineWidth = 3; ctx.lineJoin = 'round';
    ctx.beginPath();
    let px = bx, py = 30;
    ctx.moveTo(px, py);
    for (let i = 0; i < 7; i++) {
      px += (hash01(i * 9.1 + Math.floor(time * 2)) - 0.5) * 74;
      py += 38 + hash01(i * 4.3) * 30;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(170,200,255,0.45)'; ctx.lineWidth = 8;
    ctx.stroke();
    ctx.restore();
  }

  // Rain: streaks slanted by the crosswind, plus droplets crawling
  // the windscreen in cockpit view.
  if (wx.rain > 0) {
    const slant = clamp((state.mission?.wind ?? 0) * 0.55, -14, 14);
    ctx.strokeStyle = `rgba(205,225,245,${0.34 * wx.rain})`;
    ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    ctx.beginPath();
    const drops = Math.round(150 * wx.rain);
    for (let i = 0; i < drops; i++) {
      const seed = i * 17.77;
      const rx = (hash01(seed) * (VIEW.width + 240)
        + time * slant * 26) % (VIEW.width + 240) - 120;
      const ry = (hash01(seed + 1) * VIEW.height + time * 620) % VIEW.height;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - slant, ry + 21);
    }
    ctx.stroke();
    if (state.camera === 'cockpit') {
      ctx.fillStyle = 'rgba(215,235,250,0.5)';
      for (let i = 0; i < 46; i++) {
        const dx = hash01(i * 6.1) * VIEW.width;
        const dy = (hash01(i * 8.4) * VIEW.height * 0.62
          + time * (14 + hash01(i) * 30)) % (VIEW.height * 0.66);
        ctx.beginPath();
        ctx.ellipse(dx, dy, 2.1, 3.4, slant * 0.02, 0, 6.29);
        ctx.fill();
      }
    }
  }

  // Smoke haze band: visibility dies toward the horizon.
  if (light === 'smoke') {
    const hz = ctx.createLinearGradient(0, VIEW.height * 0.2, 0, VIEW.height * 0.72);
    hz.addColorStop(0, 'rgba(190,110,55,0.10)');
    hz.addColorStop(0.6, 'rgba(160,84,38,0.26)');
    hz.addColorStop(1, 'rgba(120,60,28,0.05)');
    ctx.fillStyle = hz;
    ctx.fillRect(0, VIEW.height * 0.2, VIEW.width, VIEW.height * 0.52);
  }
  ctx.restore();
}
