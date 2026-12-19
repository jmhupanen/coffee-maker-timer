import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from './app.js';
import { finishLoading, tick } from './scene.js';

test('pipe fills over the last ten seconds of heating and bubbles only while pumping', async t => {
  const { element } = await launch(t);
  const { pipe, stream } = finishLoading();
  const [column, air] = pipe.children;
  const toggle = () => element('start-btn').click();
  const step = ms => {
    t.mock.timers.tick(ms);
    return tick();
  };
  assert.ok(!pipe.visible);
  toggle();
  step(23000);
  assert.ok(!pipe.visible);
  step(2500);
  assert.ok(pipe.visible && !air.visible && !stream.visible);
  assert.equal(column.scale.y, 25);
  toggle();
  step(5000);
  assert.equal(column.scale.y, 25);
  toggle();
  step(2500);
  assert.equal(column.scale.y, 50);
  assert.equal(column.position.y, 25);
  step(4999);
  assert.ok(column.scale.y > 99 && column.scale.y < 100 && !air.visible);
  step(1);
  assert.ok(pipe.visible && air.visible && !stream.visible);
  const start = column.scale.y;
  assert.equal(start, 100);
  const firstY = air.instanceMatrix.array[13];
  assert.ok(start > 0 && air.instanceMatrix.array[0] > 0);
  step(300);
  assert.equal(column.scale.y, start);
  // 189 mm/s with up to 2 mm of pulsation.
  assert.ok(Math.abs(air.instanceMatrix.array[13] - firstY - 189 * 0.3) <= 2);
  assert.equal(column.position.y, column.scale.y / 2);

  toggle();
  const frozen = air.instanceMatrix.array.slice();
  step(5000);
  assert.deepEqual(air.instanceMatrix.array, frozen);
  toggle();
  document.querySelector('[data-speed="5"]').click();
  step(200);
  assert.equal(column.scale.y, 100);
  assert.ok(!stream.visible);
  assert.notDeepEqual(air.instanceMatrix.array, frozen);
  const radius = column.geometry.parameters.radiusTop;
  const lengths = [], spacings = [];
  for (let frame = 0; frame < 100; frame++) {
    step(10);
    const spans = [];
    const centers = [];
    for (let i = 0; i < air.count; i++) {
      const m = air.instanceMatrix.array.subarray(i * 16);
      assert.equal(m[0], m[10]);
      assert.ok(Math.hypot(m[12], m[14]) + m[0] <= radius + 1e-5);
      assert.ok(m[13] >= m[5] && m[13] + m[5] <= column.scale.y + 1e-5);
      if (m[0] === 0) continue;
      spans.push([m[13] - m[5], m[13] + m[5]]);
      if (m[0] >= radius - 1e-5) {
        assert.ok(m[5] >= 9);
        lengths.push(2 * m[5]);
        centers.push(m[13]);
      }
    }
    spans.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < spans.length; i++) assert.ok(spans[i - 1][1] < spans[i][0]);
    assert.ok(centers.length >= 2 && centers.length < spans.length);
    centers.sort((a, b) => a - b);
    for (let i = 1; i < centers.length; i++) spacings.push(centers[i] - centers[i - 1]);
  }
  assert.ok(Math.max(...lengths) - Math.min(...lengths) > 8);
  assert.ok(Math.max(...spacings) - Math.min(...spacings) > 12);
  element('reset-btn').click();
  assert.ok(!pipe.visible);

  for (let i = 0; i < 5; i++) element('cup-dec').click();
  for (let cups = 1; cups <= 10; cups++) {
    if (cups > 1) element('cup-inc').click();
    toggle();
    step(5600);
    assert.ok(pipe.visible && !air.visible && column.scale.y === 50);
    const state = step(1000);
    assert.equal(state.cups, cups);
    assert.ok(pipe.visible && column.scale.y === start);
    step((state.remaining - 69) * 200);
    assert.ok(!pipe.visible && stream.visible);
    element('reset-btn').click();
  }
});
