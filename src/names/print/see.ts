// Finds the square targets of a QR code or of our printed strip in a picture: brightness, a threshold
// that follows the neighbourhood, then the 1:1:3:1:1 rhythm across and down. Bounded work for any input.
export interface Grey { w: number; h: number; v: Uint8Array }
export interface Target { x: number; y: number; /** Pixels a module. */ m: number }
export const MAX_PIXELS = 40_000_000;

export function grey(data: ArrayLike<number>, w: number, h: number): Grey {
  if (!(w > 0 && h > 0 && w * h <= MAX_PIXELS && data.length >= 4 * w * h)) throw new RangeError('Picture size out of range');
  const v = new Uint8Array(w * h);
  for (let i = 0; i < v.length; i++) v[i] = (data[4 * i]! * 77 + data[4 * i + 1]! * 150 + data[4 * i + 2]! * 29) >> 8;
  return { w, h, v };
}
/** The picture and its halves and quarters: a big print is found in a small copy. */
export function sizes(g: Grey): Grey[] {
  const out = [g];
  for (let k = 0; k < 2 && Math.min(g.w, g.h) > 200; k++) {
    const w = g.w >> 1, h = g.h >> 1, v = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 2 * y * g.w + 2 * x; v[y * w + x] = (g.v[i]! + g.v[i + 1]! + g.v[i + g.w]! + g.v[i + g.w + 1]! + 2) >> 2; }
    out.push(g = { w, h, v });
  }
  return out;
}
/** 1 where brighter than the middle of the brightest and darkest nearby (blocks of `b`, 5 x 5 of them). */
function threshold(g: Grey, b: number): Uint8Array {
  const { w, h, v } = g, nx = Math.ceil(w / b), ny = Math.ceil(h / b), lo = new Uint8Array(nx * ny).fill(255), hi = new Uint8Array(nx * ny);
  for (let y = 0; y < h; y++) { const r = Math.floor(y / b) * nx; for (let x = 0; x < w; x++) { const k = r + Math.floor(x / b), p = v[y * w + x]!; if (p < lo[k]!) lo[k] = p; if (p > hi[k]!) hi[k] = p; } }
  const cut = new Uint8Array(nx * ny);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    let a = 255, c = 0;
    for (let j = Math.max(0, y - 2); j <= Math.min(ny - 1, y + 2); j++) for (let i = Math.max(0, x - 2); i <= Math.min(nx - 1, x + 2); i++) { a = Math.min(a, lo[j * nx + i]!); c = Math.max(c, hi[j * nx + i]!); }
    cut[y * nx + x] = (a + c) >> 1;
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { const r = Math.floor(y / b) * nx; for (let x = 0; x < w; x++) out[y * w + x] = v[y * w + x]! > cut[r + Math.floor(x / b)]! ? 1 : 0; }
  return out;
}
const rhythm = (a: number, b: number, c: number, d: number, e: number) => {
  const m = (a + b + c + d + e) / 7, t = Math.max(m * 0.55, 0.8);
  return m >= 1 && Math.abs(a - m) < t && Math.abs(b - m) < t && Math.abs(c - 3 * m) < 1.6 * t && Math.abs(d - m) < t && Math.abs(e - m) < t ? m : 0;
};
/** Runs through (x, y) along one axis: middle of the target and module size, or null. */
function through(bit: Uint8Array, w: number, h: number, x: number, y: number, dx: number, dy: number, on: number, reach: number): { at: number; m: number } | null {
  const get = (k: number) => { const i = x + k * dx, j = y + k * dy; return i < 0 || j < 0 || i >= w || j >= h ? -1 : bit[j * w + i]!; };
  if (get(0) !== on) return null;
  const run = [0, 0, 0, 0, 0];
  let k = 0, back = 0;
  for (; get(k) === on && k < reach; k++) run[2]!++;
  for (; get(k) === 1 - on && run[3]! < reach; k++) run[3]!++;
  for (; get(k) === on && run[4]! < reach; k++) run[4]!++;
  for (k = -1; get(k) === on && -k < reach; k--) { run[2]!++; back++; }
  for (; get(k) === 1 - on && run[1]! < reach; k--) run[1]!++;
  for (; get(k) === on && run[0]! < reach; k--) run[0]!++;
  const m = rhythm(run[0]!, run[1]!, run[2]!, run[3]!, run[4]!);
  return m ? { at: -back + (run[2]! - 1) / 2, m } : null;
}
/** Whatever the turn, a target is filled within 1.5 modules of its middle and empty from 2.1 to 2.5. Chance rarely is. */
function ringed(bit: Uint8Array, w: number, h: number, t: Target, turn: number, on: number): boolean {
  let bad = 0;
  for (let k = 0; k < 24; k++) {
    const a = k * Math.PI / (k < 8 ? 4 : 8), r = (k < 8 ? 1 : 2.25) * t.m * turn, x = Math.round(t.x + r * Math.cos(a)), y = Math.round(t.y + r * Math.sin(a));
    if (x < 0 || y < 0 || x >= w || y >= h || (bit[y * w + x] === on) !== k < 8) if (++bad > 4) return false;
  }
  return true;
}
/** Targets whose rings are bright (`on` = 1) or dark (0), the best supported first. */
export function targets(g: Grey, on: 0 | 1, block: number): Target[] {
  const { w, h } = g, bit = threshold(g, block), out: (Target & { n: number })[] = [];
  let work = 0;
  for (let y = 0; y < h; y++) {
    const run = [0, 0, 0, 0, 0];
    let last = -1;
    for (let x = 0; x <= w; x++) {
      const v = x < w ? bit[y * w + x]! : -1;
      if (v === last) { run[4]!++; continue; }
      if (last === on) {
        const m0 = rhythm(run[0]!, run[1]!, run[2]!, run[3]!, run[4]!);
        if (m0 && ++work < 200_000) {
          const cx = Math.round(x - run[4]! - run[3]! - run[2]! / 2 - 0.5), reach = Math.ceil(m0 * 6), up = through(bit, w, h, cx, y, 0, 1, on, reach);
          if (up && up.m < 1.6 * m0 && m0 < 1.6 * up.m) {
            const cy = y + up.at, across = through(bit, w, h, cx, Math.round(cy), 1, 0, on, reach);
            if (across) {
              const x1 = cx + across.at, m = (across.m + up.m) / 2, near = out.find(t => Math.hypot(t.x / t.n - x1, t.y / t.n - cy) < 2 * m);
              if (near) { near.x += x1; near.y += cy; near.m += m; near.n++; } else if (out.length < 400 && (ringed(bit, w, h, { x: x1, y: cy, m }, 1, on) || ringed(bit, w, h, { x: x1, y: cy, m }, 0.8, on))) out.push({ x: x1, y: cy, m, n: 1 });
            }
          }
        }
      }
      run.shift(); run.push(1); last = v;
    }
  }
  return out.sort((a, b) => b.n - a.n).slice(0, 40).map(t => ({ x: t.x / t.n, y: t.y / t.n, m: t.m / t.n }));
}
/** Mean brightness of the middle of a module. */
export function sample(g: Grey, x: number, y: number, m: number): number {
  const r = Math.max(0.5, m * 0.3), n = m > 4 ? 3 : 2;
  let s = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const px = x + r * (2 * i / (n - 1) - 1), py = y + r * (2 * j / (n - 1) - 1), x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
    const at = (a: number, b: number) => g.v[Math.max(0, Math.min(g.h - 1, b)) * g.w + Math.max(0, Math.min(g.w - 1, a))]!;
    s += (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  }
  return s / (n * n);
}
