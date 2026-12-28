import { expect, it } from 'vitest';
import { coastalArch } from '../../../../../src/makers/land/terrain-processes/landforms-water/coast/arch';
import { region } from '../../../../../src/makers/land/terrain-processes/landforms-water/region';
import { makeCloud } from '../../../../../src/makers/land/terrain-processes/cloud';
import { siteMaker } from '../../../../../src/makers/land/terrain-processes/site';
import { keptOf } from '../../../../../src/makers/land/local-ground/kept';
import { columnsIn } from '../../../../../src/kinds/land/hanging-rock/world';
import { mistOfPlace } from '../../../../../src/kinds/land/standing-mist/world';
import { workerFaults } from '../../../../../src/core/workers/spawn';

it('distinguishes absent ground, cloud and overhang from an empty area', () => {
  expect(siteMaker('absent', [])).toEqual({ ok: false, error: { kind: 'site', id: 'absent' } });
  expect(makeCloud({ site: 'absent', sun: [0, 0, 1] })).toEqual({ ok: false, error: { kind: 'cloud', site: 'absent' } });
  expect(columnsIn('absent', [0, 0, 1, 1])).toMatchObject({ error: { kind: 'site' } });
  expect(columnsIn('kind-spring-ground', [0, 0, 1, 1])).toMatchObject({ error: { kind: 'overhang' } });
});

it('leaves the coast intact without two supports', () => {
  const coast = region('low', 32, 1, 1), before = coast.rock.slice();
  expect(coastalArch(coast, 10, 5, 0)).toEqual({ ok: false, error: { kind: 'arch', region: 'low', x: 10, y: 5 } });
  expect(coast.rock).toEqual(before);
  expect(coast.vol).toBeUndefined();
});

it('omits mist once when the ground record is absent', () => {
  expect(keptOf('absent')).toEqual({ ok: false, error: { kind: 'ground-record', id: 'absent' } });
  expect(mistOfPlace('absent')).toBeNull();
  expect(mistOfPlace('absent')).toBeNull();
  expect(workerFaults.filter(s => s.includes("ground record for 'absent'"))).toHaveLength(1);
});
