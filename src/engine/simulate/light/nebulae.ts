import { parsecM } from '../../../core/physics/constants';
import { scale } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import type { GasCloudRecord } from '../../../makers/shared/light/records';
import { aggregateChildrenGives } from '../../../makers/shared/light/levels';
import type { CandidateLightSource } from '../../../makers/shared/light/sources/records';
import { atPlace } from '../../run/fields/addressed';

interface CloudLamp extends CandidateLightSource {
  readonly phases: readonly GasCloudRecord[];
}

export async function nebulaLights(take: Take, galaxy: PlaceAsked, only?: string): Promise<Answer<CloudLamp[]>> {
  const gas = await atPlace(take, 'nebulae', galaxy);
  if (!gas.ok) return gas;
  const candidates: CloudLamp[] = [];
  for (const cloud of gas.value.children) {
    const { address, atPc, radiusPc, hAlphaErgPerS } = cloud;
    if (only && only !== address) continue;
    const local = gas.value.gas(atPc, 2 * radiusPc);
    if (!local.ok) return local;
    const { temperatureK, atomicCm3, molecularCm3, ionisedCm3, magneticMicroG } = local.value;
    // source: A sphere has projected area pi r² and mean chord length volume / projected area.
    const radiusM = radiusPc * parsecM;
    const common = { address, temperatureK, areaM2: Math.PI * radiusM ** 2, thicknessM: 4 * radiusM / 3,
      magneticFieldG: magneticMicroG * 1e-6 };
    const phases: GasCloudRecord[] = [];
    if (atomicCm3 > 0) phases.push({ ...common, kind: 'gas-by-kind', gasKind: 'cold-atomic', hydrogenDensityCm3: atomicCm3 });
    if (molecularCm3 > 0) phases.push({ ...common, kind: 'gas-by-kind', gasKind: 'molecular', hydrogenDensityCm3: molecularCm3 });
    if (ionisedCm3 > 0 || hAlphaErgPerS) phases.push({ ...common, kind: 'gas-by-kind', gasKind: 'ionised', hydrogenDensityCm3: ionisedCm3, hAlphaErgPerS });
    if (!phases.length) return failed({ kind: 'nothing-there', address, what: 'emitting gas' });
    const children = phases.map(address => ({ address }));
    candidates.push({ id: address, address, phases, positionAt: scale(atPc, parsecM),
      emission: (moment, band) => {
        const light = aggregateChildrenGives(address, 'gas-by-kind', children, moment, band);
        return light.ok ? succeeded({ ...light.value, areaM2: common.areaM2 }) : light;
      } });
  }
  return succeeded(candidates);
}
