// Sunspill Skies operations catalog: the single source of truth that
// drives the flight model, the weather, the renderer grades, the
// briefing/hangar screen and the HUD decision aids. Regions set the
// terrain character and the alternate strip, weather presets set wind,
// visibility, rain, lightning and turbulence, aircraft set weight,
// stall, burn and wind resistance, and the twelve sorties are
// parameterised combinations of all three — no sortie is a reskin:
// payload, fuel state, altitude cap and hazards all reach the physics.

export const REGIONS = {
  sunspill: {
    id: 'sunspill', name: 'Sunspill Valley', water: 'river',
    terrainAmp: 1.0, baseAlt: 120, palette: 'morning',
    primary: 'RWY 09 · Sunspill Field', alternate: 'Miller Farm Strip',
    alternateX: -1750, alternateZ: 9800, hazard: 'radio towers',
  },
  redrock: {
    id: 'redrock', name: 'Redrock Canyon', water: 'gorge',
    terrainAmp: 1.45, baseAlt: 260, palette: 'dusk',
    primary: 'RWY 09 · Redrock Field', alternate: 'Dry Wash Strip',
    alternateX: 1680, alternateZ: 10200, hazard: 'canyon walls',
  },
  pinefire: {
    id: 'pinefire', name: 'Pinefire Ridge', water: 'lake',
    terrainAmp: 1.25, baseAlt: 340, palette: 'smoke',
    primary: 'RWY 09 · Pinefire Field', alternate: 'Lookout Meadow',
    alternateX: -1620, alternateZ: 9400, hazard: 'wildfire smoke',
  },
  kestrel: {
    id: 'kestrel', name: 'Kestrel Coast', water: 'ocean',
    terrainAmp: 0.9, baseAlt: 60, palette: 'storm',
    primary: 'RWY 09 · Kestrel Field', alternate: 'Lighthouse Strip',
    alternateX: 1780, alternateZ: 10600, hazard: 'storm cells',
  },
};

// sky is the renderer light grade; crosswind/headwind feed the ground
// track and the bingo-fuel maths, rain/lightning/turbulence feed the
// atmosphere overlay and the gust model, tempBias feeds engine temp.
export const WEATHER_PRESETS = {
  morning: { id: 'morning', label: 'Calm morning', sky: 'morning',
    crosswindKt: 0, headwindKt: 0, gust: 0, vis: 1.0,
    rain: 0, lightning: 0, turbulence: 0.08, tempBias: 0 },
  golden: { id: 'golden', label: 'Golden hour', sky: 'golden',
    crosswindKt: 5, headwindKt: 4, gust: 0.3, vis: 0.92,
    rain: 0, lightning: 0, turbulence: 0.22, tempBias: 3 },
  dusk: { id: 'dusk', label: 'Dusk crosswind', sky: 'dusk',
    crosswindKt: 11, headwindKt: 7, gust: 0.85, vis: 0.74,
    rain: 0, lightning: 0, turbulence: 0.4, tempBias: 1 },
  storm: { id: 'storm', label: 'Storm front', sky: 'storm',
    crosswindKt: 19, headwindKt: 14, gust: 1.5, vis: 0.42,
    rain: 0.95, lightning: 0.8, turbulence: 0.9, tempBias: -4 },
  night: { id: 'night', label: 'Night squall', sky: 'night',
    crosswindKt: 14, headwindKt: 10, gust: 1.1, vis: 0.36,
    rain: 0.55, lightning: 0.4, turbulence: 0.6, tempBias: -7 },
  smoke: { id: 'smoke', label: 'Wildfire smoke', sky: 'smoke',
    crosswindKt: 9, headwindKt: 5, gust: 0.7, vis: 0.5,
    rain: 0, lightning: 0, turbulence: 0.7, tempBias: 14 },
};

// emptyKg/payloadCap/maxFuel make gross weight real: a loaded tanker
// stalls faster, climbs slower and burns more than a light Cub.
export const AIRCRAFT_CATALOG = [
  { id: 'cub', name: 'Bush Cub S2', role: 'STOL', emptyKg: 520,
    payloadCap: 220, maxFuel: 100, burnRate: 0.82, cruiseKt: 104,
    stallKt: 46, hull: 100, windResist: 0.72, climbMul: 1.08,
    accent: '#e4572e', note: 'Light, forgiving, hates a crosswind.' },
  { id: 'twin', name: 'Courier Twin X4', role: 'SPEED', emptyKg: 980,
    payloadCap: 340, maxFuel: 132, burnRate: 1.12, cruiseKt: 148,
    stallKt: 62, hull: 95, windResist: 1.0, climbMul: 1.0,
    accent: '#2e86ab', note: 'Fast mail hauler; watch the stall.' },
  { id: 'rescue', name: 'Kestrel Amphibian', role: 'RESCUE', emptyKg: 1240,
    payloadCap: 500, maxFuel: 158, burnRate: 1.3, cruiseKt: 122,
    stallKt: 54, hull: 135, windResist: 1.28, climbMul: 0.94,
    accent: '#f2b134', note: 'Heavy, stable, shrugs off gusts.' },
  { id: 'tanker', name: 'Timber Tanker T8', role: 'FIRE', emptyKg: 1580,
    payloadCap: 900, maxFuel: 184, burnRate: 1.58, cruiseKt: 112,
    stallKt: 60, hull: 150, windResist: 1.36, climbMul: 0.86,
    accent: '#c0392b', note: 'Water bomber. Weight is the mission.' },
];

