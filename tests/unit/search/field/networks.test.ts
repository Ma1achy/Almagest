import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { FieldSource, fieldSite } from '../../../../src/search/field/site';
import { infrastructureFields } from '../../../../src/search/field/world/networks';
import { NONE } from '../../../../src/universe/common';
import type { Body, StarSystem } from '../../../../src/universe/systems/record';
import type { FieldHost } from '../../../../src/search/field/site';

const { network, people } = vi.hoisted(() => ({ network: vi.fn(), people: vi.fn() }));
vi.mock('../../../../src/engine/simulate/settlements/system-causes', () => ({ causesOfBody: () => ({}) }));
vi.mock('../../../../src/makers/land/planet-sites/living/of-body', () => ({ hasPlants: () => false }));
vi.mock('../../../../src/makers/built/settlements', () => ({ buildWorldCivilisation: people }));
vi.mock('../../../../src/makers/built/networks', () => ({ buildWorldInfrastructure: network }));

it('samples infrastructure once per host and recomputes it for another date on the same body', () => {
  const body = { id: 'A1', radius: 6_371_000 } as Body;
  const source = new FieldSource(1, { ...NONE, peoples: 1 });
  people.mockImplementation((_causes, _how, time) => ({ time }));
  network.mockImplementation(({ time }) => succeeded({ system: { deadRelaysStillTurning: Number(time) } }));
  const at = (time: bigint): FieldHost => ({
    ...source.host({ ticks: String(time) }),
    body: () => body, system: () => ({ bodies: [body] }) as StarSystem,
    land: () => ({}) as ReturnType<FieldHost['land']>,
    planet: () => ({ gases: {}, water: 0 }) as ReturnType<FieldHost['planet']>,
    living: () => ({ globe: { rain: new Float32Array([1]) } }) as ReturnType<FieldHost['living']>,
  });
  const sample = infrastructureFields.find(field => field.id === 'system.infraDeadRelays')!.sample!;
  const first = at(1n), second = at(2n);
  expect(sample(fieldSite(first, {}))).toBe(1);
  expect(sample(fieldSite(first, { dir: [1, 0, 0] }))).toBe(1);
  expect(sample(fieldSite(second, {}))).toBe(2);
  expect(network).toHaveBeenCalledTimes(2);
});
