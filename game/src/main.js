// main.js — boot, keyboard + mouse input, the fixed-step game loop, and
// deterministic ?shot= scenes used for the entry screenshots.

import { buildScenery, pointOnTrack, SAMPLE_COUNT } from './track.js';
import { createRace, playerKart, stepRace, updateStandings, useItem } from './sim.js';
import { buttonRects, drawRace } from './render.js';
import { KartAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 22);

const scenery = buildScenery(7);
const audio = new KartAudio();
let race = createRace(seed);
const ui = { paused: false, muted: false, mouseSteer: false, camera: null, zoom: 1 };
const keys = new Set();
const mouse = { x: 0, y: 0, down: false };

function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  canvas.dataset.dpr = dpr;
}
addEventListener('resize', resizeCanvas);
resizeCanvas();

function restartRace() {
  race = createRace(seed + Math.floor(Math.random() * 1000));
  ui.paused = false;
  statusEl.textContent = 'New race on the Orchard Circuit. Countdown started.';
}

function togglePause() {
  if (race.phase === 'finished') return;
  ui.paused = !ui.paused;
  statusEl.textContent = ui.paused ? 'Paused.' : 'Racing.';
}

function toggleMute() {
  ui.muted = !ui.muted;
  audio.ensureStarted();
  audio.setMuted(ui.muted);
}

addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  audio.ensureStarted();
  if (event.repeat) return;
  keys.add(key);
  if (key === ' ' || key === 'e') useItem(race, playerKart(race));
  if (key === 'p' || key === 'escape') togglePause();
  if (key === 'r') restartRace();
  if (key === 'm') { ui.mouseSteer = !ui.mouseSteer; statusEl.textContent = ui.mouseSteer ? 'Mouse steering on.' : 'Keyboard steering.'; }
  if (key === 'n') toggleMute();
});
addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));

canvas.addEventListener('pointermove', (event) => { mouse.x = event.clientX; mouse.y = event.clientY; });
canvas.addEventListener('pointerdown', (event) => {
  audio.ensureStarted();
  mouse.x = event.clientX; mouse.y = event.clientY; mouse.down = true;
  for (const b of buttonRects(innerWidth)) {
    if (event.clientX >= b.x && event.clientX <= b.x + b.w && event.clientY >= b.y && event.clientY <= b.y + b.h) {
      if (b.id === 'pause') togglePause();
      if (b.id === 'mute') toggleMute();
      if (b.id === 'restart') restartRace();
      mouse.down = false;
    }
  }
});
addEventListener('pointerup', () => { mouse.down = false; });
canvas.addEventListener('dblclick', () => useItem(race, playerKart(race)));
// Right-click burns nitro in mouse-steer mode; never show a context menu.
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
canvas.addEventListener('pointerdown', (event) => {
  if (event.button === 2) keys.add('f');
});
addEventListener('pointerup', (event) => {
  if (event.button === 2) keys.delete('f');
});

function readPlayerControls() {
  const me = playerKart(race);
  let steer = 0, throttle = 0, brake = false;
  if (keys.has('a') || keys.has('arrowleft')) steer -= 1;
  if (keys.has('d') || keys.has('arrowright')) steer += 1;
  if (keys.has('w') || keys.has('arrowup')) throttle = 1;
  if (keys.has('s') || keys.has('arrowdown')) brake = true;
  if (ui.mouseSteer && mouse.down) {
    // Steer toward the pointer relative to screen centre; holding the
    // mouse also holds the throttle, like a one-hand driving mode.
    const dx = mouse.x - innerWidth / 2;
    const dy = mouse.y - innerHeight / 2;
    const desired = Math.atan2(dy, dx);
    let diff = desired - me.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    steer = Math.max(-1, Math.min(1, diff * 1.8));
    throttle = Math.abs(diff) > 2.4 ? 0 : 1;
    brake = Math.abs(diff) > 2.7;
  }
  return {
    steer, throttle, brake,
    drift: keys.has('shift'),
    nitro: keys.has('f') || keys.has('control'),
  };
}

