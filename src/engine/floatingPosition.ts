export interface FloatingPoint {
  x: number;
  y: number;
}

export interface FloatingSize {
  width: number;
  height: number;
}

export const DEFAULT_DOCK_MARGIN = 20;
export const VIEWPORT_CLAMP_MARGIN = 12;
export const DRAG_THRESHOLD_PX = 6;

/**
 * Computes the default bottom-right docked position for a floating element.
 */
export function getDefaultFloatingPosition(
  viewport: FloatingSize,
  element: FloatingSize,
  margin: number = DEFAULT_DOCK_MARGIN,
): FloatingPoint {
  const remainingX = viewport.width - element.width;
  const remainingY = viewport.height - element.height;
  const x =
    remainingX >= margin * 2
      ? remainingX - margin
      : Math.max(0, Math.floor(remainingX / 2));
  const y =
    remainingY >= margin * 2
      ? remainingY - margin
      : Math.max(0, Math.floor(remainingY / 2));
  return {
    x: Math.round(x),
    y: Math.round(y),
  };
}

/**
 * Clamps a floating element's top-left position strictly inside the viewport bounds.
 */
export function clampFloatingPosition(
  pos: FloatingPoint,
  viewport: FloatingSize,
  element: FloatingSize,
  margin: number = VIEWPORT_CLAMP_MARGIN,
): FloatingPoint {
  const maxX = Math.max(margin, viewport.width - element.width - margin);
  const maxY = Math.max(margin, viewport.height - element.height - margin);
  return {
    x: Math.round(Math.min(maxX, Math.max(margin, pos.x))),
    y: Math.round(Math.min(maxY, Math.max(margin, pos.y))),
  };
}

/**
 * Applies a pointer drag delta to a starting position and clamps it inside the viewport.
 */
export function computeDraggedPosition(
  startPos: FloatingPoint,
  startPointer: FloatingPoint,
  currentPointer: FloatingPoint,
  viewport: FloatingSize,
  element: FloatingSize,
  margin: number = VIEWPORT_CLAMP_MARGIN,
): FloatingPoint {
  const next: FloatingPoint = {
    x: startPos.x + (currentPointer.x - startPointer.x),
    y: startPos.y + (currentPointer.y - startPointer.y),
  };
  return clampFloatingPosition(next, viewport, element, margin);
}

/**
 * Returns true once the pointer has moved at least `threshold` pixels from pointerdown.
 */
export function hasExceededDragThreshold(
  startPointer: FloatingPoint,
  currentPointer: FloatingPoint,
  threshold: number = DRAG_THRESHOLD_PX,
): boolean {
  const dx = currentPointer.x - startPointer.x;
  const dy = currentPointer.y - startPointer.y;
  return Math.hypot(dx, dy) >= threshold;
}

/**
 * Anchors the expanded chat panel cleanly near the launcher's current position,
 * aligning right-to-right on the right half of the viewport and left-to-left on
 * the left half, while strictly clamping inside viewport bounds.
 */
export function computeAnchoredPanelPosition(
  launcherPos: FloatingPoint,
  launcherSize: FloatingSize,
  panelSize: FloatingSize,
  viewport: FloatingSize,
  margin: number = VIEWPORT_CLAMP_MARGIN,
): FloatingPoint {
  const launcherCenterX = launcherPos.x + launcherSize.width / 2;
  const launcherCenterY = launcherPos.y + launcherSize.height / 2;

  const isRightHalf = launcherCenterX >= viewport.width / 2;
  const isBottomHalf = launcherCenterY >= viewport.height / 2;

  const targetX = isRightHalf
    ? launcherPos.x + launcherSize.width - panelSize.width
    : launcherPos.x;
  const targetY = isBottomHalf
    ? launcherPos.y + launcherSize.height - panelSize.height
    : launcherPos.y;

  return clampFloatingPosition(
    { x: targetX, y: targetY },
    viewport,
    panelSize,
    margin,
  );
}

/**
 * Collapses an open chat panel back to a launcher anchored at the panel's
 * nearest horizontal/vertical corner so the widget minimizes in place.
 */
export function computeCollapsedLauncherPosition(
  panelPos: FloatingPoint,
  panelSize: FloatingSize,
  launcherSize: FloatingSize,
  viewport: FloatingSize,
  margin: number = VIEWPORT_CLAMP_MARGIN,
): FloatingPoint {
  const panelCenterX = panelPos.x + panelSize.width / 2;
  const panelCenterY = panelPos.y + panelSize.height / 2;

  const isRightHalf = panelCenterX >= viewport.width / 2;
  const isBottomHalf = panelCenterY >= viewport.height / 2;

  const targetX = isRightHalf
    ? panelPos.x + panelSize.width - launcherSize.width
    : panelPos.x;
  const targetY = isBottomHalf
    ? panelPos.y + panelSize.height - launcherSize.height
    : panelPos.y;

  return clampFloatingPosition(
    { x: targetX, y: targetY },
    viewport,
    launcherSize,
    margin,
  );
}

/**
 * Safely parses a stored `{ x, y }` position from localStorage.
 */
export function parseStoredPosition(raw: string | null): FloatingPoint | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    if (
      typeof obj.x === 'number' &&
      typeof obj.y === 'number' &&
      Number.isFinite(obj.x) &&
      Number.isFinite(obj.y)
    ) {
      return { x: Math.round(obj.x), y: Math.round(obj.y) };
    }
    return null;
  } catch {
    return null;
  }
}
