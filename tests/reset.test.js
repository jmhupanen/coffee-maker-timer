import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading, tick } from './scene.js';

test('reset restores the selected batch during brewing and after completion', async t => {
  const { element, drips, notes, finishAudio } = await launch(t);
  const { coffee, surface, water } = finishLoading();
  element('cup-inc').click();
  element('cup-inc').click();
  const fullTank = water.morphTargetInfluences[0];
  assert.ok(Math.abs(fullTank - (1 - (266.253 - 196.4) / 91)) < 1e-9);

  function checkReset() {
    element('reset-btn').click();
    assert.equal(element('timer').textContent, '06:11');
    assert.equal(element('cup-count').textContent, '8');
    assert.equal(element('phase-label').textContent, 'Ready to brew');
    assert.equal(element('start-label').textContent, 'Start Brewing');
    assert.equal(element('reset-btn').disabled, true);
    assert.equal(element('cup-inc').disabled, false);
    assert.equal(element('cup-dec').disabled, false);
    assert.equal(element('done-overlay').classList.contains('hidden'), true);
    assert.equal(element('finish-time').hidden, true);
    assert.equal(element('progress-fill').style.width, '0%');
    assert.equal(element('fill-pct').textContent, '0%');
    assert.equal(coffee.visible, false);
    assert.equal(surface.visible, false);
    assert.equal(water.visible, true);
    assert.equal(water.morphTargetInfluences[0], fullTank);
  }

  element('start-btn').click();
  await finishAudio();
  assert.equal(drips.length, 0);
  t.mock.timers.tick(162000);
  tick();
  assert.equal(drips.length, 1);
  assert.equal(element('timer').textContent, '03:29');
  assert.equal(element('cup-inc').disabled, true);
  assert.equal(element('cup-dec').disabled, true);
  assert.equal(coffee.visible, true);
  const halfway = surface.position.y;
  assert.ok(halfway > coffee.position.y);
  assert.equal(water.visible, true);
  assert.ok(water.morphTargetInfluences[0] > fullTank);
  checkReset();
  assert.equal(drips[0].stop.mock.callCount(), 1);
  t.mock.timers.tick(300000);
  assert.equal(notes.length, 0);

  element('start-btn').click();
  await finishAudio();
  t.mock.timers.tick(371000);
  assert.equal(element('timer').textContent, '00:00');
  assert.equal(element('start-label').textContent, 'Brew again');
  assert.ok(surface.position.y > halfway);
  assert.equal(water.visible, false);
  assert.equal(notes.length, 3);
  checkReset();
  for (const note of notes) assert.deepEqual(note.stop.mock.calls.at(-1).arguments, []);
});
