// sim.js — race simulation: kart physics with drift-to-boost, seven AI
// rivals, item crates and effects, lap counting and live standings.

import {
  SAMPLE_COUNT, TRACK, buildItemCrates, curvatureAt, gridSlotPosition,
  isOnRoad, isOnShortcut, lateralOffsetOf, makeSeededRandom,
  nearestSampleIndex, pointOnTrack,
} from './track.js';

export const TOTAL_LAPS = 3;
export const ITEM_KINDS = {
  boost: { label: 'Petal Boost', icon: '»', color: '#ff7fa5' },
  shield: { label: 'Bubble Shield', icon: '◎', color: '#6fd3e7' },
  sap: { label: 'Sap Slick', icon: '●', color: '#b5793a' },
  horn: { label: 'Horn Shove', icon: '♪', color: '#ffd166' },
};

const ROSTER = [
  { name: 'You', color: '#ff4d6d', dark: '#c9184a', human: true },
  { name: 'Momo', color: '#ffb703', dark: '#fb8500' },
  { name: 'Juniper', color: '#2ec4b6', dark: '#0a9396' },
  { name: 'Basil', color: '#70d64f', dark: '#38b000' },
  { name: 'Violet', color: '#9b5de5', dark: '#5a189a' },
  { name: 'Cider', color: '#f15bb5', dark: '#b5179e' },
  { name: 'Pebble', color: '#4cc9f0', dark: '#4361ee' },
  { name: 'Sorrel', color: '#ff9770', dark: '#e36414' },
];

const MAX_SPEED = 305;
const BOOST_SPEED = 445;

function angleWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createRace(seed = 1) {
  const rand = makeSeededRandom(seed * 7919 + 13);
  const rivalSlots = [0, 1, 2, 3, 4, 6, 7];
  const karts = ROSTER.map((entry, i) => {
    const slot = i === 0 ? 5 : rivalSlots[i - 1]; // player starts 6th: room to climb
    const pos = gridSlotPosition(slot);
    return {
      id: i, name: entry.name, color: entry.color, dark: entry.dark,
      human: !!entry.human, x: pos.x, y: pos.y, angle: pos.angle,
      vx: 0, vy: 0, steerVis: 0, drifting: false, driftCharge: 0,
      nitro: 35, boostTime: 0, shieldTime: 0, spinTime: 0, spinDir: 1,
      item: null, itemFlash: 0, sampleIndex: nearestSampleIndex(pos.x, pos.y, SAMPLE_COUNT - 30, 120),
      progress: -slot * 2, lap: 1, finished: false, finishTime: 0,
      lapStartedAt: 0, bestLap: null, lastLap: null,
      skill: entry.human ? 1 : 0.9 + rand() * 0.13,
      laneBias: (rand() - 0.5) * 90, wobble: rand() * 6.28,
      aiItemTimer: 2 + rand() * 5, offroad: false, rank: slot + 1,
    };
  });
  return {
    karts, crates: buildItemCrates(), hazards: [], particles: [],
    phase: 'countdown', countdown: 3.6, time: 0, raceTime: 0,
    banner: '', bannerTime: 0, rand, seed, events: [],
  };
}

export function playerKart(race) { return race.karts[0]; }

function emit(race, type, kart, extra = {}) {
  race.events.push({ type, kartId: kart ? kart.id : -1, ...extra });
}

function spawnParticles(race, x, y, count, color, speed, life, size) {
  for (let i = 0; i < count; i++) {
    const a = race.rand() * Math.PI * 2;
    const v = speed * (0.3 + race.rand() * 0.7);
    race.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: life * (0.5 + race.rand() * 0.8), maxLife: life,
      color, size: size * (0.6 + race.rand() * 0.9),
    });
  }
  if (race.particles.length > 700) race.particles.splice(0, race.particles.length - 700);
}

// Trailing racers draw stronger items: that is the comeback engine.
function rollItem(race, kart) {
  const r = race.rand();
  const behind = kart.rank >= 5;
  if (behind) return r < 0.52 ? 'boost' : r < 0.72 ? 'horn' : r < 0.88 ? 'shield' : 'sap';
  return r < 0.3 ? 'boost' : r < 0.58 ? 'shield' : r < 0.82 ? 'sap' : 'horn';
}

