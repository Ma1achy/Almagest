/**
 * Rock that hangs over on the places of the old picture makers: arches, caps of rock pillars. The page of ground below keeps its height; the rock is cut from the maker's own
 * solid (land-makers/hanging.ts), column by column of a lattice that all columns share, so that they meet. Form, relief and colour are the maker's.
 */
import { hasHanging, type HangingRock } from '../../land-makers/hanging';
import { siteMaker, type Painting, type SiteMaker } from '../../land-makers/site';
import { EAST, NORTH, PLACE } from '../../land-makers/landforms/scene';
import { facesOf } from '../../engine/solid/bodies';
import { kind, type Made } from '../../engine/kind';
import { substance } from '../../engine/matter/substances';
import type { V3 } from '../../engine/matter/types';
import { cellMiddle, inCell } from '../../engine/place';
import { around } from '../../engine/light/around';
import { packNormal } from '../../engine/surface/ball';
import { standing } from '../../engine/stand';
import { faceOf } from '../../photometric/body/land/cube';
import { onOld, siteOf } from '../../photometric/body/land/made';
import { PAINT_UM } from '../../photometric/body/land/paint';
import wgsl from './rock.wgsl?raw';

/** A column of the lattice, `i` and `j` of its `side` on the plane; where rock is in it, m; and how much face it has, m2, about. */
export interface Column { site: string; side: number; i: number; j: number; low: number; high: number; faceM2: number; /** Round the cubes in which it was found, from the column's middle, m, and its colour there: what stands until the first is cut. */ from: V3; to: V3; sent: V3 }
export const SIDE = 16, WORDS = 5;
/** Squares along a column's side at each level with a mesh. */
const FINE = [8, 20, 48, 128] as const, BLOCK = 4;
/** Rock of a hillside; rock of a close scene in small columns; and walls of mountains in wide ones. */
const LAYERS = [{ cellM: 160, reachM: 700 }, { cellM: 12, reachM: 45 }, { cellM: 1000, reachM: 9500 }] as const, layerOf = (r: HangingRock) => { const side = r.side ?? SIDE; return side < 8 ? 1 : side > 32 ? 2 : 0; };
/** The broken surface comes and goes with the width that is asked for, m: so much more is looked at. */
const loose = (side: number) => Math.min(0.5, side / 8);
const makers = (site: string): SiteMaker & { hangs: HangingRock } => { const m = siteMaker(site, PAINT_UM); if (!m.hangs) throw new Error(`Nothing hangs over at ${site}`); return m as SiteMaker & { hangs: HangingRock }; };

/** Whether rock can be in a column, and between which heights: cubes of a quarter of its side are asked at their middles. */
export function columnAt(site: string, i: number, j: number): Column | null {
  const { hangs: r } = makers(site), side = r.side ?? SIDE, b = side / 4, reach = b * 0.87 + loose(side); const m = makers(site), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let full = 0;
  const [from, to] = r.range((i + 0.5) * side, (j + 0.5) * side); if (to <= from) return null;
  for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) for (let z = from + b / 2; z < to + b / 2; z += b) if (Math.abs(r.gap(i * side + (u + 0.5) * b, j * side + (v + 0.5) * b, z, b / 2)) / r.scale < reach) { full++; [u * b, v * b, z - b / 2].forEach((x, a) => { lo[a] = Math.min(lo[a]!, x); hi[a] = Math.max(hi[a]!, x + b); }); }
  if (!full) return null;
  const low = lo[2]! - b / 2, high = hi[2]! + b / 2, mid = [side / 2, side / 2, (low + high) / 2], one: Painting = { sent: new Float64Array(3), rough: 0, soil: false }; m.paint(i * side + (lo[0]! + hi[0]!) / 2, j * side + (lo[1]! + hi[1]!) / 2, hi[2]! - b / 2, 1, b, one, [0, -0.7071, 0.7071]);
  return { site, side, i, j, low, high, faceM2: full * b * b * 0.8, from: lo.map((x, a) => x - mid[a]!) as unknown as V3, to: hi.map((x, a) => x - mid[a]!) as unknown as V3, sent: [...one.sent].map(x => Math.sqrt(Math.min(Math.max(x, 0), 1))) as unknown as V3 };
}
/** Middle of a column on the plane, m. */
const middle = (c: Column): V3 => [(c.i + 0.5) * c.side, (c.j + 0.5) * c.side, (c.low + c.high) / 2];

