// Seconds from switch-on in the five-cup benchmark.
export const HUM_START = 16;
export const PUMP_START = 33;
export const PIPE_FILL_START = PUMP_START - 10;
const POUR_START = 38;
const BASE_COVERED = 84;
const PUMP_DURATION = 201 - PUMP_START;
const DRAIN_DURATION = 270 - 201;
export const CUPS_TO_COVER_BASE = 0.1;
const WATER_RETENTION_RATIO = 0.12;
export const MIN_CUPS = 1;
// Tank-local Y in mm at the floor and the 2, 4, 6, 8 and 10 cup lines in Measurements.
export const TANK_LEVELS = [196.4, 210.987, 230.234, 249.094, 266.253, 282.563];
export const MAX_CUPS = 2 * (TANK_LEVELS.length - 1);

let cups = 6;
let elapsed = 0;
let phase = 'idle';
let paused = false;
let speed = 1;
let segmentStart;
let segmentElapsed;

function duration() {
  return PUMP_START + Math.round(PUMP_DURATION * cups / 5) + DRAIN_DURATION;
}

function tankCups(emptyAt) {
  if (elapsed <= PUMP_START) return cups;
  if (elapsed >= emptyAt) return 0;
  // Map this batch back onto the measured five-cup clock.
  const t = PUMP_START + (elapsed - PUMP_START) * PUMP_DURATION / (emptyAt - PUMP_START);
  if (t <= 67) return cups * (5 - (t - PUMP_START) / (67 - PUMP_START)) / 5;
  if (t <= 128) return cups * (4 - 2 * (t - 67) / (128 - 67)) / 5;
  return cups * 2 * (201 - t) / (201 - 128) / 5;
}

function coffeeFill(emptyAt, flow) {
  const puddle = CUPS_TO_COVER_BASE / cups;
  if (elapsed <= POUR_START) return 0;
  if (elapsed <= BASE_COVERED) return puddle * (elapsed - POUR_START) / (BASE_COVERED - POUR_START);

  // Integrate steady flow followed by a linear taper as the filter empties.
  // For one cup the tank is already empty when the puddle covers the base.
  const steady = Math.max(0, emptyAt - BASE_COVERED);
  const drainLeft = Math.min(DRAIN_DURATION, emptyAt + DRAIN_DURATION - BASE_COVERED);
  const effectiveTime = steady + drainLeft ** 2 / (2 * DRAIN_DURATION);
  const finalFill = 1 - WATER_RETENTION_RATIO;
  const afterPuddle = finalFill - puddle;
  if (elapsed < emptyAt) return puddle + afterPuddle * (elapsed - BASE_COVERED) / effectiveTime;
  return finalFill - afterPuddle * DRAIN_DURATION / 2 * flow ** 2 / effectiveTime;
}

export function getState() {
  const totalTime = duration();
  const emptyAt = totalTime - DRAIN_DURATION;
  const flow = elapsed < POUR_START ? 0 : Math.min(1, (totalTime - elapsed) / DRAIN_DURATION);
  return {
    cups, phase, paused, elapsed, totalTime, speed,
    tankCups: tankCups(emptyAt), flow,
    remaining: totalTime - elapsed,
    progress: elapsed / totalTime,
    fill: coffeeFill(emptyAt, flow),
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

export function pause(now = performance.now()) {
  const state = advance(now);
  if (!state || state.phase === 'done') return state;
  paused = true;
  return { ...state, paused };
}

export function resume(now = performance.now()) {
  if (!paused) return;
  segmentStart = now;
  segmentElapsed = elapsed;
  paused = false;
}

export function start(now = performance.now()) {
  paused = false;
  elapsed = 0;
  segmentStart = now;
  segmentElapsed = 0;
  phase = 'heating';
}

export function reset() {
  paused = false;
  elapsed = 0;
  phase = 'idle';
}

// Return a snapshot only while advancing, including the final frame once.
export function advance(now = performance.now()) {
  if (paused || phase === 'idle' || phase === 'done') return;
  const totalTime = duration();
  const previousPhase = phase;
  elapsed = Math.min(totalTime, segmentElapsed + (now - segmentStart) * speed / 1000);
  if (elapsed >= totalTime) phase = 'done';
  else if (elapsed >= totalTime - DRAIN_DURATION) phase = 'finishing';
  else if (elapsed >= PUMP_START) phase = 'brewing';
  return { ...getState(), phaseChanged: phase !== previousPhase };
}