export function useItem(race, kart) {
  if (!kart.item || kart.spinTime > 0 || kart.finished) return;
  const kind = kart.item;
  kart.item = null;
  if (kind === 'boost') {
    kart.boostTime = Math.max(kart.boostTime, 1.5);
    spawnParticles(race, kart.x, kart.y, 26, '#ffb3c6', 160, 0.7, 5);
    emit(race, 'boost', kart);
  } else if (kind === 'shield') {
    kart.shieldTime = 7;
    emit(race, 'shield', kart);
  } else if (kind === 'sap') {
    const backX = kart.x - Math.cos(kart.angle) * 44;
    const backY = kart.y - Math.sin(kart.angle) * 44;
    race.hazards.push({ x: backX, y: backY, owner: kart.id, age: 0 });
    emit(race, 'sapDrop', kart);
  } else if (kind === 'horn') {
    emit(race, 'horn', kart);
    for (const other of race.karts) {
      if (other === kart || other.finished) continue;
      const d = Math.hypot(other.x - kart.x, other.y - kart.y);
      if (d < 210) {
        const push = 300 * (1 - d / 260);
        const a = Math.atan2(other.y - kart.y, other.x - kart.x);
        other.vx += Math.cos(a) * push;
        other.vy += Math.sin(a) * push;
        if (other.shieldTime <= 0) { other.spinTime = Math.max(other.spinTime, 0.55); other.spinDir = a > kart.angle ? 1 : -1; }
      }
    }
    spawnParticles(race, kart.x, kart.y, 30, '#ffd166', 260, 0.5, 4);
  }
}

function spinOut(race, kart) {
  if (kart.shieldTime > 0) {
    kart.shieldTime = 0;
    emit(race, 'shieldBlock', kart);
    spawnParticles(race, kart.x, kart.y, 18, '#a9e7f5', 180, 0.5, 4);
    return;
  }
  kart.spinTime = 1.15;
  kart.spinDir = race.rand() < 0.5 ? -1 : 1;
  kart.driftCharge = 0;
  emit(race, 'spin', kart);
  spawnParticles(race, kart.x, kart.y, 22, '#ffe29a', 170, 0.6, 5);
}

// AI steering: chase a look-ahead point on a personal racing line, ease
// off for sharp bends, dodge sap, and spend items after a short delay.
function aiControls(race, kart, dt) {
  const speed = Math.hypot(kart.vx, kart.vy);
  const lookAhead = 26 + Math.floor(speed / 9);
  const lane = Math.sin(race.time * 0.35 + kart.wobble) * 26 + kart.laneBias * 0.55;
  const target = pointOnTrack(kart.sampleIndex + lookAhead, Math.max(-62, Math.min(62, lane)));
  let tx = target.x, ty = target.y;
  for (const hz of race.hazards) {
    const d = Math.hypot(hz.x - kart.x, hz.y - kart.y);
    if (d < 150 && hz.owner !== kart.id) { tx += (kart.x - hz.x) * 0.7; ty += (kart.y - hz.y) * 0.7; }
  }
  const desired = Math.atan2(ty - kart.y, tx - kart.x);
  const diff = angleWrap(desired - kart.angle);
  const steer = Math.max(-1, Math.min(1, diff * 2.4));
  const bendAhead = Math.abs(curvatureAt(kart.sampleIndex + 64));
  let throttle = Math.abs(diff) > 1.15 ? 0.25 : 1;
  if (bendAhead > 0.55 && speed > 245) throttle = 0.5;
  if (bendAhead > 0.9 && speed > 220) throttle = 0.38;
  const drift = Math.abs(diff) > 0.62 && speed > 195;
  if (kart.item) {
    kart.aiItemTimer -= dt;
    if (kart.aiItemTimer <= 0) { useItem(race, kart); kart.aiItemTimer = 2.5 + race.rand() * 5; }
  }
  // Gentle rubber-banding keeps the pack honest but beatable.
  const leader = Math.max(...race.karts.map((k) => k.progress));
  const gap = leader - kart.progress;
  const pace = kart.skill * (gap > SAMPLE_COUNT * 0.35 ? 1.045 : gap < SAMPLE_COUNT * 0.05 ? 0.985 : 1);
  return { steer, throttle, brake: false, drift, nitro: kart.nitro > 70 && Math.abs(diff) < 0.2, pace };
}

