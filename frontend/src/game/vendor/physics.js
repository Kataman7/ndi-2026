// Role: gravity, velocity, AABB collisions (T-13)

// T-13: small AABB collision engine; axes are resolved separately.
// Clean collision helpers for the runner.
export function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
    a.y < b.y + b.height && a.y + a.height > b.y;
}

export function getShrunkHitbox(rect, inset = 0.12) {
  const ix = rect.width * inset;
  const iy = rect.height * inset;
  return { x: rect.x + ix, y: rect.y + iy, width: rect.width - ix * 2, height: rect.height - iy * 2 };
}

// Swept axis-aligned collision: first X/Y entry time from 0 to 1.
export function sweptAabb(previous, current, rect) {
  const dx = current.x - previous.x;
  const dy = current.y - previous.y;
  let xEntry = -Infinity;
  let xExit = Infinity;
  let yEntry = -Infinity;
  let yExit = Infinity;

  if (dx === 0) {
    if (current.x + current.width <= rect.x || current.x >= rect.x + rect.width) return null;
  } else {
    const tx1 = (rect.x - (previous.x + previous.width)) / dx;
    const tx2 = (rect.x + rect.width - previous.x) / dx;
    xEntry = Math.min(tx1, tx2);
    xExit = Math.max(tx1, tx2);
  }

  if (dy === 0) {
    if (current.y + current.height <= rect.y || current.y >= rect.y + rect.height) return null;
  } else {
    const ty1 = (rect.y - (previous.y + previous.height)) / dy;
    const ty2 = (rect.y + rect.height - previous.y) / dy;
    yEntry = Math.min(ty1, ty2);
    yExit = Math.max(ty1, ty2);
  }

  const entry = Math.max(xEntry, yEntry);
  const exit = Math.min(xExit, yExit);
  if (entry > exit || exit < 0 || entry > 1) return null;
  return { time: Math.max(0, entry), normalX: dx !== 0 && xEntry > yEntry ? Math.sign(dx) : 0, normalY: dy !== 0 && yEntry > xEntry ? Math.sign(dy) : 0 };
}

export function circleIntersectsAabb(circle, rect) {
  const closestX = Math.max(rect.x, Math.min(circle.x, rect.x + rect.width));
  const closestY = Math.max(rect.y, Math.min(circle.y, rect.y + rect.height));
  const dx = circle.x - closestX;
  const dy = circle.y - closestY;
  return dx * dx + dy * dy <= circle.radius * circle.radius;
}

export function pointInRect(point, rect) {
  return point.x >= rect.x && point.x <= rect.x + rect.width &&
    point.y >= rect.y && point.y <= rect.y + rect.height;
}
