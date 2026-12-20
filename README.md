# best-flight-game-20261219

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/BillydavisUSA/best-flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/BillydavisUSA/best-flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Sunspill Skies** — a flight-operations game entered in the
[Make the best flight game](https://make.fun/bounty/best-flight-game-20261219-1200)
bounty on make.fun. Twelve sorties across four regions (Sunspill
Valley, Redrock Canyon, Pinefire Ridge, Kestrel Coast) and six
weather presets — calm morning, golden hour, dusk crosswind, storm
front, night squall and wildfire smoke, with rain slanted by the
crosswind, lightning cells, emissive runway/PAPI lights and fire
smoke columns. Four aircraft (Bush Cub, Courier Twin, Kestrel
Amphibian, Timber Tanker) and five hangar upgrades feed a coupled
flight model: payload and fuel move gross weight, stall speed, climb
and burn together; engine temperature follows throttle and weather
and derates power when hot; headwind stretches time aloft until the
bingo-fuel banner prices the decision — push for the primary, or
press V and divert to the shorter alternate strip for 65% pay.
The briefing room briefs every sortie with a tactical chart, hangar
and dispatch maths (gross weight, stall, fuel margin) before brake
release. In flight: airspeed/altitude tapes, heading compass with
target bug, artificial horizon, throttle/fuel/hull/engine-temp
gauges, flight-data panel, weather-radar chart with storm cells and
the alternate, and a cockpit camera with GPS moving-map,
annunciators, throttle quadrant and yoke. The results page is a
4 Hz flight-data-recorder debrief: altitude vs terrain, airspeed vs
the weight-adjusted stall line, fuel vs bingo, temperature/g, event
pins, five-dimension pilot assessment and the full flight log.

Controls: briefing — ←/→ sortie, ↑/↓ aircraft, 1–5 upgrades, Enter
take off. Flying — arrow keys or WASD to pitch and bank, Shift/Ctrl
throttle, or hold the mouse and steer; touch joystick and throttle
buttons on phones. V divert, P pause, R restart, C camera
(chase/cockpit), L light/weather grade, M mute.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Any static file server pointed at `game/` works too; the game is plain
HTML/CSS/JS with no build step, no library and no network request.
Handing in: `MAKEFUN_OUTPUT_DIR=out node main.ts` writes the dossier.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
