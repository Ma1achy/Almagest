// A plain of cold basalt, close up. Three kinds of crust in patches, each with its own cause:
//   ropy    skin dragged into folds while the melt below still moved; smooth lobes, arcs of ropes
//   slabby  a crust that broke into plates and was carried along; plates tilted, edges proud
//   blocky  crust torn to rubble (aa); stands higher, its stones are drawn as solids (rocks.ts)
// Over all: sheets lifted by melt from below with hollows left between them, ridges pushed up and split along the top,
// and pits where the roof of a drained tube fell in. Tumuli are 1 to 10 m high (SEARCH); other sizes OURS.
// No face is steeper than its own width of texels can hold: height over a step is met by a wider step, and what must
// stand upright is a solid. And no offset may change from cell to cell where the cells meet: the old crust did that, and its
// saw-tooth rows were those steps, a texel wide and up to a hand high.
import { hash4, sat, shown, smooth } from '../../planet-surfaces/core.ts';
import { flat } from '../../terrain/noise.ts';

export const cell2 = { id: 0, x: 0, y: 0, edge: 0, /** number of the nearest wall, the same from both sides */ wall: 0 };
const PX = new Float64Array(9), PY = new Float64Array(9), PD = new Float64Array(9);
/** Flat cells, their middles shifted by no more than a quarter, so that nine are always enough to look at: id of the nearest, offset from its middle,
 *  distance to the nearest of all its walls, in cells. The wall toward the second nearest alone will not do: it jumps where two neighbours change places. */
