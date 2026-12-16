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
  for (const speed of [1, 2, 5, 10, 30]) {
    animate({ phase: 'brewing', elapsed: 40, speed });
    const wisp = steam[0].userData;
    const age = wisp.age;
    t.mock.timers.tick(50);
    animate({ phase: 'brewing', elapsed: 40, speed });
    assert.ok(Math.abs(wisp.age - age - 0.05 * Math.min(speed, 5)) < 1e-9);
  }
  resetAnimation();
  const visible = () => steam.filter(sp => sp.visible && sp.material.opacity > 0);
  frame('heating', 15);
  assert.equal(visible().length, 0);
  frame('heating', 16);
  assert.ok(visible().length > 0 && visible().length < steam.length);
  for (let i = 0; i < 80; i++) frame('brewing', 40);
  assert.equal(visible().length, steam.length);
  assert.equal(new Set(steam.map(sp => sp.material.map)).size, 1);

  frame('brewing', 40, true);
  const positions = () => steam.map(sp => sp.position.toArray());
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
  assert.ok(visible().length > 0 && visible().length < steam.length);
  resetAnimation();
  assert.equal(visible().length, 0);
});
