// render.js — all drawing: orchard, kerbed track, distinct karts, item
// crates, particles, and the HUD (standings, lap, minimap, speedometer).

import { SAMPLE_COUNT, SHORTCUT, TRACK, TRACK_WIDTH, WORLD, sampleAt } from './track.js';
import { ITEM_KINDS, TOTAL_LAPS, formatRaceTime, playerKart, updateStandings } from './sim.js';

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.78) {
  ctx.save();
  ctx.fillStyle = `rgba(38, 24, 44, ${alpha})`;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 214, 232, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function text(ctx, str, x, y, size, color = '#fff7fb', align = 'left', weight = 800) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(43, 20, 38, 0.55)';
  ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.restore();
}

// ---- world ---------------------------------------------------------------

function drawOrchardGround(ctx, cam, view) {
  ctx.fillStyle = '#7fbf63';
  ctx.fillRect(cam.x - view.w / 2, cam.y - view.h / 2, view.w, view.h);
  // Mown stripes across the whole orchard.
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  const stripe = 180;
  const startX = Math.floor((cam.x - view.w / 2) / stripe) * stripe;
  for (let x = startX; x < cam.x + view.w / 2; x += stripe * 2) {
    ctx.fillRect(x, cam.y - view.h / 2, stripe, view.h);
  }
  ctx.strokeStyle = 'rgba(74, 124, 52, 0.5)';
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, WORLD.w - 40, WORLD.h - 40);
}

function trackRibbonPath(ctx, halfWidth) {
  const samples = TRACK.samples;
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 2) {
    const sm = sampleAt(i);
    const x = sm.x + sm.nx * halfWidth, y = sm.y + sm.ny * halfWidth;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let i = SAMPLE_COUNT; i >= 0; i -= 2) {
    const sm = sampleAt(i);
    ctx.lineTo(sm.x - sm.nx * halfWidth, sm.y - sm.ny * halfWidth);
  }
  ctx.closePath();
  return samples;
}

function drawTrackSurface(ctx, time) {
  // Kerbs: alternating blossom-pink and cream blocks along both edges.
  for (const side of [1, -1]) {
    for (let i = 0; i < SAMPLE_COUNT; i += 6) {
      const a = sampleAt(i), b = sampleAt(i + 6);
      ctx.strokeStyle = (i / 6) % 2 === 0 ? '#ff8fab' : '#fff3e2';
      ctx.lineWidth = 17;
      ctx.beginPath();
      ctx.moveTo(a.x + a.nx * side * (TRACK_WIDTH / 2 + 7), a.y + a.ny * side * (TRACK_WIDTH / 2 + 7));
      ctx.lineTo(b.x + b.nx * side * (TRACK_WIDTH / 2 + 7), b.y + b.ny * side * (TRACK_WIDTH / 2 + 7));
      ctx.stroke();
    }
  }
  trackRibbonPath(ctx, TRACK_WIDTH / 2);
  const grad = ctx.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  grad.addColorStop(0, '#5b5468');
  grad.addColorStop(0.5, '#6a6076');
  grad.addColorStop(1, '#554d63');
  ctx.fillStyle = grad;
  ctx.fill();
  // Centre dashes.
  ctx.strokeStyle = 'rgba(255, 243, 226, 0.75)';
  ctx.lineWidth = 6;
  ctx.setLineDash([34, 40]);
  ctx.lineDashOffset = -time * 12;
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 3) {
    const sm = sampleAt(i);
    if (i === 0) ctx.moveTo(sm.x, sm.y); else ctx.lineTo(sm.x, sm.y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  drawShortcut(ctx);
  drawStartLine(ctx);
}

function drawShortcut(ctx) {
  ctx.save();
  ctx.strokeStyle = '#c9a876';
  ctx.lineWidth = SHORTCUT.halfWidth * 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(SHORTCUT.ax, SHORTCUT.ay);
  ctx.lineTo(SHORTCUT.bx, SHORTCUT.by);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 5;
  ctx.setLineDash([16, 22]);
  ctx.beginPath();
  ctx.moveTo(SHORTCUT.ax, SHORTCUT.ay);
  ctx.lineTo(SHORTCUT.bx, SHORTCUT.by);
  ctx.stroke();
  ctx.setLineDash([]);
  // Wooden signpost so drivers learn the cut exists.
  ctx.translate((SHORTCUT.ax + SHORTCUT.bx) / 2, (SHORTCUT.ay + SHORTCUT.by) / 2 - 86);
  ctx.fillStyle = '#8a5a44';
  ctx.fillRect(-4, 0, 8, 44);
  ctx.fillStyle = '#a9744f';
  roundRect(ctx, -86, -34, 172, 38, 8); ctx.fill();
  ctx.strokeStyle = '#7a4a35'; ctx.lineWidth = 3; ctx.stroke();
  text(ctx, 'GRAVEL SHORTCUT →', 0, -14, 19, '#fff3e2', 'center', 900);
  ctx.restore();
}

function drawStartLine(ctx) {
  const sm = sampleAt(0);
  const cells = 8, rows = 2, cell = TRACK_WIDTH / cells;
  ctx.save();
  ctx.translate(sm.x, sm.y);
  ctx.rotate(Math.atan2(sm.ty, sm.tx));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cells; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#2b2135' : '#fff7fb';
      ctx.fillRect(-cell / 2 + r * cell * 0.9, -TRACK_WIDTH / 2 + c * cell, cell * 0.9, cell);
    }
  }
  // Finish banner poles with a petal pennant string.
  ctx.fillStyle = '#8a5a44';
  ctx.fillRect(-6, -TRACK_WIDTH / 2 - 66, 12, 66);
  ctx.fillRect(-6, TRACK_WIDTH / 2, 12, 66);
  ctx.restore();
}

