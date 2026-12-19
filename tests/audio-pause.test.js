import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading, tick } from './scene.js';

function lastTarget(node) {
  return node.gain.setTargetAtTime.mock.calls.at(-1).arguments[0];
}

test('pause and speed changes preserve the warm-up and finishing fade', async t => {
  const { element, heaters, drips, finishAudio } = await launch(t);
  finishLoading();
  const toggle = () => element('start-btn').click();
  toggle();
  await finishAudio();
  tick();
  t.mock.timers.tick(20000);
  toggle();
  t.mock.timers.tick(40000);
  tick();
  assert.equal(drips.length, 0);
  document.querySelector('[data-speed="2"]').click();
  toggle();
  tick();
  assert.equal(heaters.length, 1);
  assert.equal(heaters[0].playbackRate.value, 2);
  t.mock.timers.tick(8999);
  tick();
  assert.equal(drips.length, 0);
  t.mock.timers.tick(1);
  tick();
  assert.equal(drips.length, 1);
  document.querySelector('[data-speed="1"]').click();
  assert.equal(heaters[0].playbackRate.value, 1);
  assert.equal(drips[0].playbackRate.value, 1);
  document.querySelector('[data-speed="2"]').click();
  assert.equal(drips[0].playbackRate.value, 2);
  toggle();
  toggle();
  t.mock.timers.tick(132000);
  tick();
  assert.equal(drips.length, 1);
  const master = drips[0].destination.destination;
  assert.equal(lastTarget(master), 2 / 5);
  element('mute-btn').click();
  assert.equal(master.destination.gain.value, 0);
  t.mock.timers.tick(1000);
  assert.equal(drips[0].stop.mock.callCount(), 1);
});
