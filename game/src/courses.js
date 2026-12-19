// Course definitions for Skyline Courier.
// Each course is a deterministic sequence of target rings, obstacles and a
// final runway, laid out along +Z. Lateral position is X, altitude is Y.
// A seeded generator keeps every run (and every screenshot) identical.

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COURSE_DEFS = [
  {
    id: 'valley',
    name: 'Dawn Valley',
    tagline: 'Green hills, a silver river, first light.',
    seed: 1201,
    ringCount: 10,
    ringRadius: 36,
    spacing: 430,
    baseHeading: 42,
    parTime: 62,
    rivalSpeed: 96,
    wind: 0,
    obstacleKinds: ['tower', 'balloon', 'pillar'],
    obstacleCount: 12,
    palette: {
      skyTop: '#2e5f9e', skyMid: '#7fb2dd', skyLow: '#f6c98b', horizon: '#f9dcab',
      sun: '#fff3c4', farHill: '#5d84a6', nearHill: '#3f7a4e', hillShade: '#2f5f3c',
      groundA: '#69a854', groundB: '#5b9a49', river: '#7fd4e8', cloud: 'rgba(255,250,240,0.85)',
      fog: 'rgba(249,220,171,',
    },
  },
  {
    id: 'canyon',
    name: 'Canyon Run',
    tagline: 'Red rock walls and stone pillars. Thread the needle.',
    seed: 2207,
    ringCount: 12,
    ringRadius: 31,
    spacing: 400,
    baseHeading: 118,
    parTime: 66,
    rivalSpeed: 104,
    wind: 6,
    obstacleKinds: ['pillar', 'pillar', 'balloon', 'tower'],
    obstacleCount: 18,
    palette: {
      skyTop: '#3a6ea8', skyMid: '#a8c8e4', skyLow: '#f2b879', horizon: '#f7cf9d',
      sun: '#fff7d6', farHill: '#b0704f', nearHill: '#9c4f30', hillShade: '#7c3a22',
      groundA: '#c98a52', groundB: '#bb7a45', river: '#8fd0d8', cloud: 'rgba(255,246,232,0.8)',
      fog: 'rgba(247,207,157,',
    },
  },
  {
    id: 'night',
    name: 'Night Storm',
    tagline: 'City lights below, gusts and rain above. Stay sharp.',
    seed: 3313,
    ringCount: 12,
    ringRadius: 29,
    spacing: 410,
    baseHeading: 305,
    parTime: 70,
    rivalSpeed: 110,
    wind: 22,
    obstacleKinds: ['building', 'tower', 'building', 'balloon'],
    obstacleCount: 18,
    palette: {
      skyTop: '#060b26', skyMid: '#14224d', skyLow: '#33477e', horizon: '#4a5f96',
      sun: '#eef2ff', farHill: '#101c3d', nearHill: '#16264c', hillShade: '#0b152e',
      groundA: '#131f3a', groundB: '#101a31', river: '#2c4a7d', cloud: 'rgba(120,140,190,0.35)',
      fog: 'rgba(74,95,150,',
    },
  },
];

function buildCourse(def) {
  const rand = mulberry32(def.seed);
  const rings = [];
  let x = 0;
  let y = 120;
  for (let i = 0; i < def.ringCount; i++) {
    const z = 520 + i * def.spacing;
    // Rings wander, but never further than a committed bank can reach.
    x = clamp(x + (rand() * 2 - 1) * 150, -170, 170);
    y = clamp(y + (rand() * 2 - 1) * 78, 58, 235);
    rings.push({ x: Math.round(x), y: Math.round(y), z, r: def.ringRadius, state: 'pending' });
  }
  const finishZ = 520 + def.ringCount * def.spacing + 420;

  const obstacles = [];
  for (let i = 0; i < def.obstacleCount; i++) {
    const kind = def.obstacleKinds[i % def.obstacleKinds.length];
    const z = 700 + rand() * (finishZ - 1100);
    // Keep obstacles off the exact ring line so a clean line always exists,
    // but close enough that a sloppy line hurts.
    let ox = (rand() * 2 - 1) * 215;
    const near = rings.reduce((best, r) => (Math.abs(r.z - z) < Math.abs(best.z - z) ? r : best), rings[0]);
    if (Math.abs(ox - near.x) < 78) ox = near.x + (ox < near.x ? -95 : 95);
    ox = clamp(ox, -245, 245);
    if (kind === 'balloon') {
      obstacles.push({ kind, x: Math.round(ox), y: Math.round(85 + rand() * 130), z: Math.round(z), r: 22 });
    } else if (kind === 'building') {
      obstacles.push({ kind, x: Math.round(ox), y: 0, z: Math.round(z), r: 30, h: Math.round(95 + rand() * 105) });
    } else if (kind === 'tower') {
      obstacles.push({ kind, x: Math.round(ox), y: 0, z: Math.round(z), r: 13, h: Math.round(120 + rand() * 90) });
    } else {
      obstacles.push({ kind, x: Math.round(ox), y: 0, z: Math.round(z), r: 24, h: Math.round(85 + rand() * 130) });
    }
  }
  obstacles.sort((a, b) => a.z - b.z);

  return {
    ...def,
    rings,
    obstacles,
    finishZ,
    runway: { x: 0, z: finishZ, length: 340, halfWidth: 46 },
  };
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export const COURSES = COURSE_DEFS.map(buildCourse);

export function freshCourse(index) {
  // Deep-copy the mutable parts so a restart gets clean rings.
  const c = COURSES[index];
  return {
    ...c,
    rings: c.rings.map((r) => ({ ...r, state: 'pending' })),
    obstacles: c.obstacles.map((o) => ({ ...o })),
  };
}