function stepKart(race, kart, controls, dt) {
  const speed = Math.hypot(kart.vx, kart.vy);
  const forwardX = Math.cos(kart.angle), forwardY = Math.sin(kart.angle);
  const forwardSpeed = kart.vx * forwardX + kart.vy * forwardY;

  kart.sampleIndex = nearestSampleIndex(kart.x, kart.y, kart.sampleIndex, 46);
  const onRoad = isOnRoad(kart.x, kart.y, kart.sampleIndex);
  const onShortcut = !onRoad && isOnShortcut(kart.x, kart.y);
  kart.offroad = !onRoad && !onShortcut;

  if (kart.spinTime > 0) {
    kart.spinTime -= dt;
    kart.angle += kart.spinDir * 9.5 * dt * Math.min(1, kart.spinTime + 0.25);
    kart.vx *= Math.pow(0.12, dt); kart.vy *= Math.pow(0.12, dt);
  } else {
    const steerAuthority = 2.55 * Math.min(1, Math.abs(forwardSpeed) / 150 + 0.12);
    kart.drifting = controls.drift && Math.abs(controls.steer) > 0.25 && forwardSpeed > 145;
    kart.angle += controls.steer * steerAuthority * dt * (kart.drifting ? 1.45 : 1) * (forwardSpeed < -5 ? -1 : 1);
    kart.steerVis += (controls.steer - kart.steerVis) * Math.min(1, dt * 10);

    const boosting = kart.boostTime > 0;
    const nitroBurn = controls.nitro && kart.nitro > 1 && forwardSpeed > 60;
    if (nitroBurn) kart.nitro = Math.max(0, kart.nitro - 42 * dt);
    const pace = controls.pace || 1;
    let topSpeed = (boosting ? BOOST_SPEED : nitroBurn ? 395 : MAX_SPEED) * pace;
    if (kart.offroad && !boosting) topSpeed = Math.min(topSpeed, 140);
    if (onShortcut && !boosting && !nitroBurn) topSpeed = Math.min(topSpeed, 205);

    const accel = boosting ? 430 : nitroBurn ? 370 : 265;
    if (controls.throttle > 0 && forwardSpeed < topSpeed) {
      kart.vx += forwardX * accel * controls.throttle * dt;
      kart.vy += forwardY * accel * controls.throttle * dt;
    }
    if (controls.brake) {
      if (forwardSpeed > 30) { kart.vx -= forwardX * 520 * dt; kart.vy -= forwardY * 520 * dt; }
      else if (forwardSpeed > -130) { kart.vx -= forwardX * 210 * dt; kart.vy -= forwardY * 210 * dt; }
    }
    // Grip: kill sideways velocity. Drifting keeps some slide and charges boost.
    const sideX = -forwardY, sideY = forwardX;
    const sideSpeed = kart.vx * sideX + kart.vy * sideY;
    const grip = kart.drifting ? 2.1 : 8.5;
    kart.vx -= sideX * sideSpeed * Math.min(1, grip * dt);
    kart.vy -= sideY * sideSpeed * Math.min(1, grip * dt);
    if (kart.drifting) {
      kart.driftCharge = Math.min(1.6, kart.driftCharge + dt);
      kart.nitro = Math.min(100, kart.nitro + 17 * dt);
      if (race.rand() < 0.75) {
        spawnParticles(race, kart.x - forwardX * 20, kart.y - forwardY * 20, 2,
          kart.driftCharge > 0.85 ? '#ff8fab' : '#ffffff', 70, 0.45, 4);
      }
    } else if (kart.driftCharge > 0) {
      if (kart.driftCharge > 0.45) {
        kart.boostTime = Math.max(kart.boostTime, 0.55 + kart.driftCharge * 0.75);
        emit(race, 'driftBoost', kart);
        spawnParticles(race, kart.x, kart.y, 20, '#ffb3c6', 150, 0.6, 5);
      }
      kart.driftCharge = 0;
    }
    if (boosting || nitroBurn) {
      spawnParticles(race, kart.x - forwardX * 26, kart.y - forwardY * 26, 3,
        boosting ? '#ff7fa5' : '#7bf1ff', 90, 0.4, 6);
    }
  }

  const drag = kart.offroad ? 1.15 : 0.32;
  kart.vx *= Math.pow(Math.exp(-drag), dt);
  kart.vy *= Math.pow(Math.exp(-drag), dt);
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.x = Math.max(30, Math.min(2570, kart.x));
  kart.y = Math.max(30, Math.min(1770, kart.y));
  kart.boostTime = Math.max(0, kart.boostTime - dt);
  kart.shieldTime = Math.max(0, kart.shieldTime - dt);
  kart.itemFlash = Math.max(0, kart.itemFlash - dt);

  // Progress in sample units, unwrapped across the start line.
  const prevIndex = kart.prevIndex ?? kart.sampleIndex;
  let delta = kart.sampleIndex - prevIndex;
  if (delta > SAMPLE_COUNT / 2) delta -= SAMPLE_COUNT;
  if (delta < -SAMPLE_COUNT / 2) delta += SAMPLE_COUNT;
  // Only count progress near the road so cutting across the infield
  // cannot farm laps; the shortcut chord stays within its corridor.
  const lateral = Math.abs(lateralOffsetOf(kart.x, kart.y, kart.sampleIndex));
  if (lateral < 240 || onShortcut) kart.progress += delta;
  kart.prevIndex = kart.sampleIndex;

  const lapNow = Math.floor(Math.max(0, kart.progress) / SAMPLE_COUNT) + 1;
  if (lapNow > kart.lap && !kart.finished) {
    kart.lap = lapNow;
    kart.lastLap = race.raceTime - kart.lapStartedAt;
    kart.lapStartedAt = race.raceTime;
    if (kart.bestLap == null || kart.lastLap < kart.bestLap) kart.bestLap = kart.lastLap;
    if (kart.human) {
      if (lapNow === TOTAL_LAPS) { race.banner = 'FINAL LAP!'; race.bannerTime = 2.4; emit(race, 'finalLap', kart); }
      else if (lapNow < TOTAL_LAPS) { race.banner = `LAP ${lapNow}`; race.bannerTime = 1.8; emit(race, 'lap', kart); }
    }
  }
  if (!kart.finished && kart.progress >= SAMPLE_COUNT * TOTAL_LAPS) {
    kart.finished = true;
    kart.finishTime = race.raceTime;
    if (kart.human) { race.banner = 'FINISH!'; race.bannerTime = 3; emit(race, 'finish', kart); }
  }
}

