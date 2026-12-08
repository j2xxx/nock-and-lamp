// Rendering NOCK & LAMP: flat silkscreen, three inks, zero gradients.
//
// The stage is a mechanical lab-instrument panel: a portrait pinball
// table in the centre flanked by printed instrument panels. Everything
// is hard-edged shapes and type — bone paper, black ink, one signal
// red, and pure white reserved for the ball so it reads at thumbnail
// size. Rendering only reads simulation state; the tick decides every
// animation, so a captured frame is reproducible exactly.

import { PALETTE, VIEW, FLIPPER, RULES } from './config.js';
import { TABLE } from './table.js';

const { bone, ink, red, white } = PALETTE;
const FONT = 'Arial, Helvetica, sans-serif';

/** Centre banner strip. Exported so the capture driver in main.js can
 * select screenshot moments where no ball sits under the banner —
 * one definition, so the selection can never drift from the drawing. */
export const BANNER_RECT = { x: VIEW.tableX + 44, y: 330, w: VIEW.tableW - 88, h: 76 };

function text(ctx, str, x, y, size, color = ink, align = 'left', weight = 900) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

function rule(ctx, x, y, w, color = ink, h = 3) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function panelBox(ctx, x, y, w, h) {
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
}

function lamp(ctx, x, y, r, lit, label = '') {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = lit ? red : bone;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = ink;
  ctx.stroke();
  if (label) text(ctx, label, x, y + r * 0.38, r * 1.05, lit ? bone : ink, 'center');
}

/** Horizontal meter; the overcharge zone is hatched red until the
 * charge actually reaches it, then fills solid. */
