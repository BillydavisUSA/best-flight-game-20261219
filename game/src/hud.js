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
  drawCompass(ctx, plane, world);
  drawTape(ctx, 58, plane.speed, 'KT', 10, plane.speed < 62 ? COLOURS.danger : COLOURS.ink);
  drawTape(ctx, VIEW.width - 58, plane.y, 'FT', 100, plane.y < 420 ? COLOURS.warn : COLOURS.ink);
  drawHorizon(ctx, plane);
  drawGauges(ctx, plane);
  drawMissionStrip(ctx, state);
  drawWarnings(ctx, state);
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
  const w = 92, h = 330, x = cx - w / 2, y = VIEW.height / 2 - h / 2 - 30;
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
  panel(ctx, x - 14, VIEW.height - 196, w + 28, 168, 16);
  gauge(ctx, x, VIEW.height - 150, w, 'THROTTLE', plane.throttle,
    COLOURS.ringNext, `${Math.round(plane.throttle * 100)}%`);
  gauge(ctx, x, VIEW.height - 104, w, 'FUEL', plane.fuel / 100,
    plane.fuel < 18 ? COLOURS.danger : '#57d977', `${Math.round(plane.fuel)}`);
  gauge(ctx, x, VIEW.height - 58, w, 'HULL', plane.hull / 100,
    plane.hull < 35 ? COLOURS.danger : '#6fc3df', `${Math.round(plane.hull)}`);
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

function drawWarnings(ctx, { plane, mission, time }) {
  const warnings = [];
  if (plane.stalled) warnings.push(['STALL — nose down, add power', COLOURS.danger]);
  else if (plane.speed < 68) warnings.push(['LOW SPEED', COLOURS.warn]);
  if (plane.fuel <= 0) warnings.push(['ENGINE OUT — glide to the field', COLOURS.danger]);
  else if (plane.fuel < 15) warnings.push(['LOW FUEL', COLOURS.warn]);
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

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
