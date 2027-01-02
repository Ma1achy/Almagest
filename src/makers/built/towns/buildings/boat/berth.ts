import { failed, succeeded } from '../../../../../core/result';
import type { Answer } from '../../../../../universe/address/faces';
import type { WaterReading } from '../../../../land/waters/face';
import { build, explainFit } from '../../../kit/build';
import type { Body, Mass } from '../../../kit/float';
import { aboard, type Load } from './loads';
import type { Fitting } from '../../../kit/parts';

export interface BerthReading {
  readonly parts: readonly Load[];
  readonly liquid: string;
  readonly liquidDensityKgM3: number;
  readonly gravityMS2: number;
  readonly loadedKg: number;
  readonly depthM: number;
  readonly draughtM: number;
  readonly clearanceM: number;
  readonly metacentricHeightM: number;
}

type Water = Pick<WaterReading, 'surfacePresent' | 'liquid' | 'depthM' | 'iceCoverShare'> & {
  readonly column: Pick<WaterReading['column'], 'densityKgM3'>;
};

export function berthOf(
  hull: Body, mass: readonly (Mass | Load)[], water: Water, gravityMS2: number, address: string,
): Answer<BerthReading> {
  if (!water.surfacePresent || !water.liquid) return failed({ kind: 'nothing-there', address, what: 'a liquid surface for the boat' });
  if (water.iceCoverShare > 0) return failed({ kind: 'part-not-in-yet', what: 'a path through ice for this boat' });
  const densityKgM3 = water.column.densityKgM3;
  const parts = mass.map((part, index) => 'm' in part ? aboard('store', part.name + '-' + index, part.m, part.at) : part);
  const fittings: Fitting[] = [...parts];
  fittings.push({ id: 'waterline', role: 'support', support: 'afloat', count: 1, needs: {}, gives: {},
    foundation: { kind: 'hull', hull, depthM: water.depthM, bath: { densityKgM3, gravityMS2 } } });
  const made = build(fittings, { moment: 0n, built: 0n });
  if (!made.ok) return failed({ kind: 'outside-law', law: made.error.kind === 'refused-support' ? made.error.law : 'buoyancy',
    says: explainFit(made.error) });
  const reading = made.value.held.get('waterline')!;
  return succeeded({ parts, liquid: water.liquid, liquidDensityKgM3: densityKgM3, gravityMS2, loadedKg: made.value.massKg,
    depthM: water.depthM, draughtM: reading.draughtM!, clearanceM: reading.clearanceM!, metacentricHeightM: reading.metacentricHeightM! });
}
