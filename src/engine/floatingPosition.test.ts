import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampFloatingPosition,
  computeAnchoredPanelPosition,
  computeCollapsedLauncherPosition,
  computeDraggedPosition,
  getDefaultFloatingPosition,
  hasExceededDragThreshold,
  parseStoredPosition,
} from './floatingPosition';

test('getDefaultFloatingPosition docks element to bottom-right with margin and centers on narrow mobile screens', () => {
  const pos = getDefaultFloatingPosition(
    { width: 1440, height: 900 },
    { width: 400, height: 560 },
    20,
  );
  assert.deepEqual(pos, { x: 1020, y: 320 });

  const mobilePos = getDefaultFloatingPosition(
    { width: 390, height: 844 },
    { width: 366, height: 560 },
    20,
  );
  assert.deepEqual(mobilePos, { x: 12, y: 264 });
});

test('clampFloatingPosition prevents negative or off-screen overflow', () => {
  const viewport = { width: 1440, height: 900 };
  const panel = { width: 400, height: 560 };

  assert.deepEqual(
    clampFloatingPosition({ x: -120, y: -50 }, viewport, panel, 12),
    { x: 12, y: 12 },
  );
  assert.deepEqual(
    clampFloatingPosition({ x: 1400, y: 800 }, viewport, panel, 12),
    { x: 1028, y: 328 },
  );

  // Mobile viewport narrower than panel + margin still clamps cleanly to left margin
  assert.deepEqual(
    clampFloatingPosition({ x: 500, y: 500 }, { width: 390, height: 844 }, { width: 366, height: 520 }, 12),
    { x: 12, y: 312 },
  );
});

test('computeDraggedPosition and hasExceededDragThreshold behave accurately', () => {
  assert.equal(hasExceededDragThreshold({ x: 100, y: 100 }, { x: 103, y: 102 }), false);
  assert.equal(hasExceededDragThreshold({ x: 100, y: 100 }, { x: 106, y: 100 }), true);
  assert.equal(hasExceededDragThreshold({ x: 100, y: 100 }, { x: 105, y: 105 }), true);

  const moved = computeDraggedPosition(
    { x: 1020, y: 320 },
    { x: 1100, y: 340 },
    { x: 700, y: 200 },
    { width: 1440, height: 900 },
    { width: 400, height: 560 },
    12,
  );
  assert.deepEqual(moved, { x: 620, y: 180 });
});

test('computeAnchoredPanelPosition and computeCollapsedLauncherPosition keep widget cohesive', () => {
  const viewport = { width: 1440, height: 900 };
  const launcher = { width: 136, height: 44 };
  const panel = { width: 400, height: 560 };

  // Launcher dragged to top-left opens panel anchored at top-left
  const leftPanel = computeAnchoredPanelPosition(
    { x: 40, y: 80 },
    launcher,
    panel,
    viewport,
    12,
  );
  assert.deepEqual(leftPanel, { x: 40, y: 80 });

  // Collapsing that panel keeps the launcher at top-left
  const leftLauncher = computeCollapsedLauncherPosition(
    leftPanel,
    panel,
    launcher,
    viewport,
    12,
  );
  assert.deepEqual(leftLauncher, { x: 40, y: 80 });

  // Launcher at bottom-right opens panel aligned to bottom-right
  const rightPanel = computeAnchoredPanelPosition(
    { x: 1284, y: 836 },
    launcher,
    panel,
    viewport,
    12,
  );
  assert.deepEqual(rightPanel, { x: 1020, y: 320 });
});

test('parseStoredPosition rejects malformed data and parses valid coordinates', () => {
  assert.equal(parseStoredPosition(null), null);
  assert.equal(parseStoredPosition('not-json'), null);
  assert.equal(parseStoredPosition('{"x":"bad","y":10}'), null);
  assert.equal(parseStoredPosition('{"x":null,"y":10}'), null);
  assert.deepEqual(parseStoredPosition('{"x":245.7,"y":119.2}'), { x: 246, y: 119 });
});
