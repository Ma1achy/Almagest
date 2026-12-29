/**
 * What lives in the seas of generated worlds (src/alien-seas/wild.ts): stalks, reefs, swimmers, mats and the lamps of the deep, grown once for a world, taken apart into
 * windows of some ten metres (src/alien-seas/heaps.ts) and set out anew in every square of its own sea floor: other windows, turned anyhow, thick here and thin there, every thing as high over that floor as it stood
 * over its maker's. Imagined: only where the planet's record carries a seed of such life and its sea meets their needs.
 */
import type { LaidMaker } from '../../craft/laid/scene';
import { type Copy, item, laidKind } from '../../craft/laid/kind';
import { cellMiddle, inCell } from '../../engine/place';
import { inFrame, standing } from '../../engine/stand';
import type { Lamp } from '../../engine/surface/lamps';
import type { V3 } from '../../engine/matter/types';
import { seaMaker } from '../../alien-seas/seas';
import { heapFor, patchy } from '../../alien-seas/heaps';
import { type Ask, type Grown, grownIn, movedBy, sceneOf, type WildSea, wildSea, type Zone, zoneAt } from '../../alien-seas/wild';

/** Width of a square, m. And how far off it is there: clear sea lets nobody see farther, but from the air. */
const SQUARE = 52, SEEN = 180;
/** Nothing that belongs under water comes nearer to its skin, m, or stands in less water. */
const SKIN = 0.5, LEAST = 1.5;
/** Places for windows along a side of a square; as many again between them, where life is thick. */
const ROWS = 5;
/** Knots of the net of two metres on which a square reads its floor, along a side: windows hang over its edges by ten metres. */
const NET = 64;
const maker: LaidMaker<Ask> = { version: `wild-2 ${seaMaker.version}`, scene: sceneOf };
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

