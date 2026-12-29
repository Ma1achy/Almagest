/** Many stars in one sheet as lenses: how bright a quasar is behind the stars of a galaxy, over a square of the plane it stands in. Ported line by line from the microlensing study's maps.py. Lengths in Einstein radii of one sun. */
export interface Sheet { /** Of all matter, over the critical density, and the galaxy's own shear. */ kappa: number; gamma: number; /** Half the side of the square. */ half: number; /** Pixels a side. */ n: number; /** Cells of the lens's plane, and into how many a side each is cut. */ cell: number; K: number; margin?: number; near?: number; stars: { x: ArrayLike<number>; y: ArrayLike<number>; m: ArrayLike<number> }; /** Radius of the disc they fill. */ radius: number }
/** Einstein's Cross, image A: all matter in stars, .3 suns in the mean. The stars are drawn here: their numbers cannot be those of the old picture, whose chance numbers were NumPy's. */
export const CROSS = { kappa: .394, gamma: .395, mass: .3, spread: .6, half: 10, margin: 8 } as const;
export function crossStars(random: () => number, half: number = CROSS.half): Pick<Sheet, 'stars' | 'radius'> {
  const wx = half / Math.abs(1 - CROSS.kappa - CROSS.gamma) + CROSS.margin, wy = half / Math.abs(1 - CROSS.kappa + CROSS.gamma) + CROSS.margin, radius = Math.hypot(wx, wy) * 1.15, count = Math.round(CROSS.kappa * radius * radius / CROSS.mass), x: number[] = [], y: number[] = [], m: number[] = [];
  for (let i = 0; i < count; i++) { const r = radius * Math.sqrt(random()), f = 2 * Math.PI * random(), g = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()); x.push(r * Math.cos(f)); y.push(r * Math.sin(f)); m.push(CROSS.mass * Math.exp(CROSS.spread * g - CROSS.spread ** 2 / 2)); }
  return { stars: { x, y, m }, radius };
}
/** Light at each pixel over that without the lens. Far stars and the sheet are read between the corners of a cell, near stars summed exactly; the share of cell area that lands in a pixel is the light there. */
export function lightMap(o: Sheet): Float64Array {
  const { half, n, K, cell } = o, margin = o.margin ?? 8, near = o.near ?? 3, kx = 1 - o.kappa - o.gamma, ky = 1 - o.kappa + o.gamma, wx = half / Math.abs(kx) + margin, wy = half / Math.abs(ky) + margin, { x: sx, y: sy, m } = o.stars, N = m.length; let all = 0; for (let k = 0; k < N; k++) all += m[k]!;
  const ks = all / o.radius ** 2, cx = kx + ks, cy = ky + ks, nx = Math.ceil(2 * wx / cell), ny = Math.ceil(2 * wy / cell), hx = 2 * wx / nx, hy = 2 * wy / ny, bx = new Float64Array((nx + 1) * (ny + 1)), by = new Float64Array(bx.length);
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const X = -wx + i * hx, Y = -wy + j * hy; let a = 0, b = 0; for (let k = 0; k < N; k++) { const dx = X - sx[k]!, dy = Y - sy[k]!, w = m[k]! / (dx * dx + dy * dy + 1e-18); a += w * dx; b += w * dy; } bx[j * (nx + 1) + i] = cx * X - a; by[j * (nx + 1) + i] = cy * Y - b; }
  const lists: number[][] = Array.from({ length: nx * ny }, () => []);
  for (let k = 0; k < N; k++) { const i = Math.floor((sx[k]! + wx) / hx), j = Math.floor((sy[k]! + wy) / hy), e = near + Math.trunc(Math.sqrt(m[k]!) * .5 / cell); for (let q = Math.max(j - e, 0); q < Math.min(j + e + 1, ny); q++) for (let p = Math.max(i - e, 0); p < Math.min(i + e + 1, nx); p++) lists[q * nx + p]!.push(k); }
  const out = new Float64Array(n * n), s = n / (2 * half), w = hx * hy / (K * K) * s * s, X4 = [0, 0, 0, 0], Y4 = [0, 0, 0, 0];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const l = lists[j * nx + i]!;
    for (let q = 0; q < 4; q++) { const J = j + (q >> 1), I = i + (q & 1), at = J * (nx + 1) + I; let a = bx[at]!, b = by[at]!; for (const k of l) { const dx = -wx + I * hx - sx[k]!, dy = -wy + J * hy - sy[k]!, f = m[k]! / (dx * dx + dy * dy + 1e-18); a += f * dx; b += f * dy; } X4[q] = a; Y4[q] = b; }
    for (let b = 0; b < K; b++) { const v = (b + .5) / K, Y = -wy + (j + v) * hy; for (let a = 0; a < K; a++) {
      const u = (a + .5) / K, X = -wx + (i + u) * hx; let p = (1 - v) * ((1 - u) * X4[0]! + u * X4[1]!) + v * ((1 - u) * X4[2]! + u * X4[3]!), q = (1 - v) * ((1 - u) * Y4[0]! + u * Y4[1]!) + v * ((1 - u) * Y4[2]! + u * Y4[3]!);
      for (const k of l) { const dx = X - sx[k]!, dy = Y - sy[k]!, f = m[k]! / (dx * dx + dy * dy + 1e-18); p -= f * dx; q -= f * dy; }
      const I = Math.floor((p + half) * s), J = Math.floor((q + half) * s); if (I >= 0 && I < n && J >= 0 && J < n) out[J * n + I]! += w;
    } }
  }
  return out;
}
/** The map between its pixels, at a place in pixels. */
export function mapAt(map: ArrayLike<number>, n: number, x: number, y: number): number { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, at = (a: number, b: number) => map[((b % n + n) % n) * n + (a % n + n) % n]!; return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g; }
