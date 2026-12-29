/**
 * Red deer in small herds on cool open ground. A few grown forms are shared by all of them (src/makers/fauna); each has its own size, place and moment in its round of feeding,
 * walking and looking about. All of it follows from the record and the clock.
 */
import { stream } from '../../core/stream';
import { kind, type Item, type Made } from '../../engine/kind';
import { substance } from '../../engine/matter/substances';
import { NONE, materialRow, type MaterialRow, type V3 } from '../../core/matter-types';
import { inCell } from '../../engine/place';
import { inFrame, standing } from '../../engine/stand';
import type { Fine, Who } from '../../makers/fauna/core';
import { BUILDER, CLIP_S } from '../../makers/fauna/core';
import faunaWgsl from '../../makers/fauna/fauna.wgsl?raw';
import { skin, tufts } from '../../makers/fauna/mesh';
import { roundFor, wayOf, type Living } from '../../makers/fauna/round';
import { phase, rate } from '../../universe/clock';
import deerWgsl from './deer.wgsl?raw';

/** `size`: over the grown form's; `own`: 0 to 1; `ahead`: how far it is in its round when the clock stands at nought, 0 to 1. */
export interface Deer { form: Living; size: number; own: number; ahead: number; seenM: number }
/** Skin or tufts: which follows from the group's mesh. */
export interface Part { number: number }

/** Farthest one is drawn, m; how far it reaches from the middle of its trunk with neck and antlers, and how high that is, m. */
const SEEN = 900, LONG = 1.8, HIGH = 1.1, REACH = Math.hypot(LONG, HIGH + 0.7);
export const FORMS: Readonly<Record<'hind' | 'old-hind' | 'stag' | 'calf', Partial<Who>>> = { hind: { seed: 7 }, 'old-hind': { seed: 14, cond: -0.3 }, stag: { seed: 8, male: 1, rut: 0.6 }, calf: { seed: 5, age: 0.35 } };
export type FormId = keyof typeof FORMS;
const shared = new Map<string, Living>();
/** The same object for the same animal: a job is then asked for once. */
export function living(id: FormId, winter: boolean, gravity: number): Living {
  const g = Math.max(1, Math.round(gravity * 2) / 2), key = `${id} ${winter} ${g}`, had = shared.get(key);
  if (had) return had;
  const who: Who = { kind: 0, seed: 1, male: 0, age: 1, cond: 0, rut: 0, ...FORMS[id], winter: winter ? 1 : 0 }, made = { who, gravity: g, day: who.seed };
  shared.set(key, made); return made;
}
const PIECES: Part[] = [{ number: 0 }, { number: 1 }];
export function deerAt(n: number, place: Item<Deer>['place'], form: Living, size: number, own: number, ahead: number, lift?: (x: number, y: number) => number): Item<Deer, Part> {
  const ball = { at: [0, 0, HIGH] as const, reachM: REACH, count: 1 };
  // Its place goes round with it, over the ground as it lies.
  return { n, place: { ...place, way: wayOf(roundFor(form).path, size, ahead, lift) }, data: { form, size, own, ahead, seenM: SEEN }, pieces: PIECES, groups: [{ ...ball, mesh: 0 }, { ...ball, mesh: 1 }], size };
}

const of = (id: string, rough: number): MaterialRow => materialRow({ sub: [substance(id), NONE, NONE, NONE], rough });
const MATTER = { pale: of('pale hair', 0.6), red: of('red hair', 0.55), dark: of('dark hair', 0.5), hide: of('dark hide', 0.3), horn: of('horn', 0.35), antler: of('antler', 0.6), eye: of('dark hide', 0.03), white: of('dark hide', 0.05) };
/**
 * How far a level may be off, m. The first is a trunk alone, without neck and legs: it stands there until a job is done.
 * The others are measured against a skin grown fine at once (core/examples/levels.rs): 99.9 % of it lies nearer, but for the cubes of the first. The fifth has the skin of the fourth and the tufts of the coat on it.
 */
const OFF = [1.3, 0.045, 0.02, 0.009, 0.006, 0.0025] as const;
const FINE: readonly (Fine & { cell: number })[] = [{ fine: 5, splits: 0, tufts: 0, cell: 0.028 }, { fine: 5, splits: 0, tufts: 0, cell: 0 }, { fine: 3, splits: 0, tufts: 20000, cell: 0 }, { fine: 3, splits: 1, tufts: 0, cell: 0 }];
const MS = [2000, 2000, 5000, 9000];
/** How well deer do at a mean warmth, C, and under trees: they keep to the edge of woods. */
const fits = (c: number, cover: number) => Math.exp(-(((c - 7) / 8) ** 2)) * Math.exp(-(((cover - 0.25) / 0.3) ** 2));
const CELL = 600;

