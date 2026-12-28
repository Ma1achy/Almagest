import { expect, it } from 'vitest';
import { byElementShare } from '../../../../../tools/measure/universe/element-order';

it('ranks each element group at the selected point, with absent readings after zero', () => {
  const reading = (id: string, value: number | null) => ({ id, answer: { value } });
  const rows = [
    reading('planet.kind', null), reading('planet.H', null), reading('planet.coreH', 0),
    reading('planet.C', 0), reading('planet.coreC', .001), reading('planet.Fe', .3),
    reading('planet.coreFe', .25), reading('planet.O', .35), reading('planet.coreO', null),
    reading('system.solidH', 0), reading('system.gasH', .7), reading('system.solidO', .002), reading('system.gasO', .004),
  ];
  expect(byElementShare(rows).map(row => row.id)).toEqual([
    'planet.kind', 'planet.O', 'planet.Fe', 'planet.C', 'planet.H',
    'planet.coreFe', 'planet.coreC', 'planet.coreH', 'planet.coreO',
    'system.solidO', 'system.solidH', 'system.gasH', 'system.gasO',
  ]);
});
