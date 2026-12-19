// Canvas 2D pseudo-3D renderer for Skyline Courier.
// Chase view: camera behind and above the plane, terrain strips, hills or
// canyon walls, rings, obstacles and the rival ghost projected by depth.
// Everything is drawn from code — no images, fonts or network assets.

import { clamp } from './courses.js';
import { headingDeg, progressOf, STALL_SPEED } from './physics.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';

function hash(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function draw(ctx, state, ui) {
  const course = state.course;
  const pal = course.palette;
  const p = state.player;
  const t = state.time;
  const shakeX = p.shake > 0 ? (Math.random() - 0.5) * 14 * p.shake : 0;
  const shakeY = p.shake > 0 ? (Math.random() - 0.5) * 10 * p.shake : 0;

  const cam = { x: p.x * 0.8, y: p.y + 10, z: p.z - 36 };
  const horizonY = 336 - p.pitch * 46 + shakeY;
  const FOCAL = 620;

  function project(x, y, z) {
    const dz = z - cam.z;
    if (dz < 6) return null;
    const s = FOCAL / dz;
    return {
      x: VIEW_W / 2 + (x - cam.x) * s + shakeX,
      y: horizonY + (cam.y - y) * s,
      s,
      dz,
    };
  }

  drawSky(ctx, course, pal, horizonY, t);
  drawGround(ctx, state, project, cam);
  drawRunway(ctx, state, project);
  drawWorldObjects(ctx, state, project, t);
  drawParticles(ctx, state, project);
  if (course.id === 'night') drawRain(ctx, t);
  if (p.speed > 138 && state.mode === 'playing') drawSpeedStreaks(ctx, t);
  drawClouds(ctx, course, pal, cam, project, t, true);
  drawPlayerPlane(ctx, state, t);
  drawVignette(ctx);

  if (state.mode !== 'title') {
    drawDashboard(ctx, state);
    drawHud(ctx, state, ui, project);
  }
  if (state.mode === 'title') drawTitle(ctx, state, ui);
  if (state.mode === 'paused') drawPause(ctx, ui);
  if (state.mode === 'win') drawWin(ctx, state, ui);
  if (state.mode === 'lose') drawLose(ctx, state, ui);
}

/* ---------------- sky & backdrop ---------------- */

function drawSky(ctx, course, pal, horizonY, t) {
  const g = ctx.createLinearGradient(0, 0, 0, horizonY + 130);
  g.addColorStop(0, pal.skyTop);
  g.addColorStop(0.55, pal.skyMid);
  g.addColorStop(0.88, pal.skyLow);
  g.addColorStop(1, pal.horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  if (course.id === 'night') {
    for (let i = 0; i < 150; i++) {
      const x = hash(i * 3 + 1) * VIEW_W;
      const y = hash(i * 7 + 2) * horizonY * 0.92;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.4 + i));
      ctx.fillStyle = `rgba(230,238,255,${(0.75 * tw).toFixed(3)})`;
      const r = hash(i) > 0.92 ? 1.9 : 1.1;
      ctx.fillRect(x, y, r, r);
    }
    // Lightning: a brief flash and bolt every few seconds.
    const cycle = t % 7.3;
    if (cycle < 0.14) {
      ctx.fillStyle = `rgba(210,225,255,${(0.22 * (1 - cycle / 0.14)).toFixed(3)})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const seed = Math.floor(t / 7.3);
      let bx = 180 + hash(seed * 13) * 900;
      let by = 30;
      ctx.strokeStyle = 'rgba(240,246,255,0.9)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      for (let i = 0; i < 7; i++) {
        bx += (hash(seed * 31 + i) - 0.5) * 90;
        by += 34 + hash(seed * 17 + i) * 26;
        ctx.lineTo(bx, by);
      }
      ctx.stroke();
    }
  }

  // Sun (dawn / canyon) or moon (night), with a soft halo.
  const sunX = course.id === 'canyon' ? 1010 : 1052;
  const sunY = course.id === 'valley' ? horizonY - 86 : course.id === 'canyon' ? 104 : 96;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 190);
  halo.addColorStop(0, course.id === 'night' ? 'rgba(200,214,255,0.5)' : 'rgba(255,226,150,0.75)');
  halo.addColorStop(1, 'rgba(255,226,150,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = pal.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, course.id === 'night' ? 27 : 34, 0, Math.PI * 2);
  ctx.fill();
  if (course.id === 'night') {
    ctx.fillStyle = pal.skyTop;
    ctx.beginPath();
    ctx.arc(sunX + 13, sunY - 7, 23, 0, Math.PI * 2);
    ctx.fill();
  }

  // Two parallax mountain silhouettes on the horizon.
  for (const [amp, base, color, alpha, phase] of [
    [96, horizonY + 4, pal.farHill, 0.75, 0.7],
    [56, horizonY + 10, pal.nearHill, 0.9, 2.4],
  ]) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, base);
    for (let x = 0; x <= VIEW_W; x += 32) {
      const y = base - amp * (0.45 + 0.32 * Math.sin(x * 0.004 + phase) + 0.23 * Math.sin(x * 0.011 + phase * 2));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(VIEW_W, base);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawClouds(ctx, course, pal, cam, project, t, front) {
  ctx.fillStyle = pal.cloud;
  for (let i = 0; i < 30; i++) {
    const dz = ((i * 173 - (cam.z % 2600) + 2600) % 2600) + 90;
    if (front && dz > 900) continue;
    if (!front && dz <= 900) continue;
    const cx = (hash(i * 5 + 3) * 2 - 1) * 620;
    const cy = 255 + hash(i * 9 + 4) * 150;
    const pt = project(cx, cy, cam.z + dz);
    if (!pt) continue;
    const w = clamp(150 * pt.s * 0.55, 26, 330);
    const h = w * 0.26;
    ctx.globalAlpha = clamp(1.15 - dz / 2400, 0.18, 0.9);
    for (const [ox, oy, ow] of [[0, 0, 1], [-0.42, 0.14, 0.62], [0.44, 0.12, 0.68], [0.08, -0.24, 0.55]]) {
      ctx.beginPath();
      ctx.ellipse(pt.x + ox * w, pt.y + oy * h + Math.sin(t * 0.3 + i) * 1.5, (w * ow) / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

/* ---------------- terrain ---------------- */

function hillHeight(course, z, side) {
  const a = Math.sin(z * 0.004 + side * 2.1);
  const b = Math.sin(z * 0.011 + side * 5.3);
  if (course.id === 'canyon') return 205 + a * 42 + b * 26;
  if (course.id === 'night') return 62 + a * 20 + b * 12;
  return 96 + a * 34 + b * 20;
}

function riverX(course, z) {
  if (course.id === 'night') return Math.sin(z * 0.0016) * 70;
  return Math.sin(z * 0.0038) * 150;
}

function quad(ctx, a, b, c, d, fill) {
  if (!a || !b || !c || !d) return;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(a.x, Math.min(a.y, 940));
  ctx.lineTo(b.x, Math.min(b.y, 940));
  ctx.lineTo(c.x, Math.min(c.y, 940));
  ctx.lineTo(d.x, Math.min(d.y, 940));
  ctx.closePath();
  ctx.fill();
}

function drawGround(ctx, state, project, cam) {
  const course = state.course;
  const pal = course.palette;
  const SEG = 55;
  const startZ = Math.floor(cam.z / SEG) * SEG;
  const innerX = course.id === 'canyon' ? 218 : 335;

  for (let d = 2650; d >= 0; d -= SEG) {
    const z0 = startZ + d;
    const z1 = z0 + SEG;
    const idx = Math.round(z0 / SEG);
    const fogA = clamp(d / 2650, 0, 1) * 0.78;

    // Ground strip.
    quad(ctx, project(-980, 0, z1), project(980, 0, z1), project(980, 0, z0), project(-980, 0, z0),
      idx % 2 === 0 ? pal.groundA : pal.groundB);
    if (fogA > 0.03) {
      quad(ctx, project(-980, 0, z1), project(980, 0, z1), project(980, 0, z0), project(-980, 0, z0),
        `${pal.fog}${fogA.toFixed(3)})`);
    }

    // River (valley), dry creek (canyon) or lit avenue (night).
    const rw = course.id === 'valley' ? 46 : course.id === 'canyon' ? 24 : 30;
    const rx0 = riverX(course, z0);
    const rx1 = riverX(course, z1);
    quad(ctx, project(rx1 - rw, 0.4, z1), project(rx1 + rw, 0.4, z1),
      project(rx0 + rw, 0.4, z0), project(rx0 - rw, 0.4, z0), pal.river);
    if (course.id === 'valley' && d < 1500) {
      // Sun glitter on the water.
      ctx.fillStyle = 'rgba(255,244,200,0.5)';
      for (let i = 0; i < 3; i++) {
        const gx = rx0 + (hash(idx * 7 + i) * 2 - 1) * rw * 0.7;
        const pt = project(gx, 0.6, z0 + hash(idx + i) * SEG);
        if (pt) ctx.fillRect(pt.x, pt.y, clamp(pt.s * 3, 1, 9), 1.6);
      }
    }
    if (course.id === 'night' && d < 1900) {
      // Street lights along the avenue and scattered city lights.
      for (let i = 0; i < 16; i++) {
        const lx = (hash(idx * 31 + i * 3) * 2 - 1) * 460;
        const pt = project(lx, 0.5, z0 + hash(idx * 13 + i) * SEG);
        if (!pt) continue;
        ctx.fillStyle = hash(idx + i * 7) > 0.4 ? 'rgba(255,205,120,0.9)' : 'rgba(190,220,255,0.9)';
        const s = clamp(pt.s * 1.6, 0.8, 3.4);
        ctx.fillRect(pt.x, pt.y, s, s);
      }
    }

    // Hills / canyon walls on both sides, with a shaded lower band.
    for (const side of [-1, 1]) {
      const h0 = hillHeight(course, z0, side);
      const h1 = hillHeight(course, z1, side);
      const ix = side * innerX;
      const ox = side * 980;
      quad(ctx, project(ox, 0, z1), project(ix, h1, z1), project(ix, h0, z0), project(ox, 0, z0),
        idx % 2 === 0 ? pal.nearHill : pal.hillShade);
      if (course.id === 'canyon') {
        // Rock strata bands.
        for (const f of [0.34, 0.62]) {
          quad(ctx, project(ix + side * 120, h1 * f, z1), project(ix, h1 * f + 14, z1),
            project(ix, h0 * f + 14, z0), project(ix + side * 120, h0 * f, z0),
            f < 0.5 ? 'rgba(214,138,88,0.55)' : 'rgba(120,58,32,0.5)');
        }
      }
      if (fogA > 0.03) {
        quad(ctx, project(ox, 0, z1), project(ix, h1, z1), project(ix, h0, z0), project(ox, 0, z0),
          `${pal.fog}${(fogA * 0.9).toFixed(3)})`);
      }
    }

    // Pine trees in the valley, scrub dots in the canyon.
    if (course.id !== 'night' && d < 1600) {
      for (let i = 0; i < 4; i++) {
        const side = hash(idx * 17 + i) > 0.5 ? 1 : -1;
        const tx = side * (105 + hash(idx * 19 + i * 3) * 205);
        if (Math.abs(tx - riverX(course, z0)) < 60) continue;
        const pt = project(tx, 0, z0 + hash(idx * 23 + i) * SEG);
        if (!pt) continue;
        const th = clamp(17 * pt.s, 2, 54);
        ctx.fillStyle = course.id === 'valley' ? '#24512f' : '#6d5a2e';
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - th);
        ctx.lineTo(pt.x - th * 0.3, pt.y);
        ctx.lineTo(pt.x + th * 0.3, pt.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(70,45,25,0.9)';
        ctx.fillRect(pt.x - 1, pt.y - th * 0.12, 2, th * 0.12);
      }
    }
  }
}

function drawRunway(ctx, state, project) {
  const rw = state.course.runway;
  const near = project(rw.x - rw.halfWidth, 0.5, rw.z);
  if (!near || near.dz > 2600) return;
  const a = project(rw.x - rw.halfWidth, 0.5, rw.z + rw.length);
  const b = project(rw.x + rw.halfWidth, 0.5, rw.z + rw.length);
  const c = project(rw.x + rw.halfWidth, 0.5, rw.z);
  quad(ctx, a, b, c, near, '#2c3138');
  // Threshold stripes, centreline dashes and edge lights.
  for (let i = 0; i < 9; i++) {
    const z = rw.z + 24 + i * 36;
    const l = project(rw.x - 5, 0.7, z + 16);
    const r = project(rw.x + 5, 0.7, z + 16);
    const r2 = project(rw.x + 5, 0.7, z);
    const l2 = project(rw.x - 5, 0.7, z);
    quad(ctx, l, r, r2, l2, 'rgba(245,248,255,0.92)');
  }
  for (let i = 0; i <= 10; i++) {
    const z = rw.z + i * (rw.length / 10);
    for (const side of [-1, 1]) {
      const pt = project(rw.x + side * (rw.halfWidth + 5), 1.2, z);
      if (!pt) continue;
      const blink = state.course.id === 'night' || Math.sin(state.time * 3 + i) > 0;
      ctx.fillStyle = blink ? '#ffd76a' : 'rgba(255,215,106,0.35)';
      const s = clamp(pt.s * 2.2, 1.2, 6);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, s / 2 + 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Approach chevrons before the threshold.
  for (let i = 1; i <= 3; i++) {
    const z = rw.z - i * 55;
    const pt = project(rw.x, 0.6, z);
    if (!pt) continue;
    const w = clamp(30 * pt.s, 3, 90);
    ctx.strokeStyle = 'rgba(255,215,106,0.85)';
    ctx.lineWidth = clamp(pt.s * 1.6, 1, 5);
    ctx.beginPath();
    ctx.moveTo(pt.x - w / 2, pt.y);
    ctx.lineTo(pt.x, pt.y - w * 0.22);
    ctx.lineTo(pt.x + w / 2, pt.y);
    ctx.stroke();
  }
}

/* ---------------- rings, obstacles, rival ---------------- */

function drawWorldObjects(ctx, state, project, t) {
  const course = state.course;
  const items = [];
  course.rings.forEach((ring, i) => {
    if (ring.z > state.player.z - 30) items.push({ z: ring.z, kind: 'ring', ring, i });
  });
  for (const o of course.obstacles) {
    if (o.z > state.player.z - 40) items.push({ z: o.z, kind: 'obstacle', o });
  }
  if (!state.rival.finished || state.rival.z > state.player.z) {
    items.push({ z: state.rival.z, kind: 'rival' });
  }
  items.sort((a, b) => b.z - a.z);
  for (const item of items) {
    if (item.kind === 'ring') drawRing(ctx, state, project, item.ring, item.i, t);
    else if (item.kind === 'obstacle') drawObstacle(ctx, state, project, item.o, t);
    else drawRival(ctx, state, project, t);
  }
}

function drawRing(ctx, state, project, ring, index, t) {
  const pt = project(ring.x, ring.y, ring.z);
  if (!pt || pt.dz > 2500 || pt.dz < 26) return;
  const isNext = index === state.nextRing;
  const radius = ring.r * pt.s;
  if (radius < 2) return;
  const pulse = isNext ? 1 + Math.sin(t * 5) * 0.045 : 1;
  const r = radius * pulse;

  if (isNext) {
    // Light beam to the ground so the target reads at any distance.
    const ground = project(ring.x, 0, ring.z);
    if (ground) {
      const beam = ctx.createLinearGradient(0, pt.y, 0, ground.y);
      beam.addColorStop(0, 'rgba(255,215,106,0.34)');
      beam.addColorStop(1, 'rgba(255,215,106,0)');
      ctx.fillStyle = beam;
      ctx.fillRect(pt.x - Math.max(2, r * 0.05), pt.y, Math.max(4, r * 0.1), ground.y - pt.y);
    }
    const glow = ctx.createRadialGradient(pt.x, pt.y, r * 0.4, pt.x, pt.y, r * 1.55);
    glow.addColorStop(0, 'rgba(255,215,106,0.30)');
    glow.addColorStop(1, 'rgba(255,215,106,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r * 1.55, 0, Math.PI * 2);
    ctx.fill();
  }

  const colors = {
    next: ['#ffd76a', 'rgba(255,215,106,0.14)'],
    pending: ['rgba(125,240,200,0.85)', 'rgba(125,240,200,0.06)'],
    missed: ['rgba(255,110,90,0.45)', 'rgba(255,110,90,0.04)'],
    hit: ['rgba(140,255,170,0.5)', 'rgba(140,255,170,0.05)'],
  };
  const [stroke, fill] = colors[isNext ? 'next' : ring.state] || colors.pending;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = clamp(r * 0.085, 1.6, 15);
  ctx.setLineDash([r * 0.55, r * 0.28]);
  ctx.lineDashOffset = -t * (isNext ? 60 : 22);
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = clamp(r * 0.03, 1, 4);
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, r * 0.9, 0, Math.PI * 2);
  ctx.stroke();
  if (isNext && r > 16) {
    text(ctx, String(index + 1), pt.x, pt.y - r - 14, clamp(r * 0.34, 12, 26), '#ffe9a8', 'center', 800);
  }
}

function drawObstacle(ctx, state, project, o, t) {
  const base = project(o.x, 0, o.z);
  if (!base || base.dz > 2400) return;
  const s = base.s;
  if (o.kind === 'pillar') {
    const wBot = o.r * s;
    const wTop = o.r * 0.55 * s;
    const top = project(o.x, o.h, o.z);
    if (!top) return;
    const grad = ctx.createLinearGradient(base.x - wBot, 0, base.x + wBot, 0);
    grad.addColorStop(0, '#8a4526');
    grad.addColorStop(0.5, '#c06a3a');
    grad.addColorStop(1, '#74371e');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(base.x - wBot, base.y);
    ctx.lineTo(top.x - wTop, top.y);
    ctx.lineTo(top.x + wTop, top.y);
    ctx.lineTo(base.x + wBot, base.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,40,18,0.55)';
    ctx.lineWidth = clamp(s * 1.4, 0.6, 3);
    for (const f of [0.25, 0.5, 0.75]) {
      const y = base.y + (top.y - base.y) * f;
      const w = wBot + (wTop - wBot) * f;
      ctx.beginPath();
      ctx.moveTo(base.x - w, y);
      ctx.lineTo(base.x + w, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#d98a52';
    ctx.beginPath();
    ctx.ellipse(top.x, top.y, wTop, Math.max(1.5, wTop * 0.22), 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (o.kind === 'tower') {
    const top = project(o.x, o.h, o.z);
    if (!top) return;
    const w = clamp(o.r * s, 2, 60);
    ctx.strokeStyle = state.course.id === 'night' ? '#5a6d94' : '#5d646e';
    ctx.lineWidth = clamp(s * 1.8, 0.8, 4.5);
    ctx.beginPath();
    ctx.moveTo(base.x - w, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.lineTo(base.x + w, base.y);
    ctx.moveTo(base.x - w * 0.62, base.y + (top.y - base.y) * 0.38);
    ctx.lineTo(base.x + w * 0.62, base.y + (top.y - base.y) * 0.38);
    ctx.moveTo(base.x - w * 0.34, base.y + (top.y - base.y) * 0.68);
    ctx.lineTo(base.x + w * 0.34, base.y + (top.y - base.y) * 0.68);
    ctx.stroke();
    ctx.fillStyle = '#39424e';
    ctx.fillRect(top.x - w * 0.34, top.y - clamp(7 * s, 1, 16), w * 0.68, clamp(7 * s, 1, 16));
    if (Math.sin(t * 2.6 + o.z) > 0.1) {
      ctx.fillStyle = '#ff4d4d';
      ctx.beginPath();
      ctx.arc(top.x, top.y - clamp(11 * s, 2, 24), clamp(2.6 * s, 1.4, 6), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (o.kind === 'building') {
    const top = project(o.x, o.h, o.z);
    if (!top) return;
    const w = o.r * s;
    const grad = ctx.createLinearGradient(base.x - w, 0, base.x + w, 0);
    grad.addColorStop(0, '#1b2a4a');
    grad.addColorStop(0.55, '#27395f');
    grad.addColorStop(1, '#131f38');
    ctx.fillStyle = grad;
    ctx.fillRect(base.x - w, top.y, w * 2, base.y - top.y);
    ctx.fillStyle = '#0d1730';
    ctx.fillRect(base.x - w, top.y, w * 2, clamp(4 * s, 1, 9));
    // Lit windows.
    const cols = 5;
    const rows = Math.max(3, Math.round(o.h / 22));
    for (let cx = 0; cx < cols; cx++) {
      for (let ry = 0; ry < rows; ry++) {
        if (hash(o.z * 3 + cx * 17 + ry * 29) < 0.42) continue;
        const wx = base.x - w + (cx + 0.5) * ((w * 2) / cols);
        const wy = top.y + ((ry + 0.6) / rows) * (base.y - top.y);
        ctx.fillStyle = hash(o.z + cx + ry * 7) > 0.35 ? 'rgba(255,214,140,0.95)' : 'rgba(180,220,255,0.9)';
        ctx.fillRect(wx - clamp(s * 1.7, 0.7, 4), wy, clamp(s * 3.4, 1.4, 8), clamp(s * 4.4, 1.8, 10));
      }
    }
    if (Math.sin(t * 2.2 + o.x) > 0.2) {
      ctx.fillStyle = '#ff5a5a';
      ctx.beginPath();
      ctx.arc(base.x, top.y - clamp(4 * s, 1.5, 8), clamp(2.2 * s, 1.2, 5), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (o.kind === 'balloon') {
    const bob = Math.sin(t * 0.9 + o.z * 0.05) * 3;
    const pt = project(o.x, o.y + bob, o.z);
    if (!pt) return;
    const r = o.r * pt.s;
    if (r < 2) return;
    const stripes = ['#e84f6a', '#f6f0e2', '#3f8fd2', '#f6f0e2', '#f2a93b'];
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, r * 0.82, r, 0, 0, Math.PI * 2);
    ctx.clip();
    stripes.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(pt.x - r + (i * 2 * r) / stripes.length, pt.y - r, (2 * r) / stripes.length + 1, r * 2);
    });
    const shade = ctx.createLinearGradient(pt.x - r, 0, pt.x + r, 0);
    shade.addColorStop(0, 'rgba(0,0,0,0.28)');
    shade.addColorStop(0.45, 'rgba(255,255,255,0.16)');
    shade.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = shade;
    ctx.fillRect(pt.x - r, pt.y - r, r * 2, r * 2);
    ctx.restore();
    ctx.strokeStyle = 'rgba(60,40,25,0.8)';
    ctx.lineWidth = clamp(pt.s, 0.7, 2.4);
    ctx.beginPath();
    ctx.moveTo(pt.x - r * 0.42, pt.y + r * 0.82);
    ctx.lineTo(pt.x - r * 0.2, pt.y + r * 1.28);
    ctx.moveTo(pt.x + r * 0.42, pt.y + r * 0.82);
    ctx.lineTo(pt.x + r * 0.2, pt.y + r * 1.28);
    ctx.stroke();
    ctx.fillStyle = '#8a5a33';
    ctx.fillRect(pt.x - r * 0.24, pt.y + r * 1.28, r * 0.48, r * 0.34);
  }
}

function drawPlaneShape(ctx, cx, cy, wingspan, roll, scheme, t, detailed) {
  const u = wingspan / 100;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(roll);
  // Tailplane.
  ctx.fillStyle = scheme.dark;
  ctx.beginPath();
  ctx.moveTo(-30 * u, 15 * u);
  ctx.lineTo(-9 * u, 9 * u);
  ctx.lineTo(9 * u, 9 * u);
  ctx.lineTo(30 * u, 15 * u);
  ctx.lineTo(27 * u, 20 * u);
  ctx.lineTo(-27 * u, 20 * u);
  ctx.closePath();
  ctx.fill();
  // Vertical fin.
  ctx.fillStyle = scheme.accent;
  ctx.beginPath();
  ctx.moveTo(-3.4 * u, 12 * u);
  ctx.lineTo(0, -13 * u);
  ctx.lineTo(3.4 * u, 12 * u);
  ctx.closePath();
  ctx.fill();
  // Main wings with slight dihedral.
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(0, 0, side * 50 * u, 0);
    grad.addColorStop(0, scheme.body);
    grad.addColorStop(1, scheme.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 6 * u, 2 * u);
    ctx.lineTo(side * 50 * u, -6 * u);
    ctx.lineTo(side * 50 * u, 1.5 * u);
    ctx.lineTo(side * 7 * u, 10 * u);
    ctx.closePath();
    ctx.fill();
    // Wingtip stripe and roundel.
    ctx.fillStyle = scheme.accent;
    ctx.fillRect(side > 0 ? 43 * u : -50 * u, -5.4 * u, 7 * u, 6.4 * u);
    if (detailed) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(side * 34 * u, -0.6 * u, 4.4 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = scheme.accent;
      ctx.beginPath();
      ctx.arc(side * 34 * u, -0.6 * u, 2.4 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,30,45,0.35)';
      ctx.lineWidth = Math.max(1, 0.5 * u);
      ctx.beginPath();
      ctx.moveTo(side * 12 * u, 5.6 * u);
      ctx.lineTo(side * 47 * u, -1.6 * u);
      ctx.stroke();
    }
    // Navigation light.
    ctx.fillStyle = side < 0 ? '#ff5252' : '#4dff88';
    ctx.beginPath();
    ctx.arc(side * 50 * u, -2 * u, Math.max(1.4, 1.15 * u), 0, Math.PI * 2);
    ctx.fill();
  }
  // Fuselage.
  const body = ctx.createLinearGradient(-8 * u, 0, 8 * u, 0);
  body.addColorStop(0, scheme.dark);
  body.addColorStop(0.42, scheme.body);
  body.addColorStop(0.58, scheme.light);
  body.addColorStop(1, scheme.dark);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 4 * u, 7.6 * u, 19 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  // Canopy glass.
  const glass = ctx.createLinearGradient(-4 * u, -8 * u, 4 * u, 4 * u);
  glass.addColorStop(0, '#cfeaff');
  glass.addColorStop(0.5, '#5d94c4');
  glass.addColorStop(1, '#274b6e');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -2 * u, 4.3 * u, 8.6 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-1.6 * u, -6.4 * u, 1.3 * u, 3.6 * u, -0.25, 0, Math.PI * 2);
  ctx.fill();
  // Nose and spinning propeller blur.
  ctx.fillStyle = scheme.accent;
  ctx.beginPath();
  ctx.ellipse(0, -15.5 * u, 4.6 * u, 4.2 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(230,238,248,0.4)';
  ctx.lineWidth = Math.max(1.2, 1.1 * u);
  ctx.beginPath();
  ctx.ellipse(0, -16.5 * u, 21 * u, 3.1 * u, 0, 0, Math.PI * 2);
  ctx.stroke();
  const bladeA = t * 34;
  ctx.strokeStyle = 'rgba(35,42,52,0.55)';
  ctx.lineWidth = Math.max(1.4, 1.5 * u);
  ctx.beginPath();
  ctx.moveTo(Math.cos(bladeA) * -20 * u, -16.5 * u + Math.sin(bladeA) * 2.8 * u);
  ctx.lineTo(Math.cos(bladeA) * 20 * u, -16.5 * u - Math.sin(bladeA) * 2.8 * u);
  ctx.stroke();
  ctx.restore();
}

function drawRival(ctx, state, project, t) {
  const r = state.rival;
  const pt = project(r.x, r.y, r.z);
  if (!pt || pt.dz > 2200 || pt.dz < 12) return;
  const wingspan = clamp(38 * pt.s, 12, 250);
  const bank = Math.sin(t * 0.9) * 0.16;
  drawPlaneShape(ctx, pt.x, pt.y, wingspan, bank,
    { body: '#c94f7c', light: '#f2a7c0', dark: '#8e2f52', accent: '#ffd76a' }, t, wingspan > 90);
  if (wingspan > 46) {
    text(ctx, 'RIVAL', pt.x, pt.y - wingspan * 0.34, clamp(wingspan * 0.13, 10, 17), '#ffd3e2', 'center', 800);
  }
}

function drawPlayerPlane(ctx, state, t) {
  const p = state.player;
  const bob = Math.sin(t * 2.1) * 3;
  const title = state.mode === 'title';
  const wingspan = title ? 272 : 336;
  const cx = VIEW_W / 2 + p.roll * 30;
  const cy = (title ? 322 : 492) - p.pitch * 30 + bob;
  // Wingtip contrails.
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    const tx = cx + side * (wingspan / 2);
    const ty = cy - 8 + p.roll * side * -46;
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + side * 26, ty + 44, tx + side * 8, ty + 104);
    ctx.stroke();
  }
  const blink = p.invuln > 0 && Math.sin(t * 26) > 0;
  ctx.globalAlpha = blink ? 0.55 : 1;
  drawPlaneShape(ctx, cx, cy, wingspan, p.roll * 0.52,
    { body: '#e8eef4', light: '#ffffff', dark: '#93a7ba', accent: '#e8572a' }, t, true);
  ctx.globalAlpha = 1;
}

function drawParticles(ctx, state, project) {
  for (const pt of state.particles) {
    const sp = project(pt.x, pt.y, pt.z);
    if (!sp) continue;
    ctx.globalAlpha = clamp(1 - pt.age / pt.life, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, clamp(pt.size * sp.s * 0.5, 1, 9), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawRain(ctx, t) {
  ctx.strokeStyle = 'rgba(180,205,255,0.4)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let i = 0; i < 110; i++) {
    const x = ((hash(i * 3) * VIEW_W + t * 260) % (VIEW_W + 120)) - 60;
    const y = ((hash(i * 7) * VIEW_H + t * 880) % VIEW_H);
    ctx.moveTo(x, y);
    ctx.lineTo(x - 7, y + 22);
  }
  ctx.stroke();
}

function drawSpeedStreaks(ctx, t) {
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const side = i % 2 === 0 ? 0 : VIEW_W;
    const y = ((hash(i * 11) * VIEW_H + t * 620) % VIEW_H);
    const len = 46 + hash(i) * 70;
    ctx.moveTo(side === 0 ? 8 : VIEW_W - 8, y);
    ctx.lineTo(side === 0 ? 8 + len : VIEW_W - 8 - len, y + 12);
  }
  ctx.stroke();
}

function drawVignette(ctx) {
  const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  g.addColorStop(0, 'rgba(4,8,18,0)');
  g.addColorStop(1, 'rgba(4,8,18,0.42)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

/* ---------------- cockpit & HUD ---------------- */

function gauge(ctx, cx, cy, r, label, valueText, frac, color) {
  ctx.fillStyle = '#101722';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i >= 8 ? '#ff7a5c' : 'rgba(255,230,190,0.8)';
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 7), cy + Math.sin(a) * (r - 7));
    ctx.lineTo(cx + Math.cos(a) * (r - 13), cy + Math.sin(a) * (r - 13));
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * (r - 15), cy + Math.sin(a) * (r - 15));
  ctx.stroke();
  ctx.fillStyle = '#ffd98f';
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, label, cx, cy + r * 0.52, 10.5, '#ffcf8a', 'center', 700);
  text(ctx, valueText, cx, cy + r * 0.8, 14, '#fff3da', 'center', 800);
}

function drawDashboard(ctx, state) {
  const p = state.player;
  const top = 604;
  const grad = ctx.createLinearGradient(0, top, 0, VIEW_H);
  grad.addColorStop(0, '#232c3a');
  grad.addColorStop(0.12, '#161e2a');
  grad.addColorStop(1, '#0a0f18');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H);
  ctx.lineTo(0, top + 26);
  ctx.quadraticCurveTo(VIEW_W / 2, top - 22, VIEW_W, top + 26);
  ctx.lineTo(VIEW_W, VIEW_H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, top + 26);
  ctx.quadraticCurveTo(VIEW_W / 2, top - 22, VIEW_W, top + 26);
  ctx.stroke();

  const cy = 666;
  gauge(ctx, 468, cy, 46, 'SPEED kt', String(Math.round(p.speed * 1.9)), p.speed / 185, '#7df0c8');
  gauge(ctx, 812, cy, 46, 'ALT ft', String(Math.round(p.y * 9)), p.y / 340, '#8fd0ff');

  // Artificial horizon.
  const hx = 640;
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, cy, 46, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(hx, cy);
  ctx.rotate(-p.roll * 0.6);
  const pitchPx = p.pitch * 26;
  ctx.fillStyle = '#3f7fc4';
  ctx.fillRect(-60, -60 + pitchPx, 120, 60);
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(-60, pitchPx, 120, 60);
  ctx.strokeStyle = '#fff3da';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-60, pitchPx);
  ctx.lineTo(60, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,205,130,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(hx, cy, 46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(hx - 24, cy);
  ctx.lineTo(hx - 7, cy);
  ctx.lineTo(hx, cy + 6);
  ctx.lineTo(hx + 7, cy);
  ctx.lineTo(hx + 24, cy);
  ctx.stroke();
  text(ctx, 'HORIZON', hx, cy + 34, 10.5, '#ffcf8a', 'center', 700);

  // Throttle quadrant.
  text(ctx, 'THROTTLE', 332, 632, 11, '#ffcf8a', 'center', 700);
  roundRect(ctx, 292, 646, 80, 14, 7);
  ctx.fillStyle = '#101722';
  ctx.fill();
  roundRect(ctx, 294, 648, 76 * p.throttle, 10, 5);
  ctx.fillStyle = p.throttle > 0.85 ? '#ff9a4d' : '#7df0c8';
  ctx.fill();
  text(ctx, `${Math.round(p.throttle * 100)}%`, 332, 680, 15, '#fff3da', 'center', 800);

  // Warning lamps.
  const lamps = [
    ['STALL', state.stall && Math.sin(state.time * 9) > -0.2, '#ff5252'],
    ['WIND', Math.abs(state.windGust) > 13, '#ffb35c'],
    ['HULL', p.hull < 40, '#ff5252'],
  ];
  lamps.forEach(([label, on, color], i) => {
    const x = 916 + i * 76;
    roundRect(ctx, x - 32, 640, 64, 26, 6);
    ctx.fillStyle = on ? color : '#141c28';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,205,130,0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    text(ctx, label, x, 654, 12.5, on ? '#1a0f08' : '#5d6d80', 'center', 800);
  });
  text(ctx, 'SKYLINE COURIER', 140, 676, 15, 'rgba(255,207,138,0.75)', 'center', 800);
  text(ctx, state.course.name.toUpperCase(), 1140, 700, 12, 'rgba(180,205,235,0.8)', 'center', 700);
}

function panel(ctx, x, y, w, h) {
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(7,13,26,0.58)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(159,216,255,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function drawHud(ctx, state, ui, project) {
  const course = state.course;
  const p = state.player;

  // Left: score block.
  panel(ctx, 18, 16, 252, 104);
  text(ctx, 'SCORE', 36, 38, 12, '#9fd8ff', 'left', 700);
  text(ctx, String(state.score), 36, 64, 30, '#ffffff', 'left', 800);
  text(ctx, state.combo > 1 ? `COMBO x${(1 + Math.min(state.combo - 1, 7) * 0.5).toFixed(1)}` : 'COMBO —',
    150, 64, 16, state.combo > 1 ? '#ffd76a' : '#8fa5ba', 'left', 800);
  text(ctx, `RINGS ${state.ringsHit}/${course.rings.length}`, 36, 98, 16, '#cfe8ff', 'left', 700);
  text(ctx, `BEST ${ui.best || 0}`, 150, 98, 14, '#8fa5ba', 'left', 600);

  // Right: time, hull, rival race bar.
  panel(ctx, VIEW_W - 270, 16, 252, 104);
  text(ctx, 'TIME', VIEW_W - 252, 38, 12, '#9fd8ff', 'left', 700);
  text(ctx, fmtTime(state.raceTime), VIEW_W - 252, 64, 26, '#ffffff', 'left', 800);
  text(ctx, `PAR ${fmtTime(course.parTime)}`, VIEW_W - 150, 64, 14, '#8fa5ba', 'left', 600);
  text(ctx, 'HULL', VIEW_W - 252, 92, 12, '#9fd8ff', 'left', 700);
  roundRect(ctx, VIEW_W - 206, 85, 150, 13, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  roundRect(ctx, VIEW_W - 206, 85, 150 * clamp(p.hull / 100, 0, 1), 13, 6);
  ctx.fillStyle = p.hull > 55 ? '#57e389' : p.hull > 28 ? '#ffb35c' : '#ff5252';
  ctx.fill();
  text(ctx, `${Math.round(p.hull)}%`, VIEW_W - 48, 92, 13, '#ffffff', 'left', 700);

  // Rival progress under the right panel.
  panel(ctx, VIEW_W - 270, 128, 252, 44);
  text(ctx, 'RACE', VIEW_W - 252, 142, 11, '#9fd8ff', 'left', 700);
  const trackX = VIEW_W - 252;
  const trackW = 216;
  roundRect(ctx, trackX, 152, trackW, 8, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.arc(trackX + trackW * progressOf(state, p.z), 156, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff7ab0';
  ctx.beginPath();
  ctx.arc(trackX + trackW * progressOf(state, state.rival.z), 156, 6, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, 'YOU', trackX, 166, 10, '#ffd76a', 'left', 700);
  text(ctx, state.rival.finished ? 'RIVAL LANDED' : 'RIVAL', trackX + trackW, 166, 10, '#ff9ec4', 'right', 700);

  // Centre compass strip.
  const heading = headingDeg(state);
  panel(ctx, VIEW_W / 2 - 190, 16, 380, 54);
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round((heading + d) / 5) * 5) % 360 + 360) % 360;
    const x = VIEW_W / 2 + (deg - heading > 180 ? deg - heading - 360 : deg - heading < -180 ? deg - heading + 360 : deg - heading) * 3;
    if (x < VIEW_W / 2 - 182 || x > VIEW_W / 2 + 182) continue;
    const major = deg % 45 === 0;
    ctx.strokeStyle = major ? '#ffd76a' : 'rgba(207,232,255,0.6)';
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, 24);
    ctx.lineTo(x, major ? 38 : 32);
    ctx.stroke();
    if (major) text(ctx, names[deg], x, 52, 14, '#ffe9a8', 'center', 800);
    else if (deg % 15 === 0) text(ctx, String(deg / 10), x, 52, 11, '#9fd8ff', 'center', 600);
  }
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.moveTo(VIEW_W / 2 - 7, 18);
  ctx.lineTo(VIEW_W / 2 + 7, 18);
  ctx.lineTo(VIEW_W / 2, 28);
  ctx.closePath();
  ctx.fill();
  text(ctx, `HDG ${String(Math.round(heading)).padStart(3, '0')}°`, VIEW_W / 2, 88, 15, '#ffffff', 'center', 800);

  // Altitude / speed readouts flanking the plane.
  text(ctx, `ALT ${Math.round(p.y * 9)} ft`, 92, 560, 17, '#dff2ff', 'center', 800);
  text(ctx, `SPD ${Math.round(p.speed * 1.9)} kt`, VIEW_W - 92, 560, 17, '#dff2ff', 'center', 800);
  if (state.stall && state.mode === 'playing') {
    text(ctx, 'STALL — NOSE DOWN, ADD POWER', VIEW_W / 2, 196, 21,
      Math.sin(state.time * 9) > 0 ? '#ff6b5c' : '#ffb0a5', 'center', 800);
  }

  // Guide marker to the next ring (or the runway).
  const target = state.nextRing < course.rings.length
    ? course.rings[state.nextRing]
    : { x: course.runway.x, y: 24, z: course.runway.z + 90 };
  const pt = project(target.x, target.y, target.z);
  if (pt && state.mode === 'playing') {
    const gx = clamp(pt.x, 60, VIEW_W - 60);
    const gy = clamp(pt.y, 110, 540);
    const dist = Math.max(0, Math.round(target.z - p.z));
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 2.6;
    ctx.strokeRect(-11, -11, 22, 22);
    ctx.restore();
    text(ctx, state.nextRing < course.rings.length ? `${dist} m` : `RUNWAY ${dist} m`,
      gx, gy + 30, 14, '#ffe9a8', 'center', 800);
  }

  // Course minimap, right edge.
  const mapX = VIEW_W - 34;
  const mapTop = 220;
  const mapH = 300;
  roundRect(ctx, mapX - 13, mapTop - 16, 26, mapH + 32, 12);
  ctx.fillStyle = 'rgba(7,13,26,0.5)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(159,216,255,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(mapX, mapTop + mapH);
  ctx.lineTo(mapX, mapTop);
  ctx.stroke();
  course.rings.forEach((ring, i) => {
    const y = mapTop + mapH - progressOf(state, ring.z) * mapH;
    ctx.fillStyle = ring.state === 'hit' ? '#57e389' : ring.state === 'missed' ? '#ff6b5c'
      : i === state.nextRing ? '#ffd76a' : 'rgba(207,232,255,0.75)';
    ctx.beginPath();
    ctx.arc(mapX, y, i === state.nextRing ? 4.6 : 3.2, 0, Math.PI * 2);
    ctx.fill();
  });
  const rivalY = mapTop + mapH - progressOf(state, state.rival.z) * mapH;
  ctx.fillStyle = '#ff7ab0';
  ctx.beginPath();
  ctx.arc(mapX + 7, rivalY, 4.4, 0, Math.PI * 2);
  ctx.fill();
  const youY = mapTop + mapH - progressOf(state, p.z) * mapH;
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.moveTo(mapX - 7, youY + 6);
  ctx.lineTo(mapX, youY - 8);
  ctx.lineTo(mapX + 7, youY + 6);
  ctx.closePath();
  ctx.fill();
  text(ctx, 'FIN', mapX, mapTop - 26, 10, '#9fd8ff', 'center', 700);

  // Centre message.
  if (state.message && state.time < state.messageUntil && state.mode === 'playing') {
    const colors = { good: '#a8ffc9', bad: '#ffb0a5', warn: '#ffe1a8', info: '#dff2ff' };
    ctx.font = `800 23px ${FONT}`;
    const w = ctx.measureText(state.message).width + 44;
    roundRect(ctx, VIEW_W / 2 - w / 2, 126, w, 42, 21);
    ctx.fillStyle = 'rgba(7,13,26,0.62)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,215,106,0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    text(ctx, state.message, VIEW_W / 2, 148, 23, colors[state.messageKind] || colors.info, 'center', 800);
  }

  if (ui.muted) text(ctx, 'MUTED (M)', 64, 140, 13, '#8fa5ba', 'left', 700);
}

/* ---------------- screens ---------------- */

function dim(ctx, alpha = 0.45) {
  ctx.fillStyle = `rgba(5,9,20,${alpha})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawTitle(ctx, state, ui) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, 'rgba(5,10,24,0.52)');
  grad.addColorStop(0.42, 'rgba(5,10,24,0.06)');
  grad.addColorStop(1, 'rgba(5,10,24,0.66)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 86px ${FONT}`;
  ctx.fillStyle = 'rgba(10,18,36,0.85)';
  ctx.fillText('SKYLINE COURIER', VIEW_W / 2 + 4, 116 + 4);
  const titleGrad = ctx.createLinearGradient(0, 70, 0, 160);
  titleGrad.addColorStop(0, '#fff7dd');
  titleGrad.addColorStop(0.55, '#ffd76a');
  titleGrad.addColorStop(1, '#f29a3b');
  ctx.fillStyle = titleGrad;
  ctx.fillText('SKYLINE COURIER', VIEW_W / 2, 116);
  text(ctx, 'Thread every ring. Beat the rival. Land her home.', VIEW_W / 2, 176, 23, '#eaf5ff', 'center', 600);

  // Course cards.
  ui.courses.forEach((course, i) => {
    const x = 150 + i * 340;
    const y = 428;
    const w = 300;
    const h = 148;
    const selected = i === ui.selected;
    roundRect(ctx, x, y, w, h, 16);
    ctx.fillStyle = selected ? 'rgba(16,28,50,0.88)' : 'rgba(10,18,36,0.72)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd76a' : 'rgba(159,216,255,0.4)';
    ctx.lineWidth = selected ? 3.4 : 1.6;
    ctx.stroke();
    text(ctx, `${i + 1}`, x + 30, y + 34, 26, selected ? '#ffd76a' : '#9fd8ff', 'center', 800);
    text(ctx, course.name, x + 56, y + 34, 25, '#ffffff', 'left', 800);
    text(ctx, course.tagline, x + 24, y + 72, 14.5, '#cfe8ff', 'left', 500);
    text(ctx, `${course.rings.length} rings · par ${fmtTime(course.parTime)} · rival ${course.rivalSpeed} kt`,
      x + 24, y + 102, 14, '#9fd8ff', 'left', 600);
    const best = ui.bestScores[course.id];
    text(ctx, best ? `Best ${best}` : 'No score yet — set one', x + 24, y + 126, 14,
      best ? '#ffd76a' : '#8fa5ba', 'left', 700);
  });

  if (Math.sin(state.time * 3.4) > -0.55) {
    text(ctx, 'Press ENTER to fly · 1 / 2 / 3 choose course', VIEW_W / 2, 622, 24, '#ffffff', 'center', 800);
  }
  text(ctx, 'Steer: ← → ↑ ↓ or A D + mouse hold · Throttle: W / S · Pause: P · Restart: R · Mute: M',
    VIEW_W / 2, 664, 16.5, '#cfe8ff', 'center', 600);
  text(ctx, 'Fly through the gold ring, chain combos, watch your hull — then land on the runway.',
    VIEW_W / 2, 692, 15, '#9fb8cf', 'center', 500);
}