function drawScenery(ctx, scenery, time, cam, view) {
  for (const f of scenery.flowers) {
    if (Math.abs(f.x - cam.x) > view.w / 2 + 20 || Math.abs(f.y - cam.y) > view.h / 2 + 20) continue;
    ctx.fillStyle = ['#ffd6e8', '#fff3b0', '#ffffff', '#ffb3c6'][Math.floor(f.hue * 4)];
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.29); ctx.fill();
  }
  const sorted = [...scenery.trees].sort((a, b) => a.y - b.y);
  for (const tree of sorted) {
    if (Math.abs(tree.x - cam.x) > view.w / 2 + 120 || Math.abs(tree.y - cam.y) > view.h / 2 + 120) continue;
    ctx.fillStyle = 'rgba(46, 84, 38, 0.35)';
    ctx.beginPath(); ctx.ellipse(tree.x + 10, tree.y + tree.r * 0.55, tree.r * 0.95, tree.r * 0.42, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#7a4a35';
    ctx.fillRect(tree.x - 5, tree.y + tree.r * 0.25, 10, tree.r * 0.6);
    const blobs = [[0, 0, 1], [-0.55, 0.22, 0.68], [0.55, 0.2, 0.72], [0, -0.5, 0.66]];
    for (const [ox, oy, s] of blobs) {
      ctx.fillStyle = tree.blossom
        ? ['#ffb7cf', '#ff9fbe', '#ffc9da'][Math.floor(tree.shade * 3)]
        : ['#4e9a45', '#5cab4e', '#3f8a3a'][Math.floor(tree.shade * 3)];
      ctx.beginPath();
      ctx.arc(tree.x + ox * tree.r, tree.y + oy * tree.r, tree.r * s, 0, 6.29);
      ctx.fill();
    }
    ctx.fillStyle = tree.blossom ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.arc(tree.x - tree.r * 0.3, tree.y - tree.r * 0.42, tree.r * 0.34, 0, 6.29); ctx.fill();
  }
  // Drifting petals on the breeze.
  ctx.fillStyle = 'rgba(255, 205, 226, 0.85)';
  for (const p of scenery.petals) {
    const x = p.x + Math.sin(time * 0.7 + p.phase) * p.drift;
    const y = p.y + Math.cos(time * 0.5 + p.phase) * 10;
    if (Math.abs(x - cam.x) > view.w / 2 + 20 || Math.abs(y - cam.y) > view.h / 2 + 20) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time + p.phase);
    ctx.beginPath(); ctx.ellipse(0, 0, 6, 3.4, 0, 0, 6.29); ctx.fill();
    ctx.restore();
  }
}

