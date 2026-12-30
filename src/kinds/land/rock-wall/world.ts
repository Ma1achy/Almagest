import { KINDS } from '../../../engine/simulate/matter/kinds';
import { made } from '../../../engine/simulate/matter/mixture';
import { facesOf } from '../../../engine/simulate/solid/geometry/bodies';
import { worldKind } from '../../../engine/run/things/kind';
import type { Made } from '../../../makers/shared/records/things';
import type { Quat } from '../../../core/physics/matter/types';
import type { Vector3 } from '../../../core/physics/matter/types';
import { madeCell } from '../../../engine/run/things/ground/made';
import { packNormal } from '../../../core/math/geometry/normal';
import { GROUND_MAKER, VALLEY_MAKER, WALL_POINT, dropsOf, isRiver, wallAt, wallsOf, type Drop, type Maker } from '../../../makers/land/local-ground/core';
import type { Mist } from '../../../makers/shared/records/air/mist';
import { isStony } from '../../../makers/land/local-ground/makers';
import { seededTilesInCell, seededWallMesh, seededWallRock, type SeededWallTile } from './seeded';

export interface MadeTile { maker: Maker; wall: number; s0: number; z0: number; sideM: number; mid: Vector3; reachM: number;   corners: readonly [Vector3, Vector3, Vector3, Vector3]; snow: number;   drops?: readonly Drop[];   noise?: number }
export type Tile = MadeTile | SeededWallTile;
export const isSeededTile = (tile: Tile): tile is SeededWallTile => 'kind' in tile && tile.kind === 'seeded';
const SIDE_M = 240, FINE = [10, 40, 120, 300] as const, WORDS = 5, CELL = 2000, SEEN = 16000;
// source: valley.rs (walls)
const OVER = 1.75;

export function tilesOf(maker: Maker): MadeTile[] {
  return wallsOf(maker).flatMap((w, wall) => {
    const nz = Math.ceil(w.top * OVER / (SIDE_M * w.top / 500)), sideM = w.top * OVER / nz, ns = isRiver(maker) ? Math.ceil(w.long / sideM) : Math.floor(w.long / sideM), out: MadeTile[] = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < ns; i++) {
      const s0 = i * sideM, z0 = j * sideM, n = 5, p = wallAt(maker, wall, s0, z0, sideM / (n - 1), sideM / (n - 1), n, n, sideM / 8), at = (k: number): Vector3 => [p[k * WALL_POINT]!, p[k * WALL_POINT + 1]!, p[k * WALL_POINT + 2]!];
      const all = Array.from({ length: n * n }, (_, k) => at(k));
      const midAxis = (c: 0 | 1 | 2) => (Math.min(...all.map(q => q[c])) + Math.max(...all.map(q => q[c]))) / 2;
      const mid: Vector3 = [midAxis(0), midAxis(1), midAxis(2)];
      const own = (k: number): Vector3 => [all[k]![0] - mid[0], all[k]![1] - mid[1], all[k]![2] - mid[2]];
      const meanChan = (c: number) => all.reduce((a, _, k) => a + p[k * WALL_POINT + c]!, 0) / all.length;
      out.push({
        maker,
        wall,
        s0,
        z0,
        sideM,
        mid,
        reachM: Math.max(...all.map(q => Math.hypot(q[0] - mid[0], q[1] - mid[1], q[2] - mid[2]))) + 0.2 * sideM,
        corners: [own(0), own(n - 1), own(n * (n - 1)), own(n * n - 1)],
        snow: meanChan(6),
      });
    }
    const drops = isRiver(maker) ? dropsOf(maker) : [];
    if (drops.length) { const x = drops.reduce((a, d) => a + d.lip[0], 0) / drops.length, z = drops[0]!.lip[2] / 2, far = (t: MadeTile) => Math.hypot(t.mid[0] - x, t.mid[1] - drops[0]!.lip[1], t.mid[2] - z), t = out.reduce((a, b) => far(b) < far(a) ? b : a); t.drops = drops; t.noise = 150 + drops.length; t.reachM = Math.max(t.reachM, ...drops.map(d => Math.hypot(...d.lip.map((v, c) => v - t.mid[c]!)) + d.high + d.half + 6)); }
    return out;
  });
}
const known = new Map<Maker, MadeTile[]>(), tiles = (m: Maker) => { let t = known.get(m); if (!t) known.set(m, t = tilesOf(m)); return t; };

