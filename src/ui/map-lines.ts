import type { OrbitLine } from '../session/system-map';
import type { PageEngine as Engine } from './page-engine';
import { behind, blockers } from './map-geometry';
import { mapColours, trail } from './map-colours';
import { toDots } from './over';
import type { Dots } from './screen';
import { add, len, type V3 } from './travel';

const mix = (a: V3, b: V3, u: number) => u < .5 ? add(a, add(b, a, -1), u) : add(b, add(a, b, -1), 1 - u);

// Liang–Barsky in camera space, before division by depth.
function clip(a: V3, b: V3, x: number, y: number): [number, number] | null {
  let lo = 0, hi = 1;
  for (const [v, w] of [[x * a[2] + a[0], x * b[2] + b[0]], [x * a[2] - a[0], x * b[2] - b[0]],
    [y * a[2] + a[1], y * b[2] + b[1]], [y * a[2] - a[1], y * b[2] - b[1]]] as const) {
    if (v < 0 && w < 0) return null;
    if (v < 0) lo = Math.max(lo, v / (v - w));
    if (w < 0) hi = Math.min(hi, v / (v - w));
  }
  return lo < hi ? [lo, hi] : null;
}

function lines(d: Dots, e: Engine) {
  const view = e.projection(), c = e.drawnCamera(), f = view.f * d.spanH / c.height;
  const x = c.width / (2 * view.f), y = c.height / (2 * view.f);
  const screen = (p: V3) => toDots(d, e, view.screen(p));
  function visiblePart(a: V3, b: V3) {
    const range = clip(a, b, x, y);
    if (!range) return;
    const [lo, hi] = range, u = mix(a, b, lo), v = mix(a, b, hi);
    if (u[2] > 0 && v[2] > 0) return {lo, hi, u, v};
  }
  return {view, f, screen, visiblePart};
}

export function drawLimits(d: Dots, e: Engine, edges: V3[][], colour: number) {
  const {view, screen, visiblePart} = lines(d, e);
  for (const edge of edges) for (let i = 1; i < edge.length; i++) {
    const part = visiblePart(view.relative(edge[i - 1]!), view.relative(edge[i]!));
    if (part) d.line(...screen(part.u), ...screen(part.v), colour);
  }
}

export function drawOrbits(d: Dots, e: Engine, orbits: readonly OrbitLine[], hoverId?: string) {
  const {view, f, screen, visiblePart} = lines(d, e);
  const balls = blockers(e), colours = mapColours(e);
  for (const o of orbits) {
    const pts = o.points, n = pts.length - 1;
    const own = colours.get(o.id)!;
    const lit = (n: number) => Math.round(.78 * (n & 255) + .22 * 255);
    const colour = o.id === hoverId ? (0xff000000 | lit(own) | lit(own >> 8) << 8 | lit(own >> 16) << 16) >>> 0 : own;
    const fades = trail(colour);
    const centre = mix(pts[0]!, pts[n / 2]!, .5);
    const radius = Math.hypot(len(add(pts[0]!, centre, -1)), len(add(pts[n / 4]!, centre, -1)));
    const depth = view.relative(centre)[2];
    if (depth + radius <= 0 || depth > radius && radius * f / (depth - radius) < 1) continue;
    const spacing = 4;
    let travelled = 0;
    function segment(p: V3, q: V3, start: number, end: number) {
      const a = view.relative(p), b = view.relative(q);
      const future = start < .5, inFront = a[2] > 0 && b[2] > 0;
      const distance = (from: V3, to: V3) => {
        const [ax, ay] = screen(from), [bx, by] = screen(to);
        return Math.hypot(bx - ax, by - ay);
      };
      const part = visiblePart(a, b);
      if (!part) {
        if (future && inFront) travelled += distance(a, b);
        return;
      }
      const {lo, hi, u, v} = part;
      const [x0, y0] = screen(u), [x1, y1] = screen(v), dx = x1 - x0, dy = y1 - y0;
      const length = Math.hypot(dx, dy), middle = (start + end) / 2;
      if (length > 2 && middle > start && middle < end) {
        const m = o.at(middle), trueMid = view.relative(m);
        if (trueMid[2] > 0) {
          const [mx, my] = screen(trueMid);
          if (Math.abs((mx - x0) * dy - (my - y0) * dx) > .25 * length) {
            segment(p, m, start, middle);
            segment(m, q, middle, end);
            return;
          }
        }
      }
      const col = future ? colour : fades[Math.floor((middle - .5) * 2 * fades.length)]!;
      // Invert the perspective division to recover the point on the original chord.
      const visible = (t: number) => {
        if (!balls.length) return true;
        const k = t * u[2] / ((1 - t) * v[2] + t * u[2]);
        const at = mix(p, q, lo + (hi - lo) * k);
        return !balls.some(ball => behind(view.eye, at, ball));
      };
      if (future) {
        const before = travelled + (inFront && lo ? distance(a, u) : 0);
        for (let next = spacing - before % spacing; next <= length; next += spacing) {
          const t = next / length;
          if (visible(t)) d.dot(x0 + dx * t, y0 + dy * t, col);
        }
        travelled += inFront ? distance(a, b) : length;
      } else if (!balls.length) d.line(x0, y0, x1, y1, col);
      else {
        const count = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
        for (let j = 0; j <= count; j++) if (visible(j / count)) d.dot(x0 + dx * j / count, y0 + dy * j / count, col);
      }
    }
    for (let i = 0; i < n; i++) segment(pts[i]!, pts[i + 1]!, i / n, (i + 1) / n);
  }
}
