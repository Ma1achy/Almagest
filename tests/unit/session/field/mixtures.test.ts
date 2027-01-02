import { expect, it } from 'vitest';
import type { Field } from '../../../../src/search/field';
import { colourSamples } from '../../../../src/search/field/colours';
import type { FieldPage } from '../../../../src/search/field/page';
import { FieldScale, inkAt } from '../../../../src/session/field/scale';
import { valueOf } from '../../names/value';

it('uses one legend for the materials on different worlds, in either page order', () => {
  const field: Field = {
    id: 'ground.matter', name: 'Surface materials', unit: 'share', scale: 'ground', family: 'chemistry',
    range: [0, 1], colour: 'linear', shape: 'ground', finest: '', cost: '', state: 'used', source: '', reads: [],
  };
  const page = (names: string[], shares: number[][]): FieldPage => ({
    field: field.id, shape: field.shape, unit: field.unit, state: field.state, geometry: 'page', positionUnit: 'direction',
    log: false, positions: new Float64Array(shares.length * 3), ids: [], side: 2,
    ...valueOf(colourSamples(field, shares.map(() => 'Basalt'), undefined, shares.map(share => ({ names, share })))),
  });
  const living = page(['Clay', 'Basalt'], [[0, 1], [.25, .75]]);
  const dry = page(['Basalt', 'Ice'], [[1, 0], [0, 1]]);

  const scales = [[living, dry], [dry, living]].map(pages => {
    const scale = new FieldScale();
    for (const p of pages) scale.add(p);
    return scale;
  });
  const [scale, reverse] = scales;
  expect(scale!.labels).toEqual(['Basalt', 'Clay', 'Ice']);
  expect(reverse!.labels).toEqual(scale!.labels);
  const basalt = scale!.colour('Basalt'), clay = scale!.colour('Clay'), ice = scale!.colour('Ice');
  expect(new Set([basalt, clay, ice]).size).toBe(3);
  expect(inkAt(living, 0, scale!, 'Basalt')).toBe(basalt);
  expect(inkAt(dry, 0, scale!, 'Basalt')).toBe(basalt);
  expect(inkAt(dry, 1, scale!, 'Ice')).toBe(ice);
  const mixed = inkAt(living, 1, scale!, 'Basalt');
  expect(inkAt(living, 1, reverse!, 'Basalt')).toBe(mixed);
  for (const bit of [0, 8, 16]) {
    expect(mixed >>> bit & 255).toBe(Math.round(.25 * (clay >>> bit & 255) + .75 * (basalt >>> bit & 255)));
  }
});
