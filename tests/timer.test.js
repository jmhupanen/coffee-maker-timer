import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as timer from '../timer.js';

beforeEach(() => {
  timer.reset();
  timer.setSpeed(1, 0);
  timer.changeCups(6 - timer.getState().cups);
});

for (const [cups, seconds] of [[1, 63], [6, 228], [10, 360]]) {
  test(`brew duration for ${cups} ${cups === 1 ? "cup" : "cups"} is ${seconds} seconds`, () => {
    timer.changeCups(cups - 6);
    const state = timer.getState();
    assert.equal(state.cups, cups);
    assert.equal(state.totalTime, seconds);
    assert.equal(state.remaining, seconds);
  });
}

test('cup selection clamps to 1–10 and locks during brewing', () => {
  timer.changeCups(-20);
  assert.equal(timer.getState().cups, 1);
  timer.changeCups(20);
  assert.equal(timer.getState().cups, 10);
  timer.start(0);
  timer.changeCups(-1);
  assert.equal(timer.getState().cups, 10);
});

test('six cups heat for 30 seconds and finish in the last five seconds', () => {
  timer.start(0);
  for (const [ms, phase, changed] of [
    [29999, 'heating', false],
    [30000, 'brewing', true],
    [129000, 'brewing', false],
    [222999, 'brewing', false],
    [223000, 'finishing', true],
    [227999, 'finishing', false],
    [228000, 'done', true],
  ]) {
    const state = timer.advance(ms);
    assert.equal(state.phase, phase, `at ${ms} ms`);
    assert.equal(state.phaseChanged, changed);
    if (ms <= 30000) assert.equal(state.fill, 0);
    if (ms === 129000) assert.equal(state.fill, 0.5);
  }
  assert.equal(timer.getState().remaining, 0);
  assert.equal(timer.getState().fill, 1);
});

test('a long frame gap clamps progress and reports completion once', () => {
  timer.start(1000);
  timer.advance(2000);
  const state = timer.advance(900000);
  assert.equal(state.phase, 'done');
  assert.equal(state.remaining, 0);
  assert.equal(state.progress, 1);
  assert.equal(state.fill, 1);
  assert.equal(timer.advance(901000), undefined);
});

test('a speed change accounts for time since the last frame at the old speed', () => {
  timer.start(1000);
  timer.advance(41000);
  const state = timer.setSpeed(10, 61000);
  assert.equal(state.elapsed, 60);
  assert.equal(state.remaining, 168);
  assert.equal(timer.advance(71000).elapsed, 160);
  assert.equal(timer.advance(77799).phase, 'finishing');
  assert.equal(timer.advance(77800).phase, 'done');
});
