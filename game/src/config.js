// Sunspill Skies: every tunable in one place. Units are pilot-friendly:
// speed in knots, altitude in feet, heading in degrees, distance in metres
// along the course. The world is a long valley the aircraft flies down.

export const VIEW = { width: 1280, height: 720, horizon: 0.46, fov: 620 };

export const PLANE = {
  minSpeed: 52,          // knots; below this the wing stalls
  stallSpeed: 58,
  maxSpeed: 196,
  cruiseSpeed: 118,
  climbRate: 2600,       // feet per minute at full pitch
  turnRate: 42,          // degrees per second at full bank
  maxBank: 58,           // degrees
  maxPitch: 24,
  startAltitude: 1450,   // feet above the valley floor
  ceiling: 5200,
  fuelMinutes: 4.2,     // at full throttle; sipping extends a sortie
};

export const COURSE = {
  length: 15000,         // metres to the home runway threshold
  ringSpacing: 980,
  firstRing: 1400,
  ringRadius: 150,       // feet of sky the ring frames
  valleyHalfWidth: 2600, // feet either side of the centreline
};

export const SCORE = {
  ring: 100,
  ringCentreBonus: 60,   // threading the middle pays extra
  nearMiss: 25,          // brushing past a tower or balloon
  landing: 400,
  smoothLanding: 250,    // gentle sink rate on touchdown
  fuelBonusPerUnit: 3,
  hullBonusPerUnit: 4,
};

export const COLOURS = {
  skyTop: '#2e6fb7', skyMid: '#7db8dd', skyLow: '#f6d9a8',
  sun: '#fff3c4', farPeak: '#5d7fa6', nearPeak: '#3d5a78',
  snow: '#eef4f8', fieldA: '#79a84b', fieldB: '#6b9c42',
  fieldC: '#a9b356', fieldD: '#87a04e', river: '#4d93c4',
  runway: '#3c4148', runwayLine: '#f4f1e4',
  ring: '#ffb02e', ringNext: '#ffd23e', ringDone: '#57d977',
  hull: '#e8eef4', hullShade: '#9fb4c6', accent: '#e4572e',
  glass: '#17384f', panel: 'rgba(10,22,36,0.72)',
  ink: '#f2f7fb', dim: '#a9c2d4', warn: '#ffcf3f', danger: '#ff5a4e',
};
