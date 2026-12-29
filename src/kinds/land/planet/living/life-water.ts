import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import { UPPER_M, type WaterHere } from '../../../../makers/life/biospheres';
import type { WaterReading } from '../../../../makers/land/waters/face';
import { freezingWarmthK } from '../../../../makers/land/waters/liquids';

const DEEP_M = 40;
const lost = (share: number): number => -Math.log(Math.max(share, 1e-30));

export function readLifeWater(atDepth: (depthM: number) => Answer<WaterReading>): Answer<WaterHere | undefined> {
  const upper = atDepth(UPPER_M);
  if (!upper.ok) return upper;
  const here = upper.value;
  if (!here.surfacePresent || !here.liquidRecord || here.liquid !== 'water' && here.liquid !== 'brine' || here.bodyKind === 'ground-water') return succeeded(undefined);
  const below = atDepth(DEEP_M);
  if (!below.ok) return below;
  const top = lost(here.column.optics.surfaceShare);
  return succeeded({
    salty: here.bodyKind === 'sea',
    depthM: here.depthM,
    warmthC: here.warmthK - 273.15,
    freezesC: freezingWarmthK(here.liquidRecord, here.saltGKg) - 273.15,
    saltPpt: here.saltGKg,
    dimsPerM: [top / UPPER_M, Math.max(0, lost(below.value.column.optics.surfaceShare) - top) / (DEEP_M - UPPER_M)],
  });
}
