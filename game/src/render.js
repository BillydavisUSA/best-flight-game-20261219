// Chase-view renderer. The camera rides behind and above the aircraft;
// the valley, ridges, rings and runway are projected from the aircraft's
// position, the whole scene rolls gently against the bank, and the
// aircraft itself is drawn large in frame with a spinning prop, lit
// canopy and wingtip trails.

import { VIEW, COLOURS } from './config.js';
import { clamp } from './random.js';

const FT_PER_M = 3.28;

// Project a world point (z metres along course, x/y feet) to screen.
// Returns null behind the camera.
export function project(plane, z, x, y) {
  const dzFt = (z - plane.z) * FT_PER_M;
  if (dzFt < 60) return null;
  const scale = VIEW.fov / dzFt;
  const headingShift = (plane.heading - 90) * 9;
  return {
    x: VIEW.width / 2 + (x - plane.x) * scale - headingShift * Math.min(1, dzFt / 9000),
    y: VIEW.height * VIEW.horizon - (y - plane.y) * scale + plane.pitch * 3.2,
    scale, dzFt,
  };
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

  drawSky(ctx, plane);
  drawPeaks(ctx, state);
  drawGround(ctx, state);
  drawClouds(ctx, state, false);
  drawCourseObjects(ctx, state);
  drawBirds(ctx, state);
  ctx.restore();

  drawParticles(ctx, state);
  drawAircraftShadow(ctx, state);
  if (state.camera === 'cockpit') drawCockpit(ctx, state);
  else drawAircraft(ctx, state);
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255,90,70,${state.flash * 0.28})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }
  // Gentle vignette to seat the aircraft in the frame.
  const vig = ctx.createRadialGradient(
    VIEW.width / 2, VIEW.height * 0.52, VIEW.height * 0.42,
    VIEW.width / 2, VIEW.height * 0.52, VIEW.width * 0.72);
  vig.addColorStop(0, 'rgba(8,18,30,0)');
  vig.addColorStop(1, 'rgba(8,18,30,0.20)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

function drawSky(ctx, plane) {
  const horizonY = VIEW.height * VIEW.horizon + plane.pitch * 3.2;
  const grad = ctx.createLinearGradient(0, -160, 0, horizonY + 40);
  grad.addColorStop(0, COLOURS.skyTop);
  grad.addColorStop(0.62, COLOURS.skyMid);
  grad.addColorStop(1, COLOURS.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(-260, -260, VIEW.width + 520, horizonY + 300);
  // Low morning sun, up and to the right, with a soft halo.
  const sunX = VIEW.width * 0.78, sunY = horizonY - 250;
  const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  halo.addColorStop(0, 'rgba(255,243,196,0.95)');
  halo.addColorStop(0.25, 'rgba(255,226,150,0.45)');
  halo.addColorStop(1, 'rgba(255,226,150,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = COLOURS.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, 34, 0, 6.29); ctx.fill();
}

function drawPeaks(ctx, { plane, world }) {
  const sorted = [...world.peaks].sort((a, b) => b.z - a.z);
  for (const peak of sorted) {
    const base = project(plane, peak.z, peak.x, 0);
    if (!base || base.dzFt > 90000) continue;
    const apex = project(plane, peak.z, peak.x, peak.height);
    const halfW = peak.width * base.scale;
    const far = base.dzFt > 26000;
    ctx.fillStyle = far ? COLOURS.farPeak : COLOURS.nearPeak;
    ctx.beginPath();
    ctx.moveTo(base.x - halfW, base.y + 30);
    ctx.lineTo(apex.x + (peak.seed % 7 - 3) * 4, apex.y);
    ctx.lineTo(base.x + halfW, base.y + 30);
    ctx.closePath(); ctx.fill();
    // Sunlit face, a shadow facet and ridge spurs, so each peak reads
    // as rock rather than a paper triangle.
    ctx.fillStyle = 'rgba(255,220,170,0.20)';
    ctx.beginPath();
    ctx.moveTo(apex.x, apex.y);
    ctx.lineTo(base.x + halfW, base.y + 30);
    ctx.lineTo(base.x + halfW * 0.25, base.y + 30);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(18,34,54,0.22)';
    ctx.beginPath();
    ctx.moveTo(apex.x, apex.y);
    ctx.lineTo(base.x - halfW * 0.18, base.y + 30);
    ctx.lineTo(base.x - halfW, base.y + 30);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(230,240,250,0.28)';
    ctx.lineWidth = Math.max(1, halfW * 0.012);
    for (const t of [0.32, 0.55, 0.78]) {
      const ry = apex.y + (base.y - apex.y) * t;
      const rw = halfW * t;
      ctx.beginPath();
      ctx.moveTo(apex.x - rw * 0.82, ry + (peak.seed % 5) * 2);
      ctx.lineTo(apex.x - rw * 0.2, ry - 6);
      ctx.lineTo(apex.x + rw * 0.45, ry + 4);
      ctx.lineTo(apex.x + rw * 0.88, ry - 3);
      ctx.stroke();
    }
    // Treeline skirt where the rock meets the valley floor.
    ctx.fillStyle = far ? 'rgba(70,105,80,0.55)' : 'rgba(52,88,58,0.75)';
    ctx.beginPath();
    ctx.moveTo(base.x - halfW, base.y + 30);
    for (let s = 0; s <= 8; s++) {
      const tx = base.x - halfW + (s / 8) * halfW * 2;
      const ty = base.y + 30 - Math.sin(s * 2.3 + peak.seed) * halfW * 0.045 - halfW * 0.05;
      ctx.lineTo(tx, ty);
    }
    ctx.lineTo(base.x + halfW, base.y + 30);
    ctx.closePath(); ctx.fill();
    if (peak.height > 2300) {
      const capY = apex.y + (base.y - apex.y) * 0.24;
      const capW = halfW * 0.24;
      ctx.fillStyle = COLOURS.snow;
      ctx.beginPath();
      ctx.moveTo(apex.x - capW, capY); ctx.lineTo(apex.x, apex.y);
      ctx.lineTo(apex.x + capW, capY); ctx.lineTo(apex.x + capW * 0.4, capY + 9);
      ctx.lineTo(apex.x, capY - 4); ctx.lineTo(apex.x - capW * 0.45, capY + 8);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawGround(ctx, { plane, world }) {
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
    const nearL = project(plane, z0, plane.x - 15000, 0);
    const nearR = project(plane, z0, plane.x + 15000, 0);
    const farL = project(plane, z1, plane.x - 15000, 0);
    const farR = project(plane, z1, plane.x + 15000, 0);
    if (!nearL || !farL) continue;
    const bandIndex = Math.floor(z0 / step);
    const fields = [COLOURS.fieldA, COLOURS.fieldB, COLOURS.fieldC, COLOURS.fieldA, COLOURS.fieldD];
    const splits = 7;
    for (let s = 0; s < splits; s++) {
      const t0 = s / splits, t1 = (s + 1) / splits;
      const lerpPt = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      const a = lerpPt(nearL, nearR, t0), b = lerpPt(nearL, nearR, t1);
      const c = lerpPt(farR, farL, 1 - t1), d = lerpPt(farR, farL, 1 - t0);
      ctx.fillStyle = fields[Math.abs(bandIndex * 3 + s * 7) % fields.length];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
      ctx.closePath(); ctx.fill();
      // Hedgerow seams and plough lines give the fields a farmed grain
      // at low altitude instead of flat colour blocks.
      if (i < 20) {
        ctx.strokeStyle = 'rgba(46,74,34,0.22)';
        ctx.lineWidth = Math.max(1, 7 * (nearL.scale || 0.01));
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(d.x, d.y); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,246,205,0.16)';
        for (const t of [0.28, 0.55, 0.8]) {
          ctx.beginPath();
          ctx.moveTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
          ctx.lineTo(d.x + (c.x - d.x) * t, d.y + (c.y - d.y) * t);
          ctx.stroke();
        }
      }
    }
    // A farm track crossing the valley every few bands, with a pale
    // dust centreline.
    if (i < 24 && bandIndex % 6 === 2) {
      const l0 = project(plane, z0, plane.x - 7000, 0), r0 = project(plane, z0, plane.x + 7000, 0);
      if (l0 && r0) {
        ctx.strokeStyle = 'rgba(196,172,122,0.85)';
        ctx.lineWidth = Math.min(16, Math.max(1, 46 * l0.scale));
        ctx.beginPath(); ctx.moveTo(l0.x, l0.y); ctx.lineTo(r0.x, r0.y); ctx.stroke();
        ctx.strokeStyle = 'rgba(240,226,190,0.7)';
        ctx.lineWidth = Math.min(5, Math.max(0.6, 14 * l0.scale));
        ctx.beginPath(); ctx.moveTo(l0.x, l0.y); ctx.lineTo(r0.x, r0.y); ctx.stroke();
      }
    }
    // Tree clusters, placed by a hash of the band so they never swim.
    if (i < 26) {
      for (let t = 0; t < 5; t++) {
        const hash = Math.abs(Math.sin(bandIndex * 127.1 + t * 311.7) * 43758.5) % 1;
        const treeX = plane.x + (hash - 0.5) * 9000;
        if (Math.abs(treeX) < 500) continue;
        const p = project(plane, z0 + hash * step, treeX, 0);
        if (!p) continue;
        const s = Math.max(1.5, 95 * p.scale);
        // Ground shadow, trunk, then a layered pine/broadleaf canopy
        // with a sunlit crown.
        ctx.fillStyle = 'rgba(30,52,28,0.35)';
        ctx.beginPath(); ctx.ellipse(p.x + s * 0.35, p.y, s * 0.75, s * 0.18, 0, 0, 6.29); ctx.fill();
        ctx.strokeStyle = '#5a4632'; ctx.lineWidth = Math.max(1, s * 0.12);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - s * 0.45); ctx.stroke();
        if (hash > 0.55) {
          ctx.fillStyle = '#33582a';
          for (let tier = 0; tier < 3; tier++) {
            const tw = s * (0.72 - tier * 0.18), ty = p.y - s * (0.35 + tier * 0.34);
            ctx.beginPath();
            ctx.moveTo(p.x - tw, ty); ctx.lineTo(p.x, ty - s * 0.55); ctx.lineTo(p.x + tw, ty);
            ctx.closePath(); ctx.fill();
          }
          ctx.fillStyle = 'rgba(150,200,110,0.5)';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - s * 1.55); ctx.lineTo(p.x + s * 0.3, p.y - s * 1.05);
          ctx.lineTo(p.x, p.y - s * 1.05); ctx.closePath(); ctx.fill();
        } else {
          ctx.fillStyle = '#3f6b2e';
          ctx.beginPath(); ctx.arc(p.x, p.y - s * 0.7, s * 0.55, 0, 6.29); ctx.fill();
          ctx.beginPath(); ctx.arc(p.x - s * 0.4, p.y - s * 0.4, s * 0.38, 0, 6.29); ctx.fill();
          ctx.beginPath(); ctx.arc(p.x + s * 0.42, p.y - s * 0.42, s * 0.4, 0, 6.29); ctx.fill();
          ctx.fillStyle = 'rgba(160,210,110,0.55)';
          ctx.beginPath(); ctx.arc(p.x + s * 0.18, p.y - s * 0.88, s * 0.3, 0, 6.29); ctx.fill();
        }
      }
    }
    // The river: a bright ribbon offset by a slow sine of distance.
    const riverX = (z) => Math.sin(z / 5200) * 1250 - 500;
    const r0 = project(plane, z0, riverX(z0), 0), r1 = project(plane, z1, riverX(z1), 0);
    if (r0 && r1) {
      // Sandy banks, deep centre, sun glitter on the surface.
      ctx.strokeStyle = 'rgba(206,186,138,0.45)';
      ctx.lineWidth = Math.min(36, Math.max(1.2, 155 * r0.scale));
      ctx.beginPath(); ctx.moveTo(r0.x, r0.y); ctx.lineTo(r1.x, r1.y); ctx.stroke();
      ctx.strokeStyle = COLOURS.river;
      ctx.lineWidth = Math.min(30, Math.max(1, 130 * r0.scale));
      ctx.beginPath(); ctx.moveTo(r0.x, r0.y); ctx.lineTo(r1.x, r1.y); ctx.stroke();
      ctx.strokeStyle = 'rgba(220,242,255,0.4)';
      ctx.lineWidth = Math.min(4, Math.max(0.5, 16 * r0.scale));
      ctx.beginPath();
      ctx.moveTo(r0.x + 3, r0.y); ctx.lineTo(r1.x + 3, r1.y); ctx.stroke();
    }
  }
  drawRunway(ctx, plane, world);
}

function drawRunway(ctx, plane, world) {
  const { runway } = world;
  const a = project(plane, runway.z, runway.x - runway.width / 2, 0);
  const b = project(plane, runway.z, runway.x + runway.width / 2, 0);
  const c = project(plane, runway.z + runway.length, runway.x + runway.width / 2, 0);
  const d = project(plane, runway.z + runway.length, runway.x - runway.width / 2, 0);
  if (!a || !b || !c || !d) return;
  ctx.fillStyle = COLOURS.runway;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
  ctx.closePath(); ctx.fill();
  // Threshold bars and centreline dashes, the pilot's aiming picture.
  ctx.fillStyle = COLOURS.runwayLine;
  for (let i = -2; i <= 2; i++) {
    const p0 = project(plane, runway.z + 60, runway.x + i * 52 - 13, 0);
    const p1 = project(plane, runway.z + 60, runway.x + i * 52 + 13, 0);
    const p2 = project(plane, runway.z + 300, runway.x + i * 52 + 13, 0);
    const p3 = project(plane, runway.z + 300, runway.x + i * 52 - 13, 0);
    if (!p0 || !p1 || !p2 || !p3) continue;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
    ctx.closePath(); ctx.fill();
  }
  for (let z = runway.z + 420; z < runway.z + runway.length - 200; z += 260) {
    const p0 = project(plane, z, runway.x - 9, 0), p1 = project(plane, z, runway.x + 9, 0);
    const p2 = project(plane, z + 130, runway.x + 9, 0), p3 = project(plane, z + 130, runway.x - 9, 0);
    if (!p0 || !p1 || !p2 || !p3) continue;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
    ctx.closePath(); ctx.fill();
  }
  // Edge lights down both sides, visible long before the strip itself.
  for (let z = runway.z; z <= runway.z + runway.length; z += 300) {
    for (const side of [-1, 1]) {
      const p = project(plane, z, runway.x + side * (runway.width / 2 + 26), 10);
      if (!p) continue;
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.6, 17 * p.scale), 0, 6.29); ctx.fill();
    }
  }
  // PAPI-style approach lights beside the threshold: two white, two red
  // when on glidepath.
  for (let i = 0; i < 4; i++) {
    const p = project(plane, runway.z + 40, runway.x - runway.width / 2 - 90 - i * 46, 14);
    if (!p) continue;
    ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4b3e';
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.6, 15 * p.scale), 0, 6.29); ctx.fill();
  }
}

