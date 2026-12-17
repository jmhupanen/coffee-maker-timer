import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading } from './scene.js';

test('coffee matches drained water volume and spreads across the fixed floor', async t => {
  await launch(t);
  const { coffee, surface, water } = finishLoading();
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

  for (let cups = 1; cups <= 10; cups++) {
    updateFill({ cups, fill: 0 });
    const initial = volume(water, 'z');
    for (const fill of [0.0005, 0.01, 0.25, 0.5, 0.9, 1]) {
      updateFill({ cups, fill });
      const drained = initial - volume(water, 'z');
      const brewed = volume(coffee, 'y');
      assert.ok(Math.abs(brewed - drained) < initial * 1e-6,
        `${cups} cups at ${fill}: brewed ${brewed}, drained ${drained}`);
    }
  }

  const first = measure(0.0005);
  assert.ok(coffee.visible && surface.visible);
  const spreading = measure(0.005);
  const shallow = measure(0.05);
  assert.ok(first.foot > 0 && first.foot < shallow.foot / 2);
  assert.ok(first.foot < spreading.foot && spreading.foot < shallow.foot);
  assert.ok(first.rim < spreading.rim && spreading.rim < shallow.rim);
  const full = measure(1);
  assert.ok(shallow.foot > 0 && shallow.foot < shallow.rim);
  assert.equal(shallow.foot, full.foot);
  assert.ok(shallow.rim < full.rim);
  assert.deepEqual(measure(0.05), shallow);
  assert.deepEqual(measure(0.0005), first);
});

// Sum signed tetrahedra from the actual morphed triangles. Putting the
// origin on the liquid line gives the omitted flat cap zero volume.
function volume(mesh, axis) {
  if (!mesh.visible) return 0;
  mesh.updateWorldMatrix(true, false);
  const { index, attributes } = mesh.geometry;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let top = 0, sum = 0;
  for (let i = 0; i < attributes.position.count; i++) {
    mesh.getVertexPosition(i, a);
    top = Math.max(top, a[axis]);
  }
  for (let i = 0; i < index.count; i += 3) {
    mesh.getVertexPosition(index.getX(i), a);
    mesh.getVertexPosition(index.getX(i + 1), b);
    mesh.getVertexPosition(index.getX(i + 2), c);
    a[axis] -= top;
    b[axis] -= top;
    c[axis] -= top;
    sum += a.dot(b.cross(c));
  }
  return Math.abs(sum * mesh.matrixWorld.determinant()) / 6;
}
