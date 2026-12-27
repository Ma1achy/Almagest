/** Lines on a surface, hung from its seats: how many comes from the wanted cover, where and which way from the surface. */
import { unit } from '../placement/chance';
import { byHand } from '../hand';
import { seats, type Seat } from '../placement/ground';
import type { Bite, InkPage, Rgb } from '../page/index';
import { areaFor } from './tone';

export type P3 = [number, number, number];
export interface View { w: number; h: number; focal: number; eye: P3; see(p: P3): [number, number, number, number] }
export interface Skin {
  roots: { u: number; v: number; size: number; id: number }[];
  place(u: number, v: number): P3;
  normal(p: P3): P3;
  /** Nearest point of the surface. */
  snap(p: P3): P3;
  /** Metres for a chart unit there (a mean of both ways), and the most it can be. */
  scale: number;
  /** Nothing of it is nearer to the eye than this. */
  nearest?: number;
  /** Ways the lines may run, first for light tone, the others laid over it as it darkens. */
  ways: ((p: P3, n: P3) => P3)[];
  /** Wanted cover at a page point if this surface is what is seen there, else -1. */
  want(x: number, y: number, far: number): number;
}
export interface Pen { length: number; width: number; ink: Rgb; bite?: Bite; wobble?: number; /** Lines run out where the light takes over. */ step?: number; bend?: number; most?: number; from?: 'both' | 'start'; coming?: 'grow' | 'fade' | 'draw'; /** Puts the finished line down in its own way: the side of a stick, a brush. It gets the plain path. */ lay?(path: number[], width: number, seed: number, strength: number): void; /** How much of its area such a mark covers, 1 for a pen's line. */ covers?: number; /** Length and weight against the usual, by distance. */ size?(far: number): [number, number] }
/** Ink area each way may carry before the next one starts: bare, one way, crossed, dense. */
const FULL = .5, BARE = .035;
export const share = (area: number, way: number, ways: number) => way === ways - 1 ? Math.max(0, area - way * FULL) : Math.min(FULL, Math.max(0, area - way * FULL));

