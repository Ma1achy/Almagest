import { broken } from '../../../../core/result';
import type { Vector3 } from '../../../../core/math/vec';
import { interpolateAt, mean3, type Bands } from '../../../../core/physics/light/emission/bands';
import { SUBSTANCES } from '../../../../core/physics/matter/substances/index';
import { back, through } from '../../../../core/physics/matter/substances/leaves';

// source: OURS, one green leaf stands for all the leaves that light goes through on its way into a wood
export function leafSent(bands: Bands): Vector3 {
  const { um, lossPerM, scatterPerM, sheetM } = SUBSTANCES.find(s => s.id === 'oak leaf') ?? broken('No oak leaf among the substances');
  const S = scatterPerM! * sheetM!;
  return mean3(bands, x => { const K = interpolateAt(um, lossPerM!, x) * sheetM!; return back(S, K) + through(S, K); });
}
