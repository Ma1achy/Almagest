/**
 * Walls of rock of a place made by hand (src/ground): a sheet over way along and height, cut into tiles. Its form, colour and snow are the maker's own (valley/src/valley.rs, rock.rs, tint.rs).
 * The ground's pages have the mountain behind it, set back a little, so that shadow and horizon are the ground's.
 */
import { facesOf } from '../../engine/solid/bodies';
import { kind, type Made, type Quat } from '../../engine/kind';
import { substance } from '../../engine/matter/substances';
import type { V3 } from '../../engine/matter/types';
import { madeCell } from '../../engine/made-land';
import { packNormal } from '../../engine/surface/ball';
import { GROUND_MAKER, VALLEY_MAKER, WALL_POINT, dropsOf, isRiver, wallAt, wallsOf, type Drop, type Maker } from '../../ground/core';
import type { Mist } from '../../engine/surface/mist';
import { isStony } from '../../ground/makers';
import wgsl from './wall.wgsl?raw';

/** `s0`, `z0`: where the tile begins; `sideM`: its length and height. `mid`: its middle on the place's axes; its corners are counted from there. */
export interface Tile { maker: Maker; wall: number; s0: number; z0: number; sideM: number; mid: V3; reachM: number; /** Its four corners on its own axes, and its mean colours, for the farthest form. */ corners: readonly [V3, V3, V3, V3]; sent: V3; /** The water that falls before this wall; one tile has all of it. */ drops?: readonly Drop[]; /** The seed of its lips' edge. */ noise?: number }
/** Side of a tile of a wall 500 m high, m; a higher wall has larger ones. Squares along a side at each level with a mesh, and words a corner. */
const SIDE = 240, FINE = [10, 40, 120, 300] as const, WORDS = 5, CELL = 2000, SEEN = 16000;
/** The face goes on over the crest, back into the hill: so far, in heights of the rock (valley.rs `walls`). */
const OVER = 1.75;

export function tilesOf(maker: Maker): Tile[] {
  return wallsOf(maker).flatMap((w, wall) => {
    const nz = Math.ceil(w.top * OVER / (SIDE * w.top / 500)), sideM = w.top * OVER / nz, ns = isRiver(maker) ? Math.ceil(w.long / sideM) : Math.floor(w.long / sideM), out: Tile[] = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < ns; i++) {
      const s0 = i * sideM, z0 = j * sideM, n = 5, p = wallAt(maker, wall, s0, z0, sideM / (n - 1), sideM / (n - 1), n, n, sideM / 8), at = (k: number): V3 => [p[k * WALL_POINT]!, p[k * WALL_POINT + 1]!, p[k * WALL_POINT + 2]!];
      const all = Array.from({ length: n * n }, (_, k) => at(k)), mid = [0, 1, 2].map(c => (Math.min(...all.map(q => q[c]!)) + Math.max(...all.map(q => q[c]!))) / 2) as unknown as V3, own = (k: number): V3 => all[k]!.map((x, c) => x - mid[c]!) as unknown as V3;
      out.push({ maker, wall, s0, z0, sideM, mid, reachM: Math.max(...all.map(q => Math.hypot(...q.map((x, c) => x - mid[c]!)))) + 0.2 * sideM, corners: [own(0), own(n - 1), own(n * (n - 1)), own(n * n - 1)], sent: [3, 4, 5].map(c => all.reduce((a, _, k) => a + p[k * WALL_POINT + c]!, 0) / all.length) as unknown as V3 });
    }
    // The tile that the water lands before carries it.
    const drops = isRiver(maker) ? dropsOf(maker) : [];
    if (drops.length) { const x = drops.reduce((a, d) => a + d.lip[0], 0) / drops.length, z = drops[0]!.lip[2] / 2, far = (t: Tile) => Math.hypot(t.mid[0] - x, t.mid[1] - drops[0]!.lip[1], t.mid[2] - z), t = out.reduce((a, b) => far(b) < far(a) ? b : a); t.drops = drops; t.noise = 150 + drops.length; t.reachM = Math.max(t.reachM, ...drops.map(d => Math.hypot(...d.lip.map((v, c) => v - t.mid[c]!)) + d.high + d.half + 6)); }
    return out;
  });
}
const known = new Map<Maker, Tile[]>(), tiles = (m: Maker) => { let t = known.get(m); if (!t) known.set(m, t = tilesOf(m)); return t; };

