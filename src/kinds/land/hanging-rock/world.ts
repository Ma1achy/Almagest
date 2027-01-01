import { noteFault } from '../../../core/workers/spawn';
import { failed, succeeded, type Result } from '../../../core/result';
import { hasHanging, type HangingRock } from '../../../makers/land/terrain/hanging';
import { recordedSite, siteMaker, type SiteFault, type Painting, type SiteMaker } from '../../../makers/land/terrain/site';
import { EAST, NORTH, PLACE } from '../../../makers/land/terrain/landforms/scene';
import { facesOf } from '../../../engine/simulate/solid/geometry/bodies';
import { worldKind } from '../../../engine/run/things/kind';
import { atOnce } from '../../../makers/cosmos/galaxy/slices';
import type { Made } from '../../../makers/shared/records/things';
import type { Vector3 } from '../../../core/physics/matter/types';
import { cellMiddle, inCell } from '../../../engine/run/things/place';
import { around } from '../../../engine/simulate/light/around';
import { packNormalShare } from '../../../core/math/geometry/normal';
import { faceOf } from '../../../core/math/geometry/cube';
import { siteOf, TURN, there } from '../../../makers/land/planet-sites/site-place';
import { PAINT_UM } from '../../../core/physics/matter/substances/paint';

type Metres = number;

export interface Column {
  site: string;
  side: Metres;
  i: number;
  j: number;
  low: Metres;
  high: Metres;
  faceM2: number;
  from: Vector3;
  to: Vector3;
  sent: Vector3;
}
export const SIDE = 16, WORDS = 5;
const FINE = [8, 20, 48, 128] as const, BLOCK = 4;
// source: columns of column-coast in Node, 2 m wide and 10 high, processor time
const MS = [160, 660, 4600, 30000] as const;
// source: OURS, a hand that cuts a rock is free for something nearer after so long, and for the corners of one step
const SLICE_MS = 40, CORNERS = 64;
const LAYERS = [{ cellM: 160, reachM: 700 }, { cellM: 12, reachM: 45 }, { cellM: 1000, reachM: 9500 }] as const, layerOf = (r: HangingRock) => { const side = r.side ?? SIDE; return side < 8 ? 1 : side > 32 ? 2 : 0; };
const loose = (side: number) => Math.min(0.5, side / 8);
type RockFault = SiteFault | { kind: 'overhang'; id: string };
type RockMaker = SiteMaker & { hangs: HangingRock };
function makers(site: string): Result<RockMaker, RockFault> {
  const made = siteMaker(site, PAINT_UM);
  if (!made.ok) return made;
  const { hangs } = made.value;
  if (!hangs) return failed({ kind: 'overhang', id: site });
  return succeeded({ ...made.value, hangs });
}

export function columnAt(site: string, i: number, j: number): Result<Column | null, RockFault> {
  const made = makers(site);
  return made.ok ? succeeded(column(made.value, site, i, j)) : made;
}
function column(m: RockMaker, site: string, i: number, j: number): Column | null {
  const { hangs: r } = m, side = r.side ?? SIDE, b = side / 4, reach = b * 0.87 + loose(side); const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let full = 0;
  const [from, to] = r.range((i + 0.5) * side, (j + 0.5) * side); if (to <= from) return null;
  for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) for (let z = from + b / 2; z < to + b / 2; z += b) if (Math.abs(r.gap(i * side + (u + 0.5) * b, j * side + (v + 0.5) * b, z, b / 2)) / r.scale < reach) { full++; [u * b, v * b, z - b / 2].forEach((x, a) => { lo[a] = Math.min(lo[a]!, x); hi[a] = Math.max(hi[a]!, x + b); }); }
  if (!full) return null;
  const low = lo[2]! - b / 2, high = hi[2]! + b / 2, mid = [side / 2, side / 2, (low + high) / 2], one: Painting = { sent: new Float64Array(3), rough: 0, soil: false }; m.paint(i * side + (lo[0]! + hi[0]!) / 2, j * side + (lo[1]! + hi[1]!) / 2, hi[2]! - b / 2, 1, b, one, [0, -0.7071, 0.7071]);
  return {
    site,
    side,
    i,
    j,
    low,
    high,
    faceM2: full * b * b * 0.8,
    from: [lo[0]! - mid[0]!, lo[1]! - mid[1]!, lo[2]! - mid[2]!],
    to: [hi[0]! - mid[0]!, hi[1]! - mid[1]!, hi[2]! - mid[2]!],
    sent: [
      Math.sqrt(Math.min(Math.max(one.sent[0]!, 0), 1)),
      Math.sqrt(Math.min(Math.max(one.sent[1]!, 0), 1)),
      Math.sqrt(Math.min(Math.max(one.sent[2]!, 0), 1)),
    ],
  };
}
const middle = (c: Column): Vector3 => [(c.i + 0.5) * c.side, (c.j + 0.5) * c.side, (c.low + c.high) / 2];