export function hatch(page: InkPage, view: View, skin: Skin, pen: Pen): number {
  const L = pen.length, W = pen.width, one = [1, 1] as const, size = (far: number) => pen.size?.(far) ?? one, n = skin.ways.length, step = pen.step ?? 3, top = areaFor(pen.most ?? .97), bend = Math.cos(pen.bend ?? .7); let drawn = 0;
  const area = (x: number, y: number, far: number, way: number) => { const c = skin.want(x, y, far); return c < 0 ? -1 : share(areaFor(c), way, n); };
  for (let way = 0; way < n; way++) for (const r of skin.roots) {
    const root = { ...r, id: r.id * 8 + way }, size2 = r.size * r.size, chart = (x: number) => Math.log(Math.max(x, 1e-30)) / Math.log(4);
    const dens = (a: number, z: number, cos: number) => chart(a / (L * W * .82 * (pen.covers ?? 1) * size(z)[0] * size(z)[1]) * (view.focal / z * skin.scale) ** 2 * cos * size2);
    const need = (u: number, v: number, size: number) => {
      // The cell as a ball: out if it lies wholly outside one side of the view; else as near as its nearest point can be.
      const p = skin.place(u + size / 2, v + size / 2), rad = size * skin.scale * .8, [x, y, z, far] = view.see(p), k = z / view.focal, X = Math.abs(x - view.w / 2) * Math.abs(k), Y = Math.abs(y - view.h / 2) * Math.abs(k), a = view.w / 2 + L, b = view.h / 2 + L;
      if (z < -rad || (X * view.focal - z * a) / Math.hypot(view.focal, a) > rad || (Y * view.focal - z * b) / Math.hypot(view.focal, b) > rad) return -1;
      const near = Math.max(far - rad, skin.nearest ?? .02 * far);
      return dens(share(top, way, n), near, 1); };
    seats(root, need, (s: Seat) => {
      const p = skin.place(s.u, s.v), [x, y, z, far] = view.see(p); if (z <= 0 || x < 0 || y < 0 || x >= view.w || y >= view.h) return;
      const nrm = skin.normal(p), e: P3 = [(view.eye[0] - p[0]) / far, (view.eye[1] - p[1]) / far, (view.eye[2] - p[2]) / far], cos = nrm[0] * e[0] + nrm[1] * e[1] + nrm[2] * e[2]; if (cos <= .02) return;
      const a = area(x, y, far, way); if (a < BARE) return;
      const amp = Math.min(1, (dens(a, z, cos) - s.born) / .3); if (amp <= 0) return; const [long, bold] = size(z);
      const len = long * L * (.62 + .76 * unit(s.id, 7)) * (pen.coming === 'fade' ? 1 : pen.coming === 'draw' ? amp : Math.sqrt(amp)), side = (sign: number, reach: number) => { const q: number[] = []; let c = p, lx = x, ly = y, dx = 0, dy = 0, run = 0;
        while (run < reach) { const m = skin.normal(c), d = skin.ways[way]!(c, m), k = sign * step * far / view.focal * 1.0, next = skin.snap([c[0] + d[0] * k, c[1] + d[1] * k, c[2] + d[2] * k]), [nx, ny, nz, nf] = view.see(next); if (nz <= 0 || nx < 0 || ny < 0 || nx >= view.w || ny >= view.h) break;
          const l = Math.hypot(nx - lx, ny - ly); if (l < .05 * step) break; if (!q.length) { dx = (nx - lx) / l; dy = (ny - ly) / l; } else if (((nx - lx) * dx + (ny - ly) * dy) / l < bend) break;
          const b = area(nx, ny, nf, way); if (b < Math.max(BARE * .6, a * .18)) break; q.push(nx, ny); run += l; lx = nx; ly = ny; c = next; } return q; };
      const f = pen.from === 'start' ? 0 : unit(s.id, 8), back = f ? side(-1, len * f) : [], on = side(1, len * (1 - f)), path: number[] = []; for (let i = back.length - 2; i >= 0; i -= 2) path.push(back[i]!, back[i + 1]!); path.push(x, y, ...on);
      if (path.length < 4) return; drawn++;
      if (unit(s.id, 6) < .5) { const r: number[] = []; for (let i = path.length - 2; i >= 0; i -= 2) r.push(path[i]!, path[i + 1]!); path.splice(0, path.length, ...r); }
      if (pen.lay) { pen.lay(path, bold * W * (.8 + .4 * unit(s.id, 9)), s.id, amp); return; }
      page.stroke(byHand(path, bold * W * (.8 + .4 * unit(s.id, 9)) * (pen.coming === 'draw' || pen.coming === 'fade' ? 1 : .55 + .45 * amp), s.id, pen.wobble ?? 1), pen.ink, pen.coming === 'fade' ? amp : 1, pen.bite); });
  }
  return drawn;
}

/** An outline as the hand leaves it: broken where the light eats it, heavier in shade. `weight` 0 to 1 at each point; `key` the noise's own place along the line. */
export function outline(page: InkPage, path: number[], weight: (i: number) => number, width: number, ink: Rgb, seed: number, bite?: Bite, wobble = 1, floor = .16) {
  let q: number[] = [], w = 0, k = 0; const go = () => { if (q.length >= 6) page.stroke(byHand(q, width * (.7 + .8 * w / (q.length / 2)), seed + k++, wobble), ink, 1, bite); q = []; w = 0; };
  for (let i = 0; i < path.length / 2; i++) { const a = weight(i); if (a < floor) { go(); continue; } q.push(path[2 * i]!, path[2 * i + 1]!); w += a; if (q.length > 260 && unit(seed, i) < .02) { go(); i -= 3; } } go();
}