/** The face of the rock in a column, `n` squares a side: one corner in each cube that the face passes, where it passes on average (surface nets). It goes one square past its sides, over its neighbour's, which has the same corners there. */
export function mesh(c: Column, n: number): Made {
  const m = makers(c.site), r = m.hangs, d = c.side / n, mid = middle(c), X0 = c.i * c.side, Y0 = c.j * c.side, z0 = Math.floor(c.low / d) - 1, nz = Math.ceil(c.high / d) + 2 - z0, W = n + 3, at = (x: number, y: number, z: number) => ((z * W + y + 1) * W) + x + 1;
  const value = new Float32Array(W * W * nz).fill(NaN), read = (x: number, y: number, z: number): number => { const o = at(x, y, z); let v = value[o]!; if (v !== v) v = value[o] = r.gap(X0 + x * d, Y0 + y * d, (z0 + z) * d, d); return v; };
  const id = new Int32Array(W * W * nz).fill(-1), pos: number[] = [], reach = (BLOCK * d * 0.87 + loose(c.side)) * r.scale;
  for (let bz = 0; bz < nz - 1; bz += BLOCK) for (let by = -1; by <= n; by += BLOCK) for (let bx = -1; bx <= n; bx += BLOCK) {
    if (Math.abs(r.gap(X0 + (bx + BLOCK / 2) * d, Y0 + (by + BLOCK / 2) * d, (z0 + bz + BLOCK / 2) * d, d)) > reach) continue;
    for (let z = bz; z < Math.min(bz + BLOCK, nz - 1); z++) for (let y = by; y < Math.min(by + BLOCK, n + 1); y++) for (let x = bx; x < Math.min(bx + BLOCK, n + 1); x++) {
      const v = [read(x, y, z), read(x + 1, y, z), read(x, y + 1, z), read(x + 1, y + 1, z), read(x, y, z + 1), read(x + 1, y, z + 1), read(x, y + 1, z + 1), read(x + 1, y + 1, z + 1)];
      let k = 0, px = 0, py = 0, pz = 0;
      for (let a = 0; a < 8; a++) for (const e of [1, 2, 4]) { if (a & e) continue; const p = v[a]!, q = v[a | e]!; if (p < 0 === q < 0) continue; const t = p / (p - q); px += (a & 1) + (e === 1 ? t : 0); py += (a >> 1 & 1) + (e === 2 ? t : 0); pz += (a >> 2) + (e === 4 ? t : 0); k++; }
      if (!k) continue;
      id[at(x, y, z)] = pos.length / 3; pos.push(X0 + (x + px / k) * d, Y0 + (y + py / k) * d, (z0 + z + pz / k) * d);
    }
  }
  const count = pos.length / 3, words = new Uint32Array(Math.max(count, 1) * WORDS), f = new Float32Array(words.buffer), one: Painting = { sent: new Float64Array(3), rough: 0, soil: false }, e = 0.4 * d, byte = (x: number) => Math.round(255 * Math.sqrt(Math.min(Math.max(x, 0), 1)));
  // Under it and in its hollows the sky is as small as the solid leaves it.
  const wide = c.side / 20, sky = around((x, y, z) => r.gap(x, y, z, wide) / r.scale, wide, 2.5 * c.side);
  for (let k = 0; k < count; k++) {
    const x = pos[3 * k]!, y = pos[3 * k + 1]!, z = pos[3 * k + 2]!, g = r.gap(x, y, z, 0.5 * d), N: V3 = [r.gap(x + e, y, z, 0.5 * d) - g, r.gap(x, y + e, z, 0.5 * d) - g, r.gap(x, y, z + e, 0.5 * d) - g], l = Math.hypot(...N) || 1, up = Math.max(0.02, N[2] / l);
    f.set([x - mid[0], y - mid[1], z - mid[2]], k * WORDS); words[k * WORDS + 3] = packNormal([N[0] / l, N[1] / l, N[2] / l]);
    m.paint(x, y, z, Math.sqrt(Math.max(0, 1 - up * up)) / up, d, one, [N[0] / l, N[1] / l, N[2] / l]); words[k * WORDS + 4] = byte(one.sent[0]!) | byte(one.sent[1]!) << 8 | byte(one.sent[2]!) << 16 | Math.round(255 * sky([x, y, z], [N[0] / l, N[1] / l, N[2] / l])) << 24;
  }
  const index: number[] = [], quad = (a: number, b: number, c_: number, e_: number, turn: boolean) => { if (a < 0 || b < 0 || c_ < 0 || e_ < 0) return; if (turn) index.push(a, b, c_, b, e_, c_); else index.push(a, c_, b, b, c_, e_); };
  // An edge of the lattice that goes through the face has four cubes round it: they make a square, wound so that it looks out of the rock.
  for (let z = 1; z < nz - 1; z++) for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) {
    const o = at(x, y, z), v = value[o]!; if (v !== v) continue; const i = (a: number, b: number, c_: number) => id[at(x + a, y + b, z + c_)]!;
    const X = value[o + 1]!, Y = value[o + W]!, Z = value[o + W * W]!;
    if (X === X && v < 0 !== X < 0) quad(i(0, -1, -1), i(0, 0, -1), i(0, -1, 0), i(0, 0, 0), v < 0);
    if (Y === Y && v < 0 !== Y < 0) quad(i(-1, 0, -1), i(-1, 0, 0), i(0, 0, -1), i(0, 0, 0), v < 0);
    if (Z === Z && v < 0 !== Z < 0) quad(i(-1, -1, 0), i(0, -1, 0), i(-1, 0, 0), i(0, 0, 0), v < 0);
  }
  return { index: new Uint32Array(index), words };
}

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
/** The plane's axes stand as the maker laid them on the world (landforms/scene.ts): east is x, north y. */
export const TURN = standing(onOld(PLACE), Math.PI);
/** A point of the plane, m, in the world's own frame, m from its middle. */
export function there(r: Pick<HangingRock, 'R' | 'from' | 'lies'>, x: number, y: number, z: number): V3 { const X = (x - r.from[0]) / r.R, Y = (y - r.from[1]) / r.R, g = r.lies ? 1 / Math.sqrt(1 + X * X + Y * Y) : 1, up = r.lies ? 1 : Math.sqrt(1 - X * X - Y * Y), k = g * (r.R + z); return onOld([0, 1, 2].map(i => (PLACE[i]! * up + EAST[i]! * X + NORTH[i]! * Y) * k) as unknown as [number, number, number]) as V3; }
export function columnsIn(site: string, box: readonly [number, number, number, number]): Column[] {
  const S = makers(site).hangs.side ?? SIDE, out: Column[] = []; for (let j = Math.floor(box[1] / S); j * S < box[3]; j++) for (let i = Math.floor(box[0] / S); i * S < box[2]; i++) { const c = columnAt(site, i, j); if (c) out.push(c); }
  return out;
}
export const item = (n: number, frame: string, c: Column) => ({ n, place: { frame, offset: [...there(makers(c.site).hangs, ...middle(c))] as [number, number, number], turn: TURN }, data: c });

