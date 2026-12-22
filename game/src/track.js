// track.js — the blossom-orchard circuit: spline geometry, racing line,
// item-crate spots, the gravel shortcut and seeded scenery placement.

export const TRACK_WIDTH = 190;
export const WORLD = { w: 2600, h: 1800 };

// Control points of one winding lap (clockwise from the start straight).
const CONTROL_POINTS = [
  [520, 1380], [980, 1460], [1450, 1400], [1830, 1180], [2050, 900],
  [1980, 610], [1660, 430], [1330, 560], [1080, 380], [760, 300],
  [470, 470], [360, 800], [430, 1130],
];

export function makeSeededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Dense centre-line samples with tangent, normal and arc length.
export function buildTrackSamples() {
  const pts = CONTROL_POINTS;
  const samples = [];
  const perSegment = 56;
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[(i - 1 + pts.length) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    for (let j = 0; j < perSegment; j++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, j / perSegment);
      samples.push({ x, y, tx: 1, ty: 0, nx: 0, ny: 1, s: 0 });
    }
  }
  let length = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    a.tx = dx / d; a.ty = dy / d;
    a.nx = -a.ty; a.ny = a.tx;
    a.s = length;
    length += d;
  }
  return { samples, length };
}

export const TRACK = buildTrackSamples();
export const SAMPLE_COUNT = TRACK.samples.length;

export function sampleAt(index) {
  return TRACK.samples[((index % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT];
}

// World position at a sample index plus a lateral offset from centre.
export function pointOnTrack(index, lateral = 0) {
  const sm = sampleAt(index);
  return { x: sm.x + sm.nx * lateral, y: sm.y + sm.ny * lateral, angle: Math.atan2(sm.ty, sm.tx) };
}

// Nearest sample near a hint index (karts only move a little per tick).
export function nearestSampleIndex(x, y, hint = 0, window = 90) {
  let best = hint, bestDist = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = hint + k;
    const sm = sampleAt(i);
    const d = (sm.x - x) ** 2 + (sm.y - y) ** 2;
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return ((best % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
}

export function lateralOffsetOf(x, y, index) {
  const sm = sampleAt(index);
  return (x - sm.x) * sm.nx + (y - sm.y) * sm.ny;
}

export function isOnRoad(x, y, index) {
  return Math.abs(lateralOffsetOf(x, y, index)) <= TRACK_WIDTH / 2;
}

// The gravel shortcut: a chord cutting the north-west hairpin. It is
// slower than tarmac unless you carry a boost through it.
export const SHORTCUT = { ax: 620, ay: 350, bx: 1010, by: 470, halfWidth: 62 };
export function distanceToShortcut(x, y) {
  const { ax, ay, bx, by } = SHORTCUT;
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}
export function isOnShortcut(x, y) {
  return distanceToShortcut(x, y) <= SHORTCUT.halfWidth;
}

// Item crates sit in rows across the road at four places on the lap.
export const CRATE_ROWS = [0.16, 0.42, 0.66, 0.88];
export function buildItemCrates() {
  const crates = [];
  for (const frac of CRATE_ROWS) {
    const idx = Math.floor(frac * SAMPLE_COUNT);
    for (const lateral of [-58, 0, 58]) {
      const p = pointOnTrack(idx, lateral);
      crates.push({ x: p.x, y: p.y, index: idx, lateral, active: true, respawnAt: 0, bob: crates.length * 0.7 });
    }
  }
  return crates;
}

// Seeded orchard scenery kept clear of the road surface.
export function buildScenery(seed = 7) {
  const rand = makeSeededRandom(seed);
  const trees = [], flowers = [], petals = [];
  let guard = 0;
  while (trees.length < 150 && guard++ < 4000) {
    const x = 60 + rand() * (WORLD.w - 120);
    const y = 60 + rand() * (WORLD.h - 120);
    const idx = nearestSampleIndex(x, y, Math.floor(rand() * SAMPLE_COUNT), SAMPLE_COUNT);
    if (Math.abs(lateralOffsetOf(x, y, idx)) < TRACK_WIDTH / 2 + 118) continue;
    if (isOnShortcut(x, y)) continue;
    trees.push({ x, y, r: 24 + rand() * 26, blossom: rand() < 0.62, shade: rand() });
  }
  for (let i = 0; i < 420; i++) {
    flowers.push({ x: rand() * WORLD.w, y: rand() * WORLD.h, hue: rand(), r: 2 + rand() * 3 });
  }
  for (let i = 0; i < 90; i++) {
    petals.push({ x: rand() * WORLD.w, y: rand() * WORLD.h, phase: rand() * 6.28, drift: 8 + rand() * 16 });
  }
  return { trees, flowers, petals };
}

// Curvature at a sample, used to warn drivers (and the AI) about bends.
export function curvatureAt(index) {
  const a = sampleAt(index - 18);
  const b = sampleAt(index + 18);
  const angleA = Math.atan2(a.ty, a.tx);
  const angleB = Math.atan2(b.ty, b.tx);
  let diff = angleB - angleA;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

// Start grid: two columns behind the line, pole position on the inside.
export function gridSlotPosition(slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const index = SAMPLE_COUNT - 14 - row * 16;
  return pointOnTrack(index, col === 0 ? -44 : 44);
}
