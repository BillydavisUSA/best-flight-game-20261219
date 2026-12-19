// The valley: a seeded course of rings, radio towers, drifting balloons,
// cloud banks and two ridges of peaks, ending at the Sunspill runway.
// Positions are metres along the course (z), feet across it (x) and feet
// above the valley floor (y).

import { COURSE } from './config.js';
import { makeRandom, clamp } from './random.js';

export function buildWorld(seed, mission) {
  const rng = makeRandom(seed);
  const rings = [];
  let ringX = 0, ringY = mission.startAltitude;
  for (let z = COURSE.firstRing, i = 0; z < COURSE.length - 2600; z += COURSE.ringSpacing, i++) {
    // Rings wander gently so the line rewards planning, never luck.
    ringX = clamp(ringX + rng.range(-1050, 1050), -1500, 1500);
    const cap = mission.altitudeCap ? mission.altitudeCap - 140 : 2600;
    ringY = clamp(ringY + rng.range(-620, 620), 520, cap);
    if (i % mission.ringEvery === 0) {
      rings.push({ z, x: ringX, y: ringY, radius: COURSE.ringRadius, state: 'waiting' });
    }
  }

  const obstacles = [];
  for (let z = 1900; z < COURSE.length - 1600; z += rng.range(850, 1350)) {
    const nearRing = rings.some((r) => Math.abs(r.z - z) < 240);
    if (nearRing) continue;
    if (rng.next() < 0.55) {
      obstacles.push({ kind: 'tower', z, x: rng.range(-1900, 1900),
        height: rng.range(620, 1180), radius: 90, counted: false });
    } else {
      obstacles.push({ kind: 'balloon', z, x: rng.range(-1600, 1600),
        y: rng.range(800, 2300), radius: 170, drift: rng.range(-14, 14),
        hue: rng.pick(['#e4572e', '#2e86ab', '#f2b134', '#7d5ba6']), counted: false });
    }
  }

  const clouds = [];
  for (let i = 0; i < 90; i++) {
    clouds.push({ z: rng.range(-600, COURSE.length), x: rng.range(-6200, 6200),
      y: rng.range(2600, 4300), scale: rng.range(0.45, 1.25), puff: rng.int(4, 7), seed: rng.int(1, 9999) });
  }

  const peaks = [];
  for (let side = -1; side <= 1; side += 2) {
    for (let z = -1200; z < COURSE.length + 6000; z += rng.range(900, 1700)) {
      peaks.push({ side, z, x: side * rng.range(3400, 6200),
        height: rng.range(1500, 3400), width: rng.range(1500, 2800), seed: rng.int(1, 9999) });
    }
  }

  return {
    seed, rings, obstacles, clouds, peaks,
    runway: { z: COURSE.length, x: 0, length: 2400, width: 300, heading: 90 },
    birds: makeBirdFlocks(rng),
  };
}

function makeBirdFlocks(rng) {
  const flocks = [];
  for (let i = 0; i < 7; i++) {
    flocks.push({ z: rng.range(3000, COURSE.length - 4000), x: rng.range(-1400, 1400),
      y: rng.range(1100, 2100), phase: rng.range(0, 6.28), count: rng.int(5, 9) });
  }
  return flocks;
}

// Rolling ground height away from the centreline: flat fields in the
// middle, rising shoulders toward the ridges. Used for collision and for
// shading the ground mesh.
export function groundHeight(x) {
  const ax = Math.abs(x);
  if (ax < 2100) return 0;
  const t = clamp((ax - 2100) / 2600, 0, 1);
  return t * t * 1500;
}

export function nextRing(world) {
  return world.rings.find((r) => r.state === 'waiting') ?? null;
}
