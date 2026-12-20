// Twelve sorties, built from the operations catalog: each mission
// binds a region, a weather preset, a recommended aircraft, a payload
// and a fuel state, and every one of those numbers reaches the flight
// model, the renderer grade and the briefing screen.

import {
  MISSION_CATALOG, regionById, weatherById, aircraftById,
} from './catalog.js';

export const MISSIONS = MISSION_CATALOG.map((m) => {
  const region = regionById(m.region);
  const weather = weatherById(m.weather);
  const spec = aircraftById(m.aircraft);
  return {
    ...m,
    regionName: region.name,
    weatherLabel: weather.label,
    light: weather.sky,
    wind: weather.crosswindKt,
    headwind: weather.headwindKt,
    gusts: weather.gust,
    turbulence: weather.turbulence,
    rain: weather.rain,
    lightning: weather.lightning,
    vis: weather.vis,
    tempBias: weather.tempBias,
    fuel: Math.round(spec.maxFuel * m.fuelPct),
    aircraftName: spec.name,
    primaryName: region.primary,
    alternateName: region.alternate,
    hazard: region.hazard,
  };
});

export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}

// The verdict line on the results screen, graded on rings, landing and
// what is left of the aircraft. A diverted arrival counts as airmanship,
// not failure: it grades on the same scale with its own line.
export function gradeSortie({ rings, ringTotal, landed, smooth, hull, score, diverted }) {
  if (!landed && hull <= 0) return { grade: '—', line: 'The valley keeps this one. Walk home, fly again.' };
  if (!landed) return { grade: 'C', line: 'You flew the course but never put her down.' };
  const ringShare = ringTotal ? rings / ringTotal : 0;
  if (diverted && hull > 60) return { grade: 'A', line: 'Bingo called, alternate taken, aircraft intact. Textbook.' };
  if (ringShare >= 0.9 && smooth && hull > 70) return { grade: 'S', line: 'A postcard sortie. The tower crew applauded.' };
  if (ringShare >= 0.75 && hull > 45) return { grade: 'A', line: 'Clean flying, and home in one piece.' };
  if (ringShare >= 0.5) return { grade: 'B', line: 'Home safe. The rings you missed are still up there.' };
  if (score > 0) return { grade: 'C', line: 'Landed, which is the part that matters most.' };
  return { grade: 'D', line: 'Any landing you walk away from…' };
}
