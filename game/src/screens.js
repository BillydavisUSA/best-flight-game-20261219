// Operations screens over the live valley: the title is a briefing
// room and hangar (twelve sorties, four aircraft, five upgrades, a
// tactical chart and the weight/bingo maths before brake release),
// and the results page is a 4 Hz flight-data-recorder debrief with
// four synchronised tracks and the event log pinned to the timeline.

import { VIEW, COLOURS } from './config.js';
import { MISSIONS, gradeSortie } from './missions.js';
import { AIRCRAFT_CATALOG, UPGRADES, weightEffects, BINGO_RESERVE } from './catalog.js';
import { formatTime } from './hud.js';

const FONT = 'system-ui, "Segoe UI", sans-serif';

export function drawTitle(ctx, state) {
  const { selected, best } = state;
  const aircraftIdx = state.aircraftIdx ?? 0;
  const upgrades = state.upgrades ?? [];
  ctx.fillStyle = 'rgba(8,20,34,0.46)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.font = `900 62px ${FONT}`;
  ctx.fillStyle = 'rgba(10,22,36,0.55)';
  ctx.fillText('SUNSPILL SKIES', VIEW.width / 2 + 3, 76);
  ctx.fillStyle = '#fff7e0';
  ctx.fillText('SUNSPILL SKIES', VIEW.width / 2, 72);
  ctx.font = `600 19px ${FONT}`;
  ctx.fillStyle = COLOURS.ink;
  ctx.fillText('12 sorties · 4 regions · 4 aircraft · storm, night and wildfire smoke — bring her home, or divert.', VIEW.width / 2, 104);
  for (const side of [-1, 1]) {
    const ex = VIEW.width / 2 + side * 452, ey = 58;
    ctx.strokeStyle = COLOURS.ringNext; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(ex, ey, 24, 0, 6.29); ctx.stroke();
    ctx.fillStyle = COLOURS.accent;
    ctx.beginPath();
    ctx.moveTo(ex - side * 27, ey + 5); ctx.lineTo(ex - side * 70, ey - 6);
    ctx.lineTo(ex - side * 65, ey + 8); ctx.lineTo(ex - side * 27, ey + 13);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff7e0';
    ctx.beginPath(); ctx.arc(ex, ey, 5, 0, 6.29); ctx.fill();
  }

  // Three-card window over the twelve sorties; the selected sortie is
  // always centred, arrows walk the whole roster.
  for (let slot = -1; slot <= 1; slot++) {
    const i = (selected + slot + MISSIONS.length) % MISSIONS.length;
    const mission = MISSIONS[i];
    const w = 382, h = 158;
    const x = VIEW.width / 2 + slot * (w + 22) - w / 2;
    const y = 122;
    const active = slot === 0;
    ctx.fillStyle = active ? 'rgba(16,38,58,0.94)' : 'rgba(10,24,40,0.8)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill();
    ctx.strokeStyle = active ? COLOURS.ringNext : 'rgba(160,200,230,0.4)';
    ctx.lineWidth = active ? 3.5 : 1.5; ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = `800 24px ${FONT}`;
    ctx.fillStyle = active ? COLOURS.ringNext : COLOURS.ink;
    ctx.fillText(`${i + 1}. ${mission.name}`, x + 20, y + 38);
    ctx.font = `700 13.5px ${FONT}`; ctx.fillStyle = '#9fe8a8';
    ctx.fillText(`${mission.regionName} · ${mission.weatherLabel} · ${mission.type.toUpperCase()}`, x + 20, y + 60);
    ctx.font = `500 15.5px ${FONT}`; ctx.fillStyle = COLOURS.ink;
    wrapText(ctx, mission.brief, x + 20, y + 86, w - 40, 21);
    ctx.font = `600 13.5px ${FONT}`; ctx.fillStyle = COLOURS.dim;
    ctx.fillText(`${mission.aircraftName} · payload ${mission.payloadKg} kg · fuel ${Math.round(mission.fuelPct * 100)}% · par ${formatTime(mission.parSec)}`, x + 20, y + h - 34);
    ctx.fillText(`ALT: ${mission.alternateName}${best[mission.id] ? ` · Best ${best[mission.id]}` : ''}`, x + 20, y + h - 14);
  }

  ctx.textAlign = 'center';
  ctx.font = `700 17px ${FONT}`; ctx.fillStyle = '#fff';
  ctx.fillText('← → sortie · ↑ ↓ aircraft · 1–5 upgrades · ENTER take off · fly ↑↓←→/WASD · SHIFT/CTRL throttle · C camera · L light · V divert', VIEW.width / 2, 308);
  drawBriefing(ctx, MISSIONS[selected], aircraftIdx, upgrades, selected, best);
}

