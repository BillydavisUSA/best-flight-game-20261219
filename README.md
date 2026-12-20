[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/BillydavisUSA/best-flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/BillydavisUSA/best-flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

# Glacier Rush — K-17 Vesper

A real-time 3D canyon time-trial flight game in WebGL, written from scratch
with no libraries and no network access. Pilot the K-17 Vesper jet down a
glacier canyon: thread 12 gates, duck under three suspension bridges, and
keep the hull intact.

## Modes
Hit at least 8 of 12 gates and cross the orange finish arch to complete a
run; misses are tracked separately and zero-hit runs fail.
- **Glacier Rush** — day time trial down the canyon.
- **Ember Canyon** — low-fuel supply run at golden hour: thread the green
  supply rings to refuel (empty tank = glide, no thrust).
- **Night Run** — after dark under a 320 m ceiling; emissive bridge lamps
  and gates guide you.

## Controls
- Arrows / WASD or mouse-drag — fly (drag up to climb)
- Q / E, Shift, or mouse wheel — throttle
- C — camera (chase / cockpit / side tracking)
- P — pause (resume / restart / missions), R — restart, M — mute
- Touch — left joystick, THR +/− buttons, pause/camera buttons, tap cards

Consecutive hits build a chain multiplier (centre hits counted separately).
Terrain, water, bridge decks and towers damage the hull. Fixed-step
simulation with interpolated gate-plane crossing, so results do not drift
with frame rate. Grades S–D; S needs 11+ gates and 6+ centre hits.

## Tech
Hand-rolled WebGL1 renderer (vertex colours, directional light, exponential
fog, animated water sparkle), procedural terrain/river/forest/bridges,
primitive-built jet, canvas HUD with tapes, compass, attitude indicator and
moving minimap, synthesized engine audio. Everything is generated in code;
there are no assets to download.

Entry for make.fun "Make the best flight game":
https://make.fun/bounty/best-flight-game-20261219-1200

## Renderer
Hand-rolled WebGL1 pipeline: ACES filmic grade, hemisphere ambient,
height fog, procedural fragment-shader terrain (fbm patchiness, slope rock,
strata, noise snowline, forest AO), Fresnel water with sun-glint specular,
metal clearcoat jet shading, soft clouds, exhaust trail and ground shadow.
Fixed-seed procedural world (6,200 pines, 3 suspension bridges, lighthouse,
village, buoys) — deterministic, no assets, no network.

## Scoring & medals
Consecutive hits raise the chain multiplier (up to 2×); time, hull and remaining fuel add a finish bonus only on a completed run. Medals: ACE CHAIN,
CLEAN HULL, THREAD THE NEEDLE, NIGHT HAWK, MACH RUN. Grades S–D.

Terrain: 24 m grid, 124,000 triangles (2x the first 3D build), carved
river channel with gravel/wet-soil shoreline gradient, shallow-to-deep
water strips, meadow mottling, grass tufts and riparian bushes. First gate sits 350 m ahead of spawn; no start gantry. Forest geometry is chunked along the course and culled by distance.
