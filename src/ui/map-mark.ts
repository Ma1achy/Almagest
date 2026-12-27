import type { Digicam } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import { GREEN, measure, type Dots } from './screen';

export const toDots = (d: Dots, e: Engine, p: readonly number[]): [number, number] => {
  const c = e.drawnCamera();
  return [p[0]! * d.spanW / c.width - .5, p[1]! * d.spanH / c.height - .5];
};

function edges(x: number, y: number, w: number, h: number) {
  const cx = Math.round(2 * x) / 2, cy = Math.round(2 * y) / 2;
  return {
    x0: Math.floor(cx) - Math.round(w), x1: Math.ceil(cx) + Math.round(w),
    y0: Math.floor(cy) - Math.round(h), y1: Math.ceil(cy) + Math.round(h),
  };
}

export function brackets(d: Dots, x: number, y: number, w: number, h: number, arm: number, c = GREEN) {
  const { x0, x1, y0, y1 } = edges(x, y, w, h);
  const a = Math.round(arm);
  for (const i of [x0, x1]) for (const j of [y0, y1]) {
    d.line(i, j, i === x0 ? i + a : i - a, j, c);
    d.line(i, j, i, j === y0 ? j + a : j - a, c);
  }
}

export function skyMark(d: Dots, m: Digicam, e: Engine) {
  const p = m.mapPick; if (!p) return;
  const s = e.pickScreen(p); if (!s) return;
  const c = e.drawnCamera();
  if (s[0] < 0 || s[1] < 0 || s[0] >= c.width || s[1] >= c.height) return;
  const [x, y] = toDots(d, e, s), r = p.id && e.system ? e.size(p.id) * d.spanH : 0;
  const half = Math.min(Math.round(d.h * .36), Math.max(7, Math.round(r + 5)));
  const { x0, y0, x1, y1 } = edges(x, y, half, half);
  if (e.groundHides(p)) {
    d.line(x0, y0, x1, y0, GREEN, 2);
    d.line(x1, y0, x1, y1, GREEN, 2);
    d.line(x1, y1, x0, y1, GREEN, 2);
    d.line(x0, y1, x0, y0, GREEN, 2);
  } else d.frame(x0, y0, x1 - x0 + 1, y1 - y0 + 1, GREEN);
  const w = measure(p.name), tx = Math.min(d.w - w - 4, Math.max(4, Math.round(x - w / 2))), ty = y1 + 14 < d.h - 18 ? y1 + 4 : Math.max(4, y0 - 11);
  d.text(p.name, tx, ty, GREEN);
}
