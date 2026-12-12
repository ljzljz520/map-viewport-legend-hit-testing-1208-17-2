import { clipLegend } from './geometry.js';

export function computeSlices(legends, viewport) {
  const slices = new Map();
  for (const legend of legends) slices.set(legend.id, clipLegend(legend, viewport));
  return slices;
}

function tracePolygon(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
}

export function drawScene(ctx, layers, viewport, options = {}) {
  const { highlightedIds = new Set(), showGrid = true } = options;
  ctx.save();
  ctx.clearRect(viewport.x, viewport.y, viewport.w, viewport.h);
  ctx.fillStyle = '#0e1a26';
  ctx.fillRect(viewport.x, viewport.y, viewport.w, viewport.h);

  if (showGrid) {
    ctx.strokeStyle = 'rgba(120, 170, 210, 0.08)';
    ctx.lineWidth = 1;
    for (let x = viewport.x; x <= viewport.x + viewport.w; x += 100) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, viewport.y);
      ctx.lineTo(x + 0.5, viewport.y + viewport.h);
      ctx.stroke();
    }
    for (let y = viewport.y; y <= viewport.y + viewport.h; y += 100) {
      ctx.beginPath();
      ctx.moveTo(viewport.x, y + 0.5);
      ctx.lineTo(viewport.x + viewport.w, y + 0.5);
      ctx.stroke();
    }
  }

  // Draw clipped slices only — what is off-screen never reaches the canvas.
  ctx.save();
  ctx.beginPath();
  ctx.rect(viewport.x, viewport.y, viewport.w, viewport.h);
  ctx.clip();

  for (const layer of layers) {
    for (const legend of layer.legends) {
      const slice = layer.slices.get(legend.id);
      if (!slice || !slice.visible) continue;
      const hot = highlightedIds.has(legend.id);
      ctx.fillStyle = palette(legend.id, 0.35, hot);
      ctx.strokeStyle = palette(legend.id, 0.95, hot);
      ctx.lineWidth = hot ? 3 : 1.5;

      if (slice.kind === 'point') {
        ctx.beginPath();
        ctx.arc(slice.cx, slice.cy, slice.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (slice.kind === 'line') {
        ctx.strokeStyle = palette(legend.id, 0.95, hot);
        ctx.lineWidth = hot ? slice.width + 3 : slice.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (const [a, b] of slice.segments) {
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
      } else {
        tracePolygon(ctx, slice.ring);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // Viewport frame.
  ctx.strokeStyle = 'rgba(150, 220, 255, 0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(viewport.x + 0.5, viewport.y + 0.5, viewport.w - 1, viewport.h - 1);
  ctx.restore();
}

function palette(id, alpha, hot) {
  const hue = (id * 47) % 360;
  if (hot) return `hsla(52, 100%, 62%, ${alpha})`;
  return `hsla(${hue}, 72%, 62%, ${alpha})`;
}