// Briefing room: hangar (left), tactical chart + dispatch maths
// (centre), the twelve-sortie roster (right), upgrades along the foot.
function drawBriefing(ctx, mission, aircraftIdx, upgrades, selected, best) {
  const x = 36, y = 322, w = VIEW.width - 72, h = 352;
  ctx.fillStyle = 'rgba(9,22,38,0.92)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,62,0.55)'; ctx.lineWidth = 1.8; ctx.stroke();

  // Hangar: four aircraft with the numbers that fly differently.
  ctx.textAlign = 'left';
  ctx.font = `800 15px ${FONT}`; ctx.fillStyle = COLOURS.ringNext;
  ctx.fillText('HANGAR — ↑↓ SELECT AIRCRAFT', x + 20, y + 30);
  AIRCRAFT_CATALOG.forEach((ac, i) => {
    const ry = y + 44 + i * 62;
    const active = i === aircraftIdx;
    ctx.fillStyle = active ? 'rgba(255,210,62,0.13)' : 'rgba(255,255,255,0.04)';
    ctx.beginPath(); ctx.roundRect(x + 14, ry, 356, 56, 10); ctx.fill();
    ctx.strokeStyle = active ? COLOURS.ringNext : 'rgba(160,200,230,0.25)';
    ctx.lineWidth = active ? 2.2 : 1; ctx.stroke();
    ctx.fillStyle = ac.accent;
    ctx.beginPath(); ctx.roundRect(x + 24, ry + 12, 10, 32, 4); ctx.fill();
    ctx.font = `800 16.5px ${FONT}`; ctx.fillStyle = active ? '#fff' : COLOURS.ink;
    ctx.fillText(`${ac.name} · ${ac.role}`, x + 44, ry + 24);
    ctx.font = `600 12.5px ${FONT}`; ctx.fillStyle = COLOURS.dim;
    ctx.fillText(`${ac.cruiseKt}kt · stall ${ac.stallKt} · pay ${ac.payloadCap}kg · fuel ${ac.maxFuel} · hull ${ac.hull}`, x + 44, ry + 43);
    // Mini performance bars: speed / payload / wind resistance.
    const bars = [[ac.cruiseKt / 160, '#57d9e8'], [ac.payloadCap / 900, '#ffb02e'],
      [ac.windResist / 1.5, '#57d977']];
    bars.forEach(([f, colour], b) => {
      const bx = x + 286 + b * 27;
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(bx, ry + 14, 22, 6);
      ctx.fillStyle = colour;
      ctx.fillRect(bx, ry + 14, 22 * Math.min(1, f), 6);
    });
  });

  // Tactical chart + dispatch maths for the chosen combination.
  const cx = x + 392, cw = 408;
  ctx.font = `800 15px ${FONT}`; ctx.fillStyle = COLOURS.ringNext;
  ctx.fillText(`TACTICAL CHART — ${mission.regionName.toUpperCase()}`, cx, y + 30);
  drawTacticalChart(ctx, mission, cx, y + 42, cw, 168);
  const spec = AIRCRAFT_CATALOG[aircraftIdx];
  const maxFuel = Math.round(spec.maxFuel
    * (upgrades.includes('auxTank') ? 1.25 : 1));
  const startFuel = Math.round(maxFuel * mission.fuelPct);
  const payload = Math.min(mission.payloadKg, spec.payloadCap);
  const wt = weightEffects(spec, payload, startFuel);
  const burn = (0.06 + 0.62 * 0.22) * spec.burnRate * wt.burnMul;
  const needHome = (15000 / (Math.max(38, spec.cruiseKt - mission.headwind) * 0.514)) * burn;
  const margin = startFuel - needHome - BINGO_RESERVE;
  const marginText = margin > 18 ? 'MARGIN OK' : margin > 0 ? 'MARGIN TIGHT' : 'BINGO RISK — PLAN DIVERT';
  const marginColour = margin > 18 ? '#57d977' : margin > 0 ? '#ffcf3f' : '#ff5a4e';
  ctx.font = `700 13.5px ${FONT}`; ctx.fillStyle = COLOURS.ink;
  ctx.fillText(`Gross ${wt.grossKg} kg · stall ${wt.stallKt.toFixed(0)} kt · climb ×${wt.climbMul.toFixed(2)} · burn ×${wt.burnMul.toFixed(2)}`, cx, y + 238);
  ctx.fillText(`Fuel ${startFuel}/${maxFuel} · home ≈${needHome.toFixed(0)} + ${BINGO_RESERVE} res · wind ${mission.wind}x/${mission.headwind}head kt`, cx, y + 260);
  ctx.fillStyle = marginColour; ctx.font = `800 14.5px ${FONT}`;
  ctx.fillText(`${marginText} (${margin >= 0 ? '+' : ''}${margin.toFixed(0)}) · ALT pays 65%`, cx, y + 284);
  // Margin bar.
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(cx, y + 294, cw, 12, 6); ctx.fill();
  ctx.fillStyle = marginColour;
  ctx.beginPath();
  ctx.roundRect(cx, y + 294, cw * Math.max(0.04, Math.min(1, (margin + 30) / 90)), 12, 6);
  ctx.fill();

  // Roster: all twelve sorties, selected lit, best scores kept.
  const rx = x + 824;
  ctx.font = `800 15px ${FONT}`; ctx.fillStyle = COLOURS.ringNext;
  ctx.fillText('SORTIE ROSTER — 12', rx, y + 30);
  MISSIONS.forEach((m, i) => {
    const ry = y + 50 + i * 20;
    const active = i === selected;
    if (active) {
      ctx.fillStyle = 'rgba(255,210,62,0.14)';
      ctx.beginPath(); ctx.roundRect(rx - 8, ry - 15, 368, 20, 6); ctx.fill();
    }
    ctx.font = `${active ? 800 : 600} 13.5px ${FONT}`;
    ctx.fillStyle = active ? '#fff' : COLOURS.dim;
    ctx.fillText(`${String(i + 1).padStart(2, '0')} ${m.name}`, rx, ry);
    ctx.textAlign = 'right';
    ctx.fillText(`${m.weatherLabel}${best[m.id] ? ` · ${best[m.id]}` : ''}`, rx + 356, ry);
    ctx.textAlign = 'left';
  });

  // Upgrades along the foot, keys 1-5.
  UPGRADES.forEach((u, i) => {
    const ux = x + 20 + i * 236, uy = y + h - 34;
    const on = upgrades.includes(u.id);
    ctx.fillStyle = on ? 'rgba(87,217,119,0.2)' : 'rgba(255,255,255,0.05)';
    ctx.beginPath(); ctx.roundRect(ux, uy - 16, 224, 26, 8); ctx.fill();
    ctx.strokeStyle = on ? '#57d977' : 'rgba(160,200,230,0.3)';
    ctx.lineWidth = 1.2; ctx.stroke();
    ctx.font = `700 12px ${FONT}`; ctx.fillStyle = on ? '#c9f5d2' : COLOURS.dim;
    ctx.fillText(`${u.key} ${u.name}${on ? ' ✓' : ''}`, ux + 10, uy + 1);
  });
}

