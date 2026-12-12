import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading } from './scene.js';

test('coffee widens through the foot while the floor stays fixed', async t => {
  await launch(t);
  const { coffee, surface } = finishLoading();
  const { updateFill } = await import('../animation.js');
  const pos = coffee.geometry.attributes.position;

  function measure(fill) {
    updateFill({ cups: 6, fill });
    let foot = 0, rim = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = coffee.position.y + pos.getY(i);
      const radius = Math.hypot(pos.getX(i), pos.getZ(i));
      assert.ok(y >= -0.5 && y <= surface.position.y + 1e-6);
      if (y === -0.5) foot = Math.max(foot, radius);
      if (Math.abs(y - surface.position.y) < 1e-6) rim = Math.max(rim, radius);
    }
    assert.ok(Math.abs(rim - surface.scale.x) < 1e-6);
    return { foot, rim };
  }

  const shallow = measure(0.05);
  const full = measure(1);
  assert.ok(shallow.foot > 0 && shallow.foot < shallow.rim);
  assert.equal(shallow.foot, full.foot);
  assert.ok(shallow.rim < full.rim);
  assert.deepEqual(measure(0.05), shallow);
});
