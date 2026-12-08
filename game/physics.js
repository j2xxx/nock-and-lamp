// Deterministic physics primitives for NOCK & LAMP.
//
// No physics library. A fixed-step (240 Hz) custom resolver:
// circle-vs-segment for walls and flippers, circle-vs-circle for
// bumpers and posts, elastic circle-vs-circle for multiball.
// All randomness comes from a seeded mulberry32 generator — there is
// no Math.random anywhere in the game, so a seed plus an input record
// replays bit-for-bit. That is what makes the screenshots honest:
// they are frames of this simulation, reached by inputs only.

/** Seeded RNG (mulberry32). Same seed, same sequence, every run. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const len = (x, y) => Math.hypot(x, y);

/**
 * Push a ball out of a capsule segment (a->b with thickness radius) and
 * reflect its velocity. `surfaceVx/Vy` is the velocity of the contact
 * point on the segment (non-zero for a swinging flipper), so a moving
 * flipper genuinely throws the ball instead of teleporting it.
 * Returns the contact normal and penetration, or null if no contact.
 */
export function collideSegment(ball, ax, ay, bx, by, radius, restitution, friction, surfaceVx = 0, surfaceVy = 0) {
  const abx = bx - ax;
  const aby = by - ay;
  const abLen2 = abx * abx + aby * aby;
  let t = abLen2 === 0 ? 0 : ((ball.x - ax) * abx + (ball.y - ay) * aby) / abLen2;
  t = clamp(t, 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  let dx = ball.x - cx;
  let dy = ball.y - cy;
  const minDist = ball.r + radius;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist) return null;
  let d = Math.sqrt(d2);
  if (d < 1e-6) {
    // Ball centre exactly on the segment: pick the segment's left normal.
    const inv = 1 / (Math.sqrt(abLen2) || 1);
    dx = -aby * inv;
    dy = abx * inv;
    d = 1;
  } else {
    dx /= d;
    dy /= d;
  }
  const penetration = minDist - d;
  ball.x += dx * penetration;
  ball.y += dy * penetration;
  // Reflect velocity relative to the moving surface.
  const rvx = ball.vx - surfaceVx;
  const rvy = ball.vy - surfaceVy;
  const vn = rvx * dx + rvy * dy;
  if (vn < 0) {
    const tx = -dy;
    const ty = dx;
    const vt = rvx * tx + rvy * ty;
    const keep = 1 - friction;
    ball.vx = surfaceVx + tx * vt * keep - dx * vn * restitution;
    ball.vy = surfaceVy + ty * vt * keep - dy * vn * restitution;
  }
  return { nx: dx, ny: dy, penetration, t, cx, cy };
}

/**
 * Push a ball out of a fixed circle (bumper, post). Returns the contact
 * normal or null. The caller adds kick energy for pop bumpers.
 */
export function collideCircle(ball, cx, cy, radius, restitution) {
  let dx = ball.x - cx;
  let dy = ball.y - cy;
  const minDist = ball.r + radius;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist) return null;
  let d = Math.sqrt(d2);
  if (d < 1e-6) {
    dx = 0;
    dy = -1;
    d = 1;
  } else {
    dx /= d;
    dy /= d;
  }
  ball.x = cx + dx * minDist;
  ball.y = cy + dy * minDist;
  const vn = ball.vx * dx + ball.vy * dy;
  if (vn < 0) {
    ball.vx -= (1 + restitution) * vn * dx;
    ball.vy -= (1 + restitution) * vn * dy;
  }
  return { nx: dx, ny: dy };
}

/** Elastic collision between two free balls (multiball). Equal masses. */
export function collideBalls(a, b) {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  const minDist = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist || d2 === 0) return false;
  const d = Math.sqrt(d2);
  dx /= d;
  dy /= d;
  const push = (minDist - d) / 2;
  a.x -= dx * push;
  a.y -= dy * push;
  b.x += dx * push;
  b.y += dy * push;
  const rvn = (b.vx - a.vx) * dx + (b.vy - a.vy) * dy;
  if (rvn < 0) {
    const impulse = -rvn * 0.92; // slightly lossy, like real steel on steel
    a.vx -= impulse * dx;
    a.vy -= impulse * dy;
    b.vx += impulse * dx;
    b.vy += impulse * dy;
  }
  return true;
}

/** Integrate one ball for dt under gravity, with drag and a speed cap. */
export function integrate(ball, dt, gravity, drag, maxSpeed) {
  ball.vy += gravity * dt;
  const damp = Math.max(0, 1 - drag * dt);
  ball.vx *= damp;
  ball.vy *= damp;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > maxSpeed) {
    const s = maxSpeed / speed;
    ball.vx *= s;
    ball.vy *= s;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.spin += (ball.vx / ball.r) * dt; // visual roll marker only
}

/** FNV-1a hash of a string, as 8 hex chars. Used for state hashes. */
export function fnvHash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
