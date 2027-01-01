import { expect, it } from 'vitest';
import { fieldsWith, type GroundNow } from '../../../../../src/engine/run/fields/near';
import { cellsRound, placeContext, settingsOf } from '../../../../../src/engine/run/things/place';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';
import { tree } from '../../../../../src/kinds/life/tree/index';

const R = 6e6, across = (d: readonly number[]) => Math.atan2(d[1]!, d[0]!) * R;
/** A river 30 m wide along y = 0, ground that rises one in fifty from it, a mild wet year. */
const bank: GroundNow = { relief: (d: readonly number[]) => 90 + 0.02 * (Math.abs(across(d)) - 15), broken: () => 0, water: (d: readonly number[]) => Math.abs(across(d)) < 15 ? 90 : null };
const climate = { id: 'mild', under: ['body'], fields: { owns: [{ id: 'mild', field: 'climate', value: () => Array.from({ length: 12 }, () => ({ kelvin: 283, rainMm: 1.9, wind: [0, 0, 0] })) }] } } as unknown as AnyKind;
function sorts(settings: Record<string, unknown>): Map<string, number[]> {
  const g = { body: 'a', frame: 'ground', radiusM: R, gravity: 9.8, seed: 3, eyeM: [R + 1.6, 0, 0] as [number, number, number] }, f = fieldsWith([climate, tree], bank), s = settingsOf(tree, settings), out = new Map<string, number[]>();
  for (const [layer, l] of tree.place!.layers.entries()) for (const c of cellsRound(g, l.cellM, Math.min(l.reachM, 450)).map(c => ({ ...c, layer }))) for (const i of tree.place!.items(placeContext(tree, c, g, f, s), c)) out.set(i.data.form.species, [...out.get(i.data.form.species) ?? [], Math.abs(across(i.place.offset))]);
  return out;
}
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

it('oaks alone unless asked', () => { expect([...sorts({}).keys()]).toEqual(['oak']); });
it('a river has its own trees, alder and willow nearest the water', () => {
  const m = sorts({ sorts: 'river' }); console.log([...m].map(([k, v]) => `${k} ${v.length} at ${mean(v).toFixed(0)} m`).join(', '));
  for (const id of m.keys()) expect(['willow', 'alder', 'ash', 'elder', 'hawthorn']).toContain(id);
  expect(m.get('willow')!.length).toBeGreaterThan(5); expect(mean(m.get('alder')!)).toBeLessThan(mean(m.get('ash')!));
});
it('with all sorts a mild place has many, and none of the desert', () => {
  const m = sorts({ sorts: 'all' }); console.log([...m].sort((a, b) => b[1].length - a[1].length).map(([k, v]) => `${k} ${v.length}`).join(', '));
  expect(m.size).toBeGreaterThan(6); for (const id of ['creosote', 'ocotillo', 'baobab', 'kapok']) expect(m.has(id)).toBe(false);
});
