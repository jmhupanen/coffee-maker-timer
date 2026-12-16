import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading, tick } from './scene.js';

function lastTarget(node) {
  return node.gain.setTargetAtTime.mock.calls.at(-1).arguments[0];
}

test('pause and speed changes preserve the warm-up and finishing fade', async t => {
  const { element, drips, finishAudio } = await launch(t);
  finishLoading();
  const toggle = () => element('start-btn').click();
  toggle();
  await finishAudio();
  t.mock.timers.tick(20000);
  toggle();
  t.mock.timers.tick(40000);
  tick();
  assert.equal(drips.length, 0);
  toggle();
  document.querySelector('[data-speed="2"]').click();
  t.mock.timers.tick(4999);
  tick();
  assert.equal(drips.length, 0);
  t.mock.timers.tick(1);
  tick();
  assert.equal(drips.length, 1);
  toggle();
  toggle();
  t.mock.timers.tick(98000);
  tick();
  assert.equal(drips.length, 1);
  const master = drips[0].destination.destination;
  assert.equal(lastTarget(master), 2 / 5);
  element('mute-btn').click();
  assert.equal(master.destination.gain.value, 0);
  t.mock.timers.tick(1000);
  assert.equal(drips[0].stop.mock.callCount(), 1);
});
