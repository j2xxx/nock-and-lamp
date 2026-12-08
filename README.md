# NOCK & LAMP

[![make.fun · best-pinball-game-20261208-1600](https://make.fun/badge/best-pinball-game-20261208-1600.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)
[![rank](https://make.fun/badge/best-pinball-game-20261208-1600/j2xxx/nock-and-lamp/rank.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)
[![reward](https://make.fun/badge/best-pinball-game-20261208-1600/j2xxx/nock-and-lamp/reward.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)

A complete, original pinball game built for make.fun's
"Make the best pinball game" bounty ($175 in USDC, 50 places paid).
Entry: https://make.fun/bounty/best-pinball-game-20261208-1600

## The game

Pinball drawn as a precision instrument: flat silkscreen on bone
paper, black ink, one signal red, and pure white reserved for the
ball. No gradients anywhere — the table is a printed lab-instrument
panel, flanked by score, multiplier and charge readouts.

The mechanic is the **charge flipper**. Hold a flipper key and its
meter fills while the bat winds back; release past the red mark and
the shot is **overcharged** — it sticks to a ramp, rides the track,
and **banks a charge point**. Every banked point raises the score
multiplier, and three banks start **multiball**. A plain shot still
rides the ramp for points, but only an overcharge shot banks. Two
flippers, two power buttons — the whole game is learning when to let
go.

Around that loop: a plunger lane with a called-lane **skill shot**,
N-O-C-K rollover lamps (all four for 5,000), three pop bumpers, two
ramps with a chain bonus, a spinner, slingshots, standup targets,
**ball-save** on the first drain after each launch, **nudge** with a
three-strike **tilt**, three balls, and a results card with your
high score.

**Originality:** the name, table, art, sounds and rules are original
and made for this game. Everything is drawn live on canvas; every
sound is synthesized with WebAudio. Nothing is copied from a
commercial game.

## Controls

| Action | Keys |
| --- | --- |
| Left flipper (hold to charge, release to fire) | `Z` or `←` (also `A`) |
| Right flipper (hold to charge, release to fire) | `/` or `→` (also `D`) |
| Launch (hold to charge the plunger) | `Space` |
| Nudge | `N` or `↑` or `Shift` |
| Pause / mute / restart / help | `P` / `M` / `R` / `H` |
| Mouse / touch | hold left or right half of the stage |

## Screenshots

1. `screenshots/1-ready.jpg` — ready: title card, ball on the
   plunger, score 0, skill-shot lane called.
2. `screenshots/2-ramp.jpg` — ramp: the white ball mid-track on the
   red ramp, RAMP popup up, bank meter full at 3/3.
3. `screenshots/3-multiball.jpg` — multiball: three balls spread
   across the mid/lower table at a high combo.
4. `screenshots/4-results.jpg` — results: the game-over card after
   the last ball drained, table dark.

**How the screenshots were captured (honestly):** the simulation is
deterministic — fixed-step 240 Hz physics, a seeded RNG, and no
`Math.random` anywhere in `game/`. An autopilot driver
(`game/autopilot.js`) plays the game using only held/released inputs,
exactly like a player's hands; it never writes ball or score state.
Opening `game/index.html?capture=1&seed=7` plays one full autopilot
game, scans the ticks it actually reached for the four moments
(ready, ball mid-ramp with the bank full, three balls spread in
multiball, game over — chosen so no ball hides under the banner or a
score popup; after multiball the autopilot goes passive so the
remaining balls drain for real), then replays the
identical game and photographs those ticks from the canvas. The
frames are where the simulation actually went; nothing is posed.
`?seed=7&tick=N` renders any single tick the same way.

## Run it

```sh
node serve.ts            # serves game/ at http://localhost:8080
node game/selfcheck.mjs  # headless proof: full game, determinism, hygiene
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

Requires Node 22+. The game itself is static files with zero
dependencies and zero network requests; it plays offline in a desktop
browser.

## Files

- `main.ts` — entry program: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via the vendored library.
- `vendor/makefun-game.ts` — make.fun kit library, copied unchanged.
- `serve.ts` — tiny static server for local play.
- `game/index.html`, `game/style.css` — page shell.
- `game/config.js` — palette law, physics constants, scoring, rules,
  feature switches (the seams for round updates).
- `game/physics.js` — seeded RNG and the custom circle-vs-segment /
  circle-vs-circle resolver. No physics library.
- `game/table.js` — the table layout as data: walls, bumpers, ramps,
  rollover lanes, sensors.
- `game/sim.js` — the whole simulation, DOM-free: charge flippers,
  multiplier bank, multiball, skill shot, ball-save, nudge/tilt.
- `game/autopilot.js` — input-only driver used for capture and tests.
- `game/render.js` — flat silkscreen canvas drawing.
- `game/input.js` — named actions; keyboard, mouse and touch halves.
- `game/audio.js` — WebAudio synth: clacks, thocks, chimes, thunk.
- `game/main.js` — boot, fixed-step loop, `?seed=&tick=` and
  `?capture=1` drivers.
- `game/selfcheck.mjs` — headless assertions over a full game.
- `screenshots/` — the four moments above.
- `shots.json` — screenshot manifest with capture queries.

## License

MIT — see `LICENSE`.