export const redDeer = kind({
  id: 'red-deer',
  under: ['body'],
  // None by themselves until their picture holds beside the old one.
  settings: { amount: { default: 0, range: [0, 3], help: 'Herds where they find food, times what the land would feed.' } },
  place: {
    layers: [{ cellM: CELL, reachM: SEEN }],
    *items(ctx, cell) {
      const body = ctx.body;
      if (!body) return;
      const at = (dir: V3) => ({ body: body.id, dir, radiusM: body.radiusM }), u0 = 0.15 + 0.7 * ctx.chance(0, 1), v0 = 0.15 + 0.7 * ctx.chance(0, 2), middle = inCell(cell, u0, v0), year = ctx.fields.at('climate', at(middle));
      const mean = year.reduce((a, m) => a + m.kelvin, 0) / year.length - 273.15, rain = year.reduce((a, m) => a + m.rainMm, 0) / year.length * 365;
      // Grass wants rain; a herd's range is a few square kilometres.
      if (ctx.chance(0, 0) >= 0.45 * ctx.settings.amount * fits(mean, ctx.fields.at('cover', at(middle)).share) * Math.min(1, rain / 500)) return;
      const many = 3 + Math.floor(6 * ctx.chance(0, 3)), step = 1 / CELL, height = (dir: V3) => body.radiusM + ctx.fields.at('land.height', at(dir));
      for (let k = 1; k <= many; k++) {
        // Rounds may touch, bodies may not: each has a place of its own on a ring about the herd's middle.
        const a = 2 * Math.PI * (k + 0.5 * ctx.chance(k, 1)) / many, r = (8 + 1.6 * many) * (0.75 + 0.5 * ctx.chance(k, 2)), u = u0 + r * step * Math.cos(a), v = v0 + r * step * Math.sin(a), dir = inCell(cell, u, v);
        if (ctx.fields.at('water.level', at(dir)) !== null) continue;
        // It stands square to the ground under its round, as far as that is not steep.
        const q = standing(dir), e = inFrame(q, [1, 0, 0]), n = inFrame(q, [0, 1, 0]), d = 3, by = (x: number, y: number): V3 => { const p = dir.map((c, i) => c + (e[i]! * x + n[i]! * y) / body.radiusM), l = Math.hypot(...p); return [p[0]! / l, p[1]! / l, p[2]! / l]; };
        const h = [by(d, 0), by(-d, 0), by(0, d), by(0, -d)].map(height), sx = (h[0]! - h[1]!) / (2 * d), sy = (h[2]! - h[3]!) / (2 * d);
        if (Math.hypot(sx, sy) > 0.35) continue;
        const up = dir.map((c, i) => c - e[i]! * sx - n[i]! * sy), l = Math.hypot(...up), foot = (h[0]! + h[1]! + h[2]! + h[3]!) / 4, id: FormId = k === 1 && ctx.chance(0, 4) < 0.35 ? 'stag' : ctx.chance(k, 3) < 0.2 ? 'calf' : ctx.chance(k, 3) < 0.55 ? 'old-hind' : 'hind';
        const offset: [number, number, number] = [dir[0] * foot, dir[1] * foot, dir[2] * foot], turn = standing([up[0]! / l, up[1]! / l, up[2]! / l], 2 * Math.PI * ctx.chance(k, 4));
        const lift = (x: number, y: number) => { const p = inFrame(turn, [x, y, 0]).map((c, i) => c + offset[i]!), r = Math.hypot(...p); return height([p[0]! / r, p[1]! / r, p[2]! / r]) - r; };
        yield deerAt(k, { frame: cell.frame, offset, turn }, living(id, mean < 3, body.gravity), 0.94 + 0.12 * ctx.chance(k, 5), ctx.chance(k, 6), ctx.chance(k, 7), lift);
      }
    },
  },
  reachM: ({ data: d }) => d.size * (HIGH + REACH),
  levels: OFF.map((lengthM, l) => ({
    error: () => ({ lengthM, light: 0.01 }), bytes: () => [0, 1e6, 1.2e6, 2.8e6, 6e6, 1.1e7][l]!, ...l < 4 && { whole: true as const },
    ...l ? { needs: { job: `skin${l < 4 ? l : l - 1}` } } : { corners: 60 }, more: [l > 3 ? { needs: { job: 'tufts' } } : { corners: 0 }],
  })),
  row: { fixed: { size: 'f32', own: 'f32', seen: 'f32', pale: 'material', red: 'material', dark: 'material', hide: 'material', horn: 'material', antler: 'material', eye: 'material', white: 'material' }, time: { now: 'f32' } },
  fixed: (d: Deer) => ({ size: d.size, own: d.own, seen: d.seenM, ...MATTER }),
  time: (d, t) => ({ now: (phase(t, rate(CLIP_S)) + d.ahead) % 1 }),
  piece: { row: { fixed: { number: 'u32' } }, values: (p: Part) => ({ number: p.number }) },
  jobs: {
    ...Object.fromEntries(FINE.map((f, i) => [`skin${i + 1}`, { estimateMs: MS[i]!, keep: BUILDER, of: (d: Deer) => d.form, run: (a: Living): Made => skin(a, f, f.cell) }])),
    tufts: { estimateMs: MS[2]!, keep: BUILDER, of: (d: Deer) => d.form, run: (a: Living): Made => tufts(a, FINE[2]!) },
  },
  fields: { reads: ['land.height', 'water.level', 'climate', 'cover'] },
  gpu: { wgsl: `${faunaWgsl}\n${deerWgsl}` },
});
/** Deer number `n` of nobody's herd, for scenes. */
export const someDeer = (n: number, place: Item<Deer>['place'], id: FormId, ahead = stream(n, 'animal.ahead') / 2 ** 32): Item<Deer, Part> => deerAt(n, place, living(id, false, 9.81), 1, stream(n, 'animal.own') / 2 ** 32, ahead);