function drawItemCrates(ctx, race, time) {
  for (const crate of race.crates) {
    if (!crate.active) continue;
    const bobY = Math.sin(time * 3 + crate.bob) * 4;
    ctx.save();
    ctx.translate(crate.x, crate.y + bobY);
    ctx.fillStyle = 'rgba(43,20,38,0.3)';
    ctx.beginPath(); ctx.ellipse(0, 20 - bobY, 20, 7, 0, 0, 6.29); ctx.fill();
    ctx.rotate(Math.sin(time * 2 + crate.bob) * 0.12);
    const grad = ctx.createLinearGradient(-20, -20, 20, 20);
    grad.addColorStop(0, '#ffe5ec'); grad.addColorStop(0.5, '#ffb3c6'); grad.addColorStop(1, '#ff8fab');
    ctx.fillStyle = grad;
    roundRect(ctx, -21, -21, 42, 42, 9); ctx.fill();
    ctx.strokeStyle = '#fff7fb'; ctx.lineWidth = 3.5; ctx.stroke();
    text(ctx, '?', 0, 1, 30, '#a4133c', 'center', 900);
    ctx.restore();
  }
}

function drawHazards(ctx, race, time) {
  for (const hz of race.hazards) {
    ctx.save();
    ctx.translate(hz.x, hz.y);
    ctx.fillStyle = 'rgba(146, 96, 36, 0.9)';
    ctx.beginPath(); ctx.ellipse(0, 0, 27, 19, Math.sin(hz.x) * 0.6, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255, 205, 130, 0.75)';
    ctx.beginPath(); ctx.ellipse(-7 + Math.sin(time * 4 + hz.x) * 3, -5, 10, 5.5, 0.4, 0, 6.29); ctx.fill();
    ctx.restore();
  }
}