function drawTacticalChart(ctx, mission, x, y, w, h) {
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.clip();
  const paper = ctx.createLinearGradient(x, y, x + w, y + h);
  paper.addColorStop(0, '#dcebc8'); paper.addColorStop(1, '#a9cf96');
  ctx.fillStyle = paper; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(90,130,80,0.35)'; ctx.lineWidth = 1;
  for (let i = 1; i < 7; i++) {
    ctx.beginPath(); ctx.moveTo(x + w * i / 7, y); ctx.lineTo(x + w * i / 7, y + h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y + h * i / 5); ctx.lineTo(x + w, y + h * i / 5); ctx.stroke();
  }
  // Ridge shading, river thread, storm cells, route, strips.
  ctx.fillStyle = 'rgba(90,110,130,0.4)';
  ctx.fillRect(x, y, w * 0.14, h); ctx.fillRect(x + w * 0.86, y, w * 0.14, h);
  ctx.strokeStyle = '#4d93c4'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const px = x + w * 0.3 + Math.sin(i * 0.7) * 26;
    const py = y + h - (i / 20) * h;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  if (mission.lightning > 0 || mission.rain > 0) {
    for (let i = 0; i < 4; i++) {
      const cellX = x + w * (0.3 + (i % 2) * 0.38);
      const cellY = y + h * (0.24 + i * 0.19);
      for (const [colour, r] of [['rgba(60,200,90,0.45)', 34],
        ['rgba(245,200,50,0.55)', 22], ['rgba(230,60,45,0.6)', 12]]) {
        ctx.fillStyle = colour;
        ctx.beginPath(); ctx.arc(cellX, cellY, r, 0, 6.29); ctx.fill();
      }
    }
  }
  if (mission.weather === 'smoke') {
    ctx.fillStyle = 'rgba(255,110,30,0.75)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(x + w * (0.18 + (i % 2) * 0.64), y + h * (0.2 + i * 0.16), 9, 0, 6.29);
      ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(180,90,20,0.9)'; ctx.lineWidth = 2.2; ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y + h - 8);
  for (let i = 1; i <= 6; i++) {
    ctx.lineTo(x + w / 2 + Math.sin(i * 1.9) * w * 0.2, y + h - 8 - i * (h - 26) / 6);
  }
  ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#333a42';
  ctx.fillRect(x + w / 2 - 4, y + 8, 8, 20);
  ctx.font = `800 11px ${FONT}`; ctx.fillStyle = '#1c2c3c'; ctx.textAlign = 'left';
  ctx.fillText('RWY 09', x + w / 2 + 10, y + 22);
  const altX = x + w * (mission.region === 'redrock' || mission.region === 'kestrel' ? 0.74 : 0.26);
  const altY = y + h * 0.42;
  ctx.strokeStyle = 'rgba(14,125,153,0.9)'; ctx.lineWidth = 1.8; ctx.setLineDash([4, 3]);
  ctx.beginPath(); ctx.moveTo(x + w / 2, y + h * 0.62); ctx.lineTo(altX, altY); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#0e7d99';
  ctx.beginPath();
  ctx.moveTo(altX, altY - 9); ctx.lineTo(altX - 8, altY + 7); ctx.lineTo(altX + 8, altY + 7);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#084a5e';
  ctx.fillText('ALT', altX + 11, altY + 4);
  // Wind arrow.
  ctx.strokeStyle = '#b3541e'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(x + 26, y + 24); ctx.lineTo(x + 26 + mission.wind * 2.2, y + 24); ctx.stroke();
  ctx.fillStyle = '#b3541e'; ctx.font = `800 11px ${FONT}`;
  ctx.fillText(`WIND ${mission.wind}KT`, x + 26, y + 42);
  ctx.restore();
  ctx.strokeStyle = 'rgba(160,200,230,0.4)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.stroke();
}

export function drawPause(ctx, state = {}) {
  ctx.fillStyle = 'rgba(8,20,34,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const w = 560, h = 400, x = VIEW.width / 2 - w / 2, y = 150;
  ctx.fillStyle = 'rgba(13,30,48,0.94)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 20); ctx.fill();
  ctx.strokeStyle = COLOURS.ringNext; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = `900 48px ${FONT}`; ctx.fillStyle = '#fff';
  ctx.fillText('PAUSED', VIEW.width / 2, y + 66);
  ctx.font = `700 15px ${FONT}`; ctx.fillStyle = COLOURS.ringNext;
  ctx.fillText('SORTIE CHECKLIST', VIEW.width / 2, y + 100);
  const plane = state.plane ?? { fuel: 100, hull: 100, speed: 0, y: 0 };
  const checks = [
    ['Fuel / bingo', `${Math.round(plane.fuel)} left · need ${Math.ceil(state.fuelToPrimary ?? 0)}`, !state.bingo],
    ['Engine temp', `${Math.round(plane.engineTemp ?? 74)}°C`, (plane.engineTemp ?? 74) <= 112],
    ['Hull', `${Math.round(plane.hull)} integrity`, plane.hull >= 35],
    ['Rings', `${state.ringsThreaded ?? 0} / ${state.world?.rings.length ?? 12} threaded`, true],
    ['Score / camera', `${state.score ?? 0} · ${state.camera ?? 'chase'} · ${state.light ?? 'morning'}`, true],
  ];
  ctx.textAlign = 'left';
  checks.forEach(([k, v, ok], i) => {
    const ry = y + 142 + i * 36;
    ctx.fillStyle = ok ? '#57d977' : COLOURS.danger;
    ctx.font = `800 17px ${FONT}`;
    ctx.fillText(ok ? '✓' : '!', x + 70, ry);
    ctx.fillStyle = COLOURS.dim; ctx.font = `600 17px ${FONT}`;
    ctx.fillText(k, x + 104, ry);
    ctx.textAlign = 'right'; ctx.fillStyle = COLOURS.ink;
    ctx.font = `800 17px ${FONT}`;
    ctx.fillText(v, x + w - 70, ry);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.font = `600 18px ${FONT}`; ctx.fillStyle = COLOURS.ink;
  ctx.fillText('P / ENTER resume · R restart · ESC briefing', VIEW.width / 2, y + h - 34);
}

export function drawResults(ctx, state) {
  const { result, mission, score, ringsThreaded, world, elapsed, plane } = state;
  const { grade, line } = gradeSortie({
    rings: ringsThreaded, ringTotal: world.rings.length,
    landed: result.landed, smooth: result.smooth, hull: plane.hull, score,
    diverted: result.diverted,
  });
  ctx.fillStyle = 'rgba(8,20,34,0.62)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const w = 1208, h = 576, x = VIEW.width / 2 - w / 2, y = 52;
  ctx.fillStyle = 'rgba(13,30,48,0.95)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 22); ctx.fill();
  ctx.strokeStyle = COLOURS.ringNext; ctx.lineWidth = 2.5; ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = `900 44px ${FONT}`; ctx.fillStyle = '#fff';
  ctx.fillText(result.headline, VIEW.width / 2, y + 58);
  ctx.font = `600 18px ${FONT}`; ctx.fillStyle = COLOURS.dim;
  ctx.fillText(`${mission.name} · ${mission.regionName} · ${plane.spec?.name ?? ''} — ${line}`, VIEW.width / 2, y + 88);

  // Grade medallion.
  const gx = x + 96, gy = y + 196;
  ctx.strokeStyle = grade === 'S' || grade === 'A' ? '#57d977' : COLOURS.ringNext;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(gx, gy, 60, 0, 6.29); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(gx, gy, 50, 0, 6.29); ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * 6.283;
    ctx.beginPath();
    ctx.moveTo(gx + Math.cos(a) * 64, gy + Math.sin(a) * 64);
    ctx.lineTo(gx + Math.cos(a) * 73, gy + Math.sin(a) * 73);
    ctx.stroke();
  }
  ctx.font = `900 76px ${FONT}`;
  ctx.fillStyle = grade === 'S' || grade === 'A' ? '#57d977' : COLOURS.ringNext;
  ctx.fillText(grade, gx, gy + 27);
  ctx.font = `700 14px ${FONT}`; ctx.fillStyle = COLOURS.dim;
  ctx.fillText('GRADE', gx, gy + 88);

  const rows = [
    ['Rings threaded', `${ringsThreaded} / ${world.rings.length}`],
    ['Sortie time / par', `${formatTime(elapsed)} / ${formatTime(mission.parSec ?? 210)}`],
    ['Fuel remaining', `${Math.round(plane.fuel)} / ${plane.maxFuel ?? 100}`],
    ['Hull remaining', `${Math.round(plane.hull)} / ${plane.maxHull ?? 100}`],
    ['Touchdown', result.touchdownText],
    ['Arrival', result.diverted ? (world.alternate?.name ?? 'Alternate') : mission.primaryName],
  ];
  ctx.textAlign = 'left';
  rows.forEach(([label, value], i) => {
    const ry = y + 140 + i * 36;
    ctx.fillStyle = COLOURS.ring;
    ctx.beginPath(); ctx.arc(x + 196, ry - 6, 3.5, 0, 6.29); ctx.fill();
    ctx.font = `600 16.5px ${FONT}`; ctx.fillStyle = COLOURS.dim;
    ctx.fillText(label, x + 212, ry);
    ctx.textAlign = 'right';
    ctx.font = `800 17px ${FONT}`; ctx.fillStyle = COLOURS.ink;
    ctx.fillText(value, x + 512, ry);
    ctx.textAlign = 'left';
  });

  // Five-dimension score bars.
  const dims = [
    ['Navigation', world.rings.length ? ringsThreaded / world.rings.length : 0],
    ['Fuel mgmt', Math.min(1, plane.fuel / Math.max(1, (plane.maxFuel ?? 100) * 0.45))],
    ['Weather', Math.min(1, plane.hull / (plane.maxHull ?? 100))],
    ['Landing', result.smooth ? 1 : result.landed ? 0.62 : 0.15],
    ['Mission', Math.min(1, score / Math.max(1, mission.reward ?? 1000))],
  ];
  ctx.font = `800 14px ${FONT}`; ctx.fillStyle = COLOURS.ringNext;
  ctx.fillText('PILOT ASSESSMENT', x + 36, y + 392);
  dims.forEach(([label, f], i) => {
    const ry = y + 414 + i * 27;
    ctx.font = `600 13.5px ${FONT}`; ctx.fillStyle = COLOURS.dim;
    ctx.fillText(label, x + 36, ry);
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.beginPath(); ctx.roundRect(x + 150, ry - 11, 300, 11, 5); ctx.fill();
    ctx.fillStyle = f > 0.66 ? '#57d977' : f > 0.4 ? '#ffd23e' : '#ff8a3d';
    ctx.beginPath(); ctx.roundRect(x + 150, ry - 11, Math.max(8, 300 * f), 11, 5); ctx.fill();
    ctx.fillStyle = COLOURS.ink; ctx.font = `800 13px ${FONT}`;
    ctx.fillText(`${Math.round(f * 100)}`, x + 462, ry);
  });

  drawFdr(ctx, state, x + 540, y + 112, w - 576, 392);
  drawSortieLog(ctx, state, x + 540, y + 532, w - 576);

  ctx.textAlign = 'center';
  ctx.font = `800 34px ${FONT}`; ctx.fillStyle = COLOURS.ringNext;
  ctx.fillText(`SCORE ${score}`, x + 256, y + h - 18);
  ctx.font = `600 16px ${FONT}`; ctx.fillStyle = COLOURS.ink;
  ctx.fillText('ENTER fly again · ESC briefing', VIEW.width / 2, y + h + 34);
}

// 4 Hz flight-data recorder: altitude vs terrain, airspeed vs the
// weight-adjusted stall line, fuel vs the bingo reserve, and engine
// temperature / g — one shared time axis, events pinned vertically.
function drawFdr(ctx, state, x, y, w, h) {
  ctx.textAlign = 'left';
  ctx.font = `800 15px ${FONT}`; ctx.fillStyle = COLOURS.ringNext;
  ctx.fillText('FDR DEBRIEF — 4 Hz · ALT / IAS-STALL / FUEL-BINGO / TEMP-G', x, y - 10);
  const samples = (state.fdr ?? []).length > 3 ? state.fdr : synthFdr(state);
  const tMax = Math.max(10, samples[samples.length - 1].t);
  const tracks = [
    { label: 'ALT ft', max: 2800, series: [
      ['terrain', 'rgba(255,140,90,0.85)', 1.6], ['alt', '#57d977', 2.4]] },
    { label: 'IAS kt', max: 190, series: [
      ['stall', '#ff5a4e', 1.8], ['ias', '#57d9e8', 2.4]] },
    { label: 'FUEL', max: Math.max(60, state.plane.maxFuel ?? 100), series: [
      ['bingo', '#ffcf3f', 1.8], ['fuel', '#9fe8a8', 2.4]] },
    { label: 'TEMP°C / G', max: 150, series: [
      ['temp', '#ff8a3d', 2.2], ['gScaled', '#c9a8ff', 1.8]] },
  ];
  const trackH = (h - 26) / tracks.length;
  tracks.forEach((track, ti) => {
    const ty = y + ti * trackH;
    ctx.fillStyle = ti % 2 ? 'rgba(16,38,58,0.75)' : 'rgba(12,30,48,0.85)';
    ctx.beginPath(); ctx.roundRect(x, ty, w, trackH - 5, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(160,200,230,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.font = `700 11px ${FONT}`; ctx.fillStyle = COLOURS.dim;
    ctx.fillText(track.label, x + 8, ty + 15);
    const px = (t) => x + 64 + (t / tMax) * (w - 78);
    const py = (v) => ty + trackH - 14 - Math.min(1, Math.max(0, v / track.max)) * (trackH - 30);
    for (const [key, colour, lw] of track.series) {
      ctx.strokeStyle = colour; ctx.lineWidth = lw; ctx.lineJoin = 'round';
      if (key === 'stall' || key === 'bingo') ctx.setLineDash([5, 4]);
      ctx.beginPath();
      samples.forEach((s, i) => {
        const v = key === 'gScaled' ? (s.g ?? 1) * 55 : s[key] ?? 0;
        if (i === 0) ctx.moveTo(px(s.t), py(v)); else ctx.lineTo(px(s.t), py(v));
      });
      ctx.stroke(); ctx.setLineDash([]);
    }
    // Event pins across every track.
    for (const ev of state.fdrEvents ?? []) {
      if (ev.t > tMax) continue;
      ctx.strokeStyle = 'rgba(255,210,62,0.4)'; ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(px(ev.t), ty + 4); ctx.lineTo(px(ev.t), ty + trackH - 9);
      ctx.stroke(); ctx.setLineDash([]);
    }
  });
  // Event labels along the top track, staggered.
  ctx.font = `700 10.5px ${FONT}`;
  (state.fdrEvents ?? []).slice(0, 7).forEach((ev, i) => {
    if (ev.t > tMax) return;
    const px = x + 64 + (ev.t / tMax) * (w - 78);
    ctx.fillStyle = '#ffd23e';
    if (px > x + w - 150) {
      ctx.textAlign = 'right';
      ctx.fillText(ev.label, px - 3, y + 14 + (i % 3) * 12);
      ctx.textAlign = 'left';
    } else {
      ctx.fillText(ev.label, px + 3, y + 14 + (i % 3) * 12);
    }
  });
  ctx.fillStyle = COLOURS.dim; ctx.font = `700 11px ${FONT}`;
  ctx.fillText(`T+0`, x + 64, y + h - 4);
  ctx.textAlign = 'right';
  ctx.fillText(`T+${formatTime(tMax)} · ${(state.fdr ?? []).length} samples`, x + w - 8, y + h - 4);
  ctx.textAlign = 'left';
}

// Fallback trace from the altitude profile (posed/legacy sorties), so
// the FDR panel always shows the sortie that was actually flown.
function synthFdr(state) {
  const pts = (state.profile ?? []).length > 1 ? state.profile
    : state.world.rings.map((r) => ({ z: r.z, y: r.y, speed: 118 }));
  const startFuel = Math.round((state.plane.maxFuel ?? 100)
    * (state.mission.fuelPct ?? 1));
  return pts.map((p, i) => {
    const f = i / Math.max(1, pts.length - 1);
    return {
      t: f * Math.max(30, state.elapsed || 180),
      alt: p.y, terrain: Math.max(0, (Math.abs(p.x ?? 0) - 2100) / 2600) ** 2 * 1500,
      ias: p.speed ?? 118, stall: state.plane.stallKt ?? 58,
      fuel: startFuel + (state.plane.fuel - startFuel) * f,
      bingo: BINGO_RESERVE + 22 * (1 - f),
      temp: 82 + Math.sin(f * 9) * 14 + f * 16, g: 1 + Math.abs(Math.sin(f * 12)) * 0.7,
    };
  });
}

function drawSortieLog(ctx, state, x, y, w) {
  ctx.textAlign = 'left';
  ctx.font = `800 14px ${FONT}`; ctx.fillStyle = COLOURS.ringNext;
  ctx.fillText('FLIGHT LOG', x, y);
  ctx.font = `600 13px ${FONT}`;
  (state.log ?? []).slice(-3).forEach((entry, i) => {
    ctx.fillStyle = i === 2 ? '#9fe8a8' : COLOURS.dim;
    ctx.fillText(entry, x + 110, y + i * 18);
  });
  void w;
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