function chargeMeter(ctx, x, y, w, h, charge, overAt = FLIPPER.overchargeAt) {
  const overX = x + w * overAt;
  ctx.fillStyle = bone;
  ctx.fillRect(x, y, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(overX, y, x + w - overX, h);
  ctx.clip();
  ctx.strokeStyle = red;
  ctx.lineWidth = 2;
  for (let hx = overX - h; hx < x + w; hx += 9) {
    ctx.beginPath();
    ctx.moveTo(hx, y + h);
    ctx.lineTo(hx + h, y);
    ctx.stroke();
  }
  ctx.restore();
  const fillW = w * Math.min(1, charge);
  ctx.fillStyle = ink;
  ctx.fillRect(x, y, Math.min(fillW, w * overAt), h);
  if (charge > overAt) {
    ctx.fillStyle = red;
    ctx.fillRect(overX, y, fillW - w * overAt, h);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(overX, y - 4);
  ctx.lineTo(overX, y + h + 4);
  ctx.stroke();
}

export function draw(ctx, sim, ui) {
  ctx.fillStyle = bone;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawLeftPanel(ctx, sim, ui);
  drawRightPanel(ctx, sim, ui);
  drawTable(ctx, sim, ui);
  if (sim.state === 'ready') drawReadyCard(ctx, sim);
  if (sim.banner && sim.state === 'play') drawBanner(ctx, sim);
  drawPopups(ctx, sim);
  // Banner words last, so score popups never swallow the mode name.
  if (sim.banner && sim.state === 'play') drawBannerText(ctx, sim);
  if (sim.state === 'gameover') drawResults(ctx, sim, ui);
  if (ui.paused) drawOverlayCard(ctx, 'PAUSED', 'P to resume · R to restart');
  if (ui.help) drawHelp(ctx);
}

// ---------------------------------------------------------------- panels
function drawLeftPanel(ctx, sim, ui) {
  const x = 28;
  const w = VIEW.leftPanelW - 56;
  // Title fitted to the panel width, ampersand in signal red.
  ctx.font = `900 56px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let cursor = x;
  for (const [word, color] of [['NOCK', ink], ['&', red], ['LAMP', ink]]) {
    ctx.fillStyle = color;
    ctx.fillText(word, cursor, 70);
    cursor += ctx.measureText(word).width;
  }
  rule(ctx, x, 88, w, red, 6);
  text(ctx, 'CHARGE-FLIPPER PINBALL', x, 118, 24, ink);
  text(ctx, 'a precision instrument, not a painting', x, 144, 17, ink, 'left', 700);

  // The mechanic, diagrammed: hold, charge, release, stick, bank.
  panelBox(ctx, x, 162, w, 196);
  text(ctx, 'THE MECHANIC', x + 16, 192, 20, red);
  const steps = [
    ['1 HOLD', 'meter fills, bat winds back'],
    ['2 RELEASE', 'past red = OVERCHARGE'],
    ['3 STICK', 'shot sticks to a ramp'],
    ['4 BANK', 'point raises the multiplier'],
    ['5 BANK x3', 'starts MULTIBALL'],
  ];
  steps.forEach(([head, body], i) => {
    const y = 226 + i * 27;
    text(ctx, head, x + 16, y, 17, ink);
    text(ctx, body, x + 132, y, 15.5, ink, 'left', 700);
  });

  // Live charge meters, mirrored from the table.
  text(ctx, 'LEFT CHARGE', x, 408, 16, ink);
  chargeMeter(ctx, x, 418, w, 20, sim.flippers[0].charge);
  text(ctx, 'RIGHT CHARGE', x, 468, 16, ink);
  chargeMeter(ctx, x, 478, w, 20, sim.flippers[1].charge);
  text(ctx, 'red zone = overcharge', x, 522, 15, red, 'left', 700);

  // N-O-C-K lamps.
  text(ctx, 'LAMPS', x, 562, 16, ink);
  'NOCK'.split('').forEach((letter, i) => {
    lamp(ctx, x + 34 + i * 72, 606, 27, sim.letters[i], letter);
  });
  text(ctx, sim.state === 'ready' ? `skill shot: lane ${'NOCK'[sim.litLane]}` : 'light all four for 5,000', x, 664, 16, ink, 'left', 700);

  text(ctx, ui.muted ? 'M sound: OFF' : 'M sound: ON', x, 700, 15, ink, 'left', 700);
  text(ctx, 'H help', x + w, 700, 15, ink, 'right', 700);
}

function drawRightPanel(ctx, sim, ui) {
  const x = VIEW.rightPanelX + 28;
  const w = VIEW.width - x - 28;
  text(ctx, 'SCORE', x, 52, 22, red);
  text(ctx, sim.score.toLocaleString('en-US'), x, 116, 64, ink);
  rule(ctx, x, 132, w, ink, 4);

  text(ctx, 'MULTIPLIER', x, 172, 18, ink);
  text(ctx, `x${sim.multiplier}`, x + w, 196, 58, red, 'right');
  text(ctx, 'BANK TO MULTIBALL', x, 232, 18, ink);
  for (let i = 0; i < RULES.bankForMultiball; i++) {
    lamp(ctx, x + 30 + i * 66, 272, 24, i < sim.bankCycle, String(i + 1));
  }
  text(ctx, sim.multiball ? 'MULTIBALL LIVE' : `${sim.bankCycle} of ${RULES.bankForMultiball} banked`, x + 218, 282, 19, sim.multiball ? red : ink);

  rule(ctx, x, 316, w, ink, 3);
  const rows = [
    ['RAMP CHAIN', sim.rampChain > 0 ? `x${sim.rampChain}` : '—'],
    ['COMBO', String(sim.combo)],
    ['BALL', `${Math.min(sim.ballNumber, RULES.ballsPerGame)} / ${RULES.ballsPerGame}`],
    ['BALLS LIVE', String(sim.balls.length)],
  ];
  rows.forEach(([label, value], i) => {
    const y = 352 + i * 42;
    text(ctx, label, x, y, 18, ink);
    text(ctx, value, x + w, y, 30, ink, 'right');
  });

  // Ball-save lamp: the lamp that catches the ball.
  const saveLit = sim.ballSaveActive;
  lamp(ctx, x + 22, 540, 17, saveLit);
  text(ctx, saveLit ? 'BALL SAVE ARMED' : 'ball save spent', x + 52, 548, 19, saveLit ? red : ink);

  rule(ctx, x, 578, w, ink, 3);
  text(ctx, 'HIGH SCORE', x, 612, 18, ink);
  text(ctx, Math.max(ui.highScore, sim.score).toLocaleString('en-US'), x + w, 612, 30, ink, 'right');
  text(ctx, 'CONTROLS', x, 652, 16, red);
  text(ctx, 'Z / ←  left    / / →  right', x, 678, 17, ink, 'left', 700);
  text(ctx, 'hold SPACE launch · N nudge · P pause', x, 702, 15.5, ink, 'left', 700);
}

// ----------------------------------------------------------------- table
function drawTable(ctx, sim, ui) {
  const tx = VIEW.tableX;
  const tw = VIEW.tableW;
  // Printed table frame: double ink rule.
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  ctx.strokeRect(tx + 4, 4, tw - 8, VIEW.height - 8);
  ctx.lineWidth = 2;
  ctx.strokeRect(tx + 14, 14, tw - 28, VIEW.height - 28);

  drawRamps(ctx, sim);
  drawWalls(ctx, sim);
  drawRollovers(ctx, sim);
  drawSpinner(ctx, sim);
  drawBumpers(ctx, sim);
  drawSlingshots(ctx);
  drawPosts(ctx);
  drawPlunger(ctx, sim);
  drawFlippers(ctx, sim);
  for (const ball of sim.balls) drawBall(ctx, ball);
  drawTableLabels(ctx, sim);
}

function segment(ctx, ax, ay, bx, by, width, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
}

function drawWalls(ctx, sim) {
  for (const [ax, ay, bx, by, thick] of TABLE.walls) {
    segment(ctx, ax, ay, bx, by, thick * 2 + 3, ink);
  }
  // One-way gate at the plunger lane mouth.
  const [ax, ay, bx, by] = TABLE.gate;
  segment(ctx, ax, ay, bx, by, 6, red);
}

function drawRamps(ctx, sim) {
  for (const ramp of TABLE.ramps) {
    const pts = ramp.path;
    const trace = (width, color, dash = []) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    trace(34, ink);
    trace(25, red);
    // Centreline dashes in ink, not bone: bone dashes are the same
    // value as the white ball and camouflage it mid-track; ink dashes
    // leave the ball the only light object on the ramp.
    trace(4, ink, [14, 12]);
    // Mouth funnel + label.
    const m = ramp.mouth;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(m.x - 34, m.y + 30);
    ctx.lineTo(m.x + 34, m.y + 30);
    ctx.lineTo(m.x + 15, m.y - 8);
    ctx.lineTo(m.x - 15, m.y - 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = red;
    ctx.beginPath();
    ctx.moveTo(m.x - 22, m.y + 30);
    ctx.lineTo(m.x + 22, m.y + 30);
    ctx.lineTo(m.x + 9, m.y - 2);
    ctx.lineTo(m.x - 9, m.y - 2);
    ctx.closePath();
    ctx.fill();
    const labelX = m.x < 640 ? m.x + 66 : m.x - 66;
    text(ctx, 'RAMP', labelX, m.y + 40, 19, red, 'center');
    text(ctx, '▲', m.x, m.y + 58, 20, red, 'center');
  }
}

function drawRollovers(ctx, sim) {
  TABLE.rollovers.forEach((lane, i) => {
    const lit = sim.letters[i];
    const skill = sim.state === 'ready' && sim.litLane === i;
    ctx.fillStyle = lit ? red : bone;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(lane.x, lane.y, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (skill) {
      ctx.strokeStyle = red;
      ctx.lineWidth = 4;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(lane.x, lane.y, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    text(ctx, lane.letter, lane.x, lane.y + 9, 26, lit ? bone : ink, 'center');
  });
}

function drawSpinner(ctx, sim) {
  const sp = TABLE.spinner;
  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.rotate(sim.spinnerAngle);
  ctx.fillStyle = ink;
  ctx.fillRect(-26, -5, 52, 10);
  ctx.fillStyle = red;
  ctx.fillRect(-26, -5, 13, 10);
  ctx.fillRect(13, -5, 13, 10);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, 6, 0, Math.PI * 2);
  ctx.fillStyle = bone;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = ink;
  ctx.stroke();
  text(ctx, 'SPINNER', sp.x, sp.y + 44, 13, ink, 'center');
}

function drawBumpers(ctx, sim) {
  TABLE.bumpers.forEach((b, i) => {
    const flash = sim.tick - sim.bumperFlash[i] < 14;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r + 7, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fillStyle = flash ? red : bone;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * 0.52, 0, Math.PI * 2);
    ctx.fillStyle = flash ? bone : red;
    ctx.fill();
    text(ctx, 'POP', b.x, b.y + b.r + 24, 14, ink, 'center');
    text(ctx, '100', b.x, b.y + 5, 13, flash ? red : bone, 'center');
  });
}

function drawSlingshots(ctx) {
  const tris = [
    [[492, 478], [544, 538], [492, 548]],
    [[748, 478], [696, 538], [748, 548]],
  ];
  for (const tri of tris) {
    ctx.beginPath();
    ctx.moveTo(tri[0][0], tri[0][1]);
    ctx.lineTo(tri[1][0], tri[1][1]);
    ctx.lineTo(tri[2][0], tri[2][1]);
    ctx.closePath();
    ctx.fillStyle = bone;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = ink;
    ctx.stroke();
    // Hatched fill: printed, not shaded.
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    const minX = Math.min(...tri.map((p) => p[0]));
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.moveTo(minX - 10 + i * 12, 560);
      ctx.lineTo(minX + 30 + i * 12, 465);
      ctx.stroke();
    }
    ctx.restore();
    segment(ctx, tri[0][0], tri[0][1], tri[1][0], tri[1][1], 7, red);
  }
}

function drawPosts(ctx) {
  for (const p of TABLE.posts) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = p.target ? red : ink;
    ctx.fill();
    if (p.target) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = bone;
      ctx.fill();
      text(ctx, '150', p.x + (p.x < 640 ? 46 : -46), p.y + 30, 13, red, 'center');
    }
  }
}

function drawPlunger(ctx, sim) {
  const x = TABLE.laneCentreX;
  // Spring coils under the resting ball, compressing with charge.
  const top = 668;
  const bottom = 706;
  const squeeze = sim.plungerCharge * 16;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  const coils = 5;
  for (let i = 0; i <= coils * 2; i++) {
    const y = top + squeeze + ((bottom - top - squeeze) * i) / (coils * 2);
    const cx = x + (i % 2 === 0 ? -13 : 13);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(cx, y);
  }
  ctx.stroke();
  segment(ctx, x - 17, 668 + squeeze, x + 17, 668 + squeeze, 7, red);
  // Lane label printed vertically inside the lane: horizontal type at
  // this width would cross both lane walls.
  ctx.save();
  ctx.translate(x + 1, 428);
  ctx.rotate(-Math.PI / 2);
  text(ctx, 'PLUNGER', 0, 5, 14, ink, 'center');
  ctx.restore();
  // Launch charge meter beside the lane, vertical like the plunger.
  if (sim.state === 'ready') {
    const mx = x - 14;
    const my = 472;
    const mh = 148;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(mx, my, 28, mh);
    ctx.fillStyle = red;
    ctx.fillRect(mx, my, 28, mh * 0.14); // full-power zone at the top
    ctx.fillStyle = sim.plungerCharge >= 0.86 ? red : ink;
    ctx.fillRect(mx, my + mh * (1 - sim.plungerCharge), 28, mh * sim.plungerCharge);
  }
}

function drawFlippers(ctx, sim) {
  for (const f of sim.flippers) {
    const theta = (f.angleDeg * Math.PI) / 180;
    const dirX = (f.side === 'left' ? 1 : -1) * Math.cos(theta);
    const dirY = Math.sin(theta);
    const tipX = f.pivotX + dirX * FLIPPER.length;
    const tipY = f.pivotY + dirY * FLIPPER.length;
    const charging = f.state === 'charging';
    const over = charging && f.charge >= FLIPPER.overchargeAt;
    segment(ctx, f.pivotX, f.pivotY, tipX, tipY, FLIPPER.radius * 2 + 5, ink);
    segment(ctx, f.pivotX, f.pivotY, tipX, tipY, FLIPPER.radius * 2 - 4, over ? red : bone);
    // Red tip stripe.
    const stripeX = f.pivotX + dirX * (FLIPPER.length - 13);
    const stripeY = f.pivotY + dirY * (FLIPPER.length - 13);
    segment(ctx, stripeX, stripeY, tipX, tipY, FLIPPER.radius * 2 - 4, red);
    // Pivot cap.
    ctx.beginPath();
    ctx.arc(f.pivotX, f.pivotY, 8, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
    // Charge meter under each bat, key hint above it.
    const meterX = f.side === 'left' ? 448 : 700;
    text(ctx, f.side === 'left' ? 'Z / ←' : '/ / →', meterX + 50, 680, 14, ink, 'center');
    chargeMeter(ctx, meterX, 686, 100, 15, f.charge);
  }
}

function drawBall(ctx, ball) {
  // The only white object on the table, with the only highlight.
  // Drawn a touch larger than the physics radius (centre exact) so
  // the ball still reads when the frame is shrunk to a thumbnail;
  // at true size it vanished against the lane walls and ramp dashes.
  const r = ball.r + 2.5;
  // Signal-red halo ring: on bone it makes the white ball unmissable,
  // on the red ramp it merges with the track and the white disc
  // carries the read. Same annotation ring as the skill lane.
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, r + 4.5, 0, Math.PI * 2);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = red;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2);
  ctx.fillStyle = white;
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = ink;
  ctx.stroke();
  const hx = ball.x - r * 0.36;
  const hy = ball.y - r * 0.4;
  ctx.beginPath();
  ctx.arc(hx, hy, r * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = bone;
  ctx.fill();
  // Spin marker dot.
  const mx = ball.x + Math.cos(ball.spin) * r * 0.55;
  const my = ball.y + Math.sin(ball.spin) * r * 0.55;
  ctx.beginPath();
  ctx.arc(mx, my, 3, 0, Math.PI * 2);
  ctx.fillStyle = red;
  ctx.fill();
  if (ball.overcharged) {
    ctx.strokeStyle = red;
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, r + 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawTableLabels(ctx, sim) {
  text(ctx, 'NOCK & LAMP', 640, 372, 21, ink, 'center');
  text(ctx, 'hold to charge · release to fire', 640, 396, 14.5, ink, 'center', 700);
  if (sim.tilted) text(ctx, 'TILT', 640, 440, 34, red, 'center');
}

// --------------------------------------------------------------- overlays
function drawReadyCard(ctx, sim) {
  // Title card across the playfield only — it stops short of the
  // plunger lane (divider at x=800) so the real ball resting on the
  // plunger, its spring and its charge meter stay fully visible
  // beside the card instead of hiding behind it.
  const x = VIEW.tableX + 34;
  const w = 338;
  const cx = x + w / 2;
  ctx.fillStyle = ink;
  ctx.fillRect(x, 404, w, 118);
  ctx.fillStyle = red;
  ctx.fillRect(x, 404, w, 8);
  text(ctx, 'NOCK & LAMP', cx, 458, 40, bone, 'center');
  text(ctx, 'charge-flipper pinball', cx, 484, 18, bone, 'center', 700);
  text(ctx, 'hold to charge, release to fire', cx, 508, 16, red, 'center', 700);
  // Blinking press-space, driven by tick so captures are reproducible.
  if (Math.floor(sim.tick / 60) % 2 === 0) {
    ctx.fillStyle = red;
    ctx.fillRect(x + 16, 536, w - 32, 44);
    text(ctx, 'HOLD SPACE TO LAUNCH', cx, 565, 22, bone, 'center');
  }
  text(ctx, `BALL ${Math.min(sim.ballNumber, RULES.ballsPerGame)} · SKILL LANE ${'NOCK'[sim.litLane]}`, cx, 606, 17, ink, 'center');
  // Call out the lane ball: a signal-red ring printed around it, the
  // same annotation language as the skill-lane ring up-table.
  const laneBall = sim.balls.find((b) => b.inLane);
  if (laneBall) {
    ctx.beginPath();
    ctx.arc(laneBall.x, laneBall.y, 19, 0, Math.PI * 2);
    ctx.lineWidth = 5;
    ctx.strokeStyle = red;
    ctx.stroke();
    text(ctx, 'BALL →', 794, 642, 15, red, 'right');
  }
}

function drawBanner(ctx, sim) {
  const { x, y, w, h } = BANNER_RECT;
  // Multiball gets the ink-black banner: at thumbnail size it must not
  // be confusable with the red bank/ramp banners.
  const dark = sim.banner.text === 'MULTIBALL' || sim.banner.text === 'TILT';
  ctx.fillStyle = dark ? ink : red;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = dark ? red : ink;
  ctx.lineWidth = 4;
  ctx.strokeRect(x, y, w, h);
}

function drawBannerText(ctx, sim) {
  const dark = sim.banner.text === 'MULTIBALL' || sim.banner.text === 'TILT';
  text(ctx, sim.banner.text, 640, 372, 38, dark ? red : bone, 'center');
  text(ctx, sim.banner.sub, 640, 396, 15.5, bone, 'center', 700);
}

function drawPopups(ctx, sim) {
  for (const p of sim.popups) {
    const age = (sim.tick - p.tick) / 240;
    const y = p.y - age * 46;
    const size = p.big ? 27 : 19;
    ctx.font = `900 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(p.text).width;
    ctx.fillStyle = bone;
    ctx.fillRect(p.x - w / 2 - 7, y - size - 4, w + 14, size + 12);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(p.x - w / 2 - 7, y - size - 4, w + 14, size + 12);
    text(ctx, p.text, p.x, y, size, p.big ? red : ink, 'center');
  }
}

function drawResults(ctx, sim, ui) {
  // Ink-dark table, one bone card: the empty silhouette that contrasts
  // with the bright ready frame.
  ctx.fillStyle = 'rgba(18,16,14,0.88)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const x = 390;
  const y = 118;
  const w = 500;
  const h = 484;
  ctx.fillStyle = bone;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = red;
  ctx.fillRect(x, y, w, 12);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  ctx.strokeRect(x, y, w, h);
  text(ctx, 'RESULTS', 640, y + 78, 54, ink, 'center');
  text(ctx, 'NOCK & LAMP', 640, y + 108, 19, red, 'center');
  rule(ctx, x + 60, y + 128, w - 120, ink, 3);
  text(ctx, 'FINAL SCORE', 640, y + 166, 19, ink, 'center');
  text(ctx, sim.score.toLocaleString('en-US'), 640, y + 232, 72, ink, 'center');
  if (ui.newHigh) {
    ctx.fillStyle = red;
    ctx.fillRect(x + 130, y + 252, w - 260, 42);
    text(ctx, 'NEW HIGH SCORE', 640, y + 282, 26, bone, 'center');
  } else {
    text(ctx, `high score ${ui.highScore.toLocaleString('en-US')}`, 640, y + 282, 20, ink, 'center', 700);
  }
  const stats = [
    ['ramp rides', sim.stats.rampRides],
    ['charge banked', sim.stats.banks],
    ['multiballs', sim.stats.multiballs],
    ['best combo', sim.maxCombo],
    ['multiplier reached', `x${sim.multiplier}`],
  ];
  stats.forEach(([label, value], i) => {
    const sy = y + 332 + i * 30;
    text(ctx, label, x + 80, sy, 18, ink, 'left', 700);
    text(ctx, String(value), x + w - 80, sy, 20, ink, 'right');
  });
  if (Math.floor(sim.tick / 60) % 2 === 0) {
    text(ctx, 'PRESS R TO PLAY AGAIN', 640, y + h - 24, 22, red, 'center');
  }
}

function drawOverlayCard(ctx, title, sub) {
  ctx.fillStyle = 'rgba(18,16,14,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = bone;
  ctx.fillRect(440, 290, 400, 140);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  ctx.strokeRect(440, 290, 400, 140);
  text(ctx, title, 640, 356, 44, ink, 'center');
  text(ctx, sub, 640, 394, 18, ink, 'center', 700);
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(18,16,14,0.82)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const x = 330;
  const y = 96;
  const w = 620;
  const h = 528;
  ctx.fillStyle = bone;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 5;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = red;
  ctx.fillRect(x, y, w, 10);
  text(ctx, 'HOW TO PLAY', 640, y + 64, 40, ink, 'center');
  const lines = [
    ['HOLD SPACE', 'charge the plunger, release to launch'],
    ['Z / ←  and  / / →', 'hold to charge a flipper, release to fire'],
    ['mouse / touch', 'hold left or right half, same gesture'],
    ['OVERCHARGE', 'release past the red mark: the shot sticks'],
    ['', 'to a ramp and banks a charge point'],
    ['BANK x3', 'starts multiball; every bank raises x-multiplier'],
    ['N-O-C-K', 'rollover lanes; called lane at launch = skill shot'],
    ['N', 'nudge (three quick nudges tilt the machine)'],
    ['P · M · R · H', 'pause · mute · restart · this help'],
  ];
  lines.forEach(([head, body], i) => {
    const ly = y + 116 + i * 42;
    text(ctx, head, x + 44, ly, 20, head ? red : ink);
    text(ctx, body, x + 262, ly, 18, ink, 'left', 700);
  });
  text(ctx, 'H to close', 640, y + h - 28, 18, ink, 'center', 700);
}