function drawKart(ctx, kart, time) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Shadow stays put while the body leans.
  ctx.fillStyle = 'rgba(35, 24, 40, 0.35)';
  ctx.beginPath(); ctx.ellipse(3, 9, 30, 16, kart.angle, 0, 6.29); ctx.fill();
  ctx.rotate(kart.angle);
  const lean = kart.steerVis * 0.1 + (kart.drifting ? kart.steerVis * 0.16 : 0);
  ctx.rotate(lean);
  // Wheels.
  ctx.fillStyle = '#241b2e';
  for (const [wx, wy] of [[16, -17], [16, 17], [-17, -18], [-17, 18]]) {
    ctx.save(); ctx.translate(wx, wy);
    if (wx > 0) ctx.rotate(kart.steerVis * 0.45);
    roundRect(ctx, -9, -6, 18, 12, 5); ctx.fill();
    ctx.fillStyle = '#cfc4d8';
    ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#241b2e';
    ctx.restore();
  }
  // Body: nose, cockpit, rear wing, racing stripe.
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.moveTo(30, 0); ctx.quadraticCurveTo(28, -15, 8, -16);
  ctx.lineTo(-20, -15); ctx.quadraticCurveTo(-30, -8, -30, 0);
  ctx.quadraticCurveTo(-30, 8, -20, 15); ctx.lineTo(8, 16);
  ctx.quadraticCurveTo(28, 15, 30, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(43,20,38,0.45)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = kart.dark;
  roundRect(ctx, -34, -20, 10, 40, 4); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(-6, -3.4, 32, 6.8);
  // Driver: helmet with visor, scarf fluttering behind.
  ctx.strokeStyle = kart.dark; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.quadraticCurveTo(-26, Math.sin(time * 14 + kart.id) * 6, -38, Math.sin(time * 11 + kart.id * 2) * 9);
  ctx.stroke();
  ctx.fillStyle = '#3a2b47';
  ctx.beginPath(); ctx.ellipse(-6, 0, 13, 11, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = kart.color;
  ctx.beginPath(); ctx.arc(-4, 0, 10.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#fff7fb';
  ctx.beginPath(); ctx.arc(-4, 0, 10.5, -0.7, 0.7); ctx.fill();
  ctx.fillStyle = '#2b2135';
  ctx.beginPath(); ctx.ellipse(2.5, 0, 4.6, 7.4, 0, 0, 6.29); ctx.fill();
  ctx.restore();

  if (kart.shieldTime > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(140, 225, 245, 0.9)';
    ctx.fillStyle = 'rgba(140, 225, 245, 0.18)';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(kart.x, kart.y, 40 + Math.sin(time * 6) * 2.5, 0, 6.29);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if (kart.spinTime > 0) {
    for (let i = 0; i < 3; i++) {
      const a = time * 7 + i * 2.1;
      text(ctx, '★', kart.x + Math.cos(a) * 30, kart.y - 30 + Math.sin(a) * 8, 19, '#ffd166', 'center');
    }
  }
  // Name plate; the player's is ringed and arrowed.
  if (kart.human) {
    ctx.save();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    ctx.setLineDash([7, 6]); ctx.lineDashOffset = -time * 30;
    ctx.beginPath(); ctx.arc(kart.x, kart.y, 42, 0, 6.29); ctx.stroke();
    ctx.restore();
    const bounce = Math.sin(time * 5) * 4;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(kart.x - 11, kart.y - 66 + bounce);
    ctx.lineTo(kart.x + 11, kart.y - 66 + bounce);
    ctx.lineTo(kart.x, kart.y - 50 + bounce);
    ctx.closePath(); ctx.fill();
  }
  text(ctx, kart.name, kart.x, kart.y - 44, kart.human ? 19 : 16,
    kart.human ? '#ffffff' : 'rgba(255,247,251,0.92)', 'center');
}

function drawParticles(ctx, race) {
  for (const p of race.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---- HUD -----------------------------------------------------------------

function ordinal(n) { return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] || `${n}th`; }

function drawStandings(ctx, race, w) {
  const standings = updateStandings(race);
  const x = w - 218, y = 16;
  panel(ctx, x, y, 202, 34 + standings.length * 27);
  text(ctx, 'STANDINGS', x + 16, y + 19, 15, '#ffd6e8');
  standings.forEach((kart, i) => {
    const ry = y + 48 + i * 27;
    if (kart.human) {
      ctx.fillStyle = 'rgba(255, 143, 171, 0.35)';
      roundRect(ctx, x + 7, ry - 12, 188, 24, 8); ctx.fill();
    }
    text(ctx, `${i + 1}`, x + 18, ry, 16, '#ffd6e8', 'center');
    ctx.fillStyle = kart.color;
    roundRect(ctx, x + 32, ry - 8, 22, 16, 5); ctx.fill();
    text(ctx, kart.name, x + 64, ry, 16, kart.human ? '#ffffff' : '#f3e8f5');
    text(ctx, kart.finished ? 'FIN' : `L${Math.min(kart.lap, TOTAL_LAPS)}`, x + 186, ry, 14, '#ffd6e8', 'right');
  });
}

function drawMinimap(ctx, race, w, h) {
  const mw = 238, mh = 168, x = w - mw - 16, y = h - mh - 16;
  panel(ctx, x, y, mw, mh, 0.66);
  const sx = (mw - 28) / WORLD.w, sy = (mh - 28) / WORLD.h;
  const px = (wx) => x + 14 + wx * sx;
  const py = (wy) => y + 14 + wy * sy;
  ctx.strokeStyle = 'rgba(255,243,226,0.9)';
  ctx.lineWidth = 9; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 6) {
    const sm = sampleAt(i);
    if (i === 0) ctx.moveTo(px(sm.x), py(sm.y)); else ctx.lineTo(px(sm.x), py(sm.y));
  }
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = 'rgba(201,168,118,0.95)';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(px(SHORTCUT.ax), py(SHORTCUT.ay)); ctx.lineTo(px(SHORTCUT.bx), py(SHORTCUT.by)); ctx.stroke();
  const start = sampleAt(0);
  ctx.fillStyle = '#2b2135';
  ctx.fillRect(px(start.x) - 4, py(start.y) - 4, 8, 8);
  for (const kart of race.karts) {
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = kart.human ? '#ffffff' : 'rgba(43,20,38,0.6)';
    ctx.lineWidth = kart.human ? 3 : 1.5;
    ctx.beginPath(); ctx.arc(px(kart.x), py(kart.y), kart.human ? 7 : 5.4, 0, 6.29);
    ctx.fill(); ctx.stroke();
  }
  text(ctx, 'ORCHARD CIRCUIT', x + mw / 2, y + 15, 12, 'rgba(255,214,232,0.9)', 'center');
}

function drawPlayerHud(ctx, race, w, h, ui) {
  const me = playerKart(race);
  // Position + lap, top-left.
  panel(ctx, 16, 16, 252, 128);
  text(ctx, ordinal(me.rank), 36, 52, 52, '#ffffff');
  text(ctx, `of ${race.karts.length}`, 118, 66, 19, '#ffd6e8');
  text(ctx, `LAP ${Math.min(me.lap, TOTAL_LAPS)} / ${TOTAL_LAPS}`, 36, 94, 24, me.lap >= TOTAL_LAPS ? '#ffd166' : '#ffffff');
  text(ctx, formatRaceTime(race.raceTime), 248, 94, 19, '#ffd6e8', 'right');
  text(ctx, `BEST LAP ${formatRaceTime(me.bestLap)}`, 36, 122, 16, '#9be7ff');

  // Item slot beside the position panel.
  const ix = 284, iy = 16;
  panel(ctx, ix, iy, 104, 128, me.itemFlash > 0 ? 0.92 : 0.78);
  text(ctx, 'ITEM', ix + 52, iy + 20, 13, '#ffd6e8', 'center');
  if (me.item) {
    const kind = ITEM_KINDS[me.item];
    const pop = 1 + Math.max(0, me.itemFlash - 1.2) * 0.5;
    text(ctx, kind.icon, ix + 52, iy + 64, 44 * pop, kind.color, 'center', 900);
    text(ctx, kind.label, ix + 52, iy + 104, 13.5, '#ffffff', 'center');
  } else {
    text(ctx, '—', ix + 52, iy + 64, 36, 'rgba(255,214,232,0.5)', 'center');
    text(ctx, 'grab a crate', ix + 52, iy + 104, 13, 'rgba(255,214,232,0.75)', 'center');
  }
  if (me.itemFlash > 0.4 && me.item) {
    text(ctx, `${ITEM_KINDS[me.item].label}!  [Space]`, w / 2, 104, 34, '#ffffff', 'center', 900);
  }

  // Speedometer + nitro + drift charge, bottom-left.
  const speed = Math.hypot(me.vx, me.vy);
  const kmh = Math.round(speed * 0.32);
  panel(ctx, 16, h - 132, 252, 116);
  text(ctx, `${kmh}`, 124, h - 88, 50, me.boostTime > 0 ? '#ffb3c6' : '#ffffff', 'right', 900);
  text(ctx, 'km/h', 134, h - 74, 18, '#ffd6e8');
  text(ctx, 'NITRO [F]', 34, h - 48, 13, '#9be7ff');
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, 118, h - 56, 132, 13, 6); ctx.fill();
  ctx.fillStyle = '#57d7f2';
  if (me.nitro > 1) { roundRect(ctx, 118, h - 56, 132 * me.nitro / 100, 13, 6); ctx.fill(); }
  text(ctx, 'DRIFT', 34, h - 28, 13, '#ffb3c6');
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, 118, h - 36, 132, 13, 6); ctx.fill();
  ctx.fillStyle = me.driftCharge > 0.45 ? '#ff5d8f' : '#ffc2d4';
  if (me.driftCharge > 0.02) { roundRect(ctx, 118, h - 36, 132 * Math.min(1, me.driftCharge / 1.2), 13, 6); ctx.fill(); }

  if (me.offroad && race.phase === 'racing') {
    text(ctx, 'OFF ROAD — back to the tarmac!', w / 2, h - 64, 24, '#ffd166', 'center', 900);
  }
  if (me.drifting && me.driftCharge > 0.45) {
    text(ctx, 'BOOST READY — release Shift!', w / 2, h - 96, 24, '#ffb3c6', 'center', 900);
  }

  // Controls hint + buttons, bottom-centre.
  const hint = ui.mouseSteer
    ? 'Mouse steer ON — hold mouse to drive · Space item · M keyboard'
    : 'WASD drive · Shift drift · Space item · F nitro · M mouse steer';
  text(ctx, hint, w / 2, h - 24, 16, 'rgba(255,247,251,0.95)', 'center');
  drawButtons(ctx, w, ui);
}

export const BUTTONS = [
  { id: 'pause', label: '❚❚ Pause' },
  { id: 'mute', label: '♪ Sound' },
  { id: 'restart', label: '↻ Restart' },
];
export function buttonRects(w) {
  return BUTTONS.map((b, i) => ({ ...b, x: w / 2 - 210 + i * 144, y: 16, w: 132, h: 40 }));
}
function drawButtons(ctx, w, ui) {
  for (const b of buttonRects(w)) {
    panel(ctx, b.x, b.y, b.w, b.h, 0.62);
    const label = b.id === 'mute' && ui.muted ? '✕ Muted' : b.id === 'pause' && ui.paused ? '▶ Resume' : b.label;
    text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 1, 16, '#fff7fb', 'center');
  }
}

