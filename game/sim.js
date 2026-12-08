// NOCK & LAMP simulation core: the whole game, with no DOM in sight.
//
// The browser (main.js) and the headless checks (selfcheck.mjs, the
// screenshot capture driver) all drive this same class. Inputs are
// held/released actions — exactly what a player's hands produce — so
// an autopilot that only presses and releases keys is playing the real
// game, and every screenshot is a frame this simulation reached.
//
// One step() is 1/240 s. Rendering reads state; it never advances it.

import { PHYSICS, FLIPPER, RULES, SCORE } from './config.js';
import { TABLE, rampTrack, trackPoint } from './table.js';
import { makeRng, clamp, collideSegment, collideCircle, collideBalls, integrate, fnvHash } from './physics.js';

const DT = 1 / PHYSICS.stepHz;
const DEG = Math.PI / 180;

let nextBallId = 1;

function makeBall(x, y, vx, vy) {
  return {
    id: nextBallId++,
    x, y, vx, vy,
    r: PHYSICS.ballRadius,
    spin: 0,
    charge: 0, // charge of the flipper shot that last struck this ball
    overcharged: false,
    onRamp: null, // { ramp, track, s, speed } while riding a ramp
    inLane: false,
  };
}

function makeFlipper(def) {
  return {
    side: def.side,
    pivotX: def.pivotX,
    pivotY: def.pivotY,
    angleDeg: FLIPPER.restDeg,
    omega: 0, // rad/s, signed d(angle)/dt
    charge: 0,
    held: false,
    wasHeld: false,
    state: 'rest', // rest | charging | firing | returning
    fireCharge: 0,
    hitThisSwing: false,
    returnAt: 0,
  };
}

export class Sim {
  constructor(seed = 7) {
    this.seed = seed;
    this.rng = makeRng(seed);
    this.tick = 0;
    this.state = 'ready'; // ready | play | gameover
    this.score = 0;
    this.ballsLeft = RULES.ballsPerGame;
    this.ballNumber = 1;
    this.balls = [];
    this.flippers = TABLE.flippers.map(makeFlipper);
    this.held = { left: false, right: false, launch: false };
    this.plungerCharge = 0;
    this.plungerHeld = false;
    this.bankCycle = 0; // charge points banked toward multiball (0..3)
    this.totalBanked = 0; // drives the multiplier
    this.pendingMultiball = false;
    this.multiball = false;
    this.rampChain = 0;
    this.lastRampTick = -Infinity;
    this.combo = 0;
    this.maxCombo = 0;
    this.lastScoreTick = -Infinity;
    this.letters = [false, false, false, false]; // N O C K
    this.litLane = 1; // skill-shot lane for the next launch
    this.skillArmed = false;
    this.launchCount = 0;
    this.saveUntilTick = -1;
    this.tilted = false;
    this.nudgeTicks = [];
    this.spinnerAngle = 0;
    this.spinnerVel = 0;
    this.bumperFlash = TABLE.bumpers.map(() => -99);
    this.cooldowns = new Map();
    this.popups = []; // {x,y,text,tick,big}
    this.banner = null; // {text, sub, untilTick}
    this.events = []; // drained by the caller (audio, capture, tests)
    this.stats = { launches: 0, bumperHits: 0, rampRides: 0, banks: 0, drains: 0, multiballs: 0, flipperHits: 0 };
    this.tracks = TABLE.ramps.map(rampTrack);
    this.spawnLaneBall();
  }

  get multiplier() {
    return Math.min(RULES.multiplierCap, 1 + this.totalBanked);
  }

  get ballSaveActive() {
    return this.tick < this.saveUntilTick && !this.tilted;
  }

  spawnLaneBall() {
    this.saveUsed = false; // ball-save is once per ball, not per launch
    const ball = makeBall(TABLE.laneCentreX, TABLE.laneRestY, 0, 0);
    ball.inLane = true;
    this.balls = [ball];
    this.state = 'ready';
    this.plungerCharge = 0;
    this.litLane = Math.floor(this.rng() * 4);
  }

  // ---- input: named actions, held state only -------------------------
  setHeld(action, down) {
    if (action in this.held) this.held[action] = !!down;
  }

  queueNudge() {
    this.nudgeQueued = true;
  }