export const mesh = (c: Column, n: number): Made => atOnce(meshSteps(c, n));
export function* meshSteps(c: Column, n: number): Generator<void, Made> {
  const m = recordedSite(c.site, PAINT_UM), r = m.hangs!, d = c.side / n, mid = middle(c), X0 = c.i * c.side, Y0 = c.j * c.side, z0 = Math.floor(c.low / d) - 1, nz = Math.ceil(c.high / d) + 2 - z0, W = n + 3, at = (x: number, y: number, z: number) => ((z * W + y + 1) * W) + x + 1;
  const value = new Float32Array(W * W * nz).fill(NaN), read = (x: number, y: number, z: number): number => { const o = at(x, y, z); let v = value[o]!; if (v !== v) v = value[o] = r.gap(X0 + x * d, Y0 + y * d, (z0 + z) * d, d); return v; };
  const id = new Int32Array(W * W * nz).fill(-1), pos: number[] = [], reach = (BLOCK * d * 0.87 + loose(c.side)) * r.scale;
  for (let bz = 0; bz < nz - 1; bz += BLOCK) for (let by = -1; by <= n; by += BLOCK, yield) for (let bx = -1; bx <= n; bx += BLOCK) {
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
  const wide = c.side / 20, sky = around((x, y, z) => r.gap(x, y, z, wide) / r.scale, wide, 2.5 * c.side);
  for (let k = 0; k < count; k++) {
    if (k % CORNERS === 0) yield;
    const x = pos[3 * k]!, y = pos[3 * k + 1]!, z = pos[3 * k + 2]!, g = r.gap(x, y, z, 0.5 * d), N: Vector3 = [r.gap(x + e, y, z, 0.5 * d) - g, r.gap(x, y + e, z, 0.5 * d) - g, r.gap(x, y, z + e, 0.5 * d) - g], l = Math.hypot(...N) || 1, up = Math.max(0.02, N[2] / l);
    f.set([x - mid[0], y - mid[1], z - mid[2]], k * WORDS); one.facing = undefined;
    m.paint(x, y, z, Math.sqrt(Math.max(0, 1 - up * up)) / up, d, one, [N[0] / l, N[1] / l, N[2] / l]); words[k * WORDS + 3] = packNormalShare(one.facing ?? [N[0] / l, N[1] / l, N[2] / l], one.matte ?? 1);
    words[k * WORDS + 4] = byte(one.sent[0]!) | byte(one.sent[1]!) << 8 | byte(one.sent[2]!) << 16 | Math.round(255 * sky([x, y, z], [N[0] / l, N[1] / l, N[2] / l])) << 24;
  }
  const index: number[] = [], quad = (a: number, b: number, c_: number, e_: number, turn: boolean) => { if (a < 0 || b < 0 || c_ < 0 || e_ < 0) return; if (turn) index.push(a, b, c_, b, e_, c_); else index.push(a, c_, b, b, c_, e_); };
  for (let z = 1; z < nz - 1; z++, yield) for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) {
    const o = at(x, y, z), v = value[o]!; if (v !== v) continue; const i = (a: number, b: number, c_: number) => id[at(x + a, y + b, z + c_)]!;
    const X = value[o + 1]!, Y = value[o + W]!, Z = value[o + W * W]!;
    if (X === X && v < 0 !== X < 0) quad(i(0, -1, -1), i(0, 0, -1), i(0, -1, 0), i(0, 0, 0), v < 0);
    if (Y === Y && v < 0 !== Y < 0) quad(i(-1, 0, -1), i(-1, 0, 0), i(0, 0, -1), i(0, 0, 0), v < 0);
    if (Z === Z && v < 0 !== Z < 0) quad(i(-1, -1, 0), i(0, -1, 0), i(-1, 0, 0), i(0, 0, 0), v < 0);
  }
  return { index: new Uint32Array(index), words };
}

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export function columnsIn(site: string, box: readonly [number, number, number, number]): Result<Column[], RockFault> {
  const made = makers(site);
  return made.ok ? succeeded(columns(made.value, site, box)) : made;
}
function columns(m: RockMaker, site: string, box: readonly [number, number, number, number]): Column[] {
  const S = m.hangs.side ?? SIDE, out: Column[] = []; for (let j = Math.floor(box[1] / S); j * S < box[3]; j++) for (let i = Math.floor(box[0] / S); i * S < box[2]; i++) { const c = column(m, site, i, j); if (c) out.push(c); }
  return out;
}
export const item = (n: number, frame: string, c: Column) => ({ n, place: { frame, offset: [...there(recordedSite(c.site, PAINT_UM).hangs!, ...middle(c))] as [number, number, number], turn: TURN }, data: c });

export const hangingRock = worldKind({
  id: 'hanging-rock',
  under: ['body'],
  wanted: s => s.spheres.some(x => { const m = x.land?.made && siteOf(x.land.made); return !!m && hasHanging(m.site); }) ? {} : null,
  place: {
    layers: LAYERS,
    *items(ctx, cell) {
      const made = ctx.body?.land?.made, site = made && siteOf(made); if (!site || !hasHanging(site.site)) return;
      const rock = makers(site.site);
      if (!rock.ok) { noteFault(`No overhang at '${rock.error.id}'. Leaving it out.`, rock.error.kind); return; }
      const r = rock.value.hangs, S = r.side ?? SIDE; if (layerOf(r) !== (cell.layer ?? 0)) return; const mid = cellMiddle(cell, r.R); if (dot(mid.dir, PLACE) < 0.5) return;
      const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([u, v]) => { const d = inCell(cell, u!, v!); return [dot(d, EAST) * r.R + r.from[0], dot(d, NORTH) * r.R + r.from[1]] as const; }), xs = corners.map(c => c[0]), ys = corners.map(c => c[1]), n = 2 ** cell.level;
      for (const [k, c] of columns(rock.value, site.site, [Math.min(...xs) - S, Math.min(...ys) - S, Math.max(...xs) + S, Math.max(...ys) + S]).entries()) {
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
  solid: { estimateMs: 300, keep: 'hanging-2', faces: (c: Column) => facesOf(mesh(c, FINE[2]), WORDS) },
  jobs: Object.fromEntries(FINE.map((n, i) => [`cut${i}`, { estimateMs: MS[i]!, ...i && { keep: 'hanging-2' }, run: (c: Column) => mesh(c, n),
    steps: (c: Column) => meshSteps(c, n), sliceMs: () => SLICE_MS }])),
});