function drawClouds(ctx, { plane, world, time }, foreground) {
  const sorted = [...world.clouds].sort((a, b) => b.z - a.z);
  for (const cloud of sorted) {
    const drift = Math.sin(time * 0.05 + cloud.seed) * 60;
    const p = project(plane, cloud.z, cloud.x + drift, cloud.y);
    if (!p || p.dzFt > 70000) continue;
    const w = 900 * cloud.scale * p.scale;
    if (w < 4) continue;
    ctx.fillStyle = 'rgba(255,252,246,0.88)';
    for (let i = 0; i < cloud.puff; i++) {
      const t = i / (cloud.puff - 1) - 0.5;
      const px = p.x + t * w * 1.5;
      const py = p.y + Math.sin(cloud.seed + i * 2.1) * w * 0.10;
      const r = w * (0.34 - Math.abs(t) * 0.22);
      ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.52, 0, 0, 6.29); ctx.fill();
    }
    ctx.fillStyle = 'rgba(190,205,225,0.35)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + w * 0.16, w * 0.85, w * 0.16, 0, 0, 6.29); ctx.fill();
    // Warm sunlit tops on the right-hand puffs.
    ctx.fillStyle = 'rgba(255,232,190,0.5)';
    for (let i = Math.floor(cloud.puff / 2); i < cloud.puff; i++) {
      const t = i / (cloud.puff - 1) - 0.5;
      const px = p.x + t * w * 1.5;
      const py = p.y + Math.sin(cloud.seed + i * 2.1) * w * 0.10;
      const r = w * (0.34 - Math.abs(t) * 0.22);
      ctx.beginPath(); ctx.ellipse(px + r * 0.25, py - r * 0.32, r * 0.62, r * 0.3, 0, 0, 6.29); ctx.fill();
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
  if (isNext) {
    ctx.shadowColor = colour;
    ctx.shadowBlur = 18 + Math.sin(time * 5) * 7;
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = Math.max(2, 17 * p.scale);
  ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, 6.29); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = Math.max(1, 4 * p.scale);
  ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, 6.29); ctx.stroke();
  // Inner guide ring and tick marks: the centre-bonus zone is visible,
  // and the gate reads as built hardware, not a halo.
  ctx.strokeStyle = isNext ? 'rgba(255,240,190,0.55)' : 'rgba(255,255,255,0.28)';
  ctx.lineWidth = Math.max(1, 3 * p.scale);
  ctx.setLineDash([Math.max(3, 26 * p.scale), Math.max(3, 18 * p.scale)]);
  ctx.beginPath(); ctx.arc(p.x, p.y, radius * 0.55, time * 0.4, time * 0.4 + 6.29); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = colour;
  ctx.lineWidth = Math.max(1.4, 7 * p.scale);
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
    const s = Math.max(2, 26 * p.scale);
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
    const w = Math.max(2, 120 * base.scale);
    ctx.strokeStyle = '#5a4632';
    ctx.lineWidth = Math.max(1.4, 13 * base.scale);
    ctx.beginPath();
    ctx.moveTo(base.x - w, base.y); ctx.lineTo(top.x, top.y);
    ctx.moveTo(base.x + w, base.y); ctx.lineTo(top.x, top.y);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, 6 * base.scale);
    for (let i = 1; i <= 4; i++) {
      const t = i / 5;
      const y = base.y + (top.y - base.y) * t;
      const spread = w * (1 - t);
      ctx.beginPath();
      ctx.moveTo(base.x - spread, y); ctx.lineTo(base.x + spread, y - (base.y - top.y) * 0.1);
      ctx.moveTo(base.x + spread, y); ctx.lineTo(base.x - spread, y - (base.y - top.y) * 0.1);
      ctx.stroke();
    }
    // Cross-arms with insulators, a dish, guy wires and a hut at the
    // foot: a radio mast, not a stick.
    const armY = top.y + (base.y - top.y) * 0.14;
    const armW = Math.max(3, 150 * base.scale);
    ctx.strokeStyle = '#4a3826';
    ctx.lineWidth = Math.max(1.2, 9 * base.scale);
    ctx.beginPath(); ctx.moveTo(top.x - armW, armY); ctx.lineTo(top.x + armW, armY); ctx.stroke();
    ctx.fillStyle = '#e8eef4';
    for (const t of [-0.85, -0.4, 0.4, 0.85]) {
      ctx.beginPath();
      ctx.arc(top.x + armW * t, armY + Math.max(2, 16 * base.scale), Math.max(1.2, 11 * base.scale), 0, 6.29);
      ctx.fill();
    }
    const dishY = top.y + (base.y - top.y) * 0.34;
    ctx.fillStyle = '#d7e2ec';
    ctx.beginPath();
    ctx.ellipse(top.x + armW * 0.55, dishY, Math.max(2, 52 * base.scale),
      Math.max(1.4, 34 * base.scale), -0.5, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,56,40,0.55)';
    ctx.lineWidth = Math.max(0.8, 4 * base.scale);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(top.x, top.y + (base.y - top.y) * 0.3);
      ctx.lineTo(base.x + side * w * 2.6, base.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#8a6f4d';
    const hutW = Math.max(3, 170 * base.scale), hutH = Math.max(2, 80 * base.scale);
    ctx.fillRect(base.x + w * 0.4, base.y - hutH, hutW, hutH);
    ctx.fillStyle = '#5d4630';
    ctx.beginPath();
    ctx.moveTo(base.x + w * 0.4 - hutW * 0.08, base.y - hutH);
    ctx.lineTo(base.x + w * 0.4 + hutW / 2, base.y - hutH * 1.55);
    ctx.lineTo(base.x + w * 0.4 + hutW * 1.08, base.y - hutH);
    ctx.closePath(); ctx.fill();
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
    return;
  }
  // Balloon: striped envelope, rigging and basket, drifting on the wind.
  const bob = Math.sin(time * 0.6 + obstacle.z * 0.01) * 26;
  const p = project(plane, obstacle.z, obstacle.x + obstacle.drift * time % 300, obstacle.y + bob);
  if (!p) return;
  const r = obstacle.radius * p.scale;
  if (r < 3) return;
  ctx.save();
  ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.82, r, 0, 0, 6.29); ctx.clip();
  ctx.fillStyle = obstacle.hue; ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
  ctx.fillStyle = 'rgba(255,250,238,0.92)';
  for (const t of [-0.55, 0, 0.55]) ctx.fillRect(p.x + t * r - r * 0.14, p.y - r, r * 0.28, r * 2);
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
  ctx.restore();
  ctx.strokeStyle = 'rgba(80,48,32,0.55)';
  ctx.lineWidth = Math.max(1, r * 0.035);
  ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.82, r, 0, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = 'rgba(60,44,30,0.8)';
  ctx.lineWidth = Math.max(1, 5 * p.scale);
  ctx.beginPath();
  ctx.moveTo(p.x - r * 0.4, p.y + r * 0.82); ctx.lineTo(p.x - r * 0.18, p.y + r * 1.28);
  ctx.moveTo(p.x + r * 0.4, p.y + r * 0.82); ctx.lineTo(p.x + r * 0.18, p.y + r * 1.28);
  ctx.stroke();
  // Burner flame flicker and a woven basket with a rim.
  if (Math.sin(time * 11 + obstacle.z) > 0.2) {
    ctx.fillStyle = 'rgba(255,170,60,0.9)';
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.07, p.y + r * 1.26);
    ctx.lineTo(p.x, p.y + r * 0.98);
    ctx.lineTo(p.x + r * 0.07, p.y + r * 1.26);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#7a5a36';
  ctx.fillRect(p.x - r * 0.2, p.y + r * 1.28, r * 0.4, r * 0.3);
  ctx.strokeStyle = 'rgba(50,34,20,0.6)';
  ctx.lineWidth = Math.max(0.8, r * 0.025);
  for (const t of [0.38, 0.48]) {
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.2, p.y + r * (1.28 + t - 0.28));
    ctx.lineTo(p.x + r * 0.2, p.y + r * (1.28 + t - 0.28));
    ctx.stroke();
  }
  ctx.fillStyle = '#966f42';
  ctx.fillRect(p.x - r * 0.23, p.y + r * 1.25, r * 0.46, r * 0.07);
}

