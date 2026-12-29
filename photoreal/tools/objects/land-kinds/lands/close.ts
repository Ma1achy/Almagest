// Close-ups: a patch of each material a few metres wide, seen from knee height, under a low and a high sun.
import { f2, mix, n2, smooth } from '../lib.ts'; import type { Land } from '../render.ts'; import { type Out, type Site, blank, over } from '../tiles.ts';
import { COL, ROCK, SOIL, earth, fill, ice, lay, mud, rock, rubble, salt, sand, snow, sulphur } from '../matter.ts'; import type { Entry } from '../scenes.ts';
const B = blank(), clear = (o: Out) => { o.h = 0; o.a = 1; o.f0 = 0.04; o.wet = 0; o.soft = 0; return o; };
/** Outcrop: rock with its own broken pieces and its own soil in the low places. */
const outcrop = (n: keyof typeof ROCK, soil: readonly number[], level: number, D: number, round = 0) => (Q: Site, S: Out) => { rock(ROCK[n]!, Q, S, 7); const l = level + 0.03 * f2(Q.x, Q.y, 1.4, 0.7, Q.fp, 90, 5) + 0.10 * Q.hollow(0.6), t = fill(S, l, 0.004 + Q.fp); if (t > 0) { clear(B); rubble(ROCK[n]!, D, 0.36, round, 0.6, Q, B, 60, soil, undefined, 0.003); B.h += l; lay(S, B, t); } };
interface Item { m: (Q: Site, S: Out) => void; lump?: number; tilt?: number }
const ITEMS: Record<string, Item> = {
  granite: { m: outcrop('granite', SOIL.grus, -0.055, 0.05), lump: 0.07 }, basalt: { m: outcrop('basalt', SOIL.black, -0.05, 0.05), lump: 0.06 }, sandstone: { m: outcrop('sandstone', SOIL.redDune, -0.10, 0.03), lump: 0.08, tilt: 0.05 }, limestone: { m: outcrop('limestone', SOIL.brown, -0.055, 0.05), lump: 0.08 },
  slate: { m: outcrop('slate', SOIL.grey, -0.005, 0.07), lump: 0.09, tilt: 0.1 }, chalk: { m: outcrop('chalk', SOIL.pale, -0.03, 0.05, 0.4), lump: 0.10 }, obsidian: { m: outcrop('obsidian', SOIL.black, -0.004, 0.05), lump: 0.09 }, 'red-soil': { m: (Q, S) => earth(SOIL.red, 0.03, Q, S, 5, ROCK.sandstone, 0.05), lump: 0.05 },
  clay: { m: (Q, S) => mud(SOIL.clay, 0.24, 1, Q, S, 5), lump: 0.015 }, salt: { m: (Q, S) => salt(Q, S, 5, 1.1, 0.35), lump: 0.01 }, gravel: { m: (Q, S) => { rubble(ROCK.granite!, 0.10, 0.92, 0.94, 0.42, Q, S, 5, SOIL.grus, [ROCK.granite!, ROCK.limestone!, ROCK.basalt!, ROCK.slate!, ROCK.quartzite!, ROCK.sandstone!], 0.003, 1.0); }, lump: 0.05 },
  'dune-sand': { m: (Q, S) => sand(SOIL.dune, Q, S, 5, 1.2), lump: 0.05 }, 'glacier-ice': { m: (Q, S) => ice(Q, S, 5), lump: 0.10 }, snow: { m: (Q, S) => snow(Q, S, 5, 0.15, 1.1), lump: 0.06 }, 'old-snow': { m: (Q, S) => snow(Q, S, 5, 1, 1.1, 1), lump: 0.05 }, 'sulphur-ground': { m: (Q, S) => sulphur(Q, S, 5, 0.55), lump: 0.08 },
};
export const CLOSE: Record<string, Entry> = {};
for (const [name, it] of Object.entries(ITEMS)) for (const [tag, el] of [['low', 22], ['high', 58]] as const) CLOSE[`m-${name}-${tag}`] = { make: (): Land => ({
  sky: { kind: 'air' }, sun: [el, 168], cam: { x: 0, y: 0, up: 0.62, yaw: 90, pitch: -27, fov: 58 }, K: 9, c0: 0.0006, spp: 5, around: [0.25, 0.23, 0.2],
  base: (x, y, fp) => (it.lump ?? 0.05) * (1.0 * f2(x, y, 2.3, 1.1, fp, 3, 4) + 2 * smooth(6, 120, Math.hypot(x, y)) * n2(x / 60, y / 60, 4)) + (it.tilt ?? 0) * y * smooth(30, 0, Math.abs(y)), matter: it.m }) };
void mix; void over; void COL;
