// Flight model, rival ghost, collisions and scoring for Skyline Courier.
// Pure logic over a plain state object — no DOM, no rendering.

import { clamp } from './courses.js';

export const STALL_SPEED = 56;
export const MIN_SPEED = 38;
export const MAX_SPEED = 168;
export const FLOOR_Y = 13;
export const CEILING_Y = 330;
export const BOUND_X = 285;

export function newFlight(course) {
  return {
    course,
    mode: 'title', // title | playing | paused | win | lose
    time: 0,
    raceTime: 0,
    player: {
      x: 0, y: 122, z: 0,
      speed: 92, throttle: 0.55,
      pitch: 0, roll: 0, vx: 0, vy: 0,
      hull: 100, invuln: 0, shake: 0,
    },
    rival: { x: 26, y: 130, z: -40, finished: false, finishTime: null },
    nextRing: 0,
    ringsHit: 0,
    ringsMissed: 0,
    centers: 0,
    combo: 0,
    bestCombo: 0,
    score: 0,
    message: '',
    messageUntil: 0,
    messageKind: 'info',
    events: [], // sound / particle cues drained by main.js each frame
    particles: [],
    landing: null,
    finalScore: 0,
    grade: '',
    beatRival: false,
    windGust: 0,
    stall: false,
  };
}

function say(state, text, kind = 'info', seconds = 2.2) {
  state.message = text;
  state.messageKind = kind;
  state.messageUntil = state.time + seconds;
}

function burst(state, x, y, z, color, n = 26) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 14 + Math.random() * 46;
    state.particles.push({
      x, y, z,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: (Math.random() - 0.5) * 24,
      life: 0.9 + Math.random() * 0.7, age: 0, color, size: 2 + Math.random() * 3,
    });
  }
}

function damage(state, amount, why) {
  const p = state.player;
  if (p.invuln > 0 || state.mode !== 'playing') return;
  p.hull = Math.max(0, p.hull - amount);
  p.invuln = 1.3;
  p.shake = 1;
  p.speed = Math.max(MIN_SPEED + 8, p.speed - 26);
  state.combo = 0;
  state.events.push({ type: 'thud' });
  burst(state, p.x, p.y, p.z + 14, '#ffb35c', 22);
  if (p.hull <= 0) {
    state.mode = 'lose';
    state.loseReason = why;
    burst(state, p.x, p.y, p.z + 10, '#ff7a4d', 70);
    say(state, 'Hull gone — you went down.', 'bad', 4);
  } else {
    say(state, `${why} Hull ${Math.round(p.hull)}%.`, 'bad');
  }
}

