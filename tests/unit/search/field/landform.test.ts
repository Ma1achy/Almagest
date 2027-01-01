import { expect, it, vi } from 'vitest';
import { texelM } from '../../../../src/core/math/geometry/cube';
import { failed, succeeded } from '../../../../src/core/result';
import { groundFields } from '../../../../src/search/field/world/ground';
import type { FieldSite } from '../../../../src/search/field/site';
import { sayFault } from '../../../../src/session/plug/register';
import { placeKey } from '../../../../src/universe/address/place-key';
import { standIns } from '../../names/stand-in';
import { valueOf } from '../../names/value';

it('publishes the dated landform map and samples at the map cell size', async () => {
  const field = groundFields.find(({ id }) => id === 'ground.landform')!;
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
  const asked = { address, moment: 350n };
  const fault = { kind: 'part-not-in-yet', what: 'glacial history' } as const;
  const at = vi.fn()
    .mockReturnValueOnce(succeeded([{ id: 'river valley', share: 1, seed: 4, why: 'Incision' }]))
    .mockReturnValueOnce(failed(fault));
  const of = vi.fn(async () => succeeded({ at }));
  const host = { take: standIns({ landforms: { of } }) };
  vi.spyOn(host, 'take');
  const { take } = host;
  expect(field.state).toBe('used');
  const sample = valueOf(await field.from!(asked, take));
  expect(take).toHaveBeenCalledWith('landforms');
  expect(of).toHaveBeenCalledWith(asked);

  const radius = 6_371_000;
  const site = { point: { dir: [0, 1, 0], groundLevel: 11 }, body: () => ({ radius }) } as FieldSite;
  expect(sample(site)).toBe('river valley');
  expect(at).toHaveBeenLastCalledWith({ direction: [0, 1, 0], cellM: texelM(radius, 11) });
  expect(sample(site)).toBe(sayFault(fault));
});