// Hangar upgrades, toggled on the briefing screen (keys 1-5). Every
// effect is applied in newAircraft / stepAircraft, none is cosmetic.
export const UPGRADES = [
  { id: 'auxTank', name: 'Aux Fuel Pod', key: '1',
    effect: '+25% fuel capacity', maxFuelMul: 1.25 },
  { id: 'turbo', name: 'Turbocharger', key: '2',
    effect: '+14% climb, hotter engine', climbMul: 1.14, tempBias: 6 },
  { id: 'heavyGear', name: 'Reinforced Gear', key: '3',
    effect: 'Hard landings hurt less', hardTol: 1.6 },
  { id: 'wxRadar', name: 'Doppler Wx Radar', key: '4',
    effect: 'Storm cells on the chart', radar: true },
  { id: 'cooling', name: 'Cowl Cooling Kit', key: '5',
    effect: 'Engine runs 12°C cooler', tempBias: -12 },
];

// Twelve sorties: 4 mission types x region/weather/aircraft gradients.
// fuelPct is of the recommended aircraft's tanks; payloadKg is aboard
// from brake release and moves stall speed, climb and burn all sortie.
export const MISSION_CATALOG = [
  { id: 'ring-run', name: 'Ring Run', type: 'corridor', region: 'sunspill',
    weather: 'morning', aircraft: 'cub', payloadKg: 40, fuelPct: 1.0,
    ringEvery: 1, startSpeed: 112, startAltitude: 1450, parSec: 210,
    reward: 1000, brief: 'Thread every amber ring down the valley, then land at Sunspill Field.',
    detail: 'Calm morning air. Learn the aircraft, chase the centre bonus.' },
  { id: 'low-and-fast', name: 'Low & Fast', type: 'corridor', region: 'sunspill',
    weather: 'golden', aircraft: 'twin', payloadKg: 120, fuelPct: 0.72,
    ringEvery: 1, startSpeed: 138, startAltitude: 760, altitudeCap: 900,
    parSec: 175, reward: 1400,
    brief: 'The same rings, flown under 900 ft. Towers crowd the line.',
    detail: 'A ceiling on altitude, a bonus for every ring taken low.' },
  { id: 'gusty-homecoming', name: 'Gusty Homecoming', type: 'divert', region: 'sunspill',
    weather: 'dusk', aircraft: 'cub', payloadKg: 90, fuelPct: 0.46,
    ringEvery: 2, startSpeed: 110, startAltitude: 1700, parSec: 230,
    reward: 1600, brief: 'A crosswind works the valley and the tanks start half full.',
    detail: 'Bingo fuel is real: push for home or divert to Miller Farm.' },
  { id: 'canyon-thread', name: 'Canyon Thread', type: 'corridor', region: 'redrock',
    weather: 'golden', aircraft: 'twin', payloadKg: 80, fuelPct: 0.8,
    ringEvery: 1, startSpeed: 132, startAltitude: 1500, parSec: 185,
    reward: 1700, brief: 'Redrock at golden hour: fast gates between canyon walls.',
    detail: 'Heavy twin, high stall speed, no room to float.' },
  { id: 'mail-drop', name: 'Mail Drop', type: 'drop', region: 'redrock',
    weather: 'dusk', aircraft: 'twin', payloadKg: 320, fuelPct: 0.62,
    ringEvery: 1, startSpeed: 126, startAltitude: 1650, parSec: 200,
    reward: 1900, brief: '320 kg of mail over the canyon, dusk closing in.',
    detail: 'Full payload: climb is thin and every knot of stall matters.' },
  { id: 'dry-wash-divert', name: 'Dry Wash Decision', type: 'divert', region: 'redrock',
    weather: 'storm', aircraft: 'rescue', payloadKg: 260, fuelPct: 0.5,
    ringEvery: 2, startSpeed: 118, startAltitude: 1900, parSec: 240,
    reward: 2400, brief: 'Storm front over Redrock with half tanks and a headwind.',
    detail: 'Do the bingo maths early. Dry Wash is closer than home.' },
  { id: 'smoke-patrol', name: 'Smoke Patrol', type: 'fire', region: 'pinefire',
    weather: 'smoke', aircraft: 'rescue', payloadKg: 300, fuelPct: 0.78,
    ringEvery: 1, startSpeed: 116, startAltitude: 1400, parSec: 215,
    reward: 2100, brief: 'Fly the fire line through wildfire smoke on Pinefire Ridge.',
    detail: 'Hot air cooks the engine. Watch the temperature gauge.' },
  { id: 'water-bomber', name: 'Water Bomber', type: 'fire', region: 'pinefire',
    weather: 'smoke', aircraft: 'tanker', payloadKg: 860, fuelPct: 0.7,
    ringEvery: 1, startSpeed: 108, startAltitude: 1250, altitudeCap: 1500,
    parSec: 235, reward: 2600,
    brief: '860 kg of water, low over the ridge, smoke in every valley.',
    detail: 'Near gross weight: stall speed is up, climb is a rumour.' },
  { id: 'ember-night', name: 'Ember Night', type: 'fire', region: 'pinefire',
    weather: 'night', aircraft: 'tanker', payloadKg: 640, fuelPct: 0.55,
    ringEvery: 2, startSpeed: 110, startAltitude: 1750, parSec: 250,
    reward: 3000, brief: 'Night squall over the burn scar. Embers and lightning.',
    detail: 'Low visibility, gusty, heavy. The alternate is Lookout Meadow.' },
  { id: 'coast-rescue', name: 'Coast Rescue', type: 'drop', region: 'kestrel',
    weather: 'storm', aircraft: 'rescue', payloadKg: 420, fuelPct: 0.74,
    ringEvery: 1, startSpeed: 120, startAltitude: 1350, parSec: 225,
    reward: 2800, brief: 'Rescue kit down the storm coast, rain on the windscreen.',
    detail: 'The amphibian earns its keep: stable in the gusts.' },
  { id: 'lighthouse-run', name: 'Lighthouse Run', type: 'corridor', region: 'kestrel',
    weather: 'night', aircraft: 'twin', payloadKg: 150, fuelPct: 0.66,
    ringEvery: 1, startSpeed: 134, startAltitude: 1550, parSec: 195,
    reward: 2900, brief: 'Night gates along the coast, lightning out to sea.',
    detail: 'Fast and dark. Fly the instruments, trust the chart.' },
  { id: 'bingo-at-kestrel', name: 'Bingo at Kestrel', type: 'divert', region: 'kestrel',
    weather: 'storm', aircraft: 'rescue', payloadKg: 380, fuelPct: 0.42,
    ringEvery: 2, startSpeed: 116, startAltitude: 1850, parSec: 245,
    reward: 3400, brief: 'Storm, headwind, 42% fuel. Push home or take the Lighthouse Strip.',
    detail: 'The full decision: bingo maths, crosswind, a short wet strip.' },
];

