import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading } from './scene.js';

test('liquids follow the tank, freeze on pause and settle before completion', async t => {
  await launch(t);
  const { water, surface, bubbles, stream, drops } = finishLoading();
  const { updateFill, animate, resetAnimation } = await import('../animation.js');
  const [waterline] = water.children;
  for (const cups of [1, 6, 10]) {
    updateFill({ cups, fill: 0.4 });
    assert.equal(waterline.morphTargetInfluences[0], water.morphTargetInfluences[0]);
    const rim = waterline.geometry.attributes.position;
    const empty = waterline.geometry.morphAttributes.position[0];
    for (let i = 0; i < rim.count; i++) {
      assert.ok(Math.hypot(rim.getX(i), rim.getY(i) - 2.1) >= 15.499);
      assert.equal(empty.getZ(i), 0);
    }
  }

  function frame(phase, remaining, paused = false) {
    t.mock.timers.tick(50);
    animate({ phase, remaining, paused });
  }
  const { normal, position } = surface.geometry.attributes;
  frame('brewing', 10);
  const initial = normal.array.slice();
  frame('brewing', 9);
  assert.notDeepEqual(normal.array, initial);
  const reference = surface.geometry.clone();
  reference.computeVertexNormals();
  assert.deepEqual(normal.array, reference.attributes.normal.array);
  assert.ok(stream.visible && bubbles.visible && !drops.visible);
  frame('brewing', 9, true);
  const frozen = position.array.slice();
  const foam = bubbles.instanceMatrix.array.slice();
  t.mock.timers.tick(4000);
  frame('brewing', 9, true);
  assert.deepEqual(position.array, frozen);
  assert.deepEqual(bubbles.instanceMatrix.array, foam);

  frame('finishing', 0.8);
  assert.ok(!stream.visible && drops.visible);
  frame('done', 0);
  assert.ok(!stream.visible && !drops.visible && !bubbles.visible);
  const settled = position.array.slice();
  frame('done', 0);
  assert.deepEqual(position.array, settled);
  assert.notDeepEqual(settled, frozen);
  frame('brewing', 15);
  resetAnimation();
  assert.ok(!stream.visible && !drops.visible && !bubbles.visible);
});
