// Title, pause and results screens, drawn over the live valley so the
// game never looks like a form: the aircraft sits in morning light
// behind the mission cards, and the results read like a logbook page.

import { VIEW, COLOURS } from './config.js';
import { MISSIONS, gradeSortie } from './missions.js';
import { formatTime } from './hud.js';

const FONT = 'system-ui, "Segoe UI", sans-serif';

export function drawTitle(ctx, state) {
  const { selected, best } = state;
  ctx.fillStyle = 'rgba(8,20,34,0.42)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.font = `900 84px ${FONT}`;
  ctx.fillStyle = 'rgba(10,22,36,0.55)';
  ctx.fillText('SUNSPILL SKIES', VIEW.width / 2 + 4, 122);
  ctx.fillStyle = '#fff7e0';
  ctx.fillText('SUNSPILL SKIES', VIEW.width / 2, 118);
  ctx.font = `600 23px ${FONT}`;
  ctx.fillStyle = COLOURS.ink;
  ctx.fillText('Thread the amber rings down the valley. Bring her home to the runway.', VIEW.width / 2, 158);
  // Ring-and-wings emblem flanking the title, echoing the course gates.
  for (const side of [-1, 1]) {
    const ex = VIEW.width / 2 + side * 468, ey = 96;
    ctx.strokeStyle = COLOURS.ringNext; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(ex, ey, 30, 0, 6.29); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ex, ey, 30, 0, 6.29); ctx.stroke();
    ctx.fillStyle = COLOURS.accent;
    ctx.beginPath();
    ctx.moveTo(ex - side * 34, ey + 6);
    ctx.lineTo(ex - side * 86, ey - 8);
    ctx.lineTo(ex - side * 80, ey + 10);
    ctx.lineTo(ex - side * 34, ey + 16);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff7e0';
    ctx.beginPath(); ctx.arc(ex, ey, 6, 0, 6.29); ctx.fill();
  }
  // Amber rule under the strapline.
  const rule = ctx.createLinearGradient(VIEW.width / 2 - 300, 0, VIEW.width / 2 + 300, 0);
  rule.addColorStop(0, 'rgba(255,176,46,0)');
  rule.addColorStop(0.5, COLOURS.ring);
  rule.addColorStop(1, 'rgba(255,176,46,0)');
  ctx.fillStyle = rule;
  ctx.fillRect(VIEW.width / 2 - 300, 172, 600, 3);

  MISSIONS.forEach((mission, i) => {
    const w = 356, h = 196;
    const x = VIEW.width / 2 + (i - 1) * (w + 26) - w / 2;
    const y = 196;
    const active = i === selected;
    ctx.fillStyle = active ? 'rgba(16,38,58,0.92)' : 'rgba(10,24,40,0.78)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = active ? COLOURS.ringNext : 'rgba(160,200,230,0.4)';
    ctx.lineWidth = active ? 3.5 : 1.5; ctx.stroke();
    if (active) {
      ctx.fillStyle = 'rgba(255,210,62,0.10)';
      ctx.beginPath(); ctx.roundRect(x, y, w, 58, 18); ctx.fill();
      ctx.fillStyle = COLOURS.ringNext;
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - 11, y - 14);
      ctx.lineTo(x + w / 2 + 11, y - 14);
      ctx.lineTo(x + w / 2, y - 2);
      ctx.closePath(); ctx.fill();
    }
    // Mini ring motif in the card corner.
    ctx.strokeStyle = active ? COLOURS.ringNext : 'rgba(255,176,46,0.65)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x + w - 34, y + h - 32, 14, 0, 6.29); ctx.stroke();
    ctx.fillStyle = COLOURS.accent;
    ctx.beginPath(); ctx.arc(x + w - 34, y + h - 32, 4, 0, 6.29); ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = `800 27px ${FONT}`;
    ctx.fillStyle = active ? COLOURS.ringNext : COLOURS.ink;
    ctx.fillText(`${i + 1}. ${mission.name}`, x + 24, y + 46);
    ctx.font = `500 17.5px ${FONT}`; ctx.fillStyle = COLOURS.ink;
    wrapText(ctx, mission.brief, x + 24, y + 82, w - 48, 24);
    ctx.font = `500 15.5px ${FONT}`; ctx.fillStyle = COLOURS.dim;
    wrapText(ctx, mission.detail, x + 24, y + 140, w - 48, 21);
    if (best[mission.id]) {
      ctx.font = `700 15px ${FONT}`; ctx.fillStyle = '#57d977';
      ctx.fillText(`Best ${best[mission.id]}`, x + 24, y + h - 16);
    }
  });

  ctx.textAlign = 'center';
  ctx.font = `700 21px ${FONT}`; ctx.fillStyle = '#fff';
  ctx.fillText('← → choose sortie    ENTER  take off', VIEW.width / 2, 452);
  ctx.font = `500 18px ${FONT}`; ctx.fillStyle = COLOURS.ink;
  ctx.fillText('Fly: ↑ ↓ pitch · ← → bank · SHIFT / CTRL throttle · or hold the mouse and steer', VIEW.width / 2, 492);
  ctx.fillText('P pause · R restart · C camera · M mute · Land slow, wings level, on the runway', VIEW.width / 2, 522);
  ctx.font = `600 16px ${FONT}`; ctx.fillStyle = COLOURS.dim;
  ctx.fillText('Watch the fuel and the hull. A ring through the middle pays a centre bonus.', VIEW.width / 2, 560);
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(8,20,34,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.font = `900 54px ${FONT}`; ctx.fillStyle = '#fff';
  ctx.fillText('PAUSED', VIEW.width / 2, 300);
  ctx.font = `600 21px ${FONT}`; ctx.fillStyle = COLOURS.ink;
  ctx.fillText('P or ENTER resume · R restart sortie · ESC back to the field', VIEW.width / 2, 352);
}

