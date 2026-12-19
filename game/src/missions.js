// Three sorties over the same valley, each asking a different question of
// the pilot: thread every ring, thread them low and fast, or bring the
// aircraft home through gusty air with the fuel gauge watching.

export const MISSIONS = [
  {
    id: 'ring-run',
    name: 'Ring Run',
    brief: 'Thread every amber ring down the valley, then land at Sunspill Field.',
    detail: 'Calm morning air. Learn the aircraft, chase the centre bonus.',
    wind: 0, gusts: 0, fuel: 100, ringEvery: 1, timeBonus: 0,
    startSpeed: 118, startAltitude: 1450,
  },
  {
    id: 'low-and-fast',
    name: 'Low & Fast',
    brief: 'The same rings, flown under 900 ft. Towers and balloons crowd the line.',
    detail: 'A ceiling on altitude, a bonus for every ring taken low.',
    wind: 4, gusts: 0.35, fuel: 88, ringEvery: 1, timeBonus: 6,
    startSpeed: 132, startAltitude: 760, altitudeCap: 900,
  },
  {
    id: 'gusty-homecoming',
    name: 'Gusty Homecoming',
    brief: 'A crosswind works the valley and the tanks start half full.',
    detail: 'Throttle discipline is the whole game. Land smooth or not at all.',
    wind: 11, gusts: 1, fuel: 54, ringEvery: 2, timeBonus: 0,
    startSpeed: 112, startAltitude: 1700,
  },
];

export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}

// The verdict line on the results screen, graded on rings, landing and
// what is left of the aircraft.
export function gradeSortie({ rings, ringTotal, landed, smooth, hull, score }) {
  if (!landed && hull <= 0) return { grade: '—', line: 'The valley keeps this one. Walk home, fly again.' };
  if (!landed) return { grade: 'C', line: 'You flew the course but never put her down at Sunspill.' };
  const ringShare = ringTotal ? rings / ringTotal : 0;
  if (ringShare >= 0.9 && smooth && hull > 70) return { grade: 'S', line: 'A postcard sortie. The tower crew applauded.' };
  if (ringShare >= 0.75 && hull > 45) return { grade: 'A', line: 'Clean flying, and home in one piece.' };
  if (ringShare >= 0.5) return { grade: 'B', line: 'Home safe. The rings you missed are still up there.' };
  if (score > 0) return { grade: 'C', line: 'Landed, which is the part that matters most.' };
  return { grade: 'D', line: 'Any landing you walk away from…' };
}
