// Flight model with coupled systems: gross weight (payload + fuel)
// moves stall speed, climb and burn together; engine temperature
// follows throttle, weather and upgrades and derates power when hot;
// crosswind drift is divided by the airframe's wind resistance.
// Throttle feeds speed, pitch trades speed for altitude, bank turns
// the heading and bleeds speed, and the wing stalls at the weight-
// adjusted stall speed, not a fixed number.

import { PLANE, COURSE } from './config.js';
import { clamp, damp, wrapDegrees } from './random.js';
import { groundHeight } from './world.js';
import { aircraftById, upgradeById, weightEffects } from './catalog.js';

// mission: catalog sortie; aircraftId/upgrades: hangar choices. Fuel
// starts at the mission's fuelPct of THIS aircraft's (upgraded) tanks,
// payload is capped by the airframe, hull comes from the catalog.
export function newAircraft(mission, aircraftId, upgrades = []) {
  const spec = aircraftById(aircraftId ?? mission.aircraft);
  const fitted = upgrades.map(upgradeById).filter(Boolean);
  const maxFuel = Math.round(spec.maxFuel
    * fitted.reduce((m, u) => m * (u.maxFuelMul ?? 1), 1));
  const payloadKg = Math.min(mission.payloadKg ?? 0, spec.payloadCap);
  const fuel = Math.round(maxFuel * (mission.fuelPct ?? 1));
  const plane = {
    z: 0, x: 0, y: mission.startAltitude,
    speed: mission.startSpeed, heading: 90, // due east, down the valley
    pitch: 0, bank: 0, throttle: 0.62,
    fuel, maxFuel, hull: spec.hull, maxHull: spec.hull,
    spec, payloadKg, upgrades: [...upgrades],
    engineTemp: 74, gLoad: 1, stallKt: spec.stallKt,
    grossKg: 0, burnPerSec: 0, overheated: false,
    verticalSpeed: 0, stalled: false, grounded: false,
    propAngle: 0, shake: 0,
  };
  refreshWeight(plane);
  return plane;
}

function refreshWeight(plane) {
  const w = weightEffects(plane.spec, plane.payloadKg, plane.fuel);
  plane.grossKg = w.grossKg;
  plane.stallKt = w.stallKt;
  plane.climbMul = w.climbMul;
  plane.burnMul = w.burnMul;
  return w;
}

