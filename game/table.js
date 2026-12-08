// The NOCK & LAMP table layout, as data.
//
// Coordinates are canvas pixels on the 1280x720 stage. The portrait
// table occupies x 410..870; the playfield walls are inset inside it.
// Walls are capsule segments, bumpers and posts are circles, ramps are
// polylines the ball rides once captured, sensors are invisible circles
// that score when the ball passes through. Keeping layout as data (not
// code) is the seam that lets round updates retune the table safely.

export const TABLE = {
  // Playfield bounds (inside the printed table frame).
  left: 438,
  right: 842,
  top: 28,
  drainY: 708, // a ball centre below this line has drained

  // Plunger lane on the right; the divider separates it from play.
  laneDividerX: 800,
  laneCentreX: 821,
  laneRestY: 651,
  laneFloorY: 662,

  flippers: [
    { side: 'left', pivotX: 540, pivotY: 650 },
    { side: 'right', pivotX: 700, pivotY: 650 },
  ],

  // Static capsule walls: [ax, ay, bx, by, thickness]
  walls: [
    [438, 28, 438, 560, 4], // left wall
    [842, 170, 842, 720, 4], // right outer wall (plunger lane side)
    [438, 28, 720, 28, 4], // top wall
    // Top arch curving the launched ball left into the rollover lanes.
    [720, 28, 772, 40, 4],
    [772, 40, 812, 66, 4],
    [812, 66, 838, 110, 4],
    [838, 110, 842, 170, 4],
    [800, 150, 800, 655, 4], // plunger lane divider
    [800, 662, 842, 662, 4], // plunger lane floor
    // Return-lane guides feeding the flippers. Each guide is parallel
    // to its resting flipper and offset above the flipper's ball path,
    // so the ball rolls down the guide and drops onto the bat. A guide
    // that ends level with or below the flipper line forms a pocket
    // against the pivot where the ball wedges forever — the offset is
    // the whole point.
    [438, 560, 524, 613, 4],
    [800, 560, 716, 613, 4],
    // N-O-C-K rollover lane dividers.
    [512, 46, 512, 102, 3],
    [584, 46, 584, 102, 3],
    [656, 46, 656, 102, 3],
    // Slingshot triangles (the slanted face kicks; see sim). They sit
    // high enough that the gap under each triangle to the return guide
    // is wider than the ball — a narrower gap is a wedge pocket.
    [492, 478, 544, 538, 4],
    [544, 538, 492, 548, 4],
    [492, 548, 492, 478, 4],
    [748, 478, 696, 538, 4],
    [696, 538, 748, 548, 4],
    [748, 548, 748, 478, 4],
  ],

  // One-way gate at the top of the plunger lane: the launched ball
  // leaves through it, a ball in play cannot re-enter the lane.
  gate: [800, 150, 756, 110, 3],

  // Which wall indices are slingshot kick faces.
  slingFaces: [14, 17],

  bumpers: [
    { x: 542, y: 208, r: 25, label: 'POP' },
    { x: 718, y: 208, r: 25, label: 'POP' },
    { x: 630, y: 302, r: 25, label: 'POP' },
  ],

  posts: [
    { x: 512, y: 108, r: 6 },
    { x: 584, y: 108, r: 6 },
    { x: 656, y: 108, r: 6 },
    // Flipper pivot caps: a slow ball dropping beside the pivot lands
    // on the cap and rolls onto the bat instead of draining unfairly.
    { x: 540, y: 650, r: 9 },
    { x: 700, y: 650, r: 9 },
    { x: 452, y: 360, r: 10, target: true },
    { x: 788, y: 360, r: 10, target: true },
  ],

  // Rollover lanes spelling the name. The lit lane at launch is the
  // skill shot.
  rollovers: [
    { letter: 'N', x: 475, y: 86, r: 20 },
    { letter: 'O', x: 548, y: 86, r: 20 },
    { letter: 'C', x: 620, y: 86, r: 20 },
    { letter: 'K', x: 692, y: 86, r: 20 },
  ],

  spinner: { x: 630, y: 162, r: 24 },

  // Ramps: mouth sensor + the track polyline the captured ball rides.
  // An overcharge shot sticks to the track and banks a charge point;
  // a plain shot rides it for points only. Exit drops the ball back
  // into the bumper field with a known velocity.
  ramps: [
    {
      name: 'LEFT RAMP',
      mouth: { x: 478, y: 452, r: 42 },
      path: [
        [478, 452],
        [466, 398],
        [460, 298],
        [460, 202],
        [478, 140],
        [540, 112],
      ],
      exitVx: -50,
      exitVy: 150,
    },
    {
      name: 'RIGHT RAMP',
      mouth: { x: 762, y: 452, r: 42 },
      path: [
        [762, 452],
        [774, 398],
        [778, 298],
        [778, 205],
        [756, 148],
        [700, 112],
      ],
      exitVx: 50,
      exitVy: 150,
    },
  ],
};

/** Precompute cumulative arc lengths for a ramp path polyline. */
export function rampTrack(ramp) {
  const pts = ramp.path;
  const lengths = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    lengths.push(total);
  }
  return { pts, lengths, total };
}

/** Point and direction at arc distance `s` along a ramp track. */
export function trackPoint(track, s) {
  const { pts, lengths, total } = track;
  const d = Math.max(0, Math.min(total, s));
  let i = 1;
  while (i < lengths.length - 1 && lengths[i] < d) i++;
  const segLen = lengths[i] - lengths[i - 1] || 1;
  const t = (d - lengths[i - 1]) / segLen;
  const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t;
  const y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
  const dx = (pts[i][0] - pts[i - 1][0]) / segLen;
  const dy = (pts[i][1] - pts[i - 1][1]) / segLen;
  return { x, y, dx, dy };
}
