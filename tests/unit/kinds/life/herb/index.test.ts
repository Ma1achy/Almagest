import { expect, it } from 'vitest';
import paints from '../../../../../src/core/physics/light/colour/paints.json';
import { back, slabOf } from '../../../../../src/core/physics/matter/substances/leaves';
import { fieldsWith, type GroundNow } from '../../../../../src/engine/run/fields/near';
import { cellsRound, placeContext, settingsOf } from '../../../../../src/engine/run/things/place';
import { people, WORLDS } from '../../../../../src/makers/life/alien/earth/worlds';
import { PLANTS } from '../../../../../src/makers/life/flora/herbs/plants';
import { slotsOf } from '../../../../../src/makers/life/flora/herbs/slots';
import { RIVER, WANTS } from '../../../../../src/makers/life/flora/herbs/wants';
import { wetness } from '../../../../../src/makers/life/flora/wet';
import { herb, type Bed, type Herb } from '../../../../../src/kinds/life/herb/index';
import { PLANT, type PlantId } from '../../../../../src/makers/life/flora/herbs/records';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';
import type { Item } from '../../../../../src/makers/shared/records/things';

const R = 6e6;
const across = (d: readonly number[]) => Math.atan2(d[1]!, d[0]!) * R, bank: GroundNow = { relief: (d: readonly number[]) => 90 + Math.max(0, 0.1 * across(d)), broken: () => 0, water: (d: readonly number[]) => across(d) < 0 ? 90 : null, depth: (d: readonly number[]) => Math.max(0, -0.1 * across(d)) };
const climate = { id: 'mild', under: ['body'], fields: { owns: [{ id: 'mild', field: 'climate', value: () => Array.from({ length: 12 }, () => ({ kelvin: 283, rainMm: 2.2, wind: [0, 0, 0] })) }] } } as unknown as AnyKind;
function grown(settings: Record<string, unknown>): Item<Bed, Herb>[] {
  const g = { body: 'a', frame: 'ground', radiusM: R, gravity: 9.8, seed: 3, eyeM: [R + 91.6, 0, 0] as [number, number, number] }, f = fieldsWith([climate, herb], bank), s = settingsOf(herb, settings);
  return cellsRound({ ...g, eyeM: [R + 1.6, 0, 0] }, 6, 16).flatMap(c => [...herb.place!.items(placeContext(herb, { ...c, layer: 0 }, g, f, s), { ...c, layer: 0 })]);
}

it('the written list says what the makers make', () => {
  // source: makers/life/alien/earth/worlds.ts, the herbs of other worlds are made when one of them is asked for
  for (const world of Object.values(WORLDS)) people(world);
  expect(Object.keys(paints.plants).sort()).toEqual(Object.keys(PLANTS).sort());
  for (const id of Object.keys(RIVER)) expect(slotsOf(id).map(s => s.name)).toEqual(PLANT[id as PlantId].slots.map(s => s.name));
});
it('no leaf gives more light than it gets, and sends back what its maker said', () => {
  for (const s of paints.substances as { refl: number[]; tran?: number[] }[]) if (s.tran) { const { S, K } = slabOf(s.refl, s.tran); s.refl.forEach((r, i) => { expect(K[i]).toBeGreaterThanOrEqual(0); expect(back(S, K[i]!)).toBeCloseTo(r, 3); }); }
});
it('is off until asked for', () => { expect(grown({})).toEqual([]); });
it('wet ground is by the water', () => { expect(wetness(283, 2.2, -1)).toBe(1); expect(wetness(283, 2.2, 0.1)).toBeGreaterThan(wetness(283, 2.2, 2)); expect(wetness(283, 2.2, 1e9)).toBeCloseTo(0.67, 1); });
it('a river bank bears reeds in the shallows and flowers on the bank', () => {
  const items = grown({ amount: 1, river: 1 }), count = (id: string) => items.filter(i => i.data.plant === id).reduce((a, i) => a + i.pieces!.length, 0);
  const said = Object.keys(WANTS).map(id => [id, count(id)] as const).filter(x => x[1]); console.log(said.map(x => x.join(' ')).join(', '));
  expect(count('reed')).toBeGreaterThan(20); expect(count('iris') + count('loosestrife')).toBeGreaterThan(20); expect(count('sward') + count('meadow')).toBeGreaterThan(200); expect(count('barrel') + count('agave') + count('samphire')).toBe(0);
});