/** A tile of `n` squares a side, half a square over its edges on all sides: tiles of two levels side by side leave no crack. */
export function mesh(t: Tile, n: number): Made {
  // One more point round about, for the normals.
  const d = t.sideM / n, m = n + 2, w = m + 2, p = wallAt(t.maker, t.wall, t.s0 - 1.5 * d, t.z0 - 1.5 * d, d, d, w, w, d), words = new Uint32Array(m * m * WORDS), f = new Float32Array(words.buffer), index = new Uint32Array((m - 1) * (m - 1) * 6);
  const at = (i: number, j: number, c: number) => p[((j + 1) * w + i + 1) * WALL_POINT + c]!, byte = (x: number) => Math.round(255 * Math.min(Math.max(x, 0), 1));
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const o = (j * m + i) * WORDS, a = [0, 1, 2].map(c => at(i + 1, j, c) - at(i - 1, j, c)), b = [0, 1, 2].map(c => at(i, j + 1, c) - at(i, j - 1, c)), g: [number, number, number] = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], l = Math.hypot(...g);
    for (let c = 0; c < 3; c++) f[o + c] = at(i, j, c) - t.mid[c]!;
    words[o + 3] = packNormal(l > 1e-9 ? g.map(x => x / l) as [number, number, number] : [0, 0, 1]);
    words[o + 4] = (byte(Math.sqrt(at(i, j, 3))) | byte(Math.sqrt(at(i, j, 4))) << 8 | byte(Math.sqrt(at(i, j, 5))) << 16 | byte(at(i, j, 6)) << 24) >>> 0;
  }
  let k = 0;
  for (let j = 0; j + 1 < m; j++) for (let i = 0; i + 1 < m; i++) { const o = j * m + i; index.set([o, o + 1, o + m, o + 1, o + m + 1, o + m], k); k += 6; }
  return { index, words };
}
const job = (n: number, estimateMs: number) => ({ estimateMs, keep: `${VALLEY_MAKER}.${GROUND_MAKER}|${n}`, run: (t: Tile) => mesh(t, n) });
export function item(n: number, place: { frame: string; offset: [number, number, number]; turn: Quat }, t: Tile) { return { n, place, data: t }; }

export const rockWall = kind({
  id: 'rock-wall',
  under: ['body'],
  wanted: s => s.spheres.some(x => x.land?.place && (x.land.place.maker === 'valley' || x.land.place.maker === 'mountain lake' || x.land.place.maker.startsWith('falls '))) ? {} : null,
  place: {
    layers: [{ cellM: CELL, reachM: SEEN }],
    *items(ctx, cell) {
      const made = ctx.body && madeCell(ctx.body, cell), maker = made?.maker;
      if (!made || !maker || !isStony(maker)) return;
      for (const [n, t] of tiles(maker).entries()) { const p = made.there(...t.mid); if (made.uv(p)) yield item(n, { frame: cell.frame, offset: [...p], turn: made.turn }, t); }
    },
  },
  reachM: i => i.data.reachM,
  mist: (t): readonly Mist[] => (t.drops ?? []).map((d, nth, all) => ({ is: 'drop', at: d.lip.map((v, c) => v - t.mid[c]!) as unknown as V3, out: [1, 0, 0], half: d.half, high: d.high, flow: d.flow, speed: d.speed, pull: d.pull, lip: d.lip, nth, one: all.length === 1, noise: t.noise! })),
  // Off by a share of a square's side: the face steps back and forth by about as much as its beds are thick.
  levels: [
    { error: t => ({ lengthM: 0.12 * t.sideM, light: 0.05 }), corners: 6, bytes: () => 0 },
    ...FINE.map((n, i) => ({ error: (t: Tile) => ({ lengthM: 0.3 * t.sideM / n, light: 0.01 }), needs: { job: `cut${i}` }, bytes: () => (n + 2) ** 2 * 4 * WORDS + (n + 1) ** 2 * 24 })),
  ],
  row: { fixed: { a: 'vec3f', b: 'vec3f', c: 'vec3f', d: 'vec3f', sent: 'vec3f' } },
  fixed: (t: Tile) => ({ a: t.corners[0], b: t.corners[1], c: t.corners[2], d: t.corners[3], sent: t.sent }),
  solid: { estimateMs: 600, keep: `${VALLEY_MAKER}.${GROUND_MAKER}`, faces: (t: Tile) => facesOf(mesh(t, FINE[3]), WORDS) },
  jobs: Object.fromEntries(FINE.map((n, i) => [`cut${i}`, job(n, [5, 20, 120, 600][i]!)])),
  gpu: { wgsl: `const WALL_COLOURS = vec4u(${[1, 2, 3].map(k => `${substance(`maker colour ${k}`)}u`).join(', ')}, ${substance('maker dark')}u);\n${wgsl}` },
});