function handleRaceEvents() {
  for (const event of race.events.splice(0)) {
    const me = playerKart(race);
    const mine = event.kartId === me.id;
    if (event.type === 'countdown') audio.playCountdown(false);
    else if (event.type === 'go') audio.playCountdown(true);
    else if (event.type === 'pickup' && mine) { audio.playPickup(); statusEl.textContent = 'Item picked up. Press Space to use it.'; }
    else if ((event.type === 'boost' || event.type === 'driftBoost') && mine) audio.playBoost();
    else if (event.type === 'shield' && mine) audio.playShield();
    else if (event.type === 'horn' && mine) audio.playHorn();
    else if (event.type === 'spin' && mine) { audio.playSpin(); statusEl.textContent = 'You spun out!'; }
    else if (event.type === 'bump' && mine) audio.playBump();
    else if (event.type === 'lap' && mine) audio.playLap(false);
    else if (event.type === 'finalLap' && mine) { audio.playLap(true); statusEl.textContent = 'Final lap!'; }
    else if (event.type === 'finish' && mine) { audio.playFinish(); statusEl.textContent = 'You finished the Petal Prix.'; }
  }
}

// ---- deterministic screenshot scenes --------------------------------------
// Each scene freezes an attractive, readable frame: seeded positions,
// banner set, camera framed, particles pre-spawned. No sim steps run.

function placeKart(kart, sampleFrac, lateral, progress, speed) {
  const idx = Math.floor(sampleFrac * SAMPLE_COUNT);
  const pos = pointOnTrack(idx, lateral);
  kart.x = pos.x; kart.y = pos.y; kart.angle = pos.angle;
  kart.vx = Math.cos(pos.angle) * speed;
  kart.vy = Math.sin(pos.angle) * speed;
  kart.sampleIndex = idx;
  kart.prevIndex = idx;
  kart.progress = progress;
  kart.lap = Math.min(3, Math.floor(Math.max(0, progress) / SAMPLE_COUNT) + 1);
  return pos;
}

function scatterPetalsAround(x, y, count, color) {
  for (let i = 0; i < count; i++) {
    race.particles.push({
      x: x + (race.rand() - 0.5) * 340, y: y + (race.rand() - 0.5) * 220,
      vx: 0, vy: 0, life: 5, maxLife: 5, color, size: 3.5 + race.rand() * 4,
    });
  }
}