function drawBirds(ctx, { plane, world, time }) {
  ctx.strokeStyle = 'rgba(30,45,60,0.85)';
  for (const flock of world.birds) {
    const p = project(plane, flock.z + Math.sin(time * 0.2 + flock.phase) * 220,
      flock.x + Math.cos(time * 0.16 + flock.phase) * 260, flock.y);
    if (!p || p.dzFt > 20000) continue;
    const size = clamp(26 * p.scale, 2, 15);
    ctx.lineWidth = Math.max(1, size * 0.14);
    for (let i = 0; i < flock.count; i++) {
      const bx = p.x + (i - flock.count / 2) * size * 2.2;
      const by = p.y + Math.abs(i - flock.count / 2) * size * 0.8;
      const flap = Math.sin(time * 9 + i) * size * 0.55;
      ctx.beginPath();
      ctx.moveTo(bx - size, by - flap); ctx.lineTo(bx, by); ctx.lineTo(bx + size, by - flap);
      ctx.stroke();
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
  const fade = clamp(1 - plane.y / 2600, 0, 0.5);
  ctx.fillStyle = `rgba(20,40,25,${fade})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, 95, 17, 0, 0, 6.29);
  ctx.ellipse(p.x, p.y, 26, 34, 0, 0, 6.29);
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
  ctx.beginPath();
  ctx.moveTo(-272, 14); ctx.lineTo(-92, -30); ctx.lineTo(92, -30); ctx.lineTo(272, 14);
  ctx.lineTo(252, 52); ctx.lineTo(72, 30); ctx.lineTo(-72, 30); ctx.lineTo(-252, 52);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,60,80,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  // Wing shading: sunlit leading edge, shaded trailing third, panel
  // seams, rivet rows, flap/aileron split and roundels with a ring.
  for (const side of [-1, 1]) {
    ctx.fillStyle = 'rgba(90,120,150,0.20)';
    ctx.beginPath();
    ctx.moveTo(side * 72, 30); ctx.lineTo(side * 252, 52);
    ctx.lineTo(side * 244, 38); ctx.lineTo(side * 80, 16);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(side * 96, -27); ctx.lineTo(side * 264, 12); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,60,80,0.35)'; ctx.lineWidth = 1.6;
    for (const t of [0.34, 0.58, 0.8]) {
      ctx.beginPath();
      ctx.moveTo(side * (92 + 180 * t), -30 + 44 * t);
      ctx.lineTo(side * (72 + 180 * t), 30 + 22 * t);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(side * 118, 4); ctx.lineTo(side * 240, 34); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side * 176, 18); ctx.lineTo(side * 172, 42); ctx.stroke();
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
    if (Math.sin(time * 5.2) > 0.86) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(side * 266, 24, 10, 0, 6.29); ctx.fill();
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
  ctx.moveTo(-96, 104); ctx.lineTo(-30, 82); ctx.lineTo(30, 82); ctx.lineTo(96, 104);
  ctx.lineTo(84, 118); ctx.lineTo(-84, 118);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(40,60,80,0.35)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-82, 108); ctx.lineTo(82, 108); ctx.stroke();
  ctx.strokeRect(28, 108, 30, 8);
  const finGrad = ctx.createLinearGradient(0, 40, 0, 118);
  finGrad.addColorStop(0, '#ff7a3c'); finGrad.addColorStop(1, COLOURS.accent);
  ctx.fillStyle = finGrad;
  ctx.beginPath();
  ctx.moveTo(-7, 118); ctx.lineTo(0, 40); ctx.lineTo(16, 62); ctx.lineTo(13, 118);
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
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.bezierCurveTo(34, -96, 46, -40, 40, 34);
  ctx.bezierCurveTo(36, 84, 24, 112, 0, 120);
  ctx.bezierCurveTo(-24, 112, -36, 84, -40, 34);
  ctx.bezierCurveTo(-46, -40, -34, -96, 0, -118);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // Racing stripe down the spine, flanked by pinstripes, with panel
  // seams, a dorsal antenna, pitot and exhaust stubs for scale.
  ctx.fillStyle = COLOURS.accent;
  ctx.beginPath();
  ctx.moveTo(-7, -112); ctx.lineTo(7, -112); ctx.lineTo(10, 108); ctx.lineTo(-10, 108);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#2e6fb7'; ctx.lineWidth = 2.4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 11, -104); ctx.lineTo(side * 15, 104); ctx.stroke();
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
    ctx.beginPath(); ctx.ellipse(side * 38, -84, 6, 11, side * 0.4, 0, 6.29); ctx.fill();
  }

  // Canopy with a sun glint.
  const glass = ctx.createLinearGradient(-30, -70, 30, 10);
  glass.addColorStop(0, '#7fc4e8'); glass.addColorStop(0.5, COLOURS.glass); glass.addColorStop(1, '#0e2436');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -34, 27, 52, 0, 0, 6.29); ctx.fill();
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
  ctx.strokeStyle = 'rgba(16,32,48,0.85)'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.ellipse(0, -34, 27, 52, 0, 0, 6.29); ctx.stroke();
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-24, -58); ctx.quadraticCurveTo(0, -50, 24, -58);
  ctx.moveTo(0, -86); ctx.lineTo(0, -56);
  ctx.moveTo(-26, -8); ctx.quadraticCurveTo(0, 0, 26, -8);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-11, -58, 7, 20, 0.35, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(190,230,255,0.35)';
  ctx.beginPath(); ctx.ellipse(13, -30, 6, 30, -0.18, 0, 6.29); ctx.fill();

  // Propeller disc at the nose, blurred by speed.
  ctx.save();
  ctx.translate(0, -122);
  ctx.fillStyle = 'rgba(30,40,52,0.16)';
  ctx.beginPath(); ctx.ellipse(0, 0, 78, 16, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(240,248,255,0.4)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, 0, 78, 16, 0, 0, 6.29); ctx.stroke();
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
    ctx.quadraticCurveTo(side * 52, -9, side * 76, -2);
    ctx.quadraticCurveTo(side * 52, 6, side * 8, 5);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Spinner cone with a highlight and backplate.
  ctx.fillStyle = '#22303e';
  ctx.beginPath(); ctx.ellipse(0, -118, 15, 9, 0, 0, 6.29); ctx.fill();
  const spinner = ctx.createRadialGradient(-4, -126, 2, 0, -120, 13);
  spinner.addColorStop(0, '#ffd9c9'); spinner.addColorStop(0.45, COLOURS.accent);
  spinner.addColorStop(1, '#8f2f14');
  ctx.fillStyle = spinner;
  ctx.beginPath(); ctx.arc(0, -121, 11, 0, 6.29); ctx.fill();

  // Exhaust wisps when the throttle is open.
  if (plane.throttle > 0.55 && plane.fuel > 0) {
    ctx.fillStyle = 'rgba(240,244,248,0.35)';
    for (let i = 0; i < 3; i++) {
      const t = (time * 2.4 + i / 3) % 1;
      ctx.beginPath();
      ctx.arc(26 + t * 16, 66 + t * 58, 5 + t * 13, 0, 6.29);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Cockpit view (C key): nose, coaming and a lit instrument panel with
// round dials, so the second camera still shows a flown aircraft.
function drawCockpit(ctx, { plane }) {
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
}
