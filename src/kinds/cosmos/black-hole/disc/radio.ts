import { PC_PER_KPC } from '../../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../core/result';
import { atPlace } from '../../../../engine/run/fields/addressed';
import type { Lobes } from '../../../../makers/cosmos/holes/lobes';
import { lobeRadio, type LobeRadio } from '../../../../makers/cosmos/holes/radio';
import type { Answer, PlaceAsked, Take } from '../../../../universe/address/faces';
import { placeParts } from '../../../../universe/address/place-key';

export async function measureLobes(take: Take, asked: PlaceAsked, lobes: Lobes): Promise<Answer<LobeRadio[]>> {
  const parts = placeParts(asked.address);
  if (!parts.ok) return failed({ kind: 'nothing-there', address: asked.address, what: 'a galaxy' });
  const parent = { ...asked, address: parts.value.galaxy };
  const galaxy = await atPlace(take, 'galaxy', parent);
  if (!galaxy.ok) return galaxy;
  const gas = await atPlace(take, 'gas-levels', parent);
  if (!gas.ok) return gas;
  const lengthPc = lobes.lengthKpc * PC_PER_KPC;
  const radio: LobeRadio[] = [];
  for (const headPc of [-lengthPc, lengthPc]) {
    const ambient = gas.value.gas([0, 0, headPc], 2 * lobes.radiusKpc * PC_PER_KPC);
    if (!ambient.ok) return ambient;
    const measurement = lobeRadio(headPc, ambient.value.magneticMicroG, lobes.meanAgeMyr, galaxy.value.record.causes.redshiftZ);
    if (!measurement.ok) return measurement;
    radio.push(measurement.value);
  }
  return succeeded(radio);
}
