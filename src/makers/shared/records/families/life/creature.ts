import { others } from '../../../../life/alien/town-plans/population';
import { type Axis, type Bone, bonesOf, type Cloth, cloths, type Limb, limbs, type Plan } from '../../../../life/fauna/plans/anatomy';
import { DESIGNS, type Design } from '../../../../life/fauna/plans/bodies';
import type { Cover } from '../../../../life/fauna/plans/cover';
import type { Family } from '../../family';
import type { Handles, NumberHandle, Path } from '../../form';
import { numberAt } from '../../places';
import { creatureSketch } from '../../sketch/creature';
import { legsCarry, stands } from './creature-laws';
import { causesOn } from '../home-world';
import { byFactor, tint } from '../near';

export type Animal = Pick<Design, 'plan' | 'coat' | 'glow' | 'soil'>;
export interface Grown { readonly limbs: readonly Limb[]; readonly bones: readonly Bone[]; readonly cloths: readonly Cloth[] }
const grow = (plan: Plan): Grown => { const L = limbs(plan); return { limbs: L, bones: bonesOf(L), cloths: cloths(plan, L) }; };

const kin = (axis: Axis): string => axis.id.replace(/[\d_]+/g, ' ').trim() || axis.id;
const list = (values: readonly unknown[] | undefined, at: Path): Path[] => values?.map((_, i) => [...at, i]) ?? [];
const present = (of: object, fields: readonly string[], at: Path): Path[] => fields.filter(f => Object.hasOwn(of, f) && Object.entries(of).some(([k, v]) => k === f && typeof v === 'number')).map(f => [...at, f]);
const lengthsOf = (a: Axis, at: Path): Path[] => a.pieces.map((_, i) => [...at, 'pieces', i, 0]);
const widthsOf = (a: Axis, at: Path): Path[] => [...list(a.w, [...at, 'w']), ...list(a.d, [...at, 'd'])];

const otherMetres = (plan: Plan): Path[] => [
  ['plan', 'cell'],
  ...plan.axes.flatMap((a, i): Path[] => [...list(a.root, ['plan', 'axes', i, 'root']), ...present(a, ['k', 'join', 'sole'], ['plan', 'axes', i])]),
  ...plan.flesh.flatMap((f, i) => present(f, ['w', 'd', 'k'], ['plan', 'flesh', i])),
  ...plan.sheets?.flatMap((s, i): Path[] => [['plan', 'sheets', i, 'thick'], ...list(s.h, ['plan', 'sheets', i, 'h'])]) ?? [],
  ...plan.eyes?.map((_, i): Path => ['plan', 'eyes', i, 'r']) ?? [],
  ...plan.fine?.map((_, i): Path => ['plan', 'fine', i, 'r']) ?? [],
];
const PIGMENTS = ['back', 'belly', 'mark', 'tran'] as const;
const pigmentsOf = (cover: Cover, at: Path): Path[] => [...PIGMENTS.filter(p => Array.isArray(cover[p])).map(p => [...at, p]), ...cover.tip ? [[...at, 'tip', 0]] : []];

function handles(animal: Animal): Handles {
  const { plan, coat, glow } = animal, numbers: Record<string, NumberHandle> = {}, lengths = new Map<string, Path[]>(), widths = new Map<string, Path[]>();
  plan.axes.forEach((a, i) => {
    const at = ['plan', 'axes', i], name = kin(a);
    lengths.set(name, [...lengths.get(name) ?? [], ...lengthsOf(a, at)]);
    widths.set(name, [...widths.get(name) ?? [], ...widthsOf(a, at)]);
  });
  const metres = (key: string, at: readonly Path[], hangs: number) => { numbers[key] = byFactor(numberAt(animal, at[0]!), at, 'm', { group: 'size', hangs }); };
  for (const [name, at] of lengths) metres(`${name} length`, at, 0.9);
  for (const [name, at] of widths) metres(`${name} width`, at, 0.9);
  metres('size of the rest', otherMetres(plan), 1);
  numbers.density = byFactor(plan.density, [['plan', 'density']], 'kg/m3', { by: 1.15 });
  const colours = Object.entries(coat ?? {}).flatMap(([hide, cover]) => pigmentsOf(cover, ['coat', hide]));
  if (colours.length) numbers.coat = tint(colours, 'reflectance');
  if (glow) numbers.glow = tint([['glow']], 'radiance');
  return { numbers, choices: {}, parts: Object.fromEntries(plan.axes.filter(a => !a.hidden).map(a => [a.id, { fits: `${a.does} of ${a.pieces.length}` }])) };
}

const longOf = (a: Axis): number => a.pieces.reduce((sum, [L]) => sum + L, 0);
function lentAxis(own: Axis, donor: Axis): Axis {
  const k = longOf(own) / longOf(donor), { d: _, n: __, soft: ___, ...place } = own;
  const pieces = donor.pieces.map(([L, pitch, yaw]): Axis['pieces'][number] => yaw === undefined ? [L * k, pitch] : [L * k, pitch, yaw]);
  return { ...place, pieces, w: donor.w.map(v => v * k), ...donor.d && { d: donor.d.map(v => v * k) }, ...donor.n !== undefined && { n: donor.n }, ...donor.soft !== undefined && { soft: donor.soft } };
}

const PEOPLES = new Set(others().map(p => p.id));
export const creatures: Family<Animal, Grown> = {
  name: 'creature', kind: 'creature',
  laws: [stands, legsCarry],
  originals: () => Object.entries(DESIGNS).map(([id, d]) => ({
    id: `creature:${id}`, name: id, author: 'hand', goesWith: [d.world], imagined: PEOPLES.has(id) ? 'peoples' : 'life', causes: causesOn(d.world),
    body: { plan: d.plan, ...d.coat && { coat: d.coat }, ...d.glow && { glow: d.glow }, ...d.soil && { soil: d.soil } },
  })),
  handles,
  lent(animal, slot, donor, donorSlot) {
    const given = donor.plan.axes.find(a => a.id === donorSlot);
    return given ? { ...animal, plan: { ...animal.plan, axes: animal.plan.axes.map(a => a.id === slot ? lentAxis(a, given) : a) } } : animal;
  },
  named: (animal, _, name) => ({ ...animal, plan: { ...animal.plan, name } }),
  build: animal => grow(animal.plan),
  rough: animal => creatureSketch(limbs(animal.plan), animal.coat),
};
