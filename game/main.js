// NOCK & LAMP browser boot: loop, UI state, and the capture driver.
//
// Three ways this file runs:
//  1. Normal play — requestAnimationFrame feeds a fixed-step
//     accumulator; the simulation always advances in 1/240 s steps,
//     however uneven the display refresh is.
//  2. ?seed=7&tick=N — run the autopilot (input only) to tick N and
//     render that exact frame. Same seed, same tick, same frame.
//  3. ?capture=1 — play one full autopilot game at seed 7, scan the
//     ticks it actually reached for the four screenshot moments
//     (ready, ball mid-ramp with the bank full, three balls spread in
//     multiball, results — no ball under banner or popup), then
//     replay the identical game and photograph those ticks. No staged
//     state anywhere: the moments are where the simulation went.

import { Sim } from './sim.js';
import { Autopilot } from './autopilot.js';
import { Input } from './input.js';
import { Synth } from './audio.js';
import { draw, BANNER_RECT } from './render.js';
import { PHYSICS } from './config.js';
import { TABLE } from './table.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const STEP = 1 / PHYSICS.stepHz;
const HIGH_KEY = 'nock-and-lamp-high-score';

const ui = {
  paused: false,
  help: false,
  muted: false,
  highScore: Number(localStorage.getItem(HIGH_KEY) || 0),
  newHigh: false,
};

const synth = new Synth();
let seed = Number(params.get('seed') || 7);
let sim = new Sim(seed);
let input = null;

function handleOneShot(action) {
  if (action === 'pause') ui.paused = !ui.paused;
  if (action === 'help') ui.help = !ui.help;
  if (action === 'mute') {
    ui.muted = !ui.muted;
    synth.setMuted(ui.muted);
  }
  if (action === 'nudge') sim.queueNudge();
  if (action === 'restart' || (action === 'confirm' && sim.state === 'gameover')) restart();
}

function restart() {
  seed = (seed + 1) % 100000;
  sim = new Sim(seed);
  ui.newHigh = false;
  ui.paused = false;
  expose();
}

function consumeEvents() {
  for (const event of sim.drainEvents()) {
    synth.playEvent(event);
    if (event.type === 'gameover') {
      ui.newHigh = sim.score > ui.highScore;
      if (ui.newHigh) {
        ui.highScore = sim.score;
        localStorage.setItem(HIGH_KEY, String(sim.score));
      }
    }
  }
}

function frame() {
  draw(ctx, sim, ui);
}

// ------------------------------------------------------------- capture
/**
 * Run one autopilot game and locate the four moments in the real
 * simulation. Ready and results are event ticks; the ramp and
 * multiball frames are chosen by scanning every tick the game
 * actually reached and scoring composition — ball on the ramp track
 * mid-ride, three balls spread apart — with hard visibility rules:
 * no ball under the banner strip, no ball under a score popup.
 * Nothing is posed: the scan only picks WHERE to photograph, the
 * replay then reaches that tick by playing the identical game.
 * After multiball the autopilot goes passive once one ball remains
 * (launches only, no flipper play) so the rest drain for real and
 * the results card is earned.
 */

/** Popup rectangle exactly as render.js draws it (measured type). */
function popupRect(p, tick) {
  const size = p.big ? 27 : 19;
  const y = p.y - ((tick - p.tick) / PHYSICS.stepHz) * 46;
  ctx.font = `900 ${size}px Arial, Helvetica, sans-serif`;
  const w = ctx.measureText(p.text).width;
  return { text: p.text, x0: p.x - w / 2 - 7, x1: p.x + w / 2 + 7, y0: y - size - 4, y1: y + 8 };
}