  emit(type, x, y, text = '', points = 0) {
    this.events.push({ type, tick: this.tick, x, y, text, points });
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  popup(x, y, text, big = false) {
    this.popups.push({ x, y, text, tick: this.tick, big });
    if (this.popups.length > 14) this.popups.shift();
  }

  showBanner(text, sub, seconds = 1.6) {
    this.banner = { text, sub, untilTick: this.tick + Math.round(seconds * PHYSICS.stepHz) };
  }

  addScore(base, x, y, label) {
    const points = base * this.multiplier;
    this.score += points;
    if (this.tick - this.lastScoreTick <= RULES.comboWindow * PHYSICS.stepHz) this.combo += 1;
    else this.combo = 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.lastScoreTick = this.tick;
    if (label) this.popup(x, y, label);
    return points;
  }

  cooled(key, seconds) {
    const until = this.cooldowns.get(key) || -1;
    if (this.tick < until) return false;
    this.cooldowns.set(key, this.tick + Math.round(seconds * PHYSICS.stepHz));
    return true;
  }

  // ---- main step ------------------------------------------------------
  step() {
    this.tick += 1;
    if (this.state === 'gameover') {
      this.updateFlippers();
      return;
    }
    this.updateLaunch();
    this.updateFlippers();
    if (this.nudgeQueued) {
      this.nudgeQueued = false;
      this.applyNudge();
    }
    for (const ball of this.balls) this.stepBall(ball);
    for (let i = 0; i < this.balls.length; i++) {
      for (let j = i + 1; j < this.balls.length; j++) {
        if (!this.balls[i].onRamp && !this.balls[j].onRamp) collideBalls(this.balls[i], this.balls[j]);
      }
    }
    this.balls = this.balls.filter((b) => !b.dead);
    if (this.balls.length === 0 && this.state === 'play') this.onAllDrained();
    if (this.multiball && this.balls.length <= 1) this.multiball = false;
    this.spinnerAngle += this.spinnerVel * DT;
    this.spinnerVel *= Math.max(0, 1 - 2.2 * DT);
    this.popups = this.popups.filter((p) => this.tick - p.tick < PHYSICS.stepHz * 1.15);
    if (this.banner && this.tick > this.banner.untilTick) this.banner = null;
  }

  updateLaunch() {
    const laneBall = this.balls.find((b) => b.inLane);
    if (!laneBall) {
      this.plungerCharge = 0;
      this.plungerHeld = false;
      return;
    }
    if (this.held.launch) {
      this.plungerHeld = true;
      this.plungerCharge = clamp(this.plungerCharge + DT / 1.0, 0, 1);
    } else if (this.plungerHeld) {
      // Release edge: the plunger fires.
      this.plungerHeld = false;
      const charge = this.plungerCharge;
      this.plungerCharge = 0;
      laneBall.inLane = false;
      laneBall.vx = 0;
      laneBall.vy = -(980 + 620 * charge);
      laneBall.charge = 0;
      laneBall.overcharged = false;
      this.state = 'play';
      this.launchCount += 1;
      this.stats.launches += 1;
      this.skillArmed = true;
      if (!this.saveUsed) {
        this.saveUntilTick = this.tick + RULES.ballSaveSeconds * PHYSICS.stepHz;
      }
      this.emit('launch', laneBall.x, laneBall.y, `charge ${charge.toFixed(2)}`);
    }
  }

  updateFlippers() {
    for (const f of this.flippers) {
      f.held = this.held[f.side];
      const rest = FLIPPER.restDeg;
      if (this.tilted) {
        f.state = 'rest';
        f.charge = 0;
        f.angleDeg += (rest - f.angleDeg) * Math.min(1, DT * 18);
        f.omega = 0;
        f.wasHeld = f.held;
        continue;
      }
      if (f.held && (f.state === 'rest' || f.state === 'charging' || f.state === 'returning')) {
        // Hold: the meter fills and the flipper winds back. This is the
        // whole mechanic — two power buttons, not two hit buttons.
        f.state = 'charging';
        f.charge = clamp(f.charge + DT / FLIPPER.chargeSeconds, 0, 1);
        const target = rest + FLIPPER.pullbackDeg * f.charge;
        const prev = f.angleDeg;
        f.angleDeg += (target - f.angleDeg) * Math.min(1, DT * 22);
        f.omega = ((f.angleDeg - prev) * DEG) / DT;
      } else if (!f.held && f.state === 'charging') {
        // Release edge: fire, with power scaled by the charge.
        f.state = 'firing';
        f.fireCharge = f.charge;
        f.hitThisSwing = false;
        const travel = (f.angleDeg - FLIPPER.firedDeg) * DEG;
        const duration = FLIPPER.swingSeconds * (1.3 - 0.55 * f.charge);
        f.omega = -travel / duration;
        this.emit('flipperFire', f.pivotX, f.pivotY, `${f.side} ${f.charge.toFixed(2)}`);
        f.charge = 0;
      } else if (f.state === 'firing') {
        f.angleDeg += (f.omega / DEG) * DT;
        if (f.angleDeg <= FLIPPER.firedDeg) {
          f.angleDeg = FLIPPER.firedDeg;
          f.state = 'returning';
          f.returnAt = this.tick + Math.round(0.035 * PHYSICS.stepHz);
          f.omega = 0;
        }
      } else if (f.state === 'returning') {
        if (this.tick >= f.returnAt) {
          const prev = f.angleDeg;
          const speed = ((rest - FLIPPER.firedDeg) * DEG) / FLIPPER.returnSeconds;
          f.angleDeg = Math.min(rest, f.angleDeg + (speed / DEG) * DT);
          f.omega = ((f.angleDeg - prev) * DEG) / DT;
          if (f.angleDeg >= rest) {
            f.state = 'rest';
            f.omega = 0;
          }
        } else {
          f.omega = 0;
        }
      } else {
        f.omega = 0;
      }
      f.wasHeld = f.held;
    }
  }

  applyNudge() {
    if (this.state !== 'play' || this.tilted) return;
    const window = RULES.tiltWindow * PHYSICS.stepHz;
    this.nudgeTicks = this.nudgeTicks.filter((t) => this.tick - t < window);
    this.nudgeTicks.push(this.tick);
    if (this.nudgeTicks.length >= RULES.tiltNudges) {
      this.tilted = true;
      this.showBanner('TILT', 'flippers dead until drain', 2.2);
      this.emit('tilt', 640, 360, 'TILT');
      return;
    }
    for (const ball of this.balls) {
      if (ball.onRamp || ball.inLane) continue;
      ball.vx += (this.rng() * 2 - 1) * 140;
      ball.vy -= 55;
    }
    this.emit('nudge', 640, 620, `nudge ${this.nudgeTicks.length}`);
  }

  stepBall(ball) {
    if (ball.inLane) return; // resting on the plunger
    if (ball.onRamp) {
      this.rideRamp(ball);
      return;
    }
    integrate(ball, DT, PHYSICS.gravity, PHYSICS.airDrag, PHYSICS.maxSpeed);

    // Walls.
    for (let i = 0; i < TABLE.walls.length; i++) {
      const [ax, ay, bx, by, thick] = TABLE.walls[i];
      const hit = collideSegment(ball, ax, ay, bx, by, thick, PHYSICS.wallRestitution, PHYSICS.wallFriction);
      if (hit && TABLE.slingFaces.includes(i) && this.cooled(`sling${i}-${ball.id}`, 0.18)) {
        ball.vx += hit.nx * PHYSICS.slingKick;
        ball.vy += hit.ny * PHYSICS.slingKick;
        const pts = this.addScore(SCORE.slingshot, ball.x, ball.y - 18, `+${SCORE.slingshot * this.multiplier}`);
        this.emit('slingshot', ball.x, ball.y, '', pts);
      }
    }
    // One-way gate: only solid from the playfield side.
    if (ball.x < TABLE.laneDividerX - 2) {
      const [ax, ay, bx, by, thick] = TABLE.gate;
      collideSegment(ball, ax, ay, bx, by, thick, PHYSICS.wallRestitution, PHYSICS.wallFriction);
    }

    // Bumpers: reflect, then the coil adds its kick.
    TABLE.bumpers.forEach((b, i) => {
      const hit = collideCircle(ball, b.x, b.y, b.r, PHYSICS.bumperRestitution);
      if (hit && this.cooled(`bumper${i}-${ball.id}`, 0.09)) {
        const jitter = (this.rng() - 0.5) * 0.14; // seeded, never Math.random
        const cos = Math.cos(jitter);
        const sin = Math.sin(jitter);
        const nx = hit.nx * cos - hit.ny * sin;
        const ny = hit.nx * sin + hit.ny * cos;
        ball.vx += nx * PHYSICS.bumperKick;
        ball.vy += ny * PHYSICS.bumperKick;
        this.bumperFlash[i] = this.tick;
        this.stats.bumperHits += 1;
        const pts = this.addScore(SCORE.bumper, b.x, b.y - b.r - 8, `+${SCORE.bumper * this.multiplier}`);
        this.emit('bumper', b.x, b.y, '', pts);
      }
    });

    // Posts and standup targets.
    TABLE.posts.forEach((p, i) => {
      const hit = collideCircle(ball, p.x, p.y, p.r, 0.55);
      if (hit && p.target && this.cooled(`target${i}-${ball.id}`, 0.4)) {
        const pts = this.addScore(SCORE.target, p.x, p.y - 20, `+${SCORE.target * this.multiplier}`);
        this.emit('target', p.x, p.y, '', pts);
      }
    });

    // Flippers: capsule segments whose surface genuinely moves.
    for (const f of this.flippers) this.collideFlipper(ball, f);

    this.checkSensors(ball);

    // A weak launch falls back into the lane and rests on the plunger.
    if (ball.x > TABLE.laneDividerX + 6 && ball.y > TABLE.laneRestY - 19 && Math.abs(ball.vy) < 280 && this.balls.length === 1) {
      ball.x = TABLE.laneCentreX;
      ball.y = TABLE.laneRestY;
      ball.vx = 0;
      ball.vy = 0;
      ball.inLane = true;
      this.state = 'ready';
      this.skillArmed = false;
      this.emit('laneRest', ball.x, ball.y, '');
      return;
    }

    if (ball.y > TABLE.drainY) {
      ball.dead = true;
      this.stats.drains += 1;
      this.emit('drain', ball.x, 690, '');
    }
  }

  collideFlipper(ball, f) {
    const theta = f.angleDeg * DEG;
    const dirX = (f.side === 'left' ? 1 : -1) * Math.cos(theta);
    const dirY = Math.sin(theta);
    const tipX = f.pivotX + dirX * FLIPPER.length;
    const tipY = f.pivotY + dirY * FLIPPER.length;
    // The collision segment starts inside the flipper body, not at the
    // pivot: a round capsule cap at the pivot is a knob the ball can
    // balance on forever, where a real flipper base is flush and the
    // ball rolls over it onto the bat.
    const baseInset = 14;
    const baseX = f.pivotX + dirX * baseInset;
    const baseY = f.pivotY + dirY * baseInset;
    // First pass with a still surface to find the contact distance,
    // then resolve with the true surface velocity at that point.
    const probe = { x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy, r: ball.r };
    const found = collideSegment(probe, baseX, baseY, tipX, tipY, FLIPPER.radius, 0, 0);
    if (!found) return;
    const dist = baseInset + found.t * (FLIPPER.length - baseInset);
    let svx;
    let svy;
    if (f.side === 'left') {
      svx = f.omega * dist * -Math.sin(theta);
      svy = f.omega * dist * Math.cos(theta);
    } else {
      svx = f.omega * dist * Math.sin(theta);
      svy = f.omega * dist * Math.cos(theta);
    }
    const hit = collideSegment(ball, baseX, baseY, tipX, tipY, FLIPPER.radius, PHYSICS.flipperRestitution, 0.04, svx, svy);
    if (hit && f.state === 'firing' && !f.hitThisSwing) {
      f.hitThisSwing = true;
      this.stats.flipperHits += 1;
      ball.charge = f.fireCharge;
      ball.overcharged = f.fireCharge >= FLIPPER.overchargeAt;
      if (ball.overcharged) this.popup(ball.x, ball.y - 26, 'OVERCHARGE', true);
      this.emit('flipperHit', ball.x, ball.y, `${f.side} ${f.fireCharge.toFixed(2)}`);
    }
  }

  checkSensors(ball) {
    // Rollover lanes N-O-C-K.
    TABLE.rollovers.forEach((lane, i) => {
      if (Math.hypot(ball.x - lane.x, ball.y - lane.y) < lane.r && this.cooled(`lane${i}-${ball.id}`, 0.7)) {
        if (this.skillArmed) {
          this.skillArmed = false;
          if (i === this.litLane) {
            const pts = this.addScore(RULES.skillShotPoints, lane.x, lane.y + 34, `SKILL SHOT +${RULES.skillShotPoints * this.multiplier}`);
            this.showBanner('SKILL SHOT', `lane ${lane.letter} called and hit`, 1.6);
            this.emit('skillshot', lane.x, lane.y, lane.letter, pts);
          }
        }
        if (!this.letters[i]) {
          this.letters[i] = true;
          this.emit('letter', lane.x, lane.y, lane.letter);
          if (this.letters.every(Boolean)) {
            this.letters = [false, false, false, false];
            const pts = this.addScore(RULES.nockCompletePoints, 640, 130, `N-O-C-K +${RULES.nockCompletePoints * this.multiplier}`);
            this.showBanner('N-O-C-K', 'all four lamps lit', 1.8);
            this.emit('nock', 640, 110, 'NOCK', pts);
          }
        }
        const pts = this.addScore(SCORE.rollover, lane.x, lane.y + 30, `+${SCORE.rollover * this.multiplier}`);
        this.emit('rollover', lane.x, lane.y, lane.letter, pts);
      }
    });

    // Spinner.
    const sp = TABLE.spinner;
    if (Math.hypot(ball.x - sp.x, ball.y - sp.y) < sp.r && this.cooled(`spinner-${ball.id}`, 0.3)) {
      this.spinnerVel += 26;
      const pts = this.addScore(SCORE.spinner, sp.x, sp.y - 30, `+${SCORE.spinner * this.multiplier}`);
      this.emit('spinner', sp.x, sp.y, '', pts);
    }

    // Ramp mouths: a fast upward ball sticks to the track. Any shot
    // rides for points; only an overcharge shot banks a charge point.
    const speed = Math.hypot(ball.vx, ball.vy);
    for (let i = 0; i < TABLE.ramps.length; i++) {
      const ramp = TABLE.ramps[i];
      if (ball.vy < -140 && speed > 380 && Math.hypot(ball.x - ramp.mouth.x, ball.y - ramp.mouth.y) < ramp.mouth.r) {
        this.captureRamp(ball, i, speed);
        return;
      }
    }
  }

  captureRamp(ball, rampIndex, entrySpeed) {
    const ramp = TABLE.ramps[rampIndex];
    ball.onRamp = {
      ramp: rampIndex,
      track: this.tracks[rampIndex],
      s: 0,
      speed: clamp(entrySpeed * 0.6, 440, 760),
    };
    ball.x = ramp.path[0][0];
    ball.y = ramp.path[0][1];
    if (this.tick - this.lastRampTick <= RULES.rampChainWindow * PHYSICS.stepHz) this.rampChain += 1;
    else this.rampChain = 1;
    this.lastRampTick = this.tick;
    this.stats.rampRides += 1;
    const base = SCORE.ramp * this.rampChain;
    // Popups sit below the mouth, clear of the centre banner strip.
    const pts = this.addScore(base, ramp.mouth.x, ramp.mouth.y + 66, `RAMP x${this.rampChain} +${base * this.multiplier}`);
    this.emit('ramp', ramp.mouth.x, ramp.mouth.y, ramp.name, pts);
    if (this.rampChain >= 2) this.showBanner(`RAMP CHAIN x${this.rampChain}`, 'keep the chain alive', 1.4);

    if (ball.overcharged) {
      ball.overcharged = false;
      this.bankCycle += 1;
      this.totalBanked += 1;
      this.stats.banks += 1;
      const bonus = this.addScore(SCORE.rampBankBonus, ramp.mouth.x, ramp.mouth.y + 98, `BANKED +${SCORE.rampBankBonus * this.multiplier}`);
      this.emit('bank', ramp.mouth.x, ramp.mouth.y, `bank ${this.bankCycle}/${RULES.bankForMultiball}`, bonus);
      if (this.bankCycle >= RULES.bankForMultiball && !this.multiball) {
        this.pendingMultiball = true;
        this.showBanner('BANK FULL', 'multiball on ramp exit', 1.6);
      } else {
        this.showBanner('CHARGE BANKED', `${this.bankCycle} of ${RULES.bankForMultiball} to multiball`, 1.4);
      }
    }
    ball.charge = 0;
  }

  rideRamp(ball) {
    const ride = ball.onRamp;
    ride.speed = Math.min(820, ride.speed + 260 * DT);
    ride.s += ride.speed * DT;
    const p = trackPoint(ride.track, ride.s);
    ball.x = p.x;
    ball.y = p.y;
    ball.vx = p.dx * ride.speed;
    ball.vy = p.dy * ride.speed;
    ball.spin += (ride.speed / ball.r) * DT;
    if (ride.s >= ride.track.total) {
      const ramp = TABLE.ramps[ride.ramp];
      ball.onRamp = null;
      ball.vx = ramp.exitVx;
      ball.vy = ramp.exitVy;
      this.emit('rampExit', ball.x, ball.y, ramp.name);
      if (this.pendingMultiball) {
        this.pendingMultiball = false;
        this.startMultiball();
      }
    }
  }

  startMultiball() {
    this.multiball = true;
    this.bankCycle = 0;
    this.stats.multiballs += 1;
    // Extra balls drop from the outer rollover gates, like a real
    // machine feeding the trough release.
    for (const x of [TABLE.rollovers[0].x, TABLE.rollovers[3].x]) {
      const ball = makeBall(x, 58, x < 640 ? 60 : -60, 210);
      this.balls.push(ball);
    }
    this.showBanner('MULTIBALL', 'three balls — bank again to raise the multiplier', 2.2);
    this.emit('multiball', 640, 300, `${this.balls.length} balls`);
  }

  onAllDrained() {
    if (this.ballSaveActive) {
      this.saveUntilTick = -1;
      this.showBanner('BALL SAVE', 'the lamp caught it — launch again', 1.8);
      this.emit('ballsave', TABLE.laneCentreX, 620, 'BALL SAVE');
      this.spawnLaneBall();
      this.saveUsed = true; // the save relaunch does not re-arm the save
      return;
    }
    const lit = this.letters.filter(Boolean).length;
    if (lit > 0 && !this.tilted) {
      const bonus = lit * SCORE.drainBonusPerLetter * this.multiplier;
      this.score += bonus;
      this.popup(640, 420, `LAMP BONUS +${bonus}`, true);
      this.emit('bonus', 640, 420, `${lit} letters`, bonus);
    }
    this.tilted = false;
    this.nudgeTicks = [];
    this.ballsLeft -= 1;
    if (this.ballsLeft > 0) {
      this.ballNumber += 1;
      this.showBanner(`BALL ${this.ballNumber}`, `${this.ballsLeft} in the trough`, 1.5);
      this.emit('newball', TABLE.laneCentreX, 620, `ball ${this.ballNumber}`);
      this.spawnLaneBall();
    } else {
      this.state = 'gameover';
      this.emit('gameover', 640, 360, `score ${this.score}`);
    }
  }

  /** Deterministic fingerprint of the simulation state. */
  stateHash() {
    const parts = [this.tick, this.score, this.bankCycle, this.totalBanked, this.ballsLeft, this.state];
    for (const b of this.balls) {
      parts.push(b.x.toFixed(2), b.y.toFixed(2), b.vx.toFixed(2), b.vy.toFixed(2), b.onRamp ? b.onRamp.s.toFixed(1) : '-');
    }
    for (const f of this.flippers) parts.push(f.angleDeg.toFixed(2), f.charge.toFixed(3));
    return fnvHash(parts.join('|'));
  }

  /** Plain snapshot for tests, capture metadata and the HUD. */
  snapshot() {
    return {
      tick: this.tick,
      state: this.state,
      score: this.score,
      multiplier: this.multiplier,
      bankCycle: this.bankCycle,
      totalBanked: this.totalBanked,
      rampChain: this.rampChain,
      combo: this.combo,
      maxCombo: this.maxCombo,
      ballsAlive: this.balls.length,
      ballsLeft: this.ballsLeft,
      ballNumber: this.ballNumber,
      multiball: this.multiball,
      letters: [...this.letters],
      tilted: this.tilted,
      ballSave: this.ballSaveActive,
      stats: { ...this.stats },
      hash: this.stateHash(),
    };
  }
}
