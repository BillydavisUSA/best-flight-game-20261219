// Flight model: throttle feeds speed, pitch trades speed for altitude,
// bank turns the heading and bleeds a little speed, and the wing stalls
// when the pilot asks for climb the airspeed cannot pay for.

import { PLANE, COURSE } from './config.js';
import { clamp, damp, wrapDegrees } from './random.js';
import { groundHeight } from './world.js';

export function newAircraft(mission) {
  return {
    z: 0, x: 0, y: mission.startAltitude,
    speed: mission.startSpeed, heading: 90, // due east, down the valley
    pitch: 0, bank: 0, throttle: 0.62,
    fuel: mission.fuel, hull: 100,
    verticalSpeed: 0, stalled: false, grounded: false,
    propAngle: 0, shake: 0,
  };
}

// controls: { pitch: -1..1 (pull up positive), roll: -1..1, throttleDelta }
export function stepAircraft(plane, controls, mission, time, dt) {
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt, 0, 1);
  const authority = clamp(plane.speed / PLANE.cruiseSpeed, 0.35, 1.25);

  plane.pitch = damp(plane.pitch, controls.pitch * PLANE.maxPitch, 3.2, dt);
  plane.bank = damp(plane.bank, controls.roll * PLANE.maxBank, 3.6, dt);

  const engine = plane.fuel > 0 ? plane.throttle : 0;
  const thrust = engine * 30;                                  // knots per second
  // Quadratic drag sets the speeds: ~119 kt at cruise throttle,
  // ~152 kt flat out, and a dive is the only way past that.
  const drag = 0.0013 * plane.speed * plane.speed + Math.abs(plane.bank) * 0.05;
  const gravityTrade = -Math.sin(plane.pitch * Math.PI / 180) * 30;
  plane.speed = clamp(plane.speed + (thrust - drag + gravityTrade) * dt, 0, PLANE.maxSpeed);

  plane.stalled = plane.speed < PLANE.stallSpeed && !plane.grounded;
  if (plane.stalled) plane.pitch = damp(plane.pitch, -13, 1.6, dt); // nose drops
  const lift = plane.stalled ? 0.25 : 1;
  // Below approach speed the aircraft sinks unless power carries it:
  // this is what makes a landing approach a descent, not a hover.
  const lowSpeedSink = Math.max(0, 112 - plane.speed) * 0.42 * (1 - engine * 0.55);
  plane.verticalSpeed = Math.sin(plane.pitch * Math.PI / 180) * plane.speed * 1.18 * lift
    - (plane.stalled ? 2600 : 0) / 60 - lowSpeedSink;
  plane.y += plane.verticalSpeed * dt * 1.0;
  plane.y = Math.min(plane.y, PLANE.ceiling);

  const turn = Math.tan(plane.bank * Math.PI / 180) * 13 * authority;
  plane.heading = wrapDegrees(plane.heading + turn * dt);

  // Ground track: heading 90 flies +z down the valley; the crosswind
  // pushes x and gusts roughen the ride.
  const rad = (plane.heading - 90) * Math.PI / 180;
  const metresPerSecond = plane.speed * 0.514;
  plane.z += Math.cos(rad) * metresPerSecond * dt;
  plane.x += Math.sin(rad) * metresPerSecond * dt * 3.28
    + mission.wind * dt * 2.2;
  plane.x = clamp(plane.x, -COURSE.valleyHalfWidth - 900, COURSE.valleyHalfWidth + 900);

  if (mission.gusts > 0 && !plane.grounded) {
    const gust = Math.sin(time * 1.7) * Math.sin(time * 0.43 + 2) * mission.gusts;
    plane.y += gust * 26 * dt;
    plane.shake = damp(plane.shake, Math.abs(gust), 2, dt);
  } else {
    plane.shake = damp(plane.shake, 0, 3, dt);
  }

  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - dt * (0.06 + plane.throttle * 0.22));
  }
  plane.propAngle += dt * (6 + engine * 46);
  return plane;
}

// What the ground does to the aircraft this step: nothing, a landing, a
// scrape, or the end of the sortie.
export function groundContact(plane, world) {
  const floor = groundHeight(plane.x);
  if (plane.y > floor + 6) { plane.grounded = false; return null; }
  const onRunway = Math.abs(plane.x - world.runway.x) < world.runway.width / 2
    && plane.z > world.runway.z - 300
    && plane.z < world.runway.z + world.runway.length;
  const sink = -plane.verticalSpeed * 60; // feet per minute, positive down
  plane.y = floor;
  if (onRunway && Math.abs(plane.bank) < 16 && plane.speed < 150) {
    plane.grounded = true;
    return { kind: 'landed', smooth: sink < 780, hard: sink >= 1500, sink };
  }
  if (plane.speed < 78 && Math.abs(plane.bank) < 22 && floor === 0) {
    plane.grounded = true;
    return { kind: 'field-landing', smooth: false, hard: sink >= 700, sink };
  }
  return { kind: 'crash', smooth: false, hard: true, sink };
}
