const PREHEAT = 30;
const PER_CUP = 33;
export const MIN_CUPS = 1;
// Tank-local Y in mm at the floor and the 2, 4, 6, 8 and 10 cup lines in Measurements.
export const TANK_LEVELS = [196.4, 210.987, 230.234, 249.094, 266.253, 282.563];
export const MAX_CUPS = 2 * (TANK_LEVELS.length - 1);

let cups = 6;
let elapsed = 0;
let phase = 'idle';
let speed = 1;
let segmentStart;
let segmentElapsed;

function duration() {
  return PREHEAT + cups * PER_CUP;
}

export function getState() {
  const totalTime = duration();
  return {
    cups, phase, elapsed, totalTime, speed,
    remaining: totalTime - elapsed,
    progress: elapsed / totalTime,
    fill: Math.max(0, elapsed - PREHEAT) / (totalTime - PREHEAT),
  };
}

export function changeCups(delta) {
  if (phase !== 'idle') return;
  cups = Math.max(MIN_CUPS, Math.min(MAX_CUPS, cups + delta));
}

export function setSpeed(multiplier, now = performance.now()) {
  const state = advance(now);
  segmentStart = now;
  segmentElapsed = elapsed;
  speed = multiplier;
  if (state) return { ...state, speed };
}

export function start() {
  elapsed = 0;
  segmentStart = performance.now();
  segmentElapsed = 0;
  phase = 'heating';
}

export function reset() {
  elapsed = 0;
  phase = 'idle';
}

// Return a snapshot only while advancing, including the final frame once.
export function advance(now = performance.now()) {
  if (phase === 'idle' || phase === 'done') return;
  const totalTime = duration();
  const previousPhase = phase;
  elapsed = Math.min(totalTime, segmentElapsed + (now - segmentStart) * speed / 1000);
  if (elapsed >= totalTime) phase = 'done';
  else if (elapsed >= totalTime - 5) phase = 'finishing';
  else if (elapsed >= PREHEAT) phase = 'brewing';
  return { ...getState(), phaseChanged: phase !== previousPhase };
}
