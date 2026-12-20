// Instruments, lit and legible: airspeed and altitude tapes either side
// of the aircraft, a heading compass across the top, an artificial
// horizon with bank marks, throttle/fuel/hull gauges, and the mission
// strip that always answers "what next, how far, how am I doing".

import { VIEW, COLOURS, COURSE } from './config.js';
import { clamp, wrapDegrees } from './random.js';
import { nextRing } from './world.js';

const FONT = 'system-ui, "Segoe UI", sans-serif';

export function drawHud(ctx, state) {
  const { plane, world, mission, score, ringsThreaded, time } = state;
  drawFlightData(ctx, state);
  drawChart(ctx, state);
  drawCompass(ctx, plane, world);
  drawTape(ctx, 58, plane.speed, 'KT', 10, plane.speed < 62 ? COLOURS.danger : COLOURS.ink);
  drawTape(ctx, VIEW.width - 58, plane.y, 'FT', 100, plane.y < 420 ? COLOURS.warn : COLOURS.ink);
  if (state.camera !== 'cockpit') {
    drawHorizon(ctx, plane);
    drawGauges(ctx, plane);
    drawMissionStrip(ctx, state);
  }
  drawWarnings(ctx, state);
  drawDecisionBanner(ctx, state);
  if (state.message && time < state.messageUntil) {
    ctx.font = `800 34px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,22,36,0.55)';
    const w = ctx.measureText(state.message).width + 44;
    ctx.beginPath(); ctx.roundRect(VIEW.width / 2 - w / 2, 118, w, 52, 12); ctx.fill();
    ctx.fillStyle = COLOURS.ringNext;
    ctx.fillText(state.message, VIEW.width / 2, 154);
  }
  void mission; void score; void ringsThreaded;
}

function panel(ctx, x, y, w, h, r = 12) {
  // Glass panel: soft shadow, vertical sheen, lit top edge.
  ctx.fillStyle = 'rgba(4,10,18,0.35)';
  ctx.beginPath(); ctx.roundRect(x, y + 4, w, h, r); ctx.fill();
  const sheen = ctx.createLinearGradient(x, y, x, y + h);
  sheen.addColorStop(0, 'rgba(24,48,72,0.78)');
  sheen.addColorStop(0.5, COLOURS.panel);
  sheen.addColorStop(1, 'rgba(6,16,28,0.78)');
  ctx.fillStyle = sheen;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(160,200,230,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.strokeStyle = 'rgba(220,240,255,0.35)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + r, y + 1); ctx.lineTo(x + w - r, y + 1); ctx.stroke();
}

function drawCompass(ctx, plane, world) {
  const w = 460, x = VIEW.width / 2 - w / 2, y = 16;
  panel(ctx, x, y, w, 46);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, 46, 12); ctx.clip();
  ctx.font = `700 17px ${FONT}`; ctx.textAlign = 'center';
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -70; d <= 70; d += 5) {
    const heading = wrapDegrees(Math.round((plane.heading + d) / 5) * 5);
    const px = VIEW.width / 2 + d * 3.1;
    const major = heading % 45 === 0;
    ctx.strokeStyle = major ? COLOURS.ink : 'rgba(200,220,238,0.55)';
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(px, y + 30); ctx.lineTo(px, y + (major ? 18 : 24)); ctx.stroke();
    if (major) {
      ctx.fillStyle = heading === 90 ? COLOURS.ringNext : COLOURS.ink;
      ctx.fillText(names[heading], px, y + 16);
    }
  }
  // Bug for the next ring (or the runway), so navigation is a glance.
  const target = nextRing(world) ?? world.runway;
  const dz = (target.z - plane.z) * 3.28, dx = target.x - plane.x;
  const bearing = wrapDegrees(90 + Math.atan2(dx, Math.max(dz, 1)) * 180 / Math.PI);
  let rel = bearing - plane.heading;
  if (rel > 180) rel -= 360; if (rel < -180) rel += 360;
  const bugX = VIEW.width / 2 + clamp(rel, -72, 72) * 3.1;
  ctx.fillStyle = COLOURS.ringNext;
  ctx.beginPath();
  ctx.moveTo(bugX, y + 34); ctx.lineTo(bugX - 7, y + 45); ctx.lineTo(bugX + 7, y + 45);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = COLOURS.ringNext;
  ctx.beginPath();
  ctx.moveTo(VIEW.width / 2, y + 46); ctx.lineTo(VIEW.width / 2 - 8, y + 58);
  ctx.lineTo(VIEW.width / 2 + 8, y + 58);
  ctx.closePath(); ctx.fill();
  ctx.font = `800 19px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillStyle = COLOURS.ink;
  ctx.fillText(`${String(Math.round(plane.heading)).padStart(3, '0')}°`, VIEW.width / 2, y + 82);
}

function drawTape(ctx, cx, value, unit, step, colour) {
  const w = 92, h = 268, x = cx - w / 2, y = 228;
  panel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.clip();
  ctx.font = `600 15px ${FONT}`; ctx.textAlign = 'center';
  const span = step * 7;
  for (let v = Math.floor((value - span) / step) * step; v <= value + span; v += step) {
    if (v < 0) continue;
    const py = y + h / 2 - (v - value) / step * 24;
    ctx.strokeStyle = 'rgba(200,220,238,0.6)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(cx - 34, py); ctx.lineTo(cx - 20, py); ctx.stroke();
    ctx.fillStyle = COLOURS.dim;
    ctx.fillText(String(v), cx + 12, py + 5);
  }
  ctx.restore();
  // The readout box rides the middle of the tape.
  ctx.fillStyle = '#0d1d2e';
  ctx.beginPath(); ctx.roundRect(x + 6, y + h / 2 - 24, w - 12, 48, 9); ctx.fill();
  ctx.strokeStyle = colour; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = colour;
  ctx.font = `800 27px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(value)), cx, y + h / 2 + 4);
  ctx.font = `700 12px ${FONT}`; ctx.fillStyle = COLOURS.dim;
  ctx.fillText(unit, cx, y + h / 2 + 19);
}

function drawHorizon(ctx, plane) {
  const cx = VIEW.width / 2, cy = VIEW.height - 104, r = 58;
  panel(ctx, cx - r - 14, cy - r - 14, (r + 14) * 2, (r + 14) * 2, 18);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.29); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.bank * Math.PI / 180);
  const pitchPx = plane.pitch * 2.1;
  ctx.fillStyle = '#3f83b8'; ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6f3f'; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.6;
  for (const p of [-20, -10, 10, 20]) {
    const w = p % 20 === 0 ? 30 : 18;
    ctx.beginPath();
    ctx.moveTo(-w, pitchPx - p * 2.1); ctx.lineTo(w, pitchPx - p * 2.1);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bank pointer.
  ctx.strokeStyle = COLOURS.ringNext; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 38, cy); ctx.lineTo(cx - 12, cy); ctx.lineTo(cx - 12, cy + 9);
  ctx.moveTo(cx + 38, cy); ctx.lineTo(cx + 12, cy); ctx.lineTo(cx + 12, cy + 9);
  ctx.stroke();
  ctx.fillStyle = COLOURS.ringNext;
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, 6.29); ctx.fill();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.bank * Math.PI / 180);
  ctx.beginPath();
  ctx.moveTo(0, -r + 3); ctx.lineTo(-7, -r + 16); ctx.lineTo(7, -r + 16);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = `700 13px ${FONT}`; ctx.textAlign = 'center'; ctx.fillStyle = COLOURS.dim;
  ctx.fillText('ATTITUDE', cx, cy + r + 26);
}

function gauge(ctx, x, y, w, label, fraction, colour, text) {
  ctx.font = `700 13px ${FONT}`; ctx.textAlign = 'left'; ctx.fillStyle = COLOURS.dim;
  ctx.fillText(label, x, y - 6);
  ctx.textAlign = 'right'; ctx.fillStyle = COLOURS.ink;
  ctx.fillText(text, x + w, y - 6);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 13, 6); ctx.fill();
  const fillW = Math.max(8, w * clamp(fraction, 0, 1));
  const grad = ctx.createLinearGradient(x, y, x + fillW, y);
  grad.addColorStop(0, colour); grad.addColorStop(1, colour);
  ctx.fillStyle = grad;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, fillW, 13, 6); ctx.clip();
  ctx.fillRect(x, y, fillW, 13);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(x, y, fillW, 5);
  ctx.restore();
  // Quarter ticks over the track.
  ctx.strokeStyle = 'rgba(10,22,36,0.55)'; ctx.lineWidth = 1.4;
  for (const t of [0.25, 0.5, 0.75]) {
    ctx.beginPath();
    ctx.moveTo(x + w * t, y + 1); ctx.lineTo(x + w * t, y + 12); ctx.stroke();
  }
}

function drawGauges(ctx, plane) {
  const x = 34, w = 218;
  panel(ctx, x - 14, VIEW.height - 232, w + 28, 204, 16);
  gauge(ctx, x, VIEW.height - 196, w, 'THROTTLE', plane.throttle,
    COLOURS.ringNext, `${Math.round(plane.throttle * 100)}%`);
  gauge(ctx, x, VIEW.height - 154, w, 'FUEL', plane.fuel / (plane.maxFuel ?? 100),
    plane.fuel < 18 ? COLOURS.danger : '#57d977',
    `${Math.round(plane.fuel)}/${plane.maxFuel ?? 100}`);
  gauge(ctx, x, VIEW.height - 112, w, 'HULL', plane.hull / (plane.maxHull ?? 100),
    plane.hull < 35 ? COLOURS.danger : '#6fc3df', `${Math.round(plane.hull)}`);
  const temp = plane.engineTemp ?? 74;
  gauge(ctx, x, VIEW.height - 70, w, 'ENG TEMP', clamp((temp - 40) / 100, 0, 1),
    temp > 112 ? COLOURS.danger : temp > 100 ? '#ff8a3d' : '#ffd23e',
    `${Math.round(temp)}°C`);
  ctx.font = `700 12px ${FONT}`; ctx.textAlign = 'left'; ctx.fillStyle = COLOURS.dim;
  ctx.fillText(`${plane.spec?.name ?? ''} · ${plane.grossKg ?? ''} kg · stall ${Math.round(plane.stallKt ?? 58)} kt`,
    x, VIEW.height - 38);
}

// The decision the whole sortie bends toward: when fuel no longer
// covers the primary plus reserve, say so in one banner with both
// options priced — push home, or divert to the alternate (key V).
function drawDecisionBanner(ctx, state) {
  if (!state.bingo && !state.divert) return;
  const { plane, world, mission } = state;
  const alt = world?.alternate;
  const altDist = alt ? Math.hypot((alt.z - plane.z), (alt.x - plane.x) / 3.28) : 0;
  const text = state.divert
    ? `DIVERTING — ${alt?.name ?? 'alternate'} ${(altDist / 1000).toFixed(1)} km · land slow, wings level`
    : `⚠ BINGO FUEL — PUSH ${mission.primaryName?.split('·')[0] ?? 'RWY 09'} (need ${Math.ceil(state.fuelToPrimary ?? 0)})  |  [V] DIVERT ${alt?.name ?? ''} ${(altDist / 1000).toFixed(1)} km (65% pay)`;
  ctx.font = `800 19px ${FONT}`; ctx.textAlign = 'center';
  const w = Math.min(VIEW.width - 40, ctx.measureText(text).width + 44);
  const y = 238;
  ctx.fillStyle = state.divert ? 'rgba(8,44,52,0.88)' : 'rgba(74,16,8,0.88)';
  ctx.beginPath(); ctx.roundRect(VIEW.width / 2 - w / 2, y, w, 40, 10); ctx.fill();
  ctx.strokeStyle = state.divert ? '#57d9e8' : '#ff8a3d'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = state.divert ? '#bdf3fa' : '#ffd9a8';
  ctx.fillText(text, VIEW.width / 2, y + 27);
}

function drawMissionStrip(ctx, state) {
  const { plane, world, mission, score, ringsThreaded, elapsed } = state;
  const w = 330, x = VIEW.width - w - 20, y = VIEW.height - 196;
  panel(ctx, x, y, w, 168, 16);
  ctx.textAlign = 'left';
  ctx.font = `800 19px ${FONT}`; ctx.fillStyle = COLOURS.ink;
  ctx.fillText(mission.name.toUpperCase(), x + 18, y + 34);
  ctx.font = `700 15px ${FONT}`; ctx.fillStyle = COLOURS.dim;
  const ring = nextRing(world);
  const targetText = ring
    ? `Next ring ${Math.max(0, Math.round(ring.z - plane.z))} m`
    : `Runway ${Math.max(0, Math.round(world.runway.z - plane.z))} m — land her`;
  ctx.fillText(targetText, x + 18, y + 62);
  ctx.fillText(`Rings ${ringsThreaded}/${world.rings.length}`, x + 18, y + 90);
  ctx.fillText(`Time ${formatTime(elapsed)}`, x + 170, y + 90);
  ctx.font = `800 30px ${FONT}`; ctx.fillStyle = COLOURS.ringNext;
  ctx.fillText(`${score}`, x + 18, y + 134);
  ctx.font = `700 13px ${FONT}`; ctx.fillStyle = COLOURS.dim;
  ctx.fillText('SCORE', x + 18, y + 154);
  // Course progress: a line, the rings as ticks, the aircraft as a dot.
  const barX = x + 150, barW = w - 170, barY = y + 126;
  ctx.strokeStyle = 'rgba(200,220,238,0.5)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(barX, barY); ctx.lineTo(barX + barW, barY); ctx.stroke();
  for (const r of world.rings) {
    const px = barX + clamp(r.z / COURSE.length, 0, 1) * barW;
    ctx.fillStyle = r.state === 'threaded' ? '#57d977' : r.state === 'missed' ? '#7d8b96' : COLOURS.ring;
    ctx.beginPath(); ctx.arc(px, barY, 4, 0, 6.29); ctx.fill();
  }
  const planePx = barX + clamp(plane.z / COURSE.length, 0, 1) * barW;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(planePx, barY, 6, 0, 6.29); ctx.fill();
  ctx.fillStyle = COLOURS.dim; ctx.font = `700 11px ${FONT}`;
  ctx.fillText('COURSE', barX, barY + 26);
  ctx.textAlign = 'right'; ctx.fillText('RWY', barX + barW, barY + 26);
}

function drawWarnings(ctx, { plane, mission, time, bingo }) {
  const warnings = [];
  if (plane.stalled) warnings.push([`STALL ${Math.round(plane.stallKt ?? 58)} KT — nose down, add power`, COLOURS.danger]);
  else if (plane.speed < (plane.stallKt ?? 58) + 10) warnings.push(['LOW SPEED', COLOURS.warn]);
  if (plane.fuel <= 0) warnings.push(['ENGINE OUT — glide to a strip', COLOURS.danger]);
  else if (!bingo && plane.fuel < 15) warnings.push(['LOW FUEL', COLOURS.warn]);
  // Bingo itself is priced in the decision banner, not repeated here.
  if ((plane.engineTemp ?? 0) > 112) warnings.push(['ENG TEMP — throttle back', '#ff8a3d']);
  if (mission.altitudeCap && plane.y > mission.altitudeCap) {
    warnings.push([`ABOVE ${mission.altitudeCap} FT — rings score half`, COLOURS.warn]);
  }
  if (plane.y < 300 && plane.verticalSpeed < -9) warnings.push(['SINK RATE', COLOURS.danger]);
  warnings.forEach(([text, colour], i) => {
    if (Math.sin(time * 6) < -0.55 && colour === COLOURS.danger) return;
    ctx.font = `800 20px ${FONT}`; ctx.textAlign = 'center';
    const w = ctx.measureText(text).width + 36;
    const y = 196 + i * 42;
    ctx.fillStyle = 'rgba(40,8,6,0.62)';
    ctx.beginPath(); ctx.roundRect(VIEW.width / 2 - w / 2, y, w, 34, 9); ctx.fill();
    ctx.fillStyle = colour;
    ctx.fillText(text, VIEW.width / 2, y + 24);
  });
}

// Flight-data / event-log panel (top-left): the numbers a pilot scans
// between rings — wind, vertical speed, target bearing and ETA — plus
// the last events of the sortie, so the flight reads as a logged system.
function drawFlightData(ctx, state) {
  const { plane, world, mission, elapsed } = state;
  const x = 16, y = 14, w = 272, h = 196;
  panel(ctx, x, y, w, h, 14);
  ctx.textAlign = 'left';
  ctx.font = `800 15px ${FONT}`; ctx.fillStyle = COLOURS.ringNext;
  ctx.fillText('FLIGHT DATA · SS-20', x + 14, y + 26);
  ctx.font = `700 12px ${FONT}`; ctx.fillStyle = COLOURS.dim;
  ctx.textAlign = 'right';
  ctx.fillText((state.light ?? 'morning').toUpperCase(), x + w - 14, y + 26);
  ctx.textAlign = 'left';
  const ring = nextRing(world);
  const target = ring ?? world.runway;
  const distM = Math.max(0, target.z - plane.z);
  const eta = plane.speed > 20 ? distM / (plane.speed * 0.514) : 0;
  const wind = mission.wind ?? 0;
  const rows = [
    ['WIND', `${wind >= 0 ? '→' : '←'} ${Math.abs(Math.round(wind))} kt x · ${mission.headwind ?? 0} head`],
    ['V/S · G', `${plane.verticalSpeed >= 0 ? '+' : ''}${Math.round(plane.verticalSpeed * 60)} fpm · ${(plane.gLoad ?? 1).toFixed(1)}g`],
    ['TARGET', state.divert ? (world.alternate?.name ?? 'ALT') : ring ? `RING ${state.ringsThreaded + 1}` : 'RWY 09'],
    ['DIST / ETA', `${Math.round(distM)} m · ${Math.round(eta)} s`],
    ['WT / STALL', `${plane.grossKg ?? '—'} kg · ${Math.round(plane.stallKt ?? 58)} kt`],
    ['TEMP / BINGO', `${Math.round(plane.engineTemp ?? 74)}°C · need ${Math.ceil(state.fuelToPrimary ?? 0)}`],
  ];
  rows.forEach(([k, v], i) => {
    const ry = y + 50 + i * 19;
    ctx.font = `700 12.5px ${FONT}`; ctx.fillStyle = COLOURS.dim;
    ctx.fillText(k, x + 14, ry);
    ctx.font = `800 14px ${FONT}`; ctx.fillStyle = COLOURS.ink;
    ctx.textAlign = 'right'; ctx.fillText(v, x + w - 14, ry); ctx.textAlign = 'left';
  });
  // Event log: newest last, mono-ish rows with elapsed stamps.
  ctx.strokeStyle = 'rgba(160,200,230,0.25)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x + 14, y + 162); ctx.lineTo(x + w - 14, y + 162); ctx.stroke();
  const log = (state.log ?? []).slice(-1);
  ctx.font = `600 12.5px ${FONT}`;
  log.forEach((entry) => {
    ctx.fillStyle = '#9fe8a8';
    ctx.fillText(entry, x + 14, y + 180);
  });
  if (!log.length) {
    ctx.fillStyle = COLOURS.dim;
    ctx.fillText(`${formatTime(elapsed)} airborne — systems nominal`, x + 14, y + 180);
  }
}

// Course chart (top-right): valley, river, every ring, obstacles, the
// runway and the aircraft, north-up — a real chart of the real world
// state, so navigation and progress are visible at a glance.
function drawChart(ctx, state) {
  const { plane, world } = state;
  const w = 252, h = 196, x = VIEW.width - w - 16, y = 14;
  panel(ctx, x, y, w, h, 14);
  ctx.textAlign = 'left';
  ctx.font = `800 15px ${FONT}`; ctx.fillStyle = COLOURS.ringNext;
  ctx.fillText((state.mission?.regionName ?? 'VALLEY').toUpperCase(), x + 14, y + 26);
  ctx.font = `700 12px ${FONT}`; ctx.fillStyle = COLOURS.dim;
  ctx.textAlign = 'right'; ctx.fillText('N ↑ · 8 km', x + w - 14, y + 26);
  ctx.textAlign = 'left';
  const mx = x + 18, my = y + 40, mw = w - 36, mh = h - 62;
  // Chart paper: contour-ish bands and a graticule.
  ctx.save();
  ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, 8); ctx.clip();
  const paper = ctx.createLinearGradient(mx, my, mx + mw, my + mh);
  paper.addColorStop(0, '#dcebc8'); paper.addColorStop(0.55, '#c4dfae');
  paper.addColorStop(1, '#a9cf96');
  ctx.fillStyle = paper; ctx.fillRect(mx, my, mw, mh);
  ctx.strokeStyle = 'rgba(90,130,80,0.35)'; ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath(); ctx.moveTo(mx + mw * i / 6, my); ctx.lineTo(mx + mw * i / 6, my + mh); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mx, my + mh * i / 6); ctx.lineTo(mx + mw, my + mh * i / 6); ctx.stroke();
  }
  // Ridge shading either side of the valley.
  for (const side of [0, 1]) {
    const gx = side ? mx + mw * 0.8 : mx;
    const ridge = ctx.createLinearGradient(gx, my, gx + mw * 0.2, my);
    ridge.addColorStop(0, side ? 'rgba(90,110,130,0)' : 'rgba(90,110,130,0.55)');
    ridge.addColorStop(1, side ? 'rgba(90,110,130,0.55)' : 'rgba(90,110,130,0)');
    ctx.fillStyle = ridge; ctx.fillRect(gx, my, mw * 0.2, mh);
  }
  const px = (wx) => mx + mw / 2 + clamp(wx / 3200, -1, 1) * mw * 0.42;
  // Moving map: an 8 km window that follows the aircraft, so the chart
  // is always full of course instead of empty paper ahead.
  const z0 = clamp(plane.z - 1400, 0, COURSE.length - 8000);
  const py = (wz) => my + mh - clamp((wz - z0) / 8000, 0, 1) * (mh - 8) - 4;
  // River thread down the west side.
  ctx.strokeStyle = '#4d93c4'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let z = 0; z <= COURSE.length; z += 600) {
    const rx = px(-1500 + Math.sin(z / 2100) * 520 - Math.max(0, z - 11800) * 0.22);
    if (z === 0) ctx.moveTo(rx, py(z)); else ctx.lineTo(rx, py(z));
  }
  ctx.stroke();
  // Course line through the rings to the runway.
  ctx.strokeStyle = 'rgba(180,90,20,0.75)'; ctx.lineWidth = 1.8;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(px(0), py(0));
  for (const r of world.rings) ctx.lineTo(px(r.x), py(r.z));
  ctx.lineTo(px(world.runway.x ?? 0), py(world.runway.z));
  ctx.stroke();
  ctx.setLineDash([]);
  for (const o of world.obstacles) {
    ctx.fillStyle = o.kind === 'tower' ? '#c0392b' : '#8e44ad';
    ctx.beginPath(); ctx.arc(px(o.x), py(o.z), 2.6, 0, 6.29); ctx.fill();
  }
  for (const r of world.rings) {
    ctx.strokeStyle = r.state === 'threaded' ? '#2e9e4f'
      : r.state === 'missed' ? '#8a8a8a' : '#e08a00';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px(r.x), py(r.z), 4.4, 0, 6.29); ctx.stroke();
  }
  // Weather-radar returns (Doppler upgrade): green/yellow/red cells.
  if (plane.upgrades?.includes('wxRadar') || state.bingo) {
    for (const cell of world.wxCells ?? []) {
      const cx = px(cell.x), cy = py(cell.z);
      const r = clamp(cell.radiusM / 8000 * mh, 8, 30);
      const bands = [['rgba(60,200,90,0.4)', 1], ['rgba(245,200,50,0.5)', 0.66],
        ['rgba(230,60,45,0.6)', 0.36]];
      for (const [colour, f] of bands) {
        ctx.fillStyle = colour;
        ctx.beginPath(); ctx.arc(cx, cy, r * f * (0.7 + cell.intensity * 0.5), 0, 6.29); ctx.fill();
      }
    }
  }
  // Runway bar + alternate strip triangle with its divert leg.
  ctx.fillStyle = '#333a42';
  ctx.fillRect(px(world.runway.x ?? 0) - 3, py(world.runway.z) - 9, 6, 14);
  ctx.fillStyle = '#fff'; ctx.font = `800 10px ${FONT}`;
  ctx.fillText('09', px(world.runway.x ?? 0) + 6, py(world.runway.z) + 3);
  if (world.alternate) {
    const ax2 = px(world.alternate.x), ay2 = py(world.alternate.z);
    if (state.divert || state.bingo) {
      ctx.strokeStyle = 'rgba(20,140,170,0.9)'; ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(px(plane.x), py(plane.z));
      ctx.lineTo(ax2, ay2); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.fillStyle = '#0e7d99';
    ctx.beginPath();
    ctx.moveTo(ax2, ay2 - 7); ctx.lineTo(ax2 - 6, ay2 + 5); ctx.lineTo(ax2 + 6, ay2 + 5);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#084a5e'; ctx.font = `800 9.5px ${FONT}`;
    ctx.fillText('ALT', ax2 + 8, ay2 + 3);
  }
  // Aircraft: white dart with heading tick.
  const ax = px(plane.x), ay = py(plane.z);
  ctx.save(); ctx.translate(ax, ay);
  ctx.rotate((plane.heading - 90) * Math.PI / 180);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#b3541e'; ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(9, 0); ctx.lineTo(-7, -5); ctx.lineTo(-4, 0); ctx.lineTo(-7, 5);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = 'rgba(160,200,230,0.35)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, 8); ctx.stroke();
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
