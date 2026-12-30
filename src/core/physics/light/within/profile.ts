import { each } from '../../../math/geometry/components';
import type { Vector3 } from '../../../math/vec';
import { succeeded, type Result } from '../../../result';
import { walk, type Exit, type Transport, type Walk, type WalkFault } from './walk';

export interface BandMedium {
  readonly index: number;
  readonly scatterPerM: Vector3;
  readonly lossPerM: Vector3;
  readonly asymmetryG: number;
}

export interface SectionAsk extends Omit<Walk, 'layers'> {
  readonly layers: readonly (BandMedium & { readonly thicknessM: number })[];
}

export interface BandExit {
  readonly ballistic: Vector3;
  readonly single: Vector3;
  readonly multiple: Vector3;
  readonly radialMomentM: Vector3;
}

export interface Response {
  readonly front: BandExit;
  readonly rear: BandExit;
  readonly absorbed: Vector3;
  readonly events: number;
}

function collect(bands: Transport[], face: 'front' | 'rear'): BandExit {
  const band = (key: keyof Exit) => each(c => bands[c]![face][key]);
  return { ballistic: band('ballistic'), single: band('single'), multiple: band('multiple'), radialMomentM: band('radialMomentM') };
}

export function measureSection(request: SectionAsk): Result<Response, WalkFault> {
  const bands: Transport[] = [];
  for (let c = 0; c < 3; c++) {
    const layers = request.layers.map(layer => ({
      ...layer, scatterPerM: layer.scatterPerM[c]!, lossPerM: layer.lossPerM[c]!,
    }));
    const result = walk({ ...request, layers });
    if (!result.ok) return result;
    bands.push(result.value);
  }
  return succeeded({
    front: collect(bands, 'front'), rear: collect(bands, 'rear'),
    absorbed: each(c => bands[c]!.absorbed), events: bands.reduce((sum, row) => sum + row.events, 0),
  });
}
