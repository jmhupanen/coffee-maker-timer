import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading, renders, ticks, tick } from './scene.js';

test('pumping drains the tank before steam appears and coffee pours', async t => {
  const { element, finishAudio, heaters } = await launch(t);
  const toggle = () => element('start-btn').click();
  toggle();
  await finishAudio();
  t.mock.timers.tick(5000);
  const { steam, water, stream } = finishLoading();
  const initial = water.morphTargetInfluences[0];
  assert.ok(water.morphTargetInfluences[0] > 0);
  const draws = renders;
  const scheduled = ticks;
  t.mock.timers.tick(1000);
  tick();
  assert.equal(ticks, scheduled + 1);
  assert.equal(renders, draws);
  assert.equal(element('timer').textContent, '04:58');
  assert.ok(parseFloat(element('progress-fill').style.width) > 0);
  assert.equal(heaters.length, 0);

  toggle();
  t.mock.timers.tick(20000);
  tick();
  assert.equal(ticks, scheduled + 1);
  assert.equal(renders, draws);
  toggle();
  document.querySelector('[data-speed="5"]').click();
  const resumed = renders;
  t.mock.timers.tick(1800);
  assert.equal(tick().elapsed, 15);
  assert.equal(renders, resumed);
  assert.ok(!steam.visible);

  Object.defineProperty(document, 'hidden', { value: false, configurable: true });
  t.mock.timers.tick(3800);
  document.dispatchEvent(new window.Event('visibilitychange'));
  assert.equal(renders, resumed + 1);
  assert.ok(water.morphTargetInfluences[0] > initial);
  assert.ok(!steam.visible && !stream.visible);
  t.mock.timers.tick(200);
  assert.equal(tick().elapsed, 35);
  assert.ok(steam.visible && steam.geometry.attributes.appearance.getW(0) > 0);
  assert.ok(!stream.visible);
});
