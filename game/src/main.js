// Skyline Courier — input, game flow and the render loop.
// A chase-view flight game: thread the rings, beat the rival ghost,
// mind the obstacles and your hull, then land on the runway.

import { COURSES, freshCourse, clamp } from './courses.js';
import { newFlight, stepFlight } from './physics.js';
import { draw, VIEW_W, VIEW_H } from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const sound = new SoundBank();

const ui = {
  courses: COURSES,
  selected: 0,
  bestScores: loadBestScores(),
  best: 0,
  muted: false,
  newBest: false,
};

let state = newFlight(freshCourse(0));
setBackdrop(state);

function loadBestScores() {
  try {
    return JSON.parse(localStorage.getItem('skyline-courier-best') || '{}');
  } catch {
    return {};
  }
}

function saveBest(courseId, score) {
  if (score <= (ui.bestScores[courseId] || 0)) return false;
  ui.bestScores[courseId] = score;
  try {
    localStorage.setItem('skyline-courier-best', JSON.stringify(ui.bestScores));
  } catch { /* private mode: best simply does not persist */ }
  return true;
}

// Title screen backdrop: the plane already airborne over the chosen course.
function setBackdrop(s) {
  const ring = s.course.rings[2];
  s.player.x = ring.x - 46;
  s.player.y = ring.y + 14;
  s.player.z = ring.z - 330;
  s.player.speed = 122;
  s.player.throttle = 0.68;
  s.player.pitch = 0.1;
  s.player.roll = -0.2;
  s.rival.x = ring.x + 62;
  s.rival.y = ring.y + 22;
  s.rival.z = ring.z - 150;
  s.nextRing = 2;
}

function startCourse(index) {
  ui.selected = index;
  ui.newBest = false;
  state = newFlight(freshCourse(index));
  state.mode = 'playing';
  state.message = `Course ${index + 1}: ${state.course.name} — chase the gold ring!`;
  state.messageKind = 'info';
  state.messageUntil = state.time + 2.6;
  ui.best = ui.bestScores[state.course.id] || 0;
  sound.unlock();
  sound.click();
}

function toTitle() {
  state = newFlight(freshCourse(ui.selected));
  setBackdrop(state);
  ui.newBest = false;
}

/* ---------------- input ---------------- */

const keys = new Set();
const mouse = { down: false, x: VIEW_W / 2, y: VIEW_H / 2 };

window.addEventListener('keydown', (e) => {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  if (e.repeat) return;
  keys.add(key);
  sound.unlock();

  if (key === 'm') {
    ui.muted = sound.toggleMute();
    return;
  }
  if (state.mode === 'title') {
    if (key === '1' || key === '2' || key === '3') {
      ui.selected = Number(key) - 1;
      toTitle();
      sound.click();
    } else if (key === 'Enter' || key === ' ') {
      startCourse(ui.selected);
    }
  } else if (state.mode === 'playing') {
    if (key === 'p' || key === 'Escape') state.mode = 'paused';
    else if (key === 'r') startCourse(ui.selected);
  } else if (state.mode === 'paused') {
    if (key === 'p' || key === 'Escape' || key === 'Enter') state.mode = 'playing';
    else if (key === 'r') startCourse(ui.selected);
    else if (key === 'q') toTitle();
  } else if (state.mode === 'win') {
    if (key === 'Enter') startCourse((ui.selected + 1) % COURSES.length);
    else if (key === 'r') startCourse(ui.selected);
    else if (key === 'q' || key === 'Escape') toTitle();
  } else if (state.mode === 'lose') {
    if (key === 'Enter' || key === 'r') startCourse(ui.selected);
    else if (key === 'q' || key === 'Escape') toTitle();
  }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
});
window.addEventListener('blur', () => {
  keys.clear();
  if (state.mode === 'playing' && !shotMode) state.mode = 'paused';
});

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / VIEW_W, rect.height / VIEW_H);
  return {
    x: (e.clientX - rect.left - (rect.width - VIEW_W * scale) / 2) / scale,
    y: (e.clientY - rect.top - (rect.height - VIEW_H * scale) / 2) / scale,
  };
}

canvas.addEventListener('pointerdown', (e) => {
  sound.unlock();
  const pt = canvasPoint(e);
  mouse.down = true;
  mouse.x = pt.x;
  mouse.y = pt.y;
  if (state.mode === 'title') {
    for (let i = 0; i < COURSES.length; i++) {
      const x = 150 + i * 340;
      if (pt.x >= x && pt.x <= x + 300 && pt.y >= 428 && pt.y <= 576) {
        startCourse(i);
        return;
      }
    }
  }
});
canvas.addEventListener('pointermove', (e) => {
  const pt = canvasPoint(e);
  mouse.x = pt.x;
  mouse.y = pt.y;
});
window.addEventListener('pointerup', () => { mouse.down = false; });