export const seaWild = laidKind('sea-wild', maker, {
  under: ['body'], imagined: true, alone: true, sceneMs: 90000, soft: (a: Ask) => !('heaps' in a), fields: { reads: ['land.height', 'water.depth'] },
  wanted: s => s.spheres.some(x => wildSea(x.land?.planet)) ? {} : null,
  layers: [{ cellM: SQUARE, reachM: SEEN }],
  *items(ctx, cell) {
    const body = ctx.body, planet = body?.land?.planet, sea = wildSea(planet); if (!body || !planet || !sea) return;
    const R = body.radiusM, mid = cellMiddle(cell, R).dir, at = (dir: V3) => ({ body: body.id, dir, radiusM: R });
    // Under the sea and not under a lake: its floor lies under the world's zero, and there is water on it.
    const floor = (dir: V3): number | null => { const h = ctx.fields.at('land.height', at(dir)); return h < 0 && ctx.fields.at('water.depth', at(dir)) > 0 ? h : null; };
    if (floor(mid) === null) return;
    const turn = standing(mid), [x, y] = [inFrame(turn, [1, 0, 0]), inFrame(turn, [0, 1, 0])] as const, origin: [number, number, number] = [mid[0] * R, mid[1] * R, mid[2] * R];
    const seed = planet.imagined!, there = (a: number, b: number): V3 => { const v = [0, 1, 2].map(k => origin[k]! + a * x[k]! + b * y[k]!), l = Math.hypot(...v); return [v[0]! / l, v[1]! / l, v[2]! / l]; }, heights = new Float64Array(NET * NET).fill(NaN);
    /** Of a knot of that net; none: endless depth. */
    const read = (i: number, j: number): number => { const k = (i + NET / 2) * NET + j + NET / 2; if (Math.abs(i) >= NET / 2 || Math.abs(j) >= NET / 2) return -Infinity; let h = heights[k]!; if (h !== h) heights[k] = h = floor(there(2 * i, 2 * j)) ?? -Infinity; return h; };
    /** The floor at a spot of the square's own axes; null: no sea there. On a net of two metres: neighbours go up and down together. */
    const under = (a: number, b: number): number | null => {
      const i = Math.floor(a / 2), j = Math.floor(b / 2), u = a / 2 - i, v = b / 2 - j, h = (read(i, j) * (1 - u) + read(i + 1, j) * u) * (1 - v) + (read(i, j + 1) * (1 - u) + read(i + 1, j + 1) * u) * v; return h > -Infinity ? h : null;
    };
    /** What each water of the square has got so far: by shape, its copies. */
    const got = new Map<Zone, { grown: Grown; copies: Map<number, Copy[]>; lamps: Lamp[] }>(), of = (zone: Zone) => got.get(zone) ?? got.set(zone, { grown: grownIn(sea as WildSea, zone), copies: new Map(), lamps: [] }).get(zone)!;
    for (let n = 0; n < 2 * ROWS * ROWS; n++) {
      const between = n >= ROWS * ROWS, [i, j] = [n % ROWS, Math.floor(n / ROWS) % ROWS], push = between ? 1 : 0.5, p = inCell(cell, (i + push + 0.7 * (ctx.chance(n, 1) - 0.5)) / ROWS, (j + push + 0.7 * (ctx.chance(n, 2) - 0.5)) / ROWS), d = [0, 1, 2].map(k => (p[k]! - mid[k]!) * R), [a0, b0] = [dot(d, x), dot(d, y)];
      // Thick and thin by the place, not by the square.
      const thick = 0.6 * patchy(seed, p.map(v => v * R), 70) + 0.4 * patchy(seed + 1, p.map(v => v * R), 24); if (ctx.chance(n, 3) > (between ? 4 * (thick - 0.55) : 0.25 + 1.6 * (thick - 0.2))) continue;
      const deep = under(a0, b0), zone = deep === null ? undefined : zoneAt(sea, -deep * (0.88 + 0.24 * ctx.chance(n, 4))); if (deep === null || !zone) continue;
      const mine = of(zone), { stood, lamps, heaps } = mine.grown; if (!heaps.length) continue;
      const heap = heaps[heapFor(heaps, ctx.chance(n, 5))]!, angle = 2 * Math.PI * ctx.chance(n, 6), size = 0.8 * 1.6 ** ctx.chance(n, 7), [c, s] = [size * Math.cos(angle), size * Math.sin(angle)], at = (q: readonly [number, number]): [number, number] => [a0 + c * q[0] - s * q[1], b0 + s * q[0] + c * q[1]];
      // Rock and what sits on it keep together: they go with the plane of the floor under the whole window.
      const hung = zone.on === 'skin', side = (a: number, b: number) => under(a, b) ?? deep, sx = (side(a0 + 4, b0) - side(a0 - 4, b0)) / 8, sy = (side(a0, b0 + 4) - side(a0, b0 - 4)) / 8;
      const height = ([a, b]: readonly [number, number], up: number, loose: boolean): number | null => {
        const h = under(a, b); if (h === null) return null; const z = hung ? size * up : size * up + (loose ? h : deep + sx * (a - a0) + sy * (b - b0)); return (hung ? up > -30 && z > h + 1 : h < -LEAST && z < -SKIN) ? z : null;
      };
      for (const m of heap.of) {
        const spot = at(m.at), z = height(spot, m.up, m.loose); if (z === null) continue; const { laid } = stood[m.shape]!, copy = laid.copies[m.copy]!; let l = mine.copies.get(m.shape); if (!l) mine.copies.set(m.shape, l = []);
        l.push({ m: movedBy(laid, copy.m, angle, size, [spot[0], spot[1], z]) as unknown as Copy['m'], tint: copy.tint });
      }
      for (const l of heap.lamps) { const spot = at(l.at), z = height(spot, l.up, false); if (z !== null) mine.lamps.push({ ...lamps[l.lamp]!.lamp, p: [...spot, z] }); }
    }
    const place = { frame: cell.frame, offset: origin, turn };
    for (const [zone, { grown, copies, lamps }] of got) { let lit: Lamp[] = lamps; for (const k of [...copies.keys()].sort((a, b) => a - b)) { yield item(100000 * sea.zones.indexOf(zone) + k, place, { shape: grown.stood[k]!.laid.shape, copies: copies.get(k)! }, [], lit); lit = []; } }
  },
});
