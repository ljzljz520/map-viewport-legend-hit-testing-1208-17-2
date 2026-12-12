// Pure geometry. No DOM, no canvas: every visibility and hit decision goes through here.

export function rectContainsPoint(r, x, y) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function rectsIntersect(a, b) {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

export function circleIntersectsRect(cx, cy, r, rect) {
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy <= r * r;
}

export function pointInPolygon(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x;
    const yi = points[i].y;
    const xj = points[j].x;
    const yj = points[j].y;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = 0;
  if (len2 > 0) t = ((px - ax) * dx + (py - ay) * dy) / len2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const qx = ax + t * dx;
  const qy = ay + t * dy;
  return Math.hypot(px - qx, py - qy);
}

// Liang-Barsky. Returns [p0, p1] of the visible portion, or null when fully outside.
export function clipSegmentToRect(a, b, rect) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [
    a.x - rect.x,
    rect.x + rect.w - a.x,
    a.y - rect.y,
    rect.y + rect.h - a.y,
  ];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return null;
      continue;
    }
    const t = q[i] / p[i];
    if (p[i] < 0) {
      if (t > t1) return null;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return null;
      if (t < t1) t1 = t;
    }
  }
  return [
    { x: a.x + t0 * dx, y: a.y + t0 * dy },
    { x: a.x + t1 * dx, y: a.y + t1 * dy },
  ];
}

function interpX(a, b, x) {
  const t = (x - a.x) / (b.x - a.x);
  return { x, y: a.y + t * (b.y - a.y) };
}

function interpY(a, b, y) {
  const t = (y - a.y) / (b.y - a.y);
  return { x: a.x + t * (b.x - a.x), y };
}

function clipHalfPlane(points, inside, intersect) {
  if (points.length === 0) return points;
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const cur = points[i];
    const prev = points[(i + points.length - 1) % points.length];
    const curIn = inside(cur);
    const prevIn = inside(prev);
    if (curIn) {
      if (!prevIn) out.push(intersect(prev, cur));
      out.push(cur);
    } else if (prevIn) {
      out.push(intersect(prev, cur));
    }
  }
  return out;
}

// Sutherland-Hodgman against the four viewport half-planes. This is the visible slice.
export function clipPolygonToRect(points, rect) {
  let pts = points;
  const planes = [
    [(p) => p.x >= rect.x, (a, b) => interpX(a, b, rect.x)],
    [(p) => p.x <= rect.x + rect.w, (a, b) => interpX(a, b, rect.x + rect.w)],
    [(p) => p.y >= rect.y, (a, b) => interpY(a, b, rect.y)],
    [(p) => p.y <= rect.y + rect.h, (a, b) => interpY(a, b, rect.y + rect.h)],
  ];
  for (const [inside, intersect] of planes) {
    pts = clipHalfPlane(pts, inside, intersect);
    if (pts.length === 0) break;
  }
  return pts;
}

export function polygonArea(points) {
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    area += points[j].x * points[i].y - points[i].x * points[j].y;
  }
  return Math.abs(area) / 2;
}

export function polygonCentroid(points) {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}

export function legendBounds(legend) {
  if (legend.kind === 'point') {
    const { cx, cy, r } = legend.point;
    return { x: cx - r, y: cy - r, w: r * 2, h: r * 2 };
  }
  if (legend.kind === 'line') {
    const pad = legend.line.width / 2;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of legend.line.points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of legend.polygon.points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

// Compute the on-screen slice of a legend for a viewport. The result is the complete
// description of what is actually exposed; both drawing and hit testing consume it.
export function clipLegend(legend, viewport) {
  if (legend.kind === 'point') {
    const { cx, cy, r } = legend.point;
    const visible = circleIntersectsRect(cx, cy, r, viewport);
    return { kind: 'point', visible, cx, cy, r, bounds: viewport };
  }
  if (legend.kind === 'line') {
    const segments = [];
    const pts = legend.line.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const seg = clipSegmentToRect(pts[i], pts[i + 1], viewport);
      if (seg) segments.push(seg);
    }
    return {
      kind: 'line',
      visible: segments.length > 0,
      segments,
      width: legend.line.width,
      bounds: viewport,
    };
  }
  const ring = clipPolygonToRect(legend.polygon.points, viewport);
  const visible = ring.length >= 3 && polygonArea(ring) > 1e-9;
  return { kind: 'polygon', visible, ring, area: visible ? polygonArea(ring) : 0, bounds: viewport };
}

// Exact pointer test against the *clipped* slice. Points outside the viewport can
// never hit, even when they fall inside the original, unclipped symbol.
export function sliceHitTest(legend, slice, x, y) {
  if (!slice.visible) return false;
  if (!rectContainsPoint(slice.bounds, x, y)) return false;
  if (legend.kind === 'point') {
    const dx = x - slice.cx;
    const dy = y - slice.cy;
    return dx * dx + dy * dy <= slice.r * slice.r;
  }
  if (legend.kind === 'line') {
    const half = slice.width / 2;
    for (const [a, b] of slice.segments) {
      if (distanceToSegment(x, y, a.x, a.y, b.x, b.y) <= half) return true;
    }
    return false;
  }
  return pointInPolygon(slice.ring, x, y);
}
