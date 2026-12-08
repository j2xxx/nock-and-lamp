// Autopilot: an input-only driver that plays NOCK & LAMP like a person.
//
// It reads the same state a player sees (ball positions, charge meters)
// and produces the same held/released actions a keyboard produces. It
// never writes ball, score or table state. That distinction is the
// honesty line for the screenshots: the capture driver runs one real
// autopilot game at seed 7 and photographs moments the simulation
// actually reached. No staged frames, no hand-written state.
//
// Strategy, in plain terms: launch with a firm plunger pull; when a
// ball falls toward a flipper, press and hold to charge, then release
// near full charge so the shot is overcharged and can stick to a ramp
// and bank. In passive mode it only launches — used after the
// multiball frame so the remaining balls drain for real and the
// results card is earned, not posed.

import { PHYSICS } from './config.js';

const HZ = PHYSICS.stepHz;

export class Autopilot {
  constructor(options = {}) {
    this.mode = options.mode || 'play'; // play | passive
    // Tuned at seed 7 (the capture seed): a firm 0.86 plunger pull
    // orbits the ball into the bumper field (a soft pull drops it
    // straight down the middle), and releasing at 0.86 charge is
    // reliably overcharge without rolling off the tip.
    this.launchCharge = options.launchCharge ?? 0.86;
    this.releaseCharge = options.releaseCharge ?? 0.86;
    this.holdTicks = { left: 0, right: 0 };
    this.tap = { left: false, right: false };
    this.passiveTap = 0;
    this.passiveTaps = 0;
    this.passiveTapSide = 'left';
    this.stuckTicks = 0;
    this.nudges = 0;
  }

  setMode(mode) {
    this.mode = mode;
  }

  /** Decide this tick's inputs and apply them to the sim. */
  update(sim) {
    this.driveLaunch(sim);
    if (this.mode === 'passive') {
      // No playing to score: balls drain on their own. The one
      // exception is a ball balanced dead-still (classically in the V
      // between the flipper tips, a stable equilibrium no nudge
      // breaks): a single tap knocks it loose, then hands off again.
      if (this.passiveTap > 0) {
        this.passiveTap -= 1;
        sim.setHeld(this.passiveTapSide, this.passiveTap > 0);
        return;
      }
      sim.setHeld('left', false);
      sim.setHeld('right', false);
      const stuck = sim.balls.some(
        (b) => !b.inLane && !b.onRamp && Math.hypot(b.vx, b.vy) < 42,
      );
      this.stuckTicks = stuck ? this.stuckTicks + 1 : 0;
      if (this.stuckTicks > HZ * 2.4 && this.passiveTaps < 10) {
        this.stuckTicks = 0;
        this.passiveTaps += 1;
        this.passiveTapSide = this.passiveTaps % 2 ? 'left' : 'right';
        // Hold long enough for a real shot up-table (a 1-tick tap
        // only hops the ball back into the same balanced spot); the
        // ball then falls and drains with no further input.
        this.passiveTap = Math.round(HZ * 0.35);
        sim.setHeld(this.passiveTapSide, true);
      }
      return;
    }
    this.driveFlipper(sim, 'left');
    this.driveFlipper(sim, 'right');
    this.driveNudge(sim);
  }

  driveLaunch(sim) {
    const laneBall = sim.balls.find((b) => b.inLane);
    if (!laneBall || sim.state === 'gameover') {
      sim.setHeld('launch', false);
      return;
    }
    // Hold the plunger to the target charge, then let go. A short
    // settle delay after the ball arrives keeps launches readable.
    sim.setHeld('launch', sim.plungerCharge < this.launchCharge);
  }

  /** The ball this flipper should care about, or null. Assignment is
   * by predicted landing spot, like a player reading the fall. */
  threatFor(sim, side) {
    let best = null;
    for (const ball of sim.balls) {
      if (ball.inLane || ball.onRamp) continue;
      if (ball.x > 800) continue; // in the plunger lane, not a threat
      if (ball.y < 380) continue;
      if (ball.vy < -260) continue; // already travelling up-table
      const tFall = Math.max(0, (640 - ball.y) / Math.max(ball.vy, 240));
      const landingX = ball.x + ball.vx * tFall * 0.72;
      const mine = side === 'left' ? landingX < 646 : landingX >= 634;
      if (!mine) continue;
      if (!best || ball.y > best.y) best = ball;
    }
    return best;
  }

  driveFlipper(sim, side) {
    const flipper = sim.flippers.find((f) => f.side === side);
    const ball = this.threatFor(sim, side);
    const held = sim.held[side];

    if (!held) {
      this.holdTicks[side] = 0;
      // Press early, while the ball is still falling: the meter needs
      // the fall time plus the roll down the bat to reach overcharge.
      // Pressing on contact only ever produces tap-strength shots.
      const fallingIn = ball && ball.y > 400 && ball.vy > 90;
      const resting = ball && ball.y > 580 && Math.hypot(ball.vx, ball.vy) < 420;
      // Tap-save: a fast ball already at the bat gets an instant flip
      // (press now, the release logic fires it next tick) rather than
      // a charge it will never survive.
      const tapSave = ball && ball.y > 612 && ball.vy > 430;
      this.tap[side] = Boolean(tapSave);
      sim.setHeld(side, Boolean(fallingIn || resting || tapSave));
      return;
    }
    if (this.tap[side]) {
      this.tap[side] = false;
      sim.setHeld(side, false);
      return;
    }

    // Held: charging. Decide the release.
    this.holdTicks[side] += 1;
    const charge = flipper.charge;
    let release = false;
    // Full meter and the ball is on the bat: fire the overcharge shot.
    if (charge >= this.releaseCharge && ball && ball.y > 584) release = true;
    if (charge >= 0.99 && ball && ball.y > 530 && ball.vy > 0) release = true;
    // Contact flip: the ball is at bat height and falling — waiting
    // for a fuller meter just lets it roll past the tip.
    if (ball && ball.y > 612 && ball.vy > 180 && charge >= 0.45) release = true;
    if (ball && ball.y > 642 && ball.vy > 0 && charge >= 0.18) release = true;
    // Emergency: the ball is slipping past the tip toward the drain.
    if (ball && ball.y > 670 && ball.vy > 40) release = true;
    if (ball && ball.y > 656 && ball.vy > 160) {
      const pastTip = side === 'left' ? ball.x > 610 : ball.x < 630;
      if (pastTip) release = true;
    }
    // Ball bounced away up-table or drained: let go to reset.
    if ((!ball || ball.vy < -340 || ball.y < 350) && charge > 0.2) release = true;
    // Never hold forever.
    if (this.holdTicks[side] > HZ * 1.5) release = true;
    if (release) sim.setHeld(side, false);
  }

  driveNudge(sim) {
    // A ball that has genuinely stopped somewhere it should not
    // (balanced on a post, say) gets one honest nudge, like a player.
    const charging = sim.flippers.some((f) => f.state === 'charging');
    const stuck = sim.balls.some(
      (b) => !b.inLane && !b.onRamp && Math.hypot(b.vx, b.vy) < 42 && !(charging && b.y > 580),
    );
    this.stuckTicks = stuck ? this.stuckTicks + 1 : 0;
    if (this.stuckTicks > HZ * 2.4 && this.nudges < 6) {
      this.stuckTicks = 0;
      this.nudges += 1;
      sim.queueNudge();
    }
  }
}
