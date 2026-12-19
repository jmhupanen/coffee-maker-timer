import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading, tick } from './scene.js';

test('full screen preserves the running, paused and completed brew', async t => {
  const { element, finishAudio } = await launch(t);
  finishLoading();
  const main = element('site-main');
  const button = element('fullscreen-btn');
  const brew = element('start-btn');
  function check(active) {
    assert.equal(main.classList.contains('fullscreen'), active);
    assert.equal(button.getAttribute('aria-label'), active ? 'Exit full screen' : 'Enter full screen');
  }

  // No native API in JSDOM.
  button.click();
  check(true);
  brew.click();
  await finishAudio();
  t.mock.timers.tick(10000);
  tick();
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  check(false);
  assert.equal(element('timer').textContent, '04:54');
  assert.equal(element('start-label').textContent, 'Pause');

  function change(target) {
    document.fullscreenElement = target;
    document.dispatchEvent(new window.Event('fullscreenchange'));
  }
  main.requestFullscreen = async () => change(main);
  document.exitFullscreen = async () => change(null);
  button.click();
  check(true);
  brew.click();
  change(null); // Browser-initiated exit.
  check(false);
  t.mock.timers.tick(5000);
  tick();
  assert.equal(element('timer').textContent, '04:54');
  assert.equal(element('start-label').textContent, 'Resume');

  button.click();
  check(true);
  brew.click();
  t.mock.timers.tick(300000);
  tick();
  assert.equal(element('done-overlay').classList.contains('hidden'), false);
  check(true);
  brew.click();
  assert.equal(element('start-label').textContent, 'Pause');
  button.click();
  check(false);
  assert.equal(document.fullscreenElement, null);

  main.requestFullscreen = async () => { throw new Error('Denied'); };
  button.click();
  await Promise.resolve();
  check(true);
  button.click();
  check(false);
});