function drawBanner(ctx, race, w, h) {
  if (race.phase === 'countdown') {
    const n = Math.min(3, Math.ceil(race.countdown));
    const frac = race.countdown - Math.floor(race.countdown);
    const scale = 1 + Math.max(0, frac - 0.75) * 1.6;
    text(ctx, 'PETAL PRIX', w / 2, h / 2 - 148, 64, '#ffffff', 'center', 900);
    text(ctx, '3 laps · 8 karts · drift the blossom bends', w / 2, h / 2 - 102, 23, '#ffe5ec', 'center');
    if (n >= 1) text(ctx, `${n}`, w / 2, h / 2 + 10, 150 * scale, '#ffd166', 'center', 900);
    return;
  }
  if (race.bannerTime > 0 && race.banner) {
    const a = Math.min(1, race.bannerTime / 0.4);
    ctx.save();
    ctx.globalAlpha = a;
    const big = race.banner.includes('FINAL') || race.banner === 'GO!' || race.banner === 'FINISH!';
    text(ctx, race.banner, w / 2, h * 0.3, big ? 92 : 64,
      race.banner === 'GO!' ? '#8bf58b' : race.banner.includes('FINAL') ? '#ffd166' : '#ffffff', 'center', 900);
    ctx.restore();
  }
}

