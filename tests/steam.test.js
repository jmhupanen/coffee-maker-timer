import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading } from './scene.js';

test('steam builds gradually, pauses, clears and restarts', async t => {
  await launch(t);
  const { steam } = finishLoading();
  const { animate, resetAnimation } = await import('../animation.js');
  function frame(phase, elapsed, paused = false) {
    t.mock.timers.tick(50);
    animate({ phase, elapsed, paused });
  }
  const { offset, appearance } = steam.geometry.attributes;
  for (const speed of [1, 2, 5, 10, 30]) {
    animate({ phase: 'brewing', elapsed: 40, speed });
    const height = offset.getY(0);
    t.mock.timers.tick(50);
    animate({ phase: 'brewing', elapsed: 40, speed });
    const rise = (offset.getY(0) - height) / (0.05 * Math.min(speed, 5));
    assert.ok(rise >= 1 / 2.8 - 1e-5 && rise <= 1.3 / 2.2 + 1e-5);
  }
  resetAnimation();
  const visible = () => steam.visible
    ? Array.from({ length: steam.geometry.instanceCount }, (_, i) => appearance.getW(i)).filter(a => a > 0)
    : [];
  frame('heating', 32);
  assert.equal(visible().length, 0);
  frame('brewing', 34.999);
  assert.ok(!steam.visible);
  frame('brewing', 35);
  assert.ok(visible().length > 0 && visible().length < 30);
  for (let i = 0; i < 80; i++) frame('brewing', 40);
  assert.equal(visible().length, 30);
  assert.equal(steam.geometry.instanceCount, 30);
  assert.ok(new Set(visible()).size > 1);
  assert.notEqual(appearance.getX(0), appearance.getX(1));

  frame('brewing', 40, true);
  const positions = () => offset.array.slice();
  const frozen = positions();
  t.mock.timers.tick(5000);
  frame('brewing', 40, true);
  assert.deepEqual(positions(), frozen);
  frame('brewing', 40);
  frame('finishing', 225);
  assert.notDeepEqual(positions(), frozen);
  frame('done', 228);
  assert.equal(visible().length, 0);
  resetAnimation();
  frame('brewing', 40);
  frame('brewing', 40);
  assert.ok(visible().length > 0 && visible().length < 30);
  resetAnimation();
  assert.equal(visible().length, 0);
});
