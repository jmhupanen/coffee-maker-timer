import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading, tick } from './scene.js';

test('the recording crossfades in with the stream at every timer speed', async t => {
  const { element, heaters, drips, finishAudio } = await launch(t);
  const { stream } = finishLoading();
  for (const button of document.querySelectorAll('.speed-btn')) {
    button.click();
    const speed = Number(button.dataset.speed);
    const previous = drips.length;
    element('start-btn').click();
    await finishAudio();
    const start = Date.now();
    t.mock.timers.tick(Math.ceil(16000 / speed) - 1);
    tick();
    assert.equal(heaters.length, previous);
    t.mock.timers.tick(1);
    tick();
    assert.equal(heaters.length, previous + 1);
    const heater = heaters.at(-1);
    assert.equal(heater.playbackRate.value, Math.min(speed, 2));
    assert.equal(heater.start.mock.calls[0].arguments[1], 3);
    t.mock.timers.tick(Math.ceil(38000 / speed) - (Date.now() - start) - 1);
    tick();
    assert.equal(heater.stop.mock.callCount(), 0);
    assert.equal(stream.visible, false);
    assert.equal(drips.length, previous);

    t.mock.timers.tick(1);
    tick();
    assert.equal(stream.visible, true);
    assert.equal(drips.length, previous + 1);
    const recording = drips.at(-1);
    assert.equal(recording.playbackRate.value, Math.min(speed, 2));
    const end = Date.now() / 1000 + 1;
    assert.deepEqual(recording.destination.gain.linearRampToValueAtTime.mock.calls[0].arguments, [0.28, end]);
    assert.deepEqual(heater.stop.mock.calls[0].arguments, [end]);
    tick();
    assert.equal(drips.length, previous + 1);
    element('reset-btn').click();
    assert.equal(recording.stop.mock.callCount(), 1);
  }
});