// input: { pitch: -1..1 (up positive), roll: -1..1 (right positive),
//          throttleDelta: -1..1 }
export function stepFlight(state, input, dt) {
  state.time += dt;
  updateParticles(state, dt);
  if (state.mode !== 'playing') return;

  const course = state.course;
  const p = state.player;
  state.raceTime += dt;
  p.invuln = Math.max(0, p.invuln - dt);
  p.shake = Math.max(0, p.shake - dt * 1.6);

  // Throttle and airspeed. Climbing bleeds speed, diving gains it.
  p.throttle = clamp(p.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const targetSpeed = 46 + p.throttle * (MAX_SPEED - 46) - p.pitch * 22;
  p.speed += (targetSpeed - p.speed) * Math.min(1, dt * 0.55);
  p.speed = clamp(p.speed, MIN_SPEED, MAX_SPEED + 18);
  state.stall = p.speed < STALL_SPEED;

  // Attitude eases toward the stick; a stalled wing answers slowly.
  const authority = state.stall ? 0.35 : clamp(p.speed / 110, 0.45, 1.15);
  p.pitch += (input.pitch - p.pitch) * Math.min(1, dt * 3.2 * authority + dt);
  p.roll += (input.roll - p.roll) * Math.min(1, dt * 3.6 * authority + dt);

  // Wind gusts (Night Storm especially) push the plane sideways.
  state.windGust = course.wind * Math.sin(state.raceTime * 0.55) * Math.sin(state.raceTime * 0.23 + 1.7);
  if (course.wind >= 15 && Math.abs(state.windGust) > 16 && state.time > (state.gustWarnedUntil || 0)) {
    say(state, 'Wind gust — hold her steady!', 'warn', 1.6);
    state.gustWarnedUntil = state.time + 6;
  }

  const prevZ = p.z;
  p.vx = p.roll * p.speed * 0.78 + state.windGust;
  p.vy = p.pitch * p.speed * 0.52 - (state.stall ? 34 : 0);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.z += p.speed * dt;

  // Soft course bounds: the valley walls / storm cell push you back in.
  if (p.x < -BOUND_X) { p.x = -BOUND_X; say(state, 'Course boundary — turn back in.', 'warn', 1.4); }
  if (p.x > BOUND_X) { p.x = BOUND_X; say(state, 'Course boundary — turn back in.', 'warn', 1.4); }
  if (p.y > CEILING_Y) { p.y = CEILING_Y; say(state, 'Ceiling — ease the nose down.', 'warn', 1.4); }

  stepRival(state, dt);
  checkRings(state, prevZ);
  checkObstacles(state);
  checkGroundAndRunway(state);
}

function stepRival(state, dt) {
  const course = state.course;
  const r = state.rival;
  if (r.finished) return;
  // Gentle rubber-banding keeps the ghost in sight without gifting the race.
  const gap = state.player.z - r.z;
  const pace = course.rivalSpeed + clamp(gap * 0.012, -7, 9);
  r.z += pace * dt;
  // The ghost flies the ring line, easing between ring centres.
  const pts = [{ x: 26, y: 130, z: -40 }, ...course.rings,
    { x: course.runway.x, y: 26, z: course.runway.z + 120 }];
  for (let i = 1; i < pts.length; i++) {
    if (r.z <= pts[i].z) {
      const a = pts[i - 1];
      const b = pts[i];
      const t = clamp((r.z - a.z) / Math.max(1, b.z - a.z), 0, 1);
      const ease = t * t * (3 - 2 * t);
      r.x = a.x + (b.x - a.x) * ease + Math.sin(state.time * 1.3) * 3;
      r.y = a.y + (b.y - a.y) * ease + Math.sin(state.time * 1.7) * 2.5;
      break;
    }
  }
  if (r.z >= course.runway.z + 120) {
    r.finished = true;
    r.finishTime = state.raceTime;
    if (state.mode === 'playing') say(state, 'Rival touched down first — bring her home!', 'warn', 2.6);
  }
}

function checkRings(state, prevZ) {
  const course = state.course;
  const p = state.player;
  while (state.nextRing < course.rings.length) {
    const ring = course.rings[state.nextRing];
    if (!(prevZ < ring.z && p.z >= ring.z)) break;
    const dx = p.x - ring.x;
    const dy = p.y - ring.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= ring.r) {
      const center = dist <= ring.r * 0.36;
      state.combo += 1;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      const mult = 1 + Math.min(state.combo - 1, 7) * 0.5;
      const points = Math.round((center ? 180 : 100) * mult);
      state.score += points;
      state.ringsHit += 1;
      if (center) state.centers += 1;
      ring.state = 'hit';
      burst(state, ring.x, ring.y, ring.z, center ? '#ffe27a' : '#7df0c8', center ? 40 : 26);
      state.events.push({ type: 'ring', combo: state.combo });
      say(state,
        center ? `Dead centre! +${points}  (combo x${mult.toFixed(1)})`
               : `Ring ${state.ringsHit}/${course.rings.length}  +${points}`,
        'good', 1.7);
    } else {
      ring.state = 'missed';
      state.ringsMissed += 1;
      state.combo = 0;
      state.events.push({ type: 'miss' });
      say(state, `Missed ring ${state.nextRing + 1} — combo lost.`, 'bad', 1.8);
    }
    state.nextRing += 1;
    if (state.nextRing >= course.rings.length) {
      say(state, 'All rings done — descend and land on the runway!', 'good', 3.2);
    }
  }
}

