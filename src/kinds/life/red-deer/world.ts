import { omissionM } from '../../../engine/simulate/surface/measure';
import { facesOf } from '../../../engine/simulate/solid/geometry/bodies';
import { meshLevels } from '../../../engine/simulate/surface/level/mesh';
import { stream } from '../../../core/stream';
import { worldKind } from '../../../engine/run/things/kind';
import type { Item } from '../../../makers/shared/records/things';
import { substance } from '../../../core/physics/matter/substances/index';
import { NONE, materialRow, type MaterialRow, type Vector3 } from '../../../core/physics/matter/types';
import { inCell } from '../../../engine/run/things/place';
import { inFrame, standing } from '../../../core/physics/frames/stand';
import { figureRiseM } from '../../../makers/land/planet-sites/land/ground/datum-radius';
import type { Fine, Who } from '../../../makers/life/fauna/core';
import { BUILDER, CLIP_S } from '../../../makers/life/fauna/core';
import { CORNER, skin, tufts } from '../../../makers/life/fauna/mesh';
import { roundFor, wayOf, type Living } from '../../../makers/life/fauna/round';
import { phase, rate } from '../../../universe/time/clock';

type UnitInterval = number;

export interface Deer { form: Living; size: number; own: UnitInterval; ahead: UnitInterval; seenM: number }
export interface Part { number: number }

const SEEN_M = 900, LONG_M = 1.8, HIGH_M = 1.1, REACH_M = Math.hypot(LONG_M, HIGH_M + 0.7);
export const FORMS: Readonly<Record<'hind' | 'old-hind' | 'stag' | 'calf', Partial<Who>>> = { hind: { seed: 7 }, 'old-hind': { seed: 14, cond: -0.3 }, stag: { seed: 8, male: 1, rut: 0.6 }, calf: { seed: 5, age: 0.35 } };
export type FormId = keyof typeof FORMS;
const shared = new Map<string, Living>();
export function living(id: FormId, winter: boolean, gravity: number): Living {
  const g = Math.max(1, Math.round(gravity * 2) / 2), key = `${id} ${winter} ${g}`, had = shared.get(key);
  if (had) return had;
  const who: Who = { kind: 0, seed: 1, male: 0, age: 1, cond: 0, rut: 0, ...FORMS[id], winter: winter ? 1 : 0 }, made = { who, gravity: g, day: who.seed };
  shared.set(key, made); return made;
}
const PIECES: Part[] = [{ number: 0 }, { number: 1 }];
export function deerAt(n: number, place: Item<Deer>['place'], form: Living, size: number, own: number, ahead: number, lift?: (x: number, y: number) => number): Item<Deer, Part> {
  const ball = { at: [0, 0, HIGH_M] as const, reachM: REACH_M, count: 1 };
  return { n, place: { ...place, way: wayOf(roundFor(form).path, size, ahead, lift) }, data: { form, size, own, ahead, seenM: SEEN_M }, pieces: PIECES, groups: [{ ...ball, mesh: 0 }, { ...ball, mesh: 1 }], size };
}

const of = (id: string, rough: number): MaterialRow => materialRow({ sub: [substance(id), NONE, NONE, NONE], rough });
const MATTER = { pale: of('pale hair', 0.6), red: of('red hair', 0.55), dark: of('dark hair', 0.5), hide: of('dark hide', 0.3), horn: of('horn', 0.35), antler: of('antler', 0.6), eye: of('dark hide', 0.03), white: of('dark hide', 0.05) };
const FAR: Fine = { fine: 5, splits: 0, tufts: 0 }, COAT: Fine = { fine: 3, splits: 0, tufts: 20000 }, NEAR: Fine = { fine: 3, splits: 1, tufts: 0 };
const fits = (tempC: number, cover: number) => Math.exp(-(((tempC - 7) / 8) ** 2)) * Math.exp(-(((cover - 0.25) / 0.3) ** 2));
const CELL = 600;