function readInput() {
  let pitch = 0;
  let roll = 0;
  let throttleDelta = 0;
  if (keys.has('ArrowUp')) pitch += 1;
  if (keys.has('ArrowDown')) pitch -= 1;
  if (keys.has('ArrowLeft') || keys.has('a')) roll -= 1;
  if (keys.has('ArrowRight') || keys.has('d')) roll += 1;
  if (keys.has('w') || keys.has('Shift')) throttleDelta += 1;
  if (keys.has('s') || keys.has('Control')) throttleDelta -= 1;
  if (mouse.down && state.mode === 'playing') {
    roll = clamp((mouse.x - VIEW_W / 2) / 280, -1, 1);
    pitch = clamp((VIEW_H / 2 - mouse.y) / 230, -1, 1);
  }
  return { pitch, roll, throttleDelta };
}

/* ---------------- deterministic screenshot presets ----------------
   ?shot=title|valley|canyon|night|win renders a rich scene with no
   interaction: the real renderer over a preset mid-flight state. */

const shotMode = new URLSearchParams(location.search).get('shot');

function applyShot(name) {
  if (name === 'title') {
    ui.selected = 0;
    toTitle();
    return;
  }
  const index = { valley: 0, canyon: 1, night: 2, win: 0 }[name];
  if (index === undefined) return;
  ui.selected = index;
  state = newFlight(freshCourse(index));
  state.mode = 'playing';
  ui.best = 0;
  const course = state.course;
  const p = state.player;

  if (name === 'night') {
    // Final approach: rings done, runway and city lights ahead, rival low.
    course.rings.forEach((ring, i) => { ring.state = i % 5 === 4 ? 'missed' : 'hit'; });
    state.nextRing = course.rings.length;
    state.ringsHit = 10;
    state.centers = 4;
    state.score = 2140;
    state.raceTime = 57.4;
    p.x = 20; p.y = 66; p.z = course.runway.z - 640;
    p.speed = 104; p.throttle = 0.42; p.pitch = -0.18; p.roll = 0.14; p.hull = 64;
    state.rival.x = -34; state.rival.y = 50; state.rival.z = course.runway.z - 430;
    state.message = 'All rings done — descend and land on the runway!';
    state.messageKind = 'good';
  } else {
    const ringIndex = name === 'canyon' ? 3 : 2;
    const ring = course.rings[ringIndex];
    course.rings.forEach((r, i) => { if (i < ringIndex) r.state = 'hit'; });
    state.nextRing = ringIndex;
    state.ringsHit = ringIndex;
    state.centers = 1;
    state.combo = ringIndex;
    state.bestCombo = ringIndex;
    state.score = name === 'canyon' ? 980 : 430;
    state.raceTime = name === 'canyon' ? 32.6 : 20.8;
    p.x = ring.x - 34; p.y = ring.y + 8; p.z = ring.z - 270;
    p.speed = 128; p.throttle = 0.72; p.pitch = 0.1; p.roll = -0.24;
    p.hull = name === 'canyon' ? 78 : 92;
    state.rival.x = ring.x + 58; state.rival.y = ring.y + 20; state.rival.z = ring.z - 120;
    state.message = name === 'canyon' ? 'Dead centre! +270  (combo x2.0)' : 'Ring 2/10  +180';
    state.messageKind = 'good';
  }
  state.messageUntil = Number.MAX_SAFE_INTEGER;
  state.time = 12.35;

  if (name === 'win') {
    state.mode = 'win';
    state.ringsHit = 9;
    state.centers = 4;
    state.bestCombo = 5;
    state.score = 2380;
    state.raceTime = 54.2;
    state.beatRival = true;
    state.grade = 'A';
    state.landing = {
      landed: true, landingText: 'Silk landing.',
      timeBonus: 94, hullBonus: 368, landingBonus: 350, rivalBonus: 300,
    };
    state.finalScore = 3492;
    ui.newBest = true;
  }
}

if (shotMode) applyShot(shotMode);

/* ---------------- loop ---------------- */

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
let wasWin = false;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;

  if (shotMode) {
    state.time += dt; // prop, clouds and ring dashes stay alive; flight frozen
  } else {
    stepFlight(state, readInput(), dt);
    for (const event of state.events) {
      if (event.type === 'ring') sound.ring(event.combo);
      else if (event.type === 'miss') sound.miss();
      else if (event.type === 'thud') sound.thud();
      else if (event.type === 'fanfare') sound.fanfare();
    }
    state.events.length = 0;
    if (state.mode === 'win' && !wasWin) {
      ui.newBest = saveBest(state.course.id, state.finalScore);
      ui.best = ui.bestScores[state.course.id] || 0;
    }
    wasWin = state.mode === 'win';
    sound.setEngine(state.player.throttle, state.mode === 'playing');
  }

  const scale = Math.min(canvas.width / VIEW_W, canvas.height / VIEW_H);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#060b18';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale,
    (canvas.width - VIEW_W * scale) / 2, (canvas.height - VIEW_H * scale) / 2);
  draw(ctx, state, ui);
}
requestAnimationFrame(frame);