/** Ball centre clear of a rectangle by a margin on every side. */
function clearOf(ball, rect, margin) {
  return (
    ball.x < rect.x0 - margin || ball.x > rect.x1 + margin ||
    ball.y < rect.y0 - margin || ball.y > rect.y1 + margin
  );
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function planCapture(captureSeed) {
  const s = new Sim(captureSeed);
  const ap = new Autopilot();
  const moments = { ready: 30, ramp: null, multiball: null, results: null };
  const frames = [];
  let multiballTick = null;
  let bankFullTick = null;
  const maxTicks = PHYSICS.stepHz * 240;
  while (s.tick < maxTicks && s.state !== 'gameover') {
    ap.update(s);
    s.step();
    for (const e of s.drainEvents()) {
      if (e.type === 'bank' && s.bankCycle >= 3 && bankFullTick === null) bankFullTick = e.tick;
      if (e.type === 'multiball' && multiballTick === null) multiballTick = e.tick;
    }
    frames.push({
      tick: s.tick,
      score: s.score,
      combo: s.combo,
      chain: s.rampChain,
      bank: s.bankCycle,
      banner: s.banner ? s.banner.text : null,
      balls: s.balls.map((b) => ({
        x: b.x,
        y: b.y,
        inLane: b.inLane,
        rampFrac: b.onRamp ? b.onRamp.s / b.onRamp.track.total : null,
      })),
      popups: s.popups.map((p) => popupRect(p, s.tick)),
    });
    if (multiballTick !== null && s.balls.length <= 1 && ap.mode !== 'passive') {
      ap.setMode('passive');
    }
  }
  const banner = {
    x0: BANNER_RECT.x, x1: BANNER_RECT.x + BANNER_RECT.w,
    y0: BANNER_RECT.y, y1: BANNER_RECT.y + BANNER_RECT.h,
  };
  const ballsVisible = (f) =>
    f.balls.every((b) => (!f.banner || clearOf(b, banner, 18)) && f.popups.every((p) => clearOf(b, p, 14)));

  // M2 ramp: one ball mid-track on a ramp (35–70% of the ride, the
  // straight section), chain at least x2, the RAMP score popup on
  // screen, before multiball starts. Prefer a full bank meter and a
  // longer chain, then the middle of the track.
  let bestRamp = null;
  for (const f of frames) {
    if (multiballTick !== null && f.tick >= multiballTick) break;
    if (f.balls.length !== 1 || f.chain < 2) continue;
    const ball = f.balls[0];
    if (ball.rampFrac === null || ball.rampFrac < 0.35 || ball.rampFrac > 0.7) continue;
    if (!f.popups.some((p) => p.text.startsWith('RAMP x'))) continue;
    if (!ballsVisible(f)) continue;
    const score = f.bank * 100 + f.chain * 40 - Math.abs(ball.rampFrac - 0.52) * 140 - (f.banner ? 0 : 25);
    if (!bestRamp || score > bestRamp.score) bestRamp = { tick: f.tick, score };
  }
  moments.ramp = bestRamp ? bestRamp.tick : bankFullTick !== null ? bankFullTick + 48 : null;

  // M3 multiball: three balls live and spread — pairwise separation,
  // at least two in the mid/lower table, none on a ramp or in the
  // lane, none sitting on a bumper — later than the first beat after
  // the drop, and never under a RAMP banner (that word belongs to
  // M2; this frame must name itself multiball). Edge-hugging and
  // ramp-overlapping balls are penalised: they read as furniture.
  let bestMulti = null;
  for (const f of frames) {
    if (multiballTick === null || f.tick - multiballTick <= 144) continue;
    if (f.balls.length !== 3) continue;
    if (f.balls.some((b) => b.rampFrac !== null || b.inLane)) continue;
    if (f.banner && f.banner.startsWith('RAMP')) continue;
    if (f.balls.filter((b) => b.y > 300).length < 2) continue;
    if (f.balls.some((b) => b.y < 110 || b.y > 650)) continue;
    if (f.balls.some((b) => TABLE.bumpers.some((bp) => Math.hypot(b.x - bp.x, b.y - bp.y) < 44))) continue;
    if (!ballsVisible(f)) continue;
    let minSep = Infinity;
    for (let i = 0; i < 3; i++) {
      for (let j = i + 1; j < 3; j++) {
        minSep = Math.min(minSep, Math.hypot(f.balls[i].x - f.balls[j].x, f.balls[i].y - f.balls[j].y));
      }
    }
    if (minSep < 85) continue;
    const spreadX = Math.max(...f.balls.map((b) => b.x)) - Math.min(...f.balls.map((b) => b.x));
    const spreadY = Math.max(...f.balls.map((b) => b.y)) - Math.min(...f.balls.map((b) => b.y));
    // Spread and combo count, but a ball in open mid/lower table is
    // worth more than raw separation: corner, drain-line, ramp-edge
    // and bumper-tangent balls all read as furniture at thumbnail
    // size, however far apart they are.
    let score = minSep * 0.5 + spreadX * 0.5 + spreadY * 0.2 + f.combo;
    for (const b of f.balls) {
      if (b.y > 480) score += 80;
      if (b.x < 480 || b.x > 745) score -= 110;
      if (b.y > 600) score -= 120;
      const nearRamp = TABLE.ramps.some((ramp) =>
        ramp.path.some((pt, i) => i > 0 && distToSegment(b.x, b.y, ramp.path[i - 1][0], ramp.path[i - 1][1], pt[0], pt[1]) < 26));
      if (nearRamp) score -= 110;
      const bumperDist = Math.min(...TABLE.bumpers.map((bp) => Math.hypot(b.x - bp.x, b.y - bp.y)));
      if (bumperDist < 70) score -= (70 - bumperDist) * 2;
    }
    if (!bestMulti || score > bestMulti.score) bestMulti = { tick: f.tick, score };
  }
  moments.multiball = bestMulti ? bestMulti.tick : multiballTick !== null ? multiballTick + 144 : null;

  if (s.state === 'gameover') moments.results = s.tick + 120;
  return { moments, finalHash: s.stateHash(), finalScore: s.score, stats: { ...s.stats } };
}

/** Replay the planned game, photographing each moment tick. */
function captureMoments(captureSeed = 7) {
  const plan = planCapture(captureSeed);
  const targets = [
    ['1-ready', plan.moments.ready, 'ready: title card, ball on plunger, score 0'],
    ['2-ramp', plan.moments.ramp, 'ramp: ball mid-track on the red ramp, RAMP popup, bank meter full'],
    ['3-multiball', plan.moments.multiball, 'multiball: three balls spread mid/lower table, high combo'],
    ['4-results', plan.moments.results, 'results: game-over card after real drains'],
  ];
  const wanted = new Map(targets.filter(([, tick]) => tick !== null).map(([name, tick, event]) => [tick, { name, event }]));
  const shots = [];
  const s = new Sim(captureSeed);
  const ap = new Autopilot();
  let multiballSeen = false;
  const lastTick = Math.max(...[...wanted.keys(), 0]);
  // The results frame is after game over; the sim still steps its
  // flippers there, and the tick keeps counting for the blink.
  while (s.tick <= lastTick) {
    if (wanted.has(s.tick)) {
      const { name, event } = wanted.get(s.tick);
      draw(ctx, s, { ...ui, newHigh: s.state === 'gameover' && s.score > ui.highScore });
      shots.push({
        name,
        tick: s.tick,
        score: s.score,
        balls: s.balls.length,
        ballPos: s.balls.map((b) => ({
          x: Math.round(b.x), y: Math.round(b.y),
          onRamp: !!b.onRamp, inLane: b.inLane,
        })),
        banner: s.banner ? s.banner.text : null,
        bankCycle: s.bankCycle,
        combo: s.combo,
        event,
        hash: s.stateHash(),
        // 0.84 keeps the flat-colour frames comfortably under the
        // 256 KiB screenshot cap without visible artefacts.
        dataURL: canvas.toDataURL('image/jpeg', 0.84),
      });
    }
    ap.update(s);
    s.step();
    for (const e of s.drainEvents()) {
      if (e.type === 'multiball') multiballSeen = true;
    }
    if (multiballSeen && s.balls.length <= 1 && ap.mode !== 'passive') ap.setMode('passive');
  }
  return { shots, plan };
}

/** Autopilot to a fixed tick, for ?seed=&tick= frame checks. */
function runToTick(toSeed, toTick) {
  const s = new Sim(toSeed);
  const ap = new Autopilot();
  let multiballSeen = false;
  while (s.tick < toTick) {
    ap.update(s);
    s.step();
    for (const e of s.drainEvents()) if (e.type === 'multiball') multiballSeen = true;
    if (multiballSeen && s.balls.length <= 1 && ap.mode !== 'passive') ap.setMode('passive');
  }
  return s;
}

function expose() {
  window.__nock = {
    sim: () => sim,
    snapshot: () => sim.snapshot(),
    stateHash: () => sim.stateHash(),
    captureMoments,
    planCapture,
    runToTick: (toSeed, toTick) => runToTick(toSeed, toTick).snapshot(),
  };
}
expose();

// ----------------------------------------------------------------- boot
if (params.has('capture')) {
  const { shots, plan } = captureMoments(seed);
  window.__nock.moments = shots;
  window.__nock.plan = plan;
  // Leave the results frame on screen.
  sim = runToTick(seed, plan.moments.results || 0);
  ui.newHigh = sim.score > 0;
  frame();
} else if (params.has('tick')) {
  sim = runToTick(seed, Number(params.get('tick')));
  frame();
} else {
  input = new Input(canvas, handleOneShot, () => synth.unlock());
  let last = performance.now();
  let accumulator = 0;
  const loop = (now) => {
    requestAnimationFrame(loop);
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > 0.25) elapsed = 0.25; // tab was away; do not spiral
    if (!ui.paused && !ui.help) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        input.applyTo(sim);
        sim.step();
        accumulator -= STEP;
      }
      consumeEvents();
    }
    frame();
  };
  requestAnimationFrame(loop);
}
