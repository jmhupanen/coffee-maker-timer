import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading } from './scene.js';

test('liquids follow the tank, freeze on pause and settle before completion', async t => {
  await launch(t);
  const { water, surface, bubbles, stream, drops } = finishLoading();
  const { updateFill, animate, resetAnimation } = await import('../animation.js');
  const [waterline] = water.children;
  assert.ok(water.material.transmission > 0 && waterline.material.transmission > 0);
  assert.equal(water.material.envMap, surface.material.envMap);
  for (const cups of [1, 6, 10]) {
    updateFill({ cups, tankCups: cups * 0.6, fill: 0.4 });
    assert.equal(waterline.morphTargetInfluences[0], water.morphTargetInfluences[0]);
    const rim = waterline.geometry.attributes.position;
    const fullDepth = Math.max(...Array.from({ length: rim.count }, (_, i) => rim.getZ(i)));
    const depth = fullDepth * (1 - waterline.morphTargetInfluences[0]);
    assert.ok(Math.abs(waterline.material.thickness - depth) < 1e-5);
    const empty = waterline.geometry.morphAttributes.position[0];
    for (let i = 0; i < rim.count; i++) {
      assert.ok(Math.hypot(rim.getX(i), rim.getY(i) - 2.1) >= 15.499);
      assert.equal(empty.getZ(i), 0);
    }
  }

  function frame(phase, remaining, paused = false) {
    t.mock.timers.tick(50);
    animate({ phase, remaining, flow: phase === 'brewing' ? 1 : remaining / 69, paused });
  }
  for (const fill of [0, 0.01, 0.4, 1]) {
    updateFill({ cups: 10, tankCups: 0, fill });
    frame('brewing', 90);
    const halfLength = stream.geometry.parameters.height * stream.scale.y / 2;
    const level = fill ? surface.position.y + surface.geometry.attributes.position.getY(0) * surface.scale.y : -0.5;
    assert.ok(Math.abs(stream.position.y + halfLength - 1.1) < 1e-6);
    assert.ok(Math.abs(stream.position.y - halfLength - level) < 1e-6);
    const { radialSegments, heightSegments } = stream.geometry.parameters;
    const vertices = stream.geometry.attributes.position;
    for (let row = 0; row <= heightSegments; row++) {
      const i = row * (radialSegments + 1);
      const z = stream.position.z + (vertices.getZ(i) + vertices.getZ(i + radialSegments / 2)) / 2;
      const y = stream.position.y + vertices.getY(i) * stream.scale.y;
      assert.ok(Math.abs(z + 0.14 * Math.max(0, y - 0.9)) < 1e-6);
    }
  }
  const { normal, position } = surface.geometry.attributes;
  frame('brewing', 90);
  const initial = normal.array.slice();
  frame('brewing', 89);
  assert.notDeepEqual(normal.array, initial);
  const reference = surface.geometry.clone();
  reference.computeVertexNormals();
  assert.deepEqual(normal.array, reference.attributes.normal.array);
  assert.ok(stream.visible && bubbles.visible && !drops.visible);
  frame('brewing', 89, true);
  const frozen = position.array.slice();
  const foam = bubbles.instanceMatrix.array.slice();
  t.mock.timers.tick(4000);
  frame('brewing', 89, true);
  assert.deepEqual(position.array, frozen);
  assert.deepEqual(bubbles.instanceMatrix.array, foam);

  frame('finishing', 0.8);
  assert.ok(!stream.visible && drops.visible);
  let closestDrop = Infinity;
  for (let step = 0; step < 40; step++) {
    t.mock.timers.tick(5);
    animate({ phase: 'finishing', remaining: 0.8, flow: 0.8 / 69 });
    const level = surface.position.y + position.getY(0) * surface.scale.y;
    for (let i = 0; i < drops.count; i++) {
      const matrix = drops.instanceMatrix.array;
      const y = drops.position.y + matrix[i * 16 + 13];
      const z = drops.position.z + matrix[i * 16 + 14];
      assert.ok(Math.abs(z + 0.14 * Math.max(0, y - 0.9)) < 1e-6);
      const bottom = y - matrix[i * 16 + 5];
      closestDrop = Math.min(closestDrop, bottom - level);
    }
  }
  assert.ok(closestDrop <= 0, 'a finishing drop touches the coffee');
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