function checkObstacles(state) {
  const p = state.player;
  for (const o of state.course.obstacles) {
    if (Math.abs(p.z - o.z) > 13) continue;
    const dx = Math.abs(p.x - o.x);
    if (o.kind === 'balloon') {
      if (Math.hypot(p.x - o.x, p.y - o.y) < o.r + 7) {
        damage(state, 16, 'Clipped a balloon!');
        p.y += 12;
      }
    } else if (dx < o.r + 6 && p.y < o.h) {
      const names = { pillar: 'Scraped a stone pillar!', tower: 'Hit a radio tower!', building: 'Clipped a rooftop!' };
      damage(state, o.kind === 'building' ? 22 : 18, names[o.kind] || 'Collision!');
      p.x += p.x < o.x ? -26 : 26;
      p.y = Math.max(p.y, o.h + 14);
    }
  }
}

function checkGroundAndRunway(state) {
  const course = state.course;
  const p = state.player;
  const rw = course.runway;
  const overRunway = p.z >= rw.z && p.z <= rw.z + rw.length && Math.abs(p.x - rw.x) <= rw.halfWidth;
  const ringsDone = state.nextRing >= course.rings.length;

  if (p.y <= FLOOR_Y) {
    if (overRunway && ringsDone) {
      finishRun(state, true);
      return;
    }
    if (overRunway && !ringsDone) {
      // Touching down early is a bounce, not a finish.
      p.y = FLOOR_Y + 16;
      p.speed = Math.max(p.speed, 78);
      say(state, 'Too early — rings first, then land!', 'warn');
      return;
    }
    p.y = FLOOR_Y + 20;
    damage(state, 24, 'Ground strike!');
    return;
  }

  if (ringsDone && p.z > rw.z + rw.length + 60) {
    // Flew the whole strip too high: count it, but no landing bonus.
    finishRun(state, false);
  }
}

function finishRun(state, landed) {
  const course = state.course;
  const p = state.player;
  state.mode = 'win';
  state.beatRival = !state.rival.finished;
  const timeBonus = Math.max(0, Math.round((course.parTime - state.raceTime) * 12));
  const hullBonus = Math.round(p.hull) * 4;
  let landingBonus = 0;
  let landingText = 'Overshot the strip — no landing bonus.';
  if (landed) {
    const gentle = p.speed < 95;
    landingBonus = gentle ? 350 : 180;
    landingText = gentle ? 'Silk landing.' : 'Firm arrival, but down in one piece.';
  }
  const rivalBonus = state.beatRival ? 300 : 0;
  state.landing = { landed, landingText, timeBonus, hullBonus, landingBonus, rivalBonus };
  state.finalScore = state.score + timeBonus + hullBonus + landingBonus + rivalBonus;
  const maxish = course.rings.length * 180 * 2.2 + 1200;
  const ratio = state.finalScore / maxish;
  state.grade = ratio >= 0.72 ? 'S' : ratio >= 0.55 ? 'A' : ratio >= 0.38 ? 'B' : 'C';
  state.events.push({ type: 'fanfare' });
  burst(state, p.x, p.y + 18, p.z + 30, '#ffe27a', 60);
}

function updateParticles(state, dt) {
  for (const pt of state.particles) {
    pt.age += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.z += pt.vz * dt;
    pt.vy -= 12 * dt;
  }
  state.particles = state.particles.filter((pt) => pt.age < pt.life);
}

export function headingDeg(state) {
  const p = state.player;
  const deg = state.course.baseHeading + (Math.atan2(p.vx, Math.max(1, p.speed)) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function progressOf(state, z) {
  return clamp(z / (state.course.runway.z + 160), 0, 1);
}