function resolveKartCollisions(race) {
  const karts = race.karts;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 46) {
        const push = (46 - d) / 2;
        const nx = dx / d, ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          a.vx += nx * rel * 0.55; a.vy += ny * rel * 0.55;
          b.vx -= nx * rel * 0.55; b.vy -= ny * rel * 0.55;
          if (rel < -120) emit(race, 'bump', a.human ? a : b.human ? b : a);
        }
      }
    }
  }
}

function checkPickupsAndHazards(race) {
  for (const crate of race.crates) {
    if (!crate.active && race.time >= crate.respawnAt) crate.active = true;
    if (!crate.active) continue;
    for (const kart of race.karts) {
      if (kart.item || kart.finished) continue;
      if (Math.hypot(kart.x - crate.x, kart.y - crate.y) < 42) {
        crate.active = false;
        crate.respawnAt = race.time + 6;
        kart.item = rollItem(race, kart);
        kart.itemFlash = 1.6;
        kart.aiItemTimer = 1.2 + race.rand() * 3.5;
        emit(race, 'pickup', kart, { item: kart.item });
        spawnParticles(race, crate.x, crate.y, 18, '#ffd6e8', 140, 0.6, 5);
        break;
      }
    }
  }
  race.hazards = race.hazards.filter((hz) => (hz.age += 1 / 60) < 26);
  for (const hz of race.hazards) {
    for (const kart of race.karts) {
      if (kart.id === hz.owner && hz.age < 1.2) continue;
      if (kart.spinTime > 0 || kart.finished) continue;
      if (Math.hypot(kart.x - hz.x, kart.y - hz.y) < 34) {
        hz.age = 99;
        spinOut(race, kart);
      }
    }
  }
  race.hazards = race.hazards.filter((hz) => hz.age < 26);
}

export function updateStandings(race) {
  const sorted = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((kart, i) => { kart.rank = i + 1; });
  return sorted;
}

// One fixed step. `playerControls` comes from keyboard/mouse in main.js.
export function stepRace(race, playerControls, dt) {
  race.time += dt;
  race.bannerTime = Math.max(0, race.bannerTime - dt);
  for (const p of race.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= Math.pow(0.25, dt); p.vy *= Math.pow(0.25, dt);
  }
  race.particles = race.particles.filter((p) => p.life > 0);

  if (race.phase === 'countdown') {
    const before = Math.ceil(race.countdown);
    race.countdown -= dt;
    const after = Math.ceil(race.countdown);
    if (after !== before && after >= 0) emit(race, 'countdown', null, { value: after });
    if (race.countdown <= 0) {
      race.phase = 'racing';
      race.banner = 'GO!'; race.bannerTime = 1.1;
      emit(race, 'go', null);
    }
    return;
  }
  if (race.phase !== 'racing') return;
  race.raceTime += dt;

  for (const kart of race.karts) {
    const controls = kart.human
      ? playerControls
      : kart.finished
        ? { steer: 0, throttle: 0.35, brake: false, drift: false, nitro: false }
        : aiControls(race, kart, dt);
    stepKart(race, kart, controls, dt);
  }
  resolveKartCollisions(race);
  checkPickupsAndHazards(race);
  const standings = updateStandings(race);
  if (playerKart(race).finished && race.phase === 'racing') {
    race.phase = 'finished';
    race.results = standings.map((k) => ({
      name: k.name, color: k.color, human: k.human,
      time: k.finished ? k.finishTime : null, rank: k.rank,
    }));
  }
}

export function formatRaceTime(seconds) {
  if (seconds == null) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export { TRACK };
