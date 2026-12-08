// Headless self-check for NOCK & LAMP: node game/selfcheck.mjs
//
// Drives the real simulation with the input-only autopilot at seed 7
// and asserts the whole loop happened: launch, bumper score, ramp
// capture, charge bank, multiball, drain, game over. Also asserts
// determinism (same seed twice, same state hash) and the palette-law
// hygiene rule that no Math.random exists anywhere in game/.

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Sim } from './sim.js';
import { Autopilot } from './autopilot.js';

const here = dirname(fileURLToPath(import.meta.url));
let failures = 0;
function check(name, condition, detail = '') {
  console.log(`${condition ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!condition) failures += 1;
}

/** One full autopilot game; passive after multiball so it can end. */
function playGame(seed) {
  const sim = new Sim(seed);
  const ap = new Autopilot();
  const seen = new Set();
  let multiballSeen = false;
  let bankFullTick = null;
  while (sim.tick < 240 * 240 && sim.state !== 'gameover') {
    ap.update(sim);
    sim.step();
    for (const e of sim.drainEvents()) {
      seen.add(e.type);
      if (e.type === 'multiball') multiballSeen = true;
      if (e.type === 'bank' && sim.bankCycle >= 3 && bankFullTick === null) bankFullTick = e.tick;
    }
    if (multiballSeen && sim.balls.length <= 1 && ap.mode !== 'passive') ap.setMode('passive');
  }
  return { sim, seen, bankFullTick };
}

const { sim, seen, bankFullTick } = playGame(7);
const snap = sim.snapshot();
console.log('seed 7 game:', JSON.stringify(snap));

check('ball launched', seen.has('launch'));
check('flipper struck the ball', seen.has('flipperHit'), `${snap.stats.flipperHits} hits`);
check('bumper scored', seen.has('bumper'), `${snap.stats.bumperHits} bumper hits`);
check('ramp captured the ball', seen.has('ramp'), `${snap.stats.rampRides} ramp rides`);
check('overcharge shot banked a point', seen.has('bank'), `${snap.stats.banks} banks`);
check('bank filled to 3/3', bankFullTick !== null, bankFullTick ? `tick ${bankFullTick}` : 'never');
check('multiball started', seen.has('multiball'), `${snap.stats.multiballs} multiball(s)`);
check('ball drained', seen.has('drain'), `${snap.stats.drains} drains`);
check('game over reached', sim.state === 'gameover', `score ${snap.score}`);
check('score is worth chasing', snap.score > 20000, `score ${snap.score}`);

// Determinism: identical seed + inputs => identical hash at a tick.
function hashAt(seed, tick) {
  const s = new Sim(seed);
  const ap = new Autopilot();
  while (s.tick < tick) {
    ap.update(s);
    s.step();
    s.drainEvents();
  }
  return s.stateHash();
}
const h1 = hashAt(7, 9600);
const h2 = hashAt(7, 9600);
check('deterministic at tick 9600', h1 === h2, `${h1} vs ${h2}`);
check('different seed, different game', hashAt(8, 9600) !== h1);

// No Math.random anywhere in the shipped game code.
const offenders = [];
for (const name of readdirSync(here)) {
  if (!/\.(js|mjs|html|css)$/.test(name) || name === 'selfcheck.mjs') continue;
  const source = readFileSync(join(here, name), 'utf8');
  // The word may appear in comments explaining the ban; a call may not.
  if (/Math\.random\s*\(/.test(source)) offenders.push(name);
}
check('no Math.random() calls in game/', offenders.length === 0, offenders.join(', '));

// No gradients in code or CSS (palette law).
const gradientOffenders = [];
for (const name of readdirSync(here)) {
  if (!/\.(js|mjs|html|css)$/.test(name) || name === 'selfcheck.mjs') continue;
  const source = readFileSync(join(here, name), 'utf8');
  if (/createLinearGradient|createRadialGradient|linear-gradient|radial-gradient/.test(source)) {
    gradientOffenders.push(name);
  }
}
check('no gradients in game/', gradientOffenders.length === 0, gradientOffenders.join(', '));

if (failures > 0) {
  console.error(`selfcheck: ${failures} failure(s)`);
  process.exit(1);
}
console.log('selfcheck: all checks passed');