export const hangingRock = kind({
  id: 'hanging-rock',
  under: ['body'],
  wanted: s => s.spheres.some(x => { const m = x.land?.made && siteOf(x.land.made); return !!m && hasHanging(m.site); }) ? {} : null,
  place: {
    layers: LAYERS,
    *items(ctx, cell) {
      const made = ctx.body?.land?.made, site = made && siteOf(made); if (!site || !hasHanging(site.site)) return;
      const r = makers(site.site).hangs, S = r.side ?? SIDE; if (layerOf(r) !== (cell.layer ?? 0)) return; const mid = cellMiddle(cell, r.R), P = onOld(PLACE), E = onOld(EAST), N = onOld(NORTH); if (dot(mid.dir, P) < 0.5) return;
      const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => { const d = inCell(cell, u!, v!); return [dot(d, E) * r.R + r.from[0], dot(d, N) * r.R + r.from[1]] as const; }), xs = corners.map(c => c[0]), ys = corners.map(c => c[1]), n = 2 ** cell.level;
      for (const [k, c] of columnsIn(site.site, [Math.min(...xs) - S, Math.min(...ys) - S, Math.max(...xs) + S, Math.max(...ys) + S]).entries()) {
        // Each column belongs to the one cell that holds its middle.
        const it = item(k, cell.frame, c), a = faceOf(it.place.offset); if (a.face === cell.at[0] && Math.floor((a.u + 1) / 2 * n) === cell.at[1] && Math.floor((a.v + 1) / 2 * n) === cell.at[2]) yield it;
      }
    },
  },
  reachM: i => Math.hypot(i.data.side * 0.75, i.data.side * 0.75, (i.data.high - i.data.low) / 2 + 1),
  levels: [
    { error: (c: Column) => ({ lengthM: 0.4 * c.side, light: 0.3 }), corners: 36, bytes: () => 0 },
    ...FINE.map((n, i) => ({ error: (c: Column) => ({ lengthM: 0.35 * c.side / n, light: 0.01 }), needs: { job: `cut${i}` }, bytes: (c: Column) => c.faceM2 * 1.4 * (n / c.side) ** 2 * (4 * WORDS + 24) })),
  ],
  row: { fixed: { low: 'vec3f', high: 'vec3f', sent: 'vec3f' } },
  fixed: (c: Column) => ({ low: c.from, high: c.to, sent: c.sent }),
  // Not the finest, which takes 2 s a column: off by an eighth of a metre in the usual one.
  solid: { estimateMs: 300, faces: (c: Column) => facesOf(mesh(c, FINE[2]), WORDS) },
  jobs: Object.fromEntries(FINE.map((n, i) => [`cut${i}`, { estimateMs: [10, 60, 300, 2000][i]!, run: (c: Column) => mesh(c, n) }])),
  gpu: { sky: true, wgsl: `const HANGING_COLOURS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);\n${wgsl}` },
});
