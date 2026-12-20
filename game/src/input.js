// Keyboard, mouse-drag and touch steering, normalised to one control
// state the flight model reads. Flight-stick pitch by default: pull back
// (down arrow) to climb; I flips it for arcade hands.

import { clamp } from './random.js';

export function makeInput(canvas) {
  const keys = new Set();
  const state = {
    pitch: 0, roll: 0, throttleDelta: 0, brake: false,
    invertPitch: false, pressed: new Set(),
    pointer: null, // {x, y, id} while dragging
  };

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    state.pressed.add(e.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'KeyI') state.invertPitch = !state.invertPitch;
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); state.pointer = null; });

  canvas.addEventListener('pointerdown', (e) => {
    state.pointer = { x: e.clientX, y: e.clientY, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (state.pointer && e.pointerId === state.pointer.id) {
      state.pointer.x = e.clientX; state.pointer.y = e.clientY;
    }
  });
  const release = (e) => { if (state.pointer && e.pointerId === state.pointer.id) state.pointer = null; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // Read once per frame; `pressed` is drained by the caller for one-shot
  // actions (pause, camera, restart, mission picks).
  state.read = function read() {
    let pitch = 0, roll = 0;
    if (keys.has('ArrowDown') || keys.has('KeyS')) pitch += 1;   // pull: climb
    if (keys.has('ArrowUp') || keys.has('KeyW')) pitch -= 1;     // push: dive
    if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
    if (state.invertPitch) pitch = -pitch;

    if (state.pointer) {
      // Steer toward the pointer relative to screen centre.
      const dx = (state.pointer.x / innerWidth - 0.5) * 2;
      const dy = (state.pointer.y / innerHeight - 0.5) * 2;
      roll = clamp(dx * 1.6, -1, 1);
      pitch = clamp(dy * 1.5, -1, 1) * (state.invertPitch ? -1 : 1);
    }

    state.pitch = pitch;
    state.roll = roll;
    state.throttleDelta =
      (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1 : 0) -
      (keys.has('ControlLeft') || keys.has('ControlRight') ? 1 : 0);
    state.brake = keys.has('Space');
    return state;
  };

  state.takePressed = function takePressed() {
    const out = state.pressed;
    state.pressed = new Set();
    return out;
  };

  return state;
}
