import { legendBounds } from './geometry.js';

export const VIEWPORT = { x: 0, y: 0, w: 1200, h: 760 };

// 64 legends: points, lines, polygons plus mixed shapes straddling each viewport edge.
// Corners and edges deliberately contain partial legends to exercise the clip rules.
export function buildLegends(viewport = VIEWPORT) {
  const legends = [];
  const W = viewport.w;
  const H = viewport.h;
  let id = 0;

  // Regular interior grid: 6x7 = 42.
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 6; col++) {
      const cx = 150 + col * 175 + (row % 2) * 12;
      const cy = 90 + row * 88;
      legends.push(makeMixed(id++, cx, cy, 46 + ((id * 7) % 17)));
    }
  }

  // Edge and corner fixtures: 22 more, overlapping all four sides.
  const fixtures = [
    // top edge: half a circle, a polygon cut by the top, a line crossing out
    ['point', 90, -Math.round(22), 30],
    ['polygon', 300, -26, 40, 34],
    ['line', 520, -18, 46, 30],
    // bottom edge
    ['point', 1080, H + 14, 30],
    ['polygon', 900, H - 18, 40, 30],
    ['line', 700, H + 20, 46, 34],
    // left edge
    ['point', -12, 210, 28],
    ['polygon', -22, 400, 38, 44],
    ['line', -16, 610, 44, 30],
    // right edge
    ['point', W + 10, 300, 28],
    ['polygon', W + 16, 520, 36, 42],
    ['line', W - 22, 680, 44, 30],
    // four corners, each a different shape straddling both edges
    ['point', -8, -8, 26],
    ['line', W - 20, -12, 42, 28],
    ['polygon', W - 24, H + 22, 42, 32],
    ['point', -14, H - 10, 24],
    // fully outside: must never be hit or drawn
    ['point', -70, -70, 24],
    ['polygon', W + 90, H + 90, 30, 30],
    ['line', -90, H + 40, 40, 26],
    // deep-overlap trio used by the two-sheet test (same names on both sheets)
    ['point', 640, 380, 34],
    ['polygon', 660, 395, 36, 30],
    ['line', 620, 360, 42, 30],
  ];

  for (const f of fixtures) {
    legends.push(makeFixture(id++, f, W, H));
  }
  return legends;
}

function makeFixture(id, f, W, H) {
  const [kind, x, y, a, b] = f;
  if (kind === 'point') {
    return { id, name: `legend-${id}`, kind, point: { cx: x, cy: y, r: a } };
  }
  if (kind === 'line') {
    return {
      id,
      name: `legend-${id}`,
      kind,
      line: {
        points: [
          { x, y },
          { x: x + a, y: y + b },
          { x: x + a * 0.5, y: y - b * 0.6 },
        ],
        width: 8,
      },
    };
  }
  return {
    id,
    name: `legend-${id}`,
    kind,
    polygon: {
      points: [
        { x: x - a, y: y - b * 0.4 },
        { x: x + a * 0.7, y: y - b },
        { x: x + a, y: y + b * 0.5 },
        { x: x - a * 0.4, y: y + b },
      ],
    },
  };
}

function makeMixed(id, cx, cy, size) {
  const kind = id % 3 === 0 ? 'point' : id % 3 === 1 ? 'line' : 'polygon';
  if (kind === 'point') {
    return { id, name: `legend-${id}`, kind, point: { cx, cy, r: size * 0.6 } };
  }
  if (kind === 'line') {
    return {
      id,
      name: `legend-${id}`,
      kind,
      line: {
        points: [
          { x: cx - size, y: cy + size * 0.35 },
          { x: cx + size, y: cy - size * 0.35 },
          { x: cx + size * 0.2, y: cy + size * 0.75 },
        ],
        width: 7,
      },
    };
  }
  return {
    id,
    name: `legend-${id}`,
    kind,
    polygon: {
      points: [
        { x: cx - size, y: cy - size * 0.2 },
        { x: cx - size * 0.2, y: cy - size * 0.85 },
        { x: cx + size, y: cy - size * 0.35 },
        { x: cx + size * 0.6, y: cy + size * 0.85 },
        { x: cx - size * 0.5, y: cy + size * 0.7 },
      ],
    },
  };
}

export function shiftedLegends(legends, dx, dy) {
  return legends.map((legend) => {
    if (legend.kind === 'point') {
      return {
        ...legend,
        point: { ...legend.point, cx: legend.point.cx + dx, cy: legend.point.cy + dy },
      };
    }
    const src = legend.kind === 'line' ? legend.line : legend.polygon;
    const points = src.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
    return { ...legend, [legend.kind]: { ...src, points } };
  });
}

export function boundsOfAll(legends) {
  return legends.map((legend) => ({ id: legend.id, bbox: legendBounds(legend) }));
}
