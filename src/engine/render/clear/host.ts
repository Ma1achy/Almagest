import { add } from '../../../core/math/vec';
import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import type { Host } from '../frame/hosts';
import type { LightScene, VolumeGiver } from '../picture/contract';
import type { ClearScene } from './contract';
import type { ClearPass } from './pass.gpu';

export function giveClearSpans(clear: ClearScene, scene: LightScene): Answer<void> {
  const surface = clear.clearSurfaces[0];
  if (surface) {
    return failed({ kind: 'part-not-in-yet', what: 'Clear interface in the shared picture at ' + surface.address });
  }
  const volumes: VolumeGiver[] = [];
  for (const medium of clear.clearMedia) {
    const { shape, address, emissionWm3Sr, absorptionPerM, molecularScatteringPerM, asymmetryG, motionPx } = medium;
    if ((shape.type !== 'sphere' && shape.type !== 'slab') || medium.density || medium.suspension || clear.lightField || medium.causticWaveIndex !== undefined) {
      return failed({ kind: 'part-not-in-yet', what: 'Spatial clear volume in the shared picture at ' + address });
    }
    const scatteringPerM = add(medium.scatteringPerM, molecularScatteringPerM);
    volumes.push({ kind: 'volume', shape, address, emissionWm3Sr, motionPx, scatteringPerM, asymmetryG,
      extinctionPerM: add(absorptionPerM, scatteringPerM), scatteringWm3Sr: [0, 0, 0] });
  }
  for (const volume of volumes) scene.add(volume);
  return succeeded(undefined);
}

export function clearHost<F>(pass: ClearPass, read: (frame: F) => ClearScene, preservePriorHits: boolean): Host<F> {
  return {
    name: 'surface', needs: [], chipMs: null,
    get bytes() { return pass.bytes; },
    prepare: () => true,
    draw: () => false,
    destroy: () => pass.destroy(),
    giveLight: (frame, scene) => giveClearSpans(read(frame), scene),
    encodeSurfaceHits(frame, step): Answer<void> {
      const sent = pass.encodeSurfaceHits(read(frame), step, preservePriorHits);
      if (!sent.ok) return failed({ kind: 'outside-law', law: 'clear-hits', says: sent.error.message });
      return succeeded(undefined);
    },
  };
}
