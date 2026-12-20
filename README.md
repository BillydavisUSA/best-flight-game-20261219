[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/BillydavisUSA/best-flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/BillydavisUSA/best-flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

# Glacier Rush — K-17 Vesper

A real-time 3D flight game in WebGL, written from scratch with no
libraries and no network access. Two maps share day/night and
clear/rain/blizzard/random weather, chosen before every flight.

## Maps
- **Glacier Canyon (gate run)** — thread 12 gates down a glacier canyon,
  hit at least 8, and cross the orange finish arch. A fire station with
  hose tower, helipad helicopter and ladder trucks sits on the right
  bank before the first bridge. Misses are tracked
  separately; zero-hit runs fail. No forced supply or ceiling tasks.
- **Storm Archipelago (free flight)** — twelve irregular islands: a large
  main island with a bay and port town, an airport island with a lit
  runway, lighthouse and sea-arch islands, outer-island villages and
  long ridge islands in open ocean. No gates, no timer, no forced finish:
  turn a full 360 degrees, thread the rock arch,
  and use the return-to-islands guidance over open sea (B returns to the bay).
  The 960 m runway is landable in both directions: press G for gear,
  follow the approach banner (distance, glide, centreline), flare and
  touch down gently and aligned, brake with Space/S, steer with A/D,
  then throttle up and pull up at 66 m/s to take off again. A gear-up,
  misaligned, wing-down, nose-first, too-fast or high-sink touchdown
  still crashes, as does touching ground anywhere else.

Weather changes wind, visibility and precipitation (independent 3D
rain/snow particles; each rain session draws one slant within 15 degrees
of vertical and every drop shares it,
never in the cockpit), never the gate rules or scoring. Random weather is
drawn once per menu start; quick retry keeps the actual weather.

Both canyon walls carry a continuous instanced forest (269,284 trees on
map 1, 95,755 on map 2; ~6 m grid in the main band with overlapping
crowns). Crash rules: water never burns; rain and blizzard douse land
fires with no rescue dispatch. A clear-weather land crash ignites the
wreck and the surrounding forest: fire spreads tree to tree (wind-biased)
and crowns char down to black trunks. On map 1 the station helicopter is
dispatched with a Bambi bucket -- it scoops from the river, then makes a
forward pass over the fire releasing a real droplet stream that arcs
under gravity, splashes where it lands, and only extinguishes trees
inside the wetted footprint. Each trip removes a proportional share of
the current fire over a number of trips set by the station-to-fire
distance (100 m = 1 trip, 700 m = 3, 2400 m = 7, interpolated between),
so the patch shrinks evenly and the final trip finishes it. After a
crash, REVIVE (R) respawns the player while the crash site, helicopter
firefighting and burned forest persist and keep running; RESTART
(Shift+R) is the separate full reset.

## Controls
- Arrows / WASD or mouse-drag — fly (drag up to climb)
- Q / E, Shift, or mouse wheel — throttle
- C — camera (chase / cockpit / side tracking), B — return to bay (map 2)
- G — landing gear (map 2), Space / S — wheel brakes on rollout
- P — pause (resume / restart / menu), R — restart, M — mute
- Menu — 1/2 map, T time, W weather, Enter start; or tap/click
- Touch — left joystick, THR +/− buttons, pause/camera buttons, tap menu

Consecutive gate hits build a chain multiplier (centre hits counted
separately). ANY contact -- terrain, water, bridge deck or tower, tree,
rock or building -- crashes the jet immediately on first touch; the one
exception is a proper gear-down runway touchdown on map 2 (above).
Fixed-step simulation with interpolated gate-plane crossing, so results
do not drift with frame rate. Grades S–D; S needs 11+ gates and 6+ centre
hits. Best scores are kept per map/time/weather.

## Tech
Hand-rolled WebGL1 renderer (ACES grade, hemisphere ambient, height fog,
procedural terrain shader, Fresnel water, soft clouds, GPU-instanced
forest with chunk/LOD culling and a wildfire simulation), procedural
canyon/archipelago worlds, primitive-built 11k-triangle jet, canvas HUD
with tapes, compass, attitude indicator and moving minimap/radar,
synthesized engine audio. Everything is generated in code; there are no
assets to download and no network access.

Entry for make.fun "Make the best flight game":
https://make.fun/bounty/best-flight-game-20261219-1200
