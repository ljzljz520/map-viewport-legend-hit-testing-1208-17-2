// Independent oracle for hit tests. Deliberately does NOT import the production
// geometry: it rasterizes each legend into a boolean mask over the viewport and
// reads pixels. Slow, per-pixel, and structurally different from the indexed path.

export function rasterizeLegend(legend, viewport) {
  const { w, h } = viewport;
  const mask = new Uint8Array(w * h);
  if (legend.kind === 'point') {
    const { cx, cy, r } = legend.point;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(w - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(h - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (dx * dx + dy * dy <= r * r) mask[y * w + x] = 1;
      }
    }
    return mask;
  }
  if (legend.kind === 'line') {
    const { points, width } = legend.line;
    const half = width / 2;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        for (let i = 0; i < points.length - 1; i++) {
          if (segDist(px, py, points[i], points[i + 1]) <= half) {
            mask[y * w + x] = 1;
            break;
          }
        }
      }
    }
    return mask;
  }
  const pts = legend.polygon.points;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const x0 = Math.max(0, Math.floor(minX));
  const x1 = Math.min(w - 1, Math.ceil(maxX));
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(h - 1, Math.ceil(maxY));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (pointInPoly(pts, x + 0.5, y + 0.5)) mask[y * w + x] = 1;
    }
  }
  return mask;
}

function segDist(px, py, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((px - a.x) * dx + (py - a.y) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

function pointInPoly(pts, x, y) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

// Ground-truth answer: topmost layer, highest id, that owns at least one
// rasterized pixel at the query point. Layering and tie-breaks are explicit.
export function oracleHit(layers, viewport, x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= viewport.w || iy >= viewport.h) return null;
  for (const layer of layers) {
    let best = null;
    for (const { legend, mask } of layer) {
      if (mask[iy * viewport.w + ix] === 1) {
        if (best === null || legend.id > best.id) best = legend;
      }
    }
    if (best) return { layer: layer.key, legend: best };
  }
  return null;
}
