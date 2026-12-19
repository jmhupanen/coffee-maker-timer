import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading, tick } from './scene.js';

test('reset cancels pending audio and a late model reflects the next completed brew', async t => {
  const { element, heaters, drips, notes, finishAudio } = await launch(t);
  element('start-btn').click();
  element('reset-btn').click();
  await finishAudio();
  assert.equal(drips.length, 0);
  tick();
  assert.equal(heaters.length, 0);

  element('start-btn').click();
  await finishAudio();
  t.mock.timers.tick(16000);
  tick();
  assert.equal(heaters.length, 1);
  t.mock.timers.tick(288000);
  assert.equal(drips.length, 0);
  for (const source of heaters) assert.equal(source.stop.mock.callCount(), 1);
  assert.equal(element('timer').textContent, '00:00');
  assert.equal(notes.length, 3);

  const { coffee, surface, water } = finishLoading();
  tick();
  assert.equal(element('phase-label').textContent, 'Coffee ready!');
  assert.equal(element('timer').textContent, '00:00');
  assert.equal(element('fill-pct').textContent, '100%');
  assert.equal(coffee.visible, true);
  assert.ok(surface.position.y > coffee.position.y);
  assert.equal(surface.visible, true);
  assert.equal(water.visible, false);
  assert.equal(water.morphTargetInfluences[0], 1);
  assert.equal(notes.length, 3);
});