export function drawResults(ctx, state) {
  const { result, mission, score, ringsThreaded, world, elapsed, plane } = state;
  const { grade, line } = gradeSortie({
    rings: ringsThreaded, ringTotal: world.rings.length,
    landed: result.landed, smooth: result.smooth, hull: plane.hull, score,
  });
  ctx.fillStyle = 'rgba(8,20,34,0.58)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const w = 620, h = 470, x = VIEW.width / 2 - w / 2, y = 118;
  ctx.fillStyle = 'rgba(13,30,48,0.94)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 22); ctx.fill();
  ctx.strokeStyle = COLOURS.ringNext; ctx.lineWidth = 2.5; ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = `900 46px ${FONT}`; ctx.fillStyle = '#fff';
  ctx.fillText(result.headline, VIEW.width / 2, y + 70);
  ctx.font = `600 19px ${FONT}`; ctx.fillStyle = COLOURS.dim;
  ctx.fillText(`${mission.name} · ${line}`, VIEW.width / 2, y + 104);

  // Grade medallion: double ring, sunburst ticks, letter centred.
  const gx = x + 110, gy = y + 212;
  ctx.strokeStyle = grade === 'S' || grade === 'A' ? '#57d977' : COLOURS.ringNext;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(gx, gy, 66, 0, 6.29); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(gx, gy, 55, 0, 6.29); ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * 6.283;
    ctx.beginPath();
    ctx.moveTo(gx + Math.cos(a) * 70, gy + Math.sin(a) * 70);
    ctx.lineTo(gx + Math.cos(a) * 79, gy + Math.sin(a) * 79);
    ctx.stroke();
  }
  ctx.font = `900 84px ${FONT}`;
  ctx.fillStyle = grade === 'S' || grade === 'A' ? '#57d977' : COLOURS.ringNext;
  ctx.fillText(grade, gx, gy + 30);
  ctx.font = `700 15px ${FONT}`; ctx.fillStyle = COLOURS.dim;
  ctx.fillText('GRADE', gx, gy + 96);

  const rows = [
    ['Rings threaded', `${ringsThreaded} / ${world.rings.length}`],
    ['Sortie time', formatTime(elapsed)],
    ['Fuel remaining', `${Math.round(plane.fuel)}`],
    ['Hull remaining', `${Math.round(plane.hull)}`],
    ['Touchdown', result.touchdownText],
  ];
  ctx.textAlign = 'left';
  rows.forEach(([label, value], i) => {
    const ry = y + 158 + i * 40;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(160,200,230,0.18)'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 230, ry - 26); ctx.lineTo(x + w - 44, ry - 26); ctx.stroke();
    }
    ctx.fillStyle = COLOURS.ring;
    ctx.beginPath(); ctx.arc(x + 214, ry - 6, 3.5, 0, 6.29); ctx.fill();
    ctx.font = `600 19px ${FONT}`; ctx.fillStyle = COLOURS.dim;
    ctx.fillText(label, x + 230, ry);
    ctx.textAlign = 'right';
    ctx.font = `800 21px ${FONT}`; ctx.fillStyle = COLOURS.ink;
    ctx.fillText(value, x + w - 44, ry);
    ctx.textAlign = 'left';
  });

  ctx.textAlign = 'center';
  ctx.font = `800 38px ${FONT}`; ctx.fillStyle = COLOURS.ringNext;
  ctx.fillText(`SCORE ${score}`, VIEW.width / 2, y + h - 78);
  ctx.font = `600 19px ${FONT}`; ctx.fillStyle = COLOURS.ink;
  ctx.fillText('ENTER fly again · ESC choose another sortie', VIEW.width / 2, y + h - 36);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '', cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, cy); line = word; cy += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, cy);
  return cy;
}