export function regionById(id) { return REGIONS[id] ?? REGIONS.sunspill; }
export function weatherById(id) { return WEATHER_PRESETS[id] ?? WEATHER_PRESETS.morning; }
export function aircraftById(id) {
  return AIRCRAFT_CATALOG.find((a) => a.id === id) ?? AIRCRAFT_CATALOG[0];
}
export function upgradeById(id) { return UPGRADES.find((u) => u.id === id) ?? null; }

// Gross-weight coupling: fuel and payload move the stall speed with
// sqrt(weight), climb inversely, and burn with weight^0.8. Reference
// weight is empty + half payload + half fuel, so a typical sortie
// sits near factor 1 and extremes are felt, not fatal.
export function weightEffects(spec, payloadKg, fuelUnits) {
  const fuelKg = Math.max(0, fuelUnits) * 2.2;
  const grossKg = spec.emptyKg + payloadKg + fuelKg;
  const refKg = spec.emptyKg + spec.payloadCap * 0.5 + spec.maxFuel * 1.1;
  const factor = grossKg / refKg;
  return {
    grossKg: Math.round(grossKg),
    factor,
    stallKt: spec.stallKt * Math.sqrt(factor),
    climbMul: spec.climbMul / Math.sqrt(factor),
    burnMul: Math.pow(factor, 0.8),
  };
}

// Fuel needed to cover distM at the current ground speed, burning at
// the current throttle/weight rate, plus a fixed reserve. Headwind
// stretches the time aloft, which is how a storm turns into a divert.
export function fuelNeeded(distM, speedKt, headwindKt, burnPerSec) {
  const groundKt = Math.max(38, speedKt - headwindKt);
  const seconds = Math.max(0, distM) / (groundKt * 0.514);
  return seconds * burnPerSec;
}
export const BINGO_RESERVE = 10; // fuel units kept in hand, always
