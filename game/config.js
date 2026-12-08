// NOCK & LAMP — central configuration.
//
// Everything tunable lives here as data: the palette law, the physics
// constants, the scoring table and the feature switches. Round updates
// change numbers in this file instead of hunting through the simulation,
// so the table can grow new features without rewiring the core.
//
// Palette law (locked concept): three flat inks on bone paper, pure white
// for the ball only, zero gradients anywhere — canvas or CSS.

export const PALETTE = {
  bone: '#EFE7D8', // paper: table, panels, cards
  ink: '#12100E', // lines, text, table furniture
  red: '#E33A18', // signal red: scoring elements, multiplier, banners
  white: '#FFFFFF', // the ball, and nothing else
};

export const VIEW = {
  width: 1280,
  height: 720,
  // The portrait table sits in the centre; instrument panels flank it.
  tableX: 410,
  tableW: 460,
  leftPanelW: 410,
  rightPanelX: 870,
};

export const PHYSICS = {
  stepHz: 240, // fixed-step simulation rate; render never advances physics
  gravity: 1420, // px/s^2, tuned so a full-charge shot crosses the table
  ballRadius: 11,
  maxSpeed: 1520, // px/s cap: one step moves < 6.4px, under the radius,
  // so the circle-vs-segment resolver can never tunnel through a wall
  wallRestitution: 0.42,
  wallFriction: 0.06, // tangential velocity kept-loss per contact
  bumperRestitution: 1.05, // pop bumpers add energy, like the real coil
  bumperKick: 265, // px/s added along the contact normal
  slingKick: 420,
  flipperRestitution: 0.18,
  airDrag: 0.06, // 1/s exponential-ish damping, keeps orbits sane
};

export const FLIPPER = {
  length: 64, // tip gap must exceed the ball: longer bats form a V
  // between their tips where the ball balances forever instead of draining
  radius: 9, // capsule half-thickness used by the resolver
  restDeg: 32, // degrees below horizontal at rest (toward the drain)
  firedDeg: -38, // degrees above horizontal at full swing
  pullbackDeg: 6, // extra droop while charging: the wind-up you can see
  chargeSeconds: 0.65, // hold time to reach a full meter
  overchargeAt: 0.65, // charge fraction that makes a shot "overcharged"
  swingSeconds: 0.048, // release-to-fired travel time at full power
  returnSeconds: 0.16, // fired-to-rest travel time
  // Shot power scales with charge: a tap still flips usefully, a full
  // hold is a cannon. power = base + gain * charge.
  powerBase: 0.58,
  powerGain: 0.85,
};

export const RULES = {
  ballsPerGame: 3,
  bankForMultiball: 3, // banked charge points that start multiball
  multiballBalls: 2, // extra balls launched when the bank fills
  multiplierCap: 5,
  ballSaveSeconds: 3, // after each launch into play
  rampChainWindow: 8, // seconds to keep a ramp chain alive
  comboWindow: 4, // seconds between scoring hits to grow the combo
  tiltNudges: 3, // nudges inside the window that tilt the machine
  tiltWindow: 4,
  skillShotPoints: 2500,
  nockCompletePoints: 5000,
};

export const SCORE = {
  bumper: 100,
  slingshot: 50,
  spinner: 50,
  rollover: 250,
  target: 150,
  ramp: 500, // multiplied by the ramp chain and the multiplier bank
  rampBankBonus: 1000, // extra when an overcharge shot banks a point
  drainBonusPerLetter: 200, // end-of-ball bonus for lit N-O-C-K letters
};

// Feature switches: the seams for per-round updates. Tonight's build is
// the locked brief set; later rounds flip or extend these without
// touching the simulation core.
export const FEATURES = {
  chargeFlipper: true,
  multiplierBank: true,
  multiball: true,
  skillShot: true,
  ballSave: true,
  nockRollovers: true,
  spinner: true,
  nudgeTilt: true,
  mouseTouchFlippers: true,
};