export function mesh(t: Tile, n: number): Made {
  if (isSeededTile(t)) return seededWallMesh(t, n);
  const d = t.sideM / n, m = n + 2, w = m + 2, p = wallAt(t.maker, t.wall, t.s0 - 1.5 * d, t.z0 - 1.5 * d, d, d, w, w, d), words = new Uint32Array(m * m * WORDS), f = new Float32Array(words.buffer), index = new Uint32Array((m - 1) * (m - 1) * 6);
  const at = (i: number, j: number, c: number) => p[((j + 1) * w + i + 1) * WALL_POINT + c]!, byte = (x: number) => Math.round(255 * Math.min(Math.max(x, 0), 1));
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const o = (j * m + i) * WORDS, a = [0, 1, 2].map(c => at(i + 1, j, c) - at(i - 1, j, c)), b = [0, 1, 2].map(c => at(i, j + 1, c) - at(i, j - 1, c)), g: [number, number, number] = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], l = Math.hypot(...g);
    for (let c = 0; c < 3; c++) f[o + c] = at(i, j, c) - t.mid[c]!;
    words[o + 3] = packNormal(l > 1e-9 ? g.map(x => x / l) as [number, number, number] : [0, 0, 1]);
    words[o + 4] = (byte(at(i, j, 6)) << 24) >>> 0;
  }
  let k = 0;
  for (let j = 0; j + 1 < m; j++) for (let i = 0; i + 1 < m; i++) { const o = j * m + i; index.set([o, o + 1, o + m, o + 1, o + m + 1, o + m], k); k += 6; }
  return { index, words };
}
const job = (n: number, estimateMs: number) => ({ estimateMs, keep: `${VALLEY_MAKER}.${GROUND_MAKER}|${n}`, run: (t: Tile) => mesh(t, n) });
export function item(n: number, place: { frame: string; offset: [number, number, number]; turn: Quat }, t: Tile) { return { n, place, data: t }; }

// source: local-ground/valley/src/valley.rs, rivers/src/water/falls.rs, rust/src/kinds.rs (gneiss)
function wallRock(tile: Tile) {
  if (isSeededTile(tile)) return seededWallRock(tile.record);
  const { maker } = tile;
  if (maker === 'valley') return KINDS.limestone();
  if (maker === 'falls curtain') return made('plain', {
    of: [['quartz', .3], ['albite', .3], ['orthoclase', .2], ['biotite', .2]],
    rough: .7, relief: .011, piece: [.003, 0, 0, 0], own: [],
  });
  return KINDS.basalt();
}

export const rockWall = worldKind({
  id: 'rock-wall',
  under: ['body'],
  wanted: s => s.spheres.some(x =>
    (x.land?.place && (x.land.place.maker === 'valley' || x.land.place.maker.startsWith('falls ')))
    || (x.land && !x.land.small && !x.land.made)) ? {} : null,
  place: {
    layers: [{ cellM: CELL, reachM: SEEN }],
    *items(ctx, cell) {
      const made = ctx.body && madeCell(ctx.body, cell), maker = made?.maker;
      if (made && maker && isStony(maker)) {
        for (const [n, t] of tiles(maker).entries()) { const p = made.there(...t.mid); if (made.uv(p)) yield item(n, { frame: cell.frame, offset: [...p], turn: made.turn }, t); }
        return;
      }
      yield* seededTilesInCell(ctx, cell);
    },
  },
  reachM: i => i.data.reachM,
  mist: (t): readonly Mist[] => (isSeededTile(t) ? [] : t.drops ?? []).map((d, nth, all) => ({
    is: 'drop',
    at: [d.lip[0] - t.mid[0], d.lip[1] - t.mid[1], d.lip[2] - t.mid[2]],
    out: [1, 0, 0],
    half: d.half,
    high: d.high,
    flow: d.flow,
    speed: d.speed,
    pull: d.pull,
    lip: d.lip,
    nth,
    one: all.length === 1,
    noise: isSeededTile(t) ? 150 : t.noise!,
  })),
  levels: [
    { error: t => ({ lengthM: 0.12 * t.sideM, light: 0.05 }), corners: 6, bytes: () => 0 },
    ...FINE.map((n, i) => ({ error: (t: Tile) => ({ lengthM: 0.3 * t.sideM / n, light: 0.01 }), needs: { job: `cut${i}` }, bytes: () => (n + 2) ** 2 * 4 * WORDS + (n + 1) ** 2 * 24 })),
  ],
  row: { fixed: { a: 'vec3f', b: 'vec3f', c: 'vec3f', d: 'vec3f', mid: 'vec3f', snow: 'f32', mat: 'material', cover: 'material' } },
  fixed: (t: Tile) => ({ a: t.corners[0], b: t.corners[1], c: t.corners[2], d: t.corners[3], mid: t.mid, snow: t.snow, mat: wallRock(t), cover: KINDS.snow() }),
  solid: { estimateMs: 600, stuff: wallRock, keep: `${VALLEY_MAKER}.${GROUND_MAKER}`, faces: (t: Tile) => facesOf(mesh(t, FINE[3]), WORDS) },
  jobs: Object.fromEntries(FINE.map((n, i) => [`cut${i}`, job(n, [5, 20, 120, 600][i]!)])),
});
