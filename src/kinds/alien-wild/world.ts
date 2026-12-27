/**
 * What grows of an alien land on a generated world (src/makers/alien/wild): the old makers' plants, moved by the world's seed within their own plans, on the ground and by the causes of the world itself.
 * Imagined: only where the planet's record carries a seed of such life, and only where that world meets the needs of one of the lands.
 */
import type { Cell, PlaceContext } from '../../engine/kind';
import type { Lamp } from '../../core/light/lamp';
import { grownCell } from '../../engine/things/made-land';
import type { Ground as Grown } from '../../makers/flora/sites/grown';
import { type Copy, item, laidKind } from '../../makers/craft/laid/kind';
import type { V3 } from '../../makers/craft/laid/scene';
import type { Land as Ground } from '../planet/land/ground/relief';
import { grows } from '../planet/land/ground/relief';
import { draw } from '../../core/chain';
import { along } from '../../makers/alien/living-ground/kit.ts';
import { type Land, landOf, lightAt } from '../../makers/alien/wild/claim';
import { plants, sizeOf } from '../../makers/alien/wild/stand';
import { FORMS, formFor, formOf, wildMaker } from '../../makers/alien/wild/form';

/** Plants up to so high, m, stand in cells so wide and are there to this far off, m: the old lands showed a plant to some 490 times its height. */
export const BANDS = [{ to: 0.42, cellM: 16, reachM: 55 }, { to: 1.3, cellM: 48, reachM: 190 }, { to: 4.5, cellM: 130, reachM: 650 }, { to: Infinity, cellM: 400, reachM: 2400 }] as const;
const bandOf = (sizeM: number) => BANDS.findIndex(b => sizeM < b.to);
const lands = new WeakMap<object, Land | null>();
/** The wild land of a world's ground, or null. */
export function wildOn(ground: Ground | undefined): Land | null {
  const p = ground?.planet; if (!p || p.imagined === undefined || !grows(ground)) return null;
  let l = lands.get(p); if (l === undefined) lands.set(p, l = landOf(p.imagined, p, p.past?.star ?? 5772)); return l;
}

export const alienWild = laidKind('alien-wild', wildMaker, {
  under: ['body'], imagined: true, sceneMs: 150, fields: { reads: ['land.height', 'water.depth'] },
  wanted: s => s.spheres.some(x => wildOn(x.land)) ? {} : null,
  layers: BANDS.map(({ cellM, reachM }) => ({ cellM, reachM })),
  *items(ctx: PlaceContext<any>, cell: Cell) {
    const body = ctx.body, land = wildOn(body?.land), made = land && grownCell(body!, cell, ctx.fields); if (!land || !made) return;
    const ground = made.grown as Grown, { causes } = ground.of, face = cell.at[0];
    let n = 0; const { name, seed, home, still } = land, key = { name, seed, home, ...still && { still } }, place = { frame: cell.frame, offset: [...made.origin] as [number, number, number], turn: made.turn };
    for (const [q, s] of land.sorts.entries()) {
      const first = n; n += FORMS;
      if (bandOf(s.g.size * (s.size ?? [0.4, 1.2])[1]!) !== cell.layer) continue;
      const by: Copy[][] = Array.from({ length: FORMS }, () => []), lit: Lamp[][] = by.map(() => []);
      for (const p of plants(land, q, face, made.box, (x, y) => causes.at(face, x, y), (x, y) => causes.dir(face, x, y), (x, y) => causes.crowds(face, x, y))) {
        const z = ground.base(p.x, p.y), o = made.there(p.x, p.y, z - 0.015 * s.g.size); if (!made.uv(o) || ground.deep(p.x, p.y) > 0) continue;
        const u = (use: string) => draw(p.seed, `wild.${use}`), h = causes.at(face, p.x, p.y), d = causes.dir(face, p.x, p.y), light = lightAt(land, d), form = formFor(s, u('form'), light[0] * d[0]! + light[1] * d[1]! + light[2] * d[2]!), size = sizeOf(s, p), off = made.own(o);
        // What turns its leaves to the light has its own x under it, but for a small turn (makers/alien/wild-worlds/grow.ts `sheer`).
        const to = s.g.plant?.face ? made.own([o[0] + light[0], o[1] + light[1], o[2] + light[2]]).map((v, c) => v - off[c]!) : null, yaw = to ? Math.atan2(to[1]!, to[0]!) + 0.32 * (u('turn') - 0.5) : 2 * Math.PI * u('turn');
        // It stands up, a little out of the slope, with a lean and a girth of its own.
        const up: [number, number, number] = [-0.3 * h.gx + 0.14 * (u('lean') - 0.5), -0.3 * h.gy + 0.14 * (u('lean-b') - 0.5), 1], m = [...along(up, [Math.cos(yaw), Math.sin(yaw), 0], [off[0], off[1], off[2]], size)], stout = 0.9 + 0.2 * u('stout'), t = 0.84 + 0.32 * u('tone');
        for (let r = 0; r < 3; r++) { m[4 * r] = m[4 * r]! * stout; m[4 * r + 1] = m[4 * r + 1]! * stout; }
        by[form]!.push({ m, tint: [t * (0.93 + 0.14 * u('hue')), t, t * (0.95 + 0.1 * u('hue-b'))] });
      }
      for (const [form, copies] of by.entries()) {
        if (!copies.length) continue;
        const { shape, lamp } = formOf(key, q, form);
        // Neighbours of a small kind light their ground as one.
        if (lamp) { const wide = 6 * s.g.size, boxes = new Map<string, { l: Lamp; w: number }>(); for (const { m } of copies) { const k2 = Math.hypot(m[2]!, m[6]!, m[10]!) ** 2, p = [0, 1, 2].map(r => m[4 * r]! * lamp.p[0] + m[4 * r + 1]! * lamp.p[1] + m[4 * r + 2]! * lamp.p[2] + m[4 * r + 3]!) as unknown as V3, at = `${Math.floor(p[0] / wide)},${Math.floor(p[1] / wide)}`, had = boxes.get(at); if (!had) { boxes.set(at, { l: { p, r: lamp.r * Math.sqrt(k2), i: lamp.i.map(v => v * k2) as unknown as V3 }, w: k2 }); continue; } const f = k2 / (had.w + k2); had.w += k2; had.l = { p: had.l.p.map((v, c) => v + f * (p[c]! - v)) as unknown as V3, r: Math.max(had.l.r, Math.hypot(...p.map((v, c) => v - had.l.p[c]!)) / 2), i: had.l.i.map((v, c) => v + lamp.i[c]! * k2) as unknown as V3 }; } lit[form] = [...boxes.values()].map(x => x.l); }
        yield item(first + form, place, { shape, copies }, undefined, lit[form]);
      }
    }
  },
});
