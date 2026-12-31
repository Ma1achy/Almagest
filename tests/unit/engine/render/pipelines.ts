import { reachableShader } from '../../../../src/engine/render/matter/surface/reachable';
import { groundPrograms } from './ground/programs';
import { materialFrame } from '../../../../src/kinds/land/planet/land/page/material';
import { groundSkyCode, surfaceFarCode, surfaceNearCode, surfaceReadCode, surfaceSkyCode, surfaceVertexCode } from '../../../../src/engine/render/matter/surface/shader';
import { binCode, carryCode, meanCode, reprojectCode, composeCode, resolveCode, newHitsCode, exposeCode, screenCode } from '../../../../src/engine/render/picture/shader-code';
import { clearHitsCode, clearComposeCode } from '../../../../src/engine/render/clear/shader-code';
import { galaxyPart } from '../../../../src/engine/render/volume/galaxies/part';
import { airPart } from '../../../../src/engine/render/volume/air/part';
import { waterPart } from '../../../../src/engine/render/waters/part';
import { FAMILIES } from '../../../../src/engine/simulate/matter/families';
import { NEAR_M } from '../../../../src/engine/render/debug-picture/view';
import { SAMPLES } from '../../../../src/engine/render/things/pipes.gpu';

export const settings = { reachableShader, nearM: NEAR_M, samples: SAMPLES, vertex: surfaceVertexCode() };

export function pipelineTexts(catalogue: Record<string, string>): Record<string, string> {
  const ground = materialFrame();
  const result: Record<string, string> = {
    ...groundPrograms(),
    'ground-sky': surfaceSkyCode(), 'ground-sky-seen': groundSkyCode(),
    'light-bin': binCode(), 'light-reproject': reprojectCode(), 'light-resolve': resolveCode(), 'light-new-hits': newHitsCode(), 'light-carry': carryCode(), 'light-mean': meanCode(),
    'light-expose': exposeCode(), 'light-screen': screenCode(),
    'light-only-air': composeCode([airPart]), 'light-only-water': composeCode([waterPart]),
    'light-only-air-water': composeCode([airPart, waterPart]), 'light-only-water-air': composeCode([waterPart, airPart]),
    'light-cloudless-air': composeCode([airPart.cloudless], 'body'), 'light-cloudless-water': composeCode([waterPart.cloudless], 'body'),
    'light-steamy-air': composeCode([airPart.steamy], 'body'), 'light-steamy-water-air': composeCode([waterPart.steamy, airPart.steamy], 'body'),
    'light-cloudless-water-air': composeCode([waterPart.cloudless, airPart.cloudless], 'body'),
    'light-air': composeCode([galaxyPart, airPart]), 'light-water': composeCode([galaxyPart, waterPart]),
    'light-air-water': composeCode([galaxyPart, airPart, waterPart]),
    'light-water-air': composeCode([galaxyPart, waterPart, airPart]),
    'clear-hits': clearHitsCode(), 'clear-compose': clearComposeCode(),
  };
  for (const target of ['soil', 'triangles'] as const) {
    result['ground-flat-' + target] = surfaceFarCode(ground, target);
    result['ground-read-' + target] = surfaceReadCode(ground, undefined, target);
  }
  for (const { id } of FAMILIES) for (const target of ['soil', 'triangles'] as const) {
    result['ground-near-' + target + '-' + id] = surfaceNearCode(ground, new Set([id, 'columnar']), target);
  }
  for (const [name, code] of Object.entries(catalogue)) {
    if (name !== 'thing-ground' && /^(?:water$|thing-|light-|cloud-|matter-tiles$)/.test(name)) result[name] = code;
  }
  return result;
}