function drawResults(ctx, race, w, h) {
  const standings = updateStandings(race);
  const me = playerKart(race);
  ctx.fillStyle = 'rgba(38, 20, 44, 0.45)';
  ctx.fillRect(0, 0, w, h);
  const pw = 560, ph = 540, x = w / 2 - pw / 2, y = h / 2 - ph / 2;
  panel(ctx, x, y, pw, ph, 0.92);
  text(ctx, me.rank === 1 ? '🏆 YOU WIN THE PETAL PRIX!' : `FINISHED ${ordinal(me.rank).toUpperCase()}`, w / 2, y + 52, me.rank === 1 ? 40 : 44, '#ffd166', 'center', 900);
  text(ctx, 'Orchard Circuit · 3 laps · final standings', w / 2, y + 92, 18, '#ffd6e8', 'center');
  standings.forEach((kart, i) => {
    const ry = y + 138 + i * 42;
    if (kart.human) {
      ctx.fillStyle = 'rgba(255,143,171,0.4)';
      roundRect(ctx, x + 22, ry - 18, pw - 44, 37, 10); ctx.fill();
    }
    text(ctx, `${i + 1}.`, x + 58, ry, 24, i === 0 ? '#ffd166' : '#ffd6e8', 'center', 900);
    ctx.fillStyle = kart.color;
    roundRect(ctx, x + 88, ry - 11, 34, 22, 6); ctx.fill();
    text(ctx, kart.name, x + 140, ry, 24, '#ffffff');
    text(ctx, kart.finished ? formatRaceTime(kart.finishTime) : 'still racing', x + pw - 44, ry, 21, '#ffe5ec', 'right');
  });
  text(ctx, 'Press R or click Restart to race again', w / 2, y + ph - 34, 19, '#ffffff', 'center');
}

function drawPaused(ctx, w, h) {
  ctx.fillStyle = 'rgba(38,20,44,0.5)';
  ctx.fillRect(0, 0, w, h);
  text(ctx, 'PAUSED', w / 2, h / 2 - 30, 72, '#ffffff', 'center', 900);
  text(ctx, 'P / Esc resume · R restart · M mouse steer', w / 2, h / 2 + 34, 22, '#ffe5ec', 'center');
}

// Main entry: camera follows the player (or a shot's fixed framing).
export function drawRace(ctx, race, scenery, view, ui) {
  const me = playerKart(race);
  const cam = ui.camera || { x: me.x, y: me.y, zoom: ui.zoom || 1 };
  const worldView = { w: view.w / cam.zoom, h: view.h / cam.zoom };
  ctx.save();
  ctx.translate(view.w / 2, view.h / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawOrchardGround(ctx, cam, worldView);
  drawShortcutBase(ctx);
  drawTrackSurface(ctx, race.time);
  drawScenery(ctx, scenery, race.time, cam, worldView);
  drawHazards(ctx, race, race.time);
  drawItemCrates(ctx, race, race.time);
  drawParticles(ctx, race);
  const byY = [...race.karts].sort((a, b) => a.y - b.y);
  for (const kart of byY) drawKart(ctx, kart, race.time);
  ctx.restore();

  drawPlayerHud(ctx, race, view.w, view.h, ui);
  drawStandings(ctx, race, view.w);
  drawMinimap(ctx, race, view.w, view.h);
  drawBanner(ctx, race, view.w, view.h);
  if (race.phase === 'finished') drawResults(ctx, race, view.w, view.h);
  if (ui.paused) drawPaused(ctx, view.w, view.h);
}

// The gravel is drawn under the tarmac joins; drawTrackSurface strokes
// its centre dashes over the top.
function drawShortcutBase() { /* handled inside drawTrackSurface */ }