export const redDeer = worldKind({
  id: 'red-deer',
  under: ['body'],
  settings: { amount: { default: 0, range: [0, 3], help: 'Herds where they find food, times what the land would feed.' } },
  place: {
    layers: [{ cellM: CELL, reachM: SEEN_M, local: 'climate' }],
    *items(ctx, cell) {
      const body = ctx.body;
      if (!body) return;
      const at = (dir: Vector3) => ({ body: body.id, dir, radiusM: body.radiusM }), u0 = 0.15 + 0.7 * ctx.chance(0, 1), v0 = 0.15 + 0.7 * ctx.chance(0, 2), middle = inCell(cell, u0, v0), year = ctx.fields.at('climate', at(middle));
      const mean = year.reduce((a, m) => a + m.kelvin, 0) / year.length - 273.15, rain = year.reduce((a, m) => a + m.rainMm, 0) / year.length * 365;
      if (ctx.chance(0, 0) >= 0.45 * ctx.settings.amount * fits(mean, ctx.fields.at('cover', at(middle)).share) * Math.min(1, rain / 500)) return;
      const many = 3 + Math.floor(6 * ctx.chance(0, 3)), step = 1 / CELL, height = (dir: Vector3) => body.radiusM + figureRiseM(body.land?.datum, body.radiusM, [...dir]) + ctx.fields.at('land.relief', at(dir));
      for (let k = 1; k <= many; k++) {
        const a = 2 * Math.PI * (k + 0.5 * ctx.chance(k, 1)) / many, r = (8 + 1.6 * many) * (0.75 + 0.5 * ctx.chance(k, 2)), u = u0 + r * step * Math.cos(a), v = v0 + r * step * Math.sin(a), dir = inCell(cell, u, v);
        if (ctx.fields.at('water.level', at(dir)) !== null) continue;
        const q = standing(dir), e = inFrame(q, [1, 0, 0]), n = inFrame(q, [0, 1, 0]), d = 3, by = (x: number, y: number): Vector3 => { const p = dir.map((c, i) => c + (e[i]! * x + n[i]! * y) / body.radiusM), l = Math.hypot(...p); return [p[0]! / l, p[1]! / l, p[2]! / l]; };
        const h = [by(d, 0), by(-d, 0), by(0, d), by(0, -d)].map(height), sx = (h[0]! - h[1]!) / (2 * d), sy = (h[2]! - h[3]!) / (2 * d);
        if (Math.hypot(sx, sy) > 0.35) continue;
        const up = dir.map((c, i) => c - e[i]! * sx - n[i]! * sy), l = Math.hypot(...up), foot = (h[0]! + h[1]! + h[2]! + h[3]!) / 4, id: FormId = k === 1 && ctx.chance(0, 4) < 0.35 ? 'stag' : ctx.chance(k, 3) < 0.2 ? 'calf' : ctx.chance(k, 3) < 0.55 ? 'old-hind' : 'hind';
        const offset: [number, number, number] = [dir[0] * foot, dir[1] * foot, dir[2] * foot], turn = standing([up[0]! / l, up[1]! / l, up[2]! / l], 2 * Math.PI * ctx.chance(k, 4));
        const lift = (x: number, y: number) => { const p = inFrame(turn, [x, y, 0]).map((c, i) => c + offset[i]!), r = Math.hypot(...p); return height([p[0]! / r, p[1]! / r, p[2]! / r]) - r; };
        yield deerAt(k, { frame: cell.frame, offset, turn }, living(id, mean < 3, body.gravity), 0.94 + 0.12 * ctx.chance(k, 5), ctx.chance(k, 6), ctx.chance(k, 7), lift);
      }
    },
  },
  reachM: ({ data: d }) => d.size * (HIGH_M + REACH_M),
  ...meshLevels<Deer, Living>({
    version: 'deer-' + BUILDER, of: d => d.form, scale: d => d.size, whole: 4,
    bytes: (_, l) => [0, 1.2e6, 1.2e6, 2.8e6, 6e6, 1.1e7][l]!,
    start: [{ corners: [60, 0] }], featureM: (d, l) => d.size * LONG_M / 4 ** l,
    meshes: [
      { names: ['skin1', 'skin2', 'skin3', 'skin3', 'skin4'], estimateMs: 9000,
        make: (a, l) => skin(a, l <= 2 ? FAR : l === 5 ? NEAR : COAT),
        rows: m => ({ stride: CORNER, head: m.words[2]!, keep: [4, 5] }),
        radiusPx: l => l === 1 ? 48 : undefined },
      { names: [null, null, null, 'tufts', 'tufts'], estimateMs: 5000, make: a => tufts(a, COAT),
        omission: { base: 0, measureM: (a, b) => omissionM(facesOf(a, CORNER, a.words[2]), facesOf(b, CORNER, b.words[2])) } },
    ],
  }),
  row: { fixed: { size: 'f32', own: 'f32', seen: 'f32', pale: 'material', red: 'material', dark: 'material', hide: 'material', horn: 'material', antler: 'material', eye: 'material', white: 'material' }, time: { now: 'f32' } },
  fixed: (d: Deer) => ({ size: d.size, own: d.own, seen: d.seenM, ...MATTER }),
  time: (d, t) => ({ now: (phase(t, rate(CLIP_S)) + d.ahead) % 1 }),
  piece: { row: { fixed: { number: 'u32' } }, values: (p: Part) => ({ number: p.number }) },
  fields: { reads: ['land.relief', 'water.level', 'climate', 'cover'] },
});
export const someDeer = (n: number, place: Item<Deer>['place'], id: FormId, ahead = stream(n, 'animal.ahead') / 2 ** 32): Item<Deer, Part> => deerAt(n, place, living(id, false, 9.81), 1, stream(n, 'animal.own') / 2 ** 32, ahead);