// controls: { pitch: -1..1 (pull up positive), roll: -1..1, throttleDelta }
export function stepAircraft(plane, controls, mission, time, dt) {
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt, 0, 1);
  const authority = clamp(plane.speed / plane.spec.cruiseKt, 0.35, 1.25);
  const w = refreshWeight(plane);
  const fitted = plane.upgrades.map(upgradeById).filter(Boolean);
  const climbMul = w.climbMul
    * fitted.reduce((m, u) => m * (u.climbMul ?? 1), 1);

  // Engine temperature: throttle and hot smoky air push it up, speed
  // (cooling airflow) and the cooling kit pull it down. Past 112C the
  // engine derates; past 124C it starts eating the hull.
  const tempBias = (mission.tempBias ?? 0)
    + fitted.reduce((s, u) => s + (u.tempBias ?? 0), 0);
  const tempTarget = plane.fuel > 0
    ? 58 + plane.throttle * 52 + tempBias
      + Math.max(0, plane.pitch) * 0.35 - Math.max(0, plane.speed - 110) * 0.12
    : 40;
  plane.engineTemp = damp(plane.engineTemp, tempTarget, 0.22, dt);
  plane.overheated = plane.engineTemp > 112;
  if (plane.engineTemp > 124 && !plane.grounded) {
    plane.hull = Math.max(0, plane.hull - dt * 1.6);
  }
  const derate = plane.overheated
    ? clamp(1 - (plane.engineTemp - 112) * 0.03, 0.55, 1) : 1;

  plane.pitch = damp(plane.pitch, controls.pitch * PLANE.maxPitch, 3.2, dt);
  plane.bank = damp(plane.bank, controls.roll * PLANE.maxBank, 3.6, dt);
  plane.gLoad = 1 / Math.max(0.45, Math.cos(plane.bank * Math.PI / 180));

  const engine = plane.fuel > 0 ? plane.throttle * derate : 0;
  // Heavier aircraft accelerate slower on the same thrust.
  const thrust = engine * 30 / Math.sqrt(w.factor);
  // Quadratic drag sets the speeds: ~119 kt at cruise throttle for the
  // reference airframe, faster types drag less per knot of cruise.
  const dragK = 0.0013 * Math.pow(118 / plane.spec.cruiseKt, 2);
  const drag = dragK * plane.speed * plane.speed + Math.abs(plane.bank) * 0.05;
  const gravityTrade = -Math.sin(plane.pitch * Math.PI / 180) * 30;
  plane.speed = clamp(plane.speed + (thrust - drag + gravityTrade) * dt, 0, PLANE.maxSpeed);

  plane.stalled = plane.speed < plane.stallKt && !plane.grounded;
  if (plane.stalled) plane.pitch = damp(plane.pitch, -13, 1.6, dt); // nose drops
  const lift = plane.stalled ? 0.25 : 1;
  // Below approach speed the aircraft sinks unless power carries it:
  // this is what makes a landing approach a descent, not a hover.
  const approachKt = plane.stallKt * 1.55;
  const lowSpeedSink = Math.max(0, approachKt - plane.speed) * 0.42 * (1 - engine * 0.55);
  plane.verticalSpeed = (Math.sin(plane.pitch * Math.PI / 180) * plane.speed * 1.18 * lift
    - lowSpeedSink) * (plane.pitch > 0 ? climbMul : 1)
    - (plane.stalled ? 2600 : 0) / 60;
  plane.y += plane.verticalSpeed * dt;
  plane.y = Math.min(plane.y, PLANE.ceiling);

  const turn = Math.tan(plane.bank * Math.PI / 180) * 13 * authority;
  plane.heading = wrapDegrees(plane.heading + turn * dt);

  // Ground track: heading 90 flies +z down the valley; the crosswind
  // pushes x (heavy, stable airframes shrug it off) and the headwind
  // stretches time aloft, which is what makes bingo fuel bite.
  const rad = (plane.heading - 90) * Math.PI / 180;
  const groundKt = Math.max(0, plane.speed - (mission.headwind ?? 0)
    * Math.cos(rad));
  const metresPerSecond = groundKt * 0.514;
  plane.z += Math.cos(rad) * metresPerSecond * dt;
  plane.x += Math.sin(rad) * plane.speed * 0.514 * dt * 3.28
    + (mission.wind ?? 0) * dt * 2.2 / plane.spec.windResist;
  plane.x = clamp(plane.x, -COURSE.valleyHalfWidth - 900, COURSE.valleyHalfWidth + 900);

  const gustAmp = (mission.gusts ?? 0) / plane.spec.windResist;
  if (gustAmp > 0 && !plane.grounded) {
    const gust = Math.sin(time * 1.7) * Math.sin(time * 0.43 + 2) * gustAmp;
    plane.y += gust * 26 * dt;
    plane.shake = damp(plane.shake, Math.abs(gust), 2, dt);
  } else {
    plane.shake = damp(plane.shake, 0, 3, dt);
  }

  // Burn: throttle, airframe and gross weight together. This same
  // rate feeds the bingo-fuel prediction in the HUD.
  plane.burnPerSec = (0.06 + plane.throttle * 0.22)
    * plane.spec.burnRate * w.burnMul;
  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - dt * plane.burnPerSec);
  }
  plane.propAngle += dt * (6 + engine * 46);
  return plane;
}

// What the ground does to the aircraft this step: nothing, a landing
// at the primary, a diverted landing at the shorter alternate strip,
// a field landing, or the end of the sortie.
export function groundContact(plane, world) {
  const floor = groundHeight(plane.x);
  if (plane.y > floor + 6) { plane.grounded = false; return null; }
  const sink = -plane.verticalSpeed * 60; // feet per minute, positive down
  plane.y = floor;
  const fitted = plane.upgrades.map(upgradeById).filter(Boolean);
  const hardTol = fitted.reduce((m, u) => m * (u.hardTol ?? 1), 1);
  const strips = [
    { kind: 'landed', strip: world.runway },
    ...(world.alternate ? [{ kind: 'diverted', strip: world.alternate }] : []),
  ];
  for (const { kind, strip } of strips) {
    const onStrip = Math.abs(plane.x - strip.x) < strip.width / 2
      && plane.z > strip.z - 300
      && plane.z < strip.z + strip.length;
    if (onStrip && Math.abs(plane.bank) < 16 && plane.speed < 150) {
      plane.grounded = true;
      return {
        kind, smooth: sink < 780, hard: sink >= 1500 * hardTol, sink,
        stripName: strip.name ?? 'RWY 09',
      };
    }
  }
  if (plane.speed < 78 && Math.abs(plane.bank) < 22 && floor === 0) {
    plane.grounded = true;
    return { kind: 'field-landing', smooth: false, hard: sink >= 700 * hardTol, sink };
  }
  return { kind: 'crash', smooth: false, hard: true, sink };
}