export function cells2(x: number, y: number, s: number): void {
  const ix = Math.floor(x), iy = Math.floor(y); let a = 9, m = 0, id = 0, n = 0;
  for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++, n++) { const h = hash4(ix + i, iy + j, 3, s), px = PX[n] = ix + i + 0.25 + 0.5 * (h & 0xffff) / 65536 - x, py = PY[n] = iy + j + 0.25 + 0.5 * (h >>> 16) / 65536 - y, d = PD[n] = px * px + py * py; if (d < a) { a = d; m = n; id = h; } }
  let e = 9, q = 0; const ax = PX[m]!, ay = PY[m]!; for (n = 0; n < 9; n++) if (n !== m) { const X = PX[n]! - ax, Y = PY[n]! - ay, v = (PD[n]! - a) / (2 * Math.sqrt(X * X + Y * Y)); if (v < e) { e = v; q = n; } }
  { const j = ((q / 3) | 0) - 1, i = q % 3 - 1; cell2.wall = id ^ hash4(ix + i, iy + j, 3, s); }
  cell2.id = id; cell2.x = -ax; cell2.y = -ay; cell2.edge = e;
}
export const crust = { h: 0, ropy: 0, slab: 0, block: 0, crack: 0, tone: 0, lost: 0 };
const bits = (id: number, k: number) => ((Math.imul(id ^ (id >>> 15), 0x2c1b3c6d + 2 * k) >>> 12) & 1023) / 1023;
export function plain(X: number, Y: number, texel: number, s: number): void {
  const o = crust; let h = 0, lost = 0; o.crack = 0;
  // which kind: patches of many sizes with crooked margins
  const wx = X + 9 * shown(20, texel) * flat(X / 31, Y / 31, s + 1), wy = Y + 9 * shown(20, texel) * flat(X / 31 + 9, Y / 31, s + 1), n = 0.8 * flat(wx / 170, wy / 120, s + 2) + 0.5 * flat(wx / 52, wy / 40, s + 3) + 0.22 * shown(12, texel) * flat(wx / 14, wy / 14, s + 4);
  let block = smooth(0.72, 0.86, n), slab = smooth(0.12, 0.24, n) * (1 - block);
  // sheets that rose as melt was fed in below, each to its own height; low gaps between
  { const S = 46, v = shown(S * 0.35, texel); if (v > 0) { cells2(wx / S, wy / S, s + 10); const id = cell2.id, e = cell2.edge, up = 0.25 + 1.75 * bits(id, 1) ** 1.6; h += v * (up * smooth(0.0, 0.2, e) + 0.35 * up * smooth(0.12, 0.5, e)); } else lost += 0.004; }
  // ridges pushed up, split along the top
  { const w = 0.075, n2 = flat(wx / 105, wy / 105, s + 12) + 0.12 * flat(wx / 21, wy / 21, s + 13), a = Math.abs(n2), on = smooth(0.35, 0.95, flat(X / 77, Y / 77, s + 14)), v = shown(8, texel); if (on > 0 && a < w && v > 0) { const t = 1 - a / w, H = 1.1 + 1.5 * sat(0.5 + 0.5 * flat(X / 40, Y / 40, s + 15)); h += v * on * H * t * t * (3 - 2 * t); const c = shown(0.8, texel); if (c > 0 && on > 0.3) { const k = smooth(0.0085, 0.0015, a) * smooth(0.3, 0.6, on); h -= c * k * 0.75; o.crack = Math.max(o.crack, c * k); } slab = Math.max(slab, 0.7 * smooth(0.45, 0.8, t) * on * (1 - block)); } }
  // fallen roofs
  { const S = 190, x = X / S, y = Y / S; cells2(x, y, s + 16); const id = cell2.id; if (bits(id, 2) < 0.42) { const r = 5 + 13 * bits(id, 3) ** 1.5, l = Math.hypot(cell2.x, cell2.y) * S * (1 + 0.13 * flat(X / (0.9 * r), Y / (0.9 * r), s + 17)), D = 0.28 * r + 1.2 * bits(id, 4), W = D / 2.3, v = shown(r, texel) * smooth(0, 6, cell2.edge * S); if (l < r + 7 && v > 0) { const in2 = smooth(r + W * 0.5, r - W * 0.5, l); h -= v * (D * in2 + 0.35 * smooth(r + 7, r, l)); block = Math.max(block, 0.85 * smooth(0, 6, cell2.edge * S) * smooth(r - 0.1 * W, r - W, l)); } } }
  slab = Math.min(slab, 1 - block); const ropy = sat(1 - slab - block); o.ropy = ropy; o.slab = slab; o.block = block; h += 1.3 * block * shown(12, texel);
  let tone = 0.2 * flat(X / 23, Y / 23, s + 18);
  if (ropy > 0.01) {
    for (const [S, a, k] of [[7.5, 0.055, 0], [2.3, 0.06, 1], [0.8, 0.05, 2]] as const) { const v = shown(S * 0.5, texel) * ropy; if (v <= 0) { lost += 0.006 * ropy; continue; } const j = 0.18 * flat(X / S * 1.6, Y / S * 1.6, s + 20 + k); cells2(X / S + j, Y / S - j, s + 23 + k); const e = Math.min(cell2.edge / 0.4, 1), u = 0.55 + 0.9 * bits(cell2.id, 1); h += v * S * a * (u * e * (2 - e) - 0.6); if (k === 1) tone += 0.18 * (bits(cell2.id, 5) - 0.5); }
    // ropes: arcs across the way the skin was dragged, bowed downstream, only where it wrinkled
    const v = shown(0.07, texel); if (v > 0) { cells2(X / 3.4 + 0.2 * flat(X / 2, Y / 2, s + 30), Y / 3.4, s + 31); const id = cell2.id, on = smooth(0.42, 0.5, bits(id, 6)) * smooth(0.04, 0.22, cell2.edge) * ropy; if (on > 0) { const g = 6.2832 * bits(id, 7), c = Math.cos(g), q = Math.sin(g), a = (cell2.x * c + cell2.y * q) * 3.4, b = (cell2.y * c - cell2.x * q) * 3.4, L = 0.085 + 0.1 * bits(id, 8), t = (a + 0.42 * b * b + 0.1 * flat(X / 0.45, Y / 0.45, s + 32)) / L, f = t - Math.floor(t); h += v * on * L * 0.2 * (Math.sqrt(Math.max(0, 4 * f * (1 - f)) + 0.12) - 0.8) * (0.6 + 0.6 * sat(0.5 + 0.5 * flat(X / 0.6, Y / 0.6, s + 33))); } } else lost += 0.02 * ropy;
  }
  if (slab > 0.01) {
    for (const [S, k] of [[2.1, 0], [0.85, 1]] as const) { const v = shown(S * 0.4, texel) * slab * (k ? 0.6 : 1); if (v <= 0) { lost += 0.015 * slab; continue; } const j = 0.1 * flat(X / S * 1.3, Y / S * 1.3, s + 40 + k); cells2(X / S + j, Y / S - j, s + 42 + k); const id = cell2.id, tx = 0.55 * (bits(id, 1) - 0.5), ty = 0.55 * (bits(id, 2) - 0.5), lift = 0.2 * bits(id, 3), z = S * (lift + tx * cell2.x + ty * cell2.y), wall = Math.max(0.055 * S, 2 * texel, Math.max(z + 0.06 * S, 0) / 2.2), g = smooth(0, wall, cell2.edge * S); h += v * (g * (z + 0.06 * S) - 0.1 * S); o.crack = Math.max(o.crack, v * smooth(0.45, 0, g) * 0.8); if (!k) tone += 0.3 * slab * (bits(id, 5) - 0.5); }
  }
  // cooling cracks, a hand apart in width and as deep as they can be shown
  { const v = shown(0.12, texel) * (1 - block); if (v > 0) { cells2(X / 1.45 + 0.07 * flat(X / 0.9, Y / 0.9, s + 50), Y / 1.45 + 0.07 * flat(X / 0.9 + 5, Y / 0.9, s + 50), s + 51); const open = bits(cell2.wall, 9) > 0.45 ? 1 : 0, k = open * smooth(0.032, 0.006, cell2.edge); h -= v * k * 0.055; o.crack = Math.max(o.crack, v * k); } }
  let a = 0.01 + 0.075 * block; for (let l = 0.9, k = 0; l > 0.012; l *= 0.45, k++, a *= 0.5) { const v = shown(l, texel); if (v < 1) lost += (1 - v * v) * 8 * (a / l) ** 2; if (v > 0) h += v * a * flat(X / l, Y / l, s + 60 + k); }
  o.h = h; o.tone = tone; o.lost = lost + 0.25 * block * (1 - shown(0.5, texel));
}
