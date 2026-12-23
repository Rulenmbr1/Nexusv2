import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_STICKY_HEIGHT,
  DEFAULT_STICKY_WIDTH,
  MIN_STICKY_HEIGHT,
  MIN_STICKY_WIDTH,
  clampBoundsToDisplays,
  clampTransparency,
  transparencyToOpacity,
} from './stickyWindows';

test('Transparency clamps strictly to 45%..100% and converts to opacity 0.45..1.0', () => {
  assert.equal(clampTransparency(10), 45);
  assert.equal(clampTransparency(45), 45);
  assert.equal(clampTransparency(85.4), 85);
  assert.equal(clampTransparency(150), 100);
  assert.equal(clampTransparency(Number.NaN), 100);
  assert.equal(transparencyToOpacity(70), 0.7);
});

test('clampBoundsToDisplays preserves valid multi-monitor coordinates including negative left-monitor coords', () => {
  const displays = [
    { x: 0, y: 0, width: 1920, height: 1040 },
    { x: -1920, y: 0, width: 1920, height: 1040 },
  ];

  const onLeftMonitor = clampBoundsToDisplays(
    { x: -1200, y: 120, width: 420, height: 460 },
    displays
  );
  assert.deepEqual(onLeftMonitor, { x: -1200, y: 120, width: 420, height: 460 });
});

test('clampBoundsToDisplays recovers windows from disconnected monitors onto primary display safely', () => {
  const displays = [{ x: 0, y: 0, width: 1920, height: 1040 }];

  const unpluggedMonitorBounds = clampBoundsToDisplays(
    { x: 2500, y: 150, width: 400, height: 420 },
    displays
  );

  assert.ok(unpluggedMonitorBounds.x >= 0);
  assert.ok(unpluggedMonitorBounds.x + unpluggedMonitorBounds.width <= 1920);
  assert.ok(unpluggedMonitorBounds.y >= 0);
  assert.ok(unpluggedMonitorBounds.y + unpluggedMonitorBounds.height <= 1040);
});

test('clampBoundsToDisplays enforces minimum sticky dimensions and default staggering when x/y omitted', () => {
  const displays = [{ x: 0, y: 0, width: 1280, height: 720 }];

  const tiny = clampBoundsToDisplays({ x: 50, y: 50, width: 50, height: 40 }, displays);
  assert.equal(tiny.width, MIN_STICKY_WIDTH);
  assert.equal(tiny.height, MIN_STICKY_HEIGHT);

  const first = clampBoundsToDisplays({}, displays, 0);
  const second = clampBoundsToDisplays({}, displays, 1);
  assert.equal(first.width, DEFAULT_STICKY_WIDTH);
  assert.equal(first.height, DEFAULT_STICKY_HEIGHT);
  assert.ok(second.x > first.x);
  assert.ok(second.y > first.y);
});
