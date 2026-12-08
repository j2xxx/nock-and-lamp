// Input for NOCK & LAMP: named actions, hold duration, release edge.
//
// The charge-flipper mechanic lives or dies on press-duration and the
// release edge, so input is modelled as held state per named action —
// never as key events leaking into gameplay. Keyboard, mouse halves
// and touch halves all write the same three held flags (left, right,
// launch); the simulation detects edges itself. One-shot actions
// (pause, mute, restart, help, nudge) are queued callbacks.

const KEYMAP = {
  ArrowLeft: 'left',
  KeyZ: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  Slash: 'right',
  KeyD: 'right',
  Space: 'launch',
  ArrowDown: 'launch',
};

const ONESHOT = {
  KeyP: 'pause',
  KeyM: 'mute',
  KeyR: 'restart',
  KeyH: 'help',
  KeyN: 'nudge',
  ArrowUp: 'nudge',
  ShiftLeft: 'nudge',
  ShiftRight: 'nudge',
  Enter: 'confirm',
};

export class Input {
  /**
   * @param {HTMLElement} surface element receiving mouse/touch halves
   * @param {(action: string) => void} onOneShot pause/mute/restart/...
   * @param {() => void} onGesture first interaction (audio unlock)
   */
  constructor(surface, onOneShot, onGesture) {
    this.held = { left: false, right: false, launch: false };
    this.sources = { left: new Set(), right: new Set(), launch: new Set() };
    this.onOneShot = onOneShot;
    this.onGesture = onGesture;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const action = KEYMAP[e.code];
      if (action) {
        e.preventDefault();
        this.press(action, `key:${e.code}`);
        return;
      }
      const one = ONESHOT[e.code];
      if (one) {
        e.preventDefault();
        this.onGesture();
        this.onOneShot(one);
      }
    });
    window.addEventListener('keyup', (e) => {
      const action = KEYMAP[e.code];
      if (action) {
        e.preventDefault();
        this.release(action, `key:${e.code}`);
      }
    });
    window.addEventListener('blur', () => this.releaseAll());

    // Mouse and touch: left half of the stage is the left flipper,
    // right half the right flipper. Hold to charge, release to fire —
    // the same gesture as the keys. A press in the plunger corner
    // (bottom right) also charges the launch.
    const pointerAction = (e) => {
      const rect = surface.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;
      if (x > 0.86 && y > 0.72) return 'launch';
      return x < 0.5 ? 'left' : 'right';
    };
    surface.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      surface.setPointerCapture?.(e.pointerId);
      this.press(pointerAction(e), `pointer:${e.pointerId}`);
    });
    const endPointer = (e) => {
      for (const action of ['left', 'right', 'launch']) {
        this.release(action, `pointer:${e.pointerId}`);
      }
    };
    surface.addEventListener('pointerup', endPointer);
    surface.addEventListener('pointercancel', endPointer);
  }

  press(action, source) {
    this.onGesture();
    this.sources[action].add(source);
    this.held[action] = true;
  }

  release(action, source) {
    this.sources[action].delete(source);
    if (this.sources[action].size === 0) this.held[action] = false;
  }

  releaseAll() {
    for (const action of Object.keys(this.held)) {
      this.sources[action].clear();
      this.held[action] = false;
    }
  }

  /** Copy held state into the simulation for this tick. */
  applyTo(sim) {
    sim.setHeld('left', this.held.left);
    sim.setHeld('right', this.held.right);
    sim.setHeld('launch', this.held.launch);
  }
}
