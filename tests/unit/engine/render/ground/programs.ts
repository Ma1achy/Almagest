import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';
import { groundSkyCode, surfaceGeometryCode, surfaceHitCode } from '../../../../../src/engine/render/matter/surface/shader';
import { solidStages } from '../../../../../src/engine/render/ground/stages';
import { FAMILIES } from '../../../../../src/engine/simulate/matter/families';

export function groundPrograms() {
  const ground = materialFrame();
  const stages: Record<string, string> = {};
  for (const target of ['soil', 'triangles'] as const) stages['ground-far-' + target] = surfaceHitCode(ground, undefined, target);
  stages['ground-light'] = groundSkyCode();
  stages['ground-distant'] = surfaceGeometryCode(ground, 'distant');
  stages['ground-flat'] = surfaceGeometryCode(ground, 'flat');
  for (const stage of solidStages) stages['ground-' + stage] = surfaceGeometryCode(ground, stage);
  for (const { id } of FAMILIES) {
    for (const stage of ['relief', 'stones'] as const) stages['ground-' + stage + '-' + id] = surfaceGeometryCode(ground, stage, id);
    for (const target of ['soil', 'triangles'] as const) stages['ground-' + target + '-' + id] = surfaceHitCode(ground, id, target);
  }
  return stages;
}