function drawPause(ctx, ui) {
  dim(ctx, 0.55);
  text(ctx, 'PAUSED', VIEW_W / 2, 280, 54, '#ffffff', 'center', 800);
  text(ctx, 'P or Esc to resume · R to restart · Q for title', VIEW_W / 2, 344, 20, '#cfe8ff', 'center', 600);
  if (ui.muted) text(ctx, 'Sound muted (M)', VIEW_W / 2, 386, 16, '#8fa5ba', 'center', 600);
}

function statsPanel(ctx, state, title, titleColor) {
  dim(ctx, 0.5);
  const x = VIEW_W / 2 - 300;
  const y = 72;
  roundRect(ctx, x, y, 600, 576, 20);
  ctx.fillStyle = 'rgba(9,16,32,0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,215,106,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, title, VIEW_W / 2, y + 52, 42, titleColor, 'center', 800);
  return { x, y };
}

function statRow(ctx, x, y, label, value, color = '#ffffff') {
  text(ctx, label, x + 52, y, 19, '#9fd8ff', 'left', 600);
  text(ctx, value, x + 548, y, 19, color, 'right', 800);
}

function drawWin(ctx, state, ui) {
  const { x, y } = statsPanel(ctx, state, 'DELIVERY COMPLETE', '#a8ffc9');
  const L = state.landing;
  text(ctx, L.landingText, VIEW_W / 2, y + 96, 19, '#eaf5ff', 'center', 600);
  // Grade badge.
  ctx.fillStyle = state.grade === 'S' ? '#ffd76a' : '#22344f';
  ctx.beginPath();
  ctx.arc(x + 500, y + 168, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  text(ctx, state.grade, x + 500, y + 170, 52, state.grade === 'S' ? '#4a2f08' : '#ffd76a', 'center', 800);
  text(ctx, 'GRADE', x + 500, y + 228, 12, '#9fd8ff', 'center', 700);

  let rowY = y + 140;
  const rows = [
    ['Rings', `${state.ringsHit}/${state.course.rings.length}  (${state.centers} dead centre)`],
    ['Best combo', `x${(1 + Math.min(Math.max(state.bestCombo - 1, 0), 7) * 0.5).toFixed(1)}`],
    ['Time', `${fmtTime(state.raceTime)}  (par ${fmtTime(state.course.parTime)})`],
    ['Ring score', String(state.score)],
    ['Time bonus', `+${L.timeBonus}`],
    ['Hull bonus', `+${L.hullBonus}`],
    ['Landing bonus', `+${L.landingBonus}`],
    [state.beatRival ? 'Beat the rival' : 'Rival landed first', `+${L.rivalBonus}`],
  ];
  for (const [label, value] of rows) {
    statRow(ctx, x, rowY, label, value);
    rowY += 31;
  }
  ctx.strokeStyle = 'rgba(159,216,255,0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x + 52, rowY + 2);
  ctx.lineTo(x + 548, rowY + 2);
  ctx.stroke();
  statRow(ctx, x, rowY + 28, 'FINAL SCORE', String(state.finalScore), '#ffd76a');
  if (ui.newBest) text(ctx, 'New best score!', VIEW_W / 2, y + 516, 19, '#ffd76a', 'center', 800);
  text(ctx, 'ENTER next course · R fly again · Q title', VIEW_W / 2, y + 548, 18, '#cfe8ff', 'center', 700);
}

function drawLose(ctx, state, ui) {
  const { x, y } = statsPanel(ctx, state, 'DOWN IN THE DIRT', '#ffb0a5');
  text(ctx, state.loseReason || 'The hull gave out.', VIEW_W / 2, y + 100, 20, '#eaf5ff', 'center', 600);
  let rowY = y + 158;
  const rows = [
    ['Course', state.course.name],
    ['Rings cleared', `${state.ringsHit}/${state.course.rings.length}`],
    ['Score', String(state.score)],
    ['Survived', fmtTime(state.raceTime)],
    ['Rival', state.rival.finished ? 'Landed without you' : 'Still racing'],
  ];
  for (const [label, value] of rows) {
    statRow(ctx, x, rowY, label, value);
    rowY += 36;
  }
  text(ctx, 'Ease off near obstacles, and never let the speed sag into a stall.',
    VIEW_W / 2, y + 392, 16.5, '#9fb8cf', 'center', 500);
  text(ctx, 'R try again · ENTER retry · Q title', VIEW_W / 2, y + 440, 19, '#ffffff', 'center', 800);
}