function setupShotScene(name) {
  race = createRace(22);
  race.phase = 'racing';
  race.time = 42;
  const me = playerKart(race);
  if (name === 'grid') {
    race.phase = 'countdown';
    race.countdown = 3.2;
    race.raceTime = 0;
    const start = pointOnTrack(SAMPLE_COUNT - 46, 0);
    ui.camera = { x: start.x + 120, y: start.y - 40, zoom: 0.92 };
    me.item = null;
  } else if (name === 'item') {
    race.raceTime = 31.6;
    // Player mid-pack on the east sweep, just grabbing a crate row.
    const base = 0.16;
    const spots = [
      [base, 0, 1.16, 330], [base + 0.035, -44, 1.2, 302], [base + 0.028, 48, 1.19, 296],
      [base - 0.03, -40, 1.12, 308], [base - 0.045, 42, 1.1, 290],
      [base + 0.07, -10, 1.24, 305], [base - 0.08, 0, 1.06, 282], [base + 0.11, 30, 1.28, 310],
    ];
    race.karts.forEach((kart, i) => {
      const [frac, lat, prog, spd] = spots[i];
      placeKart(kart, frac, lat, prog * SAMPLE_COUNT, spd);
    });
    me.item = 'boost';
    me.bestLap = 16.9;
    me.itemFlash = 1.5;
    me.boostTime = 1.2;
    me.nitro = 68;
    me.driftCharge = 0.8;
    me.drifting = true;
    me.steerVis = 0.7;
    race.karts[2].shieldTime = 5;
    race.hazards.push({ x: me.x - 130, y: me.y + 70, owner: 3, age: 2 });
    ui.camera = { x: me.x + 60, y: me.y - 30, zoom: 1.02 };
    scatterPetalsAround(me.x, me.y, 46, '#ffb3c6');
  } else if (name === 'final') {
    race.raceTime = 52.4;
    race.banner = 'FINAL LAP!';
    race.bannerTime = 2.2;
    const base = 0.985;
    const spots = [
      [base, -20, 2.985, 345], [base + 0.012, 40, 2.997, 318], [base - 0.02, 46, 2.965, 305],
      [base - 0.035, -48, 2.95, 298], [base + 0.03, -30, 3.0, 312],
      [base - 0.06, 10, 2.925, 290], [base - 0.085, -36, 2.9, 280], [base - 0.11, 44, 2.875, 272],
    ];
    race.karts.forEach((kart, i) => {
      const [frac, lat, prog, spd] = spots[i];
      placeKart(kart, frac % 1, lat, prog * SAMPLE_COUNT, spd);
      kart.lap = 3;
    });
    me.item = 'horn';
    me.bestLap = 16.4;
    me.itemFlash = 0;
    me.nitro = 82;
    me.boostTime = 0.9;
    ui.camera = { x: me.x + 90, y: me.y - 20, zoom: 1.0 };
    scatterPetalsAround(me.x, me.y, 40, '#ffd6e8');
  } else if (name === 'results') {
    race.phase = 'finished';
    race.raceTime = 56.8;
    const base = 0.03;
    race.karts.forEach((kart, i) => {
      const order = [0, 2, 1, 4, 3, 6, 5, 7][i];
      placeKart(kart, base + order * 0.012, (i % 2 === 0 ? -1 : 1) * 42,
        (3 + (7 - order) * 0.01) * SAMPLE_COUNT, 235 - order * 9);
      kart.lap = 3;
      kart.finished = order < 5;
      kart.finishTime = 54.6 + order * 1.35;
    });
    me.item = null;
    me.nitro = 24;
    ui.camera = { x: me.x + 40, y: me.y, zoom: 0.95 };
    scatterPetalsAround(me.x, me.y, 70, '#ffb3c6');
    scatterPetalsAround(me.x, me.y, 30, '#ffd166');
  }
  updateStandings(race);
  race.events.length = 0;
}

// ---- loop ------------------------------------------------------------------

let lastTimestamp = performance.now();
let accumulator = 0;
const STEP = 1 / 60;

function frame(now) {
  requestAnimationFrame(frame);
  const dpr = Number(canvas.dataset.dpr || 1);
  const view = { w: innerWidth, h: innerHeight };
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (shot) {
    drawRace(ctx, race, scenery, view, ui);
    return;
  }
  let dt = Math.min(0.1, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (!ui.paused) {
    accumulator += dt;
    while (accumulator >= STEP) {
      stepRace(race, readPlayerControls(), STEP);
      accumulator -= STEP;
    }
    handleRaceEvents();
    const me = playerKart(race);
    const speedRatio = Math.min(1, Math.hypot(me.vx, me.vy) / 560);
    audio.updateEngine(speedRatio, me.drifting, race.phase === 'racing');
    audio.updateMusic(dt, race.phase === 'racing');
    // Camera leads the kart a little so bends arrive readable.
    ui.camera = {
      x: me.x + me.vx * 0.32,
      y: me.y + me.vy * 0.32,
      zoom: Math.max(0.78, Math.min(1.05, Math.min(view.w, view.h) / 820)),
    };
  }
  drawRace(ctx, race, scenery, view, ui);
}

if (shot) setupShotScene(shot);
statusEl.textContent = 'Petal Prix. Press W to drive when the countdown ends.';
requestAnimationFrame(frame);
