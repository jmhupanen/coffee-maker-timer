import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading, tick } from './scene.js';

test('failed decoding keeps the heater running until completion', async t => {
  const { element, heaters, drips, finishAudio, notes } = await launch(t);
  finishLoading();
  element('start-btn').click();
  await finishAudio(false);
  t.mock.timers.tick(16000);
  tick();
  assert.equal(heaters.length, 1);
  t.mock.timers.tick(31000);
  tick();
  assert.equal(drips.length, 0);
  for (const source of heaters) assert.equal(source.stop.mock.callCount(), 0);
  t.mock.timers.tick(257000);
  for (const source of heaters) assert.equal(source.stop.mock.callCount(), 1);
  assert.equal(notes.length, 3);
});
