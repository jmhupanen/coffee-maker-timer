import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading, tick } from './scene.js';
import * as timer from '../timer.js';

test('coffee spreads across the base and continues filling after the tank empties', async t => {
  const { element, notes } = await launch(t);
  const { coffee, surface, water, stream, drops } = finishLoading();
  const { updateFill } = await import('../animation.js');
  const pos = coffee.geometry.attributes.position;

  function measure(fill) {
    updateFill({ cups: 6, tankCups: 0, fill });
    return dimensions();
  }

  function dimensions() {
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
    timer.reset();
    timer.changeCups(cups - timer.getState().cups);
    updateFill(timer.getState());
    const initial = volume(water, 'z');
    let previousVolume = 0;
    timer.start(0);
    const { totalTime } = timer.getState();
    const checkpoints = [33, 38, 40, 56, 83, 84, 85, totalTime - 69, totalTime - 10, totalTime];
    for (const seconds of checkpoints.sort((a, b) => a - b)) {
      const state = timer.advance(seconds * 1000);
      if (seconds === 84) assert.ok(Math.abs(state.fill * cups - 0.1) < 1e-9);
      updateFill(state);
      const drained = initial - volume(water, 'z');
      const brewed = volume(coffee, 'y');
      assert.ok(brewed >= previousVolume);
      previousVolume = brewed;
      assert.ok(brewed <= drained + initial * 1e-6);
      assert.ok(Math.abs(brewed - initial * state.fill) < initial * 1e-6);
    }
    assert.ok(Math.abs(previousVolume / initial - 0.88) < 1e-6);
  }

  const first = measure(0.0005);
  assert.ok(coffee.visible && surface.visible);
  assert.equal(coffee.material.transparent, true);
  const firstOpacity = coffee.material.opacity;
  assert.ok(firstOpacity > 0.93 && firstOpacity < 0.94);
  const firstColor = coffee.material.color.clone();
  const firstTint = surface.material.color.clone();
  const spreading = measure(0.005);
  const shallow = measure(0.05);
  const shallowOpacity = coffee.material.opacity;
  assert.ok(shallowOpacity > firstOpacity && shallowOpacity < 0.995);
  assert.ok(coffee.material.color.r < firstColor.r);
  assert.ok(surface.material.color.r < firstTint.r);
  updateFill({ cups: 3, tankCups: 0, fill: 0.1 });
  assert.equal(coffee.material.opacity, shallowOpacity);
  assert.ok(first.foot > 0 && first.foot < shallow.foot / 2);
  assert.ok(first.foot < spreading.foot && spreading.foot < shallow.foot);
  assert.ok(first.rim < spreading.rim && spreading.rim < shallow.rim);
  const full = measure(1);
  assert.ok(Math.abs(coffee.material.opacity - 0.995) < 1e-6);
  assert.equal(surface.material.color.getHex(), 0xffffff);
  assert.equal(surface.material.transparent, false);
  assert.equal(surface.material.opacity, 1);
  assert.ok(shallow.foot > 0 && shallow.foot < shallow.rim);
  assert.equal(shallow.foot, full.foot);
  assert.ok(shallow.rim < full.rim);
  assert.deepEqual(measure(0.05), shallow);
  updateFill({ cups: 6, tankCups: 6, fill: 0 });
  assert.equal(coffee.material.opacity, 0.93);
  assert.equal(coffee.material.color.getHex(), 0x381806);
  assert.deepEqual(measure(0.0005), first);
  assert.equal(coffee.material.opacity, firstOpacity);
  assert.ok(surface.material.color.equals(firstTint));

  timer.reset();
  timer.changeCups(6 - timer.getState().cups);
  element('cup-dec').click();
  assert.equal(element('timer').textContent, '04:30');
  assert.equal(element('brew-time-hint').textContent, 'Total brew time: 4m 30s');
  element('start-btn').click();
  function at(seconds) {
    t.mock.timers.tick(seconds * 1000 - Date.now());
    tick();
    return timer.getState();
  }
  assert.equal(at(33).tankCups, 5);
  assert.ok(at(37).tankCups < 5);
  assert.ok(!stream.visible && !coffee.visible);
  at(38);
  assert.ok(stream.visible && !coffee.visible);
  at(47);
  assert.ok(coffee.visible && dimensions().foot < full.foot);
  at(56);
  assert.ok(dimensions().foot < full.foot);
  assert.equal(at(67).tankCups, 4);
  at(83);
  assert.ok(dimensions().foot < full.foot);
  at(84);
  assert.equal(dimensions().foot, full.foot);
  assert.equal(at(128).tankCups, 2);
  assert.equal(at(201).tankCups, 0);
  assert.ok(!water.visible && stream.visible);
  assert.equal(element('phase-label').textContent, 'Finishing…');
  const level = surface.position.y;
  at(235);
  assert.ok(stream.visible && !drops.visible);
  at(259.999);
  assert.ok(stream.visible && !drops.visible);
  at(260);
  assert.ok(surface.position.y > level && !stream.visible && drops.visible);
  assert.equal(notes.length, 0);
  assert.equal(at(270).fill, 0.88);
  assert.ok(!drops.visible && !stream.visible);
  assert.equal(notes.length, 3);
  element('start-btn').click();
  assert.equal(element('timer').textContent, '04:30');
  assert.ok(water.visible && !coffee.visible && !stream.visible);
  assert.equal(at(540).phase, 'done');
  assert.equal(notes.length, 6);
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
