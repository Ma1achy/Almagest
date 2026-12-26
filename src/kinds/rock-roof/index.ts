/** The underside of rock that hangs over a land of cloud/niches: a cave's roof, with the edge that shuts it off above. Heights are the land's own; shape and colour as its dress.ts laid them. */
import { facesOf } from '../../engine/solid/bodies';
import { type Item, type Made, kind } from '../../engine/kind';
import { madeCell } from '../../engine/made-land';
import { substance } from '../../engine/matter/substances';
import type { V3 } from '../../core/matter-types';
import { around } from '../../engine/light/around';
import { packNormal } from '../../engine/surface/ball';
import { livingPlace } from '../../makers/flora/sites/all';
import { NICHE_MAKER, nicheOf, solved, type LandName } from '../../makers/ground/niches';
import { noise } from '../../makers/flora/kit';
import wgsl from './roof.wgsl?raw';

/** A square of `SIDE` cells of the land's finest map from cell `i`, `j`; its middle on the place's axes, m. */
export interface Tile { land: LandName; i: number; j: number; mid: V3; reachM: number; cellM: number }
const SIDE = 64, STEPS = [8, 2, 1] as const, WORDS = 5, /** Rock over it, m: enough to keep the sun out. */ OVER = 9;
const byLand = new Map<LandName, readonly Tile[]>();
export function tilesOf(land: LandName): readonly Tile[] {
  let all = byLand.get(land); if (all) return all;
  const { levels, roof } = solved(land), l = levels[levels.length - 1]!, out: Tile[] = [], [ex, ey] = livingPlace(`n-${land}`).foot!;
  for (let j = 0; j < l.n - 1; j += SIDE) for (let i = 0; i < l.n - 1; i += SIDE) {
    let lo = Infinity, hi = -Infinity; for (let b = j; b <= Math.min(l.n - 1, j + SIDE); b++) for (let a = i; a <= Math.min(l.n - 1, i + SIDE); a++) { const z = roof[b * l.n + a]!; if (!Number.isNaN(z)) { lo = Math.min(lo, z); hi = Math.max(hi, z); } }
    if (hi < lo) continue;
    const w = SIDE * l.dx, mid: V3 = [l.x0 + (i + 0.5) * l.dx + w / 2 - ex, l.y0 + (j + 0.5) * l.dx + w / 2 - ey, (lo + hi) / 2]; out.push({ land, i, j, mid, reachM: Math.hypot(w / 2 + l.dx, w / 2 + l.dx, (hi - lo) / 2 + OVER), cellM: l.dx });
  }
  byLand.set(land, all = out); return all;
}
export function mesh(t: Tile, step: number): Made {
  const { levels, roof } = solved(t.land), l = levels[levels.length - 1]!, n = l.n, [ex, ey] = livingPlace(`n-${t.land}`).foot!, words: number[] = [], index: number[] = [], had = new Map<number, number>(), f = new Float32Array(1), u = new Uint32Array(f.buffer), bits = (x: number) => { f[0] = x; return u[0]!; }, byte = (x: number) => Math.round(255 * Math.sqrt(x));
  const Z = (i: number, j: number): number => roof[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))]!, g = (a: number, b: number) => Number.isNaN(a) || Number.isNaN(b) ? 0 : (a - b) / (2 * l.dx);
  // From under the roof the sky is what its mouth leaves, and the floor below is as dark: only what reaches a place without a roof is free.
  const sky = around((x, y, z) => { const i = Math.round((x - l.x0) / l.dx - 0.5), j = Math.round((y - l.y0) / l.dx - 0.5); if (i < 0 || j < 0 || i >= n || j >= n) return 1e9; const r = roof[j * n + i]!, low = z < l.h[j * n + i]!; return Number.isNaN(r) ? low ? 1e9 : 0.5 : low || z > r - 0.1 && z < r + OVER ? 0 : 0.5; }, 0.5, 40, true);
  const vert = (i: number, j: number, up: number): number => {
    const k = 2 * (j * n + i) + (up ? 1 : 0), old = had.get(k); if (old !== undefined) return old;
    const x = l.x0 + (i + 0.5) * l.dx, y = l.y0 + (j + 0.5) * l.dx, d = 1 + 0.25 * noise(x / 2.1, y / 2.1, 5, 3), v: V3 = up ? [0, -1, 0.15] : [g(Z(i + 1, j), Z(i - 1, j)), g(Z(i, j + 1), Z(i, j - 1)), -1], e = Math.hypot(...v), id = words.length / WORDS;
    words.push(bits(x - ex - t.mid[0]), bits(y - ey - t.mid[1]), bits(Z(i, j) + up - t.mid[2]), packNormal([v[0] / e, v[1] / e, v[2] / e]), (byte(0.30 * d) | byte(0.29 * d) << 8 | byte(0.255 * d) << 16 | Math.round(255 * sky([x, y, Z(i, j) + up], [v[0] / e, v[1] / e, v[2] / e])) << 24) >>> 0); had.set(k, id); return id;
  };
  for (let j = t.j; j < Math.min(n - 1, t.j + SIDE); j += step) for (let i = t.i; i < Math.min(n - 1, t.i + SIDE); i += step) {
    const a = Math.min(n - 1, i + step), b = Math.min(n - 1, j + step), q = [Z(i, j), Z(a, j), Z(a, b), Z(i, b)];
    if (q.some(Number.isNaN)) { if (!Number.isNaN(q[2]!) && !Number.isNaN(q[3]!)) { const p = vert(i, b, 0), r = vert(a, b, 0), s = vert(a, b, OVER), v = vert(i, b, OVER); index.push(p, r, s, p, s, v); } continue; }
    const p = vert(i, j, 0), r = vert(a, j, 0), s = vert(a, b, 0), v = vert(i, b, 0); index.push(p, s, r, p, v, s);
  }
  return { index: Uint32Array.from(index), words: Uint32Array.from(words) };
}
export const rockRoof = kind({
  id: 'rock-roof',
  under: ['body'],
  wanted: s => s.spheres.some(x => x.land?.place?.maker === 'n-cave') ? {} : null,
  place: {
    layers: [{ cellM: 32, reachM: 400 }],
    *items(ctx, cell): Iterable<Item<Tile>> {
      const made = ctx.body && madeCell(ctx.body, cell), land = made && nicheOf(made.maker);
      if (made && land) for (const [n, t] of tilesOf(land).entries()) { const p = made.there(...t.mid); if (made.uv(p)) yield { n, place: { frame: cell.frame, offset: [...p], turn: made.turn }, data: t }; }
    },
  },
  reachM: i => i.data.reachM,
  levels: [
    { error: (t: Tile) => ({ lengthM: t.reachM, light: 0.2 }), corners: 3, bytes: () => 0 },
    ...STEPS.map((s, i) => ({ error: (t: Tile) => ({ lengthM: 0.3 * s * t.cellM, light: 0.01 }), needs: { job: `roof${i}` }, bytes: () => 44 * (SIDE / s) ** 2 })),
  ],
  row: { fixed: { side: 'f32' } },
  fixed: (t: Tile) => ({ side: t.cellM }),
  solid: { estimateMs: 30, keep: NICHE_MAKER, faces: (t: Tile) => facesOf(mesh(t, 1), WORDS) },
  jobs: Object.fromEntries(STEPS.map((s, i) => [`roof${i}`, { estimateMs: 30, keep: `${NICHE_MAKER}|${s}`, run: (t: Tile) => mesh(t, s) }])),
  gpu: { sky: true, wgsl: `const ROOF_COLOURS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);\n${wgsl}` },
});
